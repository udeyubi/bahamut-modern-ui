#!/usr/bin/env node
/**
 * Unit tests for Better Baha Notification Sound settings normalization,
 * validation, and threshold state machine (extracted directly from src/global.js).
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function loadSoundCoreFromGlobal() {
  const src = fs.readFileSync(path.join(ROOT, 'src/global.js'), 'utf8');
  const sandbox = {
    globalThis: null,
    console,
    Date,
    Math,
    Number,
    String,
    Boolean,
    Array,
    Object,
    Promise,
    Set,
    Map,
    URL,
    URLSearchParams,
    RegExp,
    parseInt,
    parseFloat,
    isFinite,
    setTimeout,
    clearTimeout,
    location: { hostname: 'example.test', pathname: '/', search: '', href: 'https://example.test/' },
    document: {
      cookie: '',
      readyState: 'complete',
      visibilityState: 'visible',
      body: null,
      documentElement: null,
      querySelector: () => null,
      querySelectorAll: () => [],
      getElementById: () => null,
      addEventListener: () => {}
    },
    window: {
      addEventListener: () => {}
    },
    MutationObserver: class {
      observe() {}
      disconnect() {}
    },
    chrome: {
      runtime: {
        id: 'test-ext',
        onMessage: { addListener: () => {} }
      },
      storage: {
        sync: { get: (_k, cb) => cb?.({}) },
        local: { get: (_k, cb) => cb?.({}), set: (_d, cb) => cb?.() },
        onChanged: { addListener: () => {} }
      }
    },
    __BB_EXPORT_SOUND_CORE__: true
  };
  sandbox.globalThis = sandbox;
  vm.runInNewContext(src, sandbox, { filename: 'src/global.js' });
  assert.ok(sandbox.__bbNoticeSoundCore, 'Expected src/global.js to expose __bbNoticeSoundCore in test mode');
  return sandbox.__bbNoticeSoundCore;
}

const core = loadSoundCoreFromGlobal();
const plain = (v) => (v && typeof v === 'object' ? { ...v } : v);

let passed = 0;
let failed = 0;
async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`  PASS: ${name}`);
  } catch (err) {
    failed++;
    console.error(`  FAIL: ${name}`);
    console.error(err);
    process.exitCode = 1;
  }
}

console.log('=== Notification Sound Core Unit Tests ===');

await test('normalizeNoticeSoundSettings clamps threshold (1..99), volume (0..100), and defaults', () => {
  assert.deepEqual(plain(core.normalizeNoticeSoundSettings(null)), { enabled: false, threshold: 1, volume: 70 });
  assert.deepEqual(plain(core.normalizeNoticeSoundSettings({ enabled: true, threshold: 0, volume: -10 })), {
    enabled: true,
    threshold: 1,
    volume: 0
  });
  assert.deepEqual(plain(core.normalizeNoticeSoundSettings({ enabled: 1, threshold: 250, volume: 180 })), {
    enabled: true,
    threshold: 99,
    volume: 100
  });
  assert.deepEqual(plain(core.normalizeNoticeSoundSettings({ enabled: true, threshold: '5', volume: '45' })), {
    enabled: true,
    threshold: 5,
    volume: 45
  });
});

await test('normalizeCustomSoundDataUrl accepts audio data URLs and rejects unsafe schemes', () => {
  const valid = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQAAAAA=';
  assert.equal(core.normalizeCustomSoundDataUrl({ dataUrl: valid }), valid);
  assert.equal(core.normalizeCustomSoundDataUrl({ dataUrl: 'data:text/html;base64,PHNjcmlwdD4=' }), '');
  assert.equal(core.normalizeCustomSoundDataUrl({ dataUrl: 'javascript:alert(1)' }), '');
  assert.equal(core.normalizeCustomSoundDataUrl({ dataUrl: 'https://evil.example/sound.mp3' }), '');
  assert.equal(core.normalizeCustomSoundDataUrl(null), '');
});

await test('parseNotificationCountValue handles integers, strings, 99+, and invalid values', () => {
  assert.deepEqual(plain(core.parseNotificationCountValue(0)), { count: 0, capped: false });
  assert.deepEqual(plain(core.parseNotificationCountValue('7')), { count: 7, capped: false });
  assert.deepEqual(plain(core.parseNotificationCountValue('99+')), { count: 99, capped: true });
  assert.equal(core.parseNotificationCountValue(''), null);
  assert.equal(core.parseNotificationCountValue('N'), null);
  assert.equal(core.parseNotificationCountValue(-3), null);
});

await test('initial observation with pre-existing unread initializes baseline without phantom play', () => {
  const now = 1_700_000_000_000;
  const settings = { enabled: true, threshold: 1, volume: 70 };
  const step = core.evaluateNoticeSoundTransition(
    null,
    { count: 5, owner: 'userA', now, authoritativeZero: false, capped: false, isInitialBootWindow: true },
    settings
  );
  assert.equal(step.shouldPlay, false);
  assert.equal(step.persist, true);
  assert.equal(step.nextState.baseline, 5);
  assert.equal(step.nextState.lastObservedCount, 5);
});

await test('threshold=1 plays on new arrival, suppresses polling spam & reloads, resets on clear', () => {
  let now = 1_700_000_000_000;
  const settings = { enabled: true, threshold: 1, volume: 70 };
  let state = core.createEmptyNoticeSoundRuntime('usera', 0, now);

  // 0 -> 1: play
  now += 5000;
  let step = core.evaluateNoticeSoundTransition(state, { count: 1, owner: 'usera', now }, settings);
  assert.equal(step.shouldPlay, true);
  assert.equal(step.nextState.baseline, 1);
  state = step.nextState;

  // Poll repeats 1 -> 1: NO play
  now += 60000;
  step = core.evaluateNoticeSoundTransition(state, { count: 1, owner: 'usera', now }, settings);
  assert.equal(step.shouldPlay, false);
  assert.equal(step.persist, false);

  // Page reload unhydrated DOM 0: does NOT wipe baseline
  now += 1000;
  step = core.evaluateNoticeSoundTransition(
    state,
    { count: 0, owner: 'usera', now, authoritativeZero: false },
    settings
  );
  assert.equal(step.shouldPlay, false);
  assert.equal(step.persist, false);
  assert.equal(step.nextState.baseline, 1);

  // 1 -> 2: play
  now += 10000;
  step = core.evaluateNoticeSoundTransition(state, { count: 2, owner: 'usera', now }, settings);
  assert.equal(step.shouldPlay, true);
  assert.equal(step.nextState.baseline, 2);
  state = step.nextState;

  // User reads notifications (authoritative 0): resets baseline to 0
  now += 5000;
  step = core.evaluateNoticeSoundTransition(
    state,
    { count: 0, owner: 'usera', now, authoritativeZero: true },
    settings
  );
  assert.equal(step.shouldPlay, false);
  assert.equal(step.persist, true);
  assert.equal(step.nextState.baseline, 0);
  state = step.nextState;

  // 0 -> 1 again: plays cleanly even within 4s of previous clear
  now += 1000;
  step = core.evaluateNoticeSoundTransition(state, { count: 1, owner: 'usera', now }, settings);
  assert.equal(step.shouldPlay, true);
  assert.equal(step.nextState.baseline, 1);
});

await test('threshold=3 accumulates across waves (1,2 silent -> 3 play -> 4,5 silent -> 6 play)', () => {
  let now = 1_700_000_000_000;
  const settings = { enabled: true, threshold: 3, volume: 80 };
  let state = core.createEmptyNoticeSoundRuntime('usera', 0, now);

  // 0 -> 1 (accumulated 1 < 3)
  now += 10000;
  let step = core.evaluateNoticeSoundTransition(state, { count: 1, owner: 'usera', now }, settings);
  assert.equal(step.shouldPlay, false);
  assert.equal(step.nextState.baseline, 0);
  assert.equal(step.nextState.lastObservedCount, 1);
  state = step.nextState;

  // 1 -> 2 (accumulated 2 < 3)
  now += 10000;
  step = core.evaluateNoticeSoundTransition(state, { count: 2, owner: 'usera', now }, settings);
  assert.equal(step.shouldPlay, false);
  assert.equal(step.nextState.baseline, 0);
  assert.equal(step.nextState.lastObservedCount, 2);
  state = step.nextState;

  // 2 -> 3 (accumulated 3 >= 3 -> PLAY)
  now += 10000;
  step = core.evaluateNoticeSoundTransition(state, { count: 3, owner: 'usera', now }, settings);
  assert.equal(step.shouldPlay, true);
  assert.equal(step.nextState.baseline, 3);
  assert.equal(step.nextState.lastObservedCount, 3);
  state = step.nextState;

  // 3 -> 3 poll: silent
  now += 60000;
  step = core.evaluateNoticeSoundTransition(state, { count: 3, owner: 'usera', now }, settings);
  assert.equal(step.shouldPlay, false);

  // 3 -> 4, 4 -> 5: silent
  now += 10000;
  state = core.evaluateNoticeSoundTransition(state, { count: 4, owner: 'usera', now }, settings).nextState;
  assert.equal(state.baseline, 3);
  now += 10000;
  state = core.evaluateNoticeSoundTransition(state, { count: 5, owner: 'usera', now }, settings).nextState;
  assert.equal(state.baseline, 3);

  // 5 -> 6 (accumulated 3 >= 3 -> PLAY)
  now += 10000;
  step = core.evaluateNoticeSoundTransition(state, { count: 6, owner: 'usera', now }, settings);
  assert.equal(step.shouldPlay, true);
  assert.equal(step.nextState.baseline, 6);
});

await test('burst arrival (0 -> 5 with threshold=3) plays once and advances baseline to 5', () => {
  const now = 1_700_000_000_000;
  const settings = { enabled: true, threshold: 3, volume: 70 };
  const state = core.createEmptyNoticeSoundRuntime('usera', 0, now);
  const step = core.evaluateNoticeSoundTransition(state, { count: 5, owner: 'usera', now: now + 5000 }, settings);
  assert.equal(step.shouldPlay, true);
  assert.equal(step.nextState.baseline, 5);
  assert.equal(step.nextState.lastObservedCount, 5);
});

await test('partial decrease lowers baseline cleanly and capped 99+ does not downgrade exact worker count', () => {
  let now = 1_700_000_000_000;
  const settings = { enabled: true, threshold: 3, volume: 70 };
  let state = core.createEmptyNoticeSoundRuntime('usera', 105, now);

  // DOM shows "99+" (capped=true): must NOT downgrade 105 -> 99
  now += 5000;
  let step = core.evaluateNoticeSoundTransition(
    state,
    { count: 99, owner: 'usera', now, capped: true },
    settings
  );
  assert.equal(step.shouldPlay, false);
  assert.equal(step.persist, false);
  assert.equal(step.nextState.baseline, 105);

  // Real decrease 5 -> 2 adjusts baseline to 2
  state = core.createEmptyNoticeSoundRuntime('usera', 5, now);
  now += 5000;
  step = core.evaluateNoticeSoundTransition(state, { count: 2, owner: 'usera', now, capped: false }, settings);
  assert.equal(step.shouldPlay, false);
  assert.equal(step.nextState.baseline, 2);
  assert.equal(step.nextState.lastObservedCount, 2);
});

await test('disabled setting tracks silently and account switch resets without phantom play', () => {
  const now = 1_700_000_000_000;
  const stateA = core.createEmptyNoticeSoundRuntime('usera', 0, now);

  const disabledStep = core.evaluateNoticeSoundTransition(
    stateA,
    { count: 4, owner: 'usera', now: now + 5000 },
    { enabled: false, threshold: 1, volume: 70 }
  );
  assert.equal(disabledStep.shouldPlay, false);
  assert.equal(disabledStep.nextState.baseline, 4);

  // Switch to userB with 8 unread notifications -> initializes without playing
  const switchStep = core.evaluateNoticeSoundTransition(
    stateA,
    { count: 8, owner: 'userb', now: now + 6000 },
    { enabled: true, threshold: 1, volume: 70 }
  );
  assert.equal(switchStep.shouldPlay, false);
  assert.equal(switchStep.nextState.owner, 'userb');
  assert.equal(switchStep.nextState.baseline, 8);
});

if (failed > 0) {
  console.error(`\n${failed} test(s) failed, ${passed} passed.`);
  process.exit(1);
}
console.log(`\nAll ${passed} notification sound unit tests passed.`);
