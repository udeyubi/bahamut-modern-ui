#!/usr/bin/env node
/**
 * Unit tests for Better Baha 410 Cache Recovery (src/cache-recovery-410.js).
 * Runs cleanly in Node.js with zero external dependencies.
 */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const rec = require('../src/cache-recovery-410.js');

let passed = 0;
async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`  PASS: ${name}`);
  } catch (err) {
    console.error(`  FAIL: ${name}`);
    console.error(err);
    process.exitCode = 1;
  }
}

function makeMemoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { map.set(k, String(v)); },
    removeItem(k) { map.delete(k); },
    _map: map
  };
}

function makeStubDoc({ hasMaster = false, hasPost = false, frameTexts = [], title = '' } = {}) {
  const dataset = {};
  const frames = frameTexts.map((textContent) => ({ textContent }));
  return {
    title,
    documentElement: { dataset },
    body: { innerHTML: frameTexts.join('') || (hasPost ? '<section></section>' : '') },
    querySelector(sel) {
      if (sel === '#BH-master') return hasMaster ? {} : null;
      if (sel === 'section.c-section[id^="post_"]') return hasPost ? {} : null;
      if (sel === '.frame') return frames[0] || null;
      if (sel.includes('section.c-section') && (hasPost || hasMaster)) return {};
      return null;
    },
    querySelectorAll(sel) {
      if (sel === '.frame') return frames;
      return [];
    }
  };
}

console.log('=== 410 Cache Recovery Unit Tests ===');

await test('normalizeRecoveryUrl strips hash and rejects invalid protocols', () => {
  assert.equal(
    rec.normalizeRecoveryUrl('https://forum.gamer.com.tw/C.php?bsn=60076&snA=5170434&last=1#down'),
    'https://forum.gamer.com.tw/C.php?bsn=60076&snA=5170434&last=1'
  );
  assert.equal(
    rec.normalizeRecoveryUrl('https://forum.gamer.com.tw/Co.php?bsn=60076&sn=12345#post_12345'),
    'https://forum.gamer.com.tw/Co.php?bsn=60076&sn=12345'
  );
  assert.equal(rec.normalizeRecoveryUrl('javascript:alert(1)'), '');
  assert.equal(rec.normalizeRecoveryUrl(''), '');
});

await test('isEligibleThreadUrl validates C.php and Co.php parameters strictly', () => {
  assert.equal(rec.isEligibleThreadUrl('https://forum.gamer.com.tw/C.php?bsn=60076&snA=5170434&tnum=481171&last=1'), true);
  assert.equal(rec.isEligibleThreadUrl('https://forum.gamer.com.tw/c.php?bsn=60076&snA=5170434#down'), true);
  assert.equal(rec.isEligibleThreadUrl('https://forum.gamer.com.tw/Co.php?bsn=60076&sn=987654'), true);
  assert.equal(rec.isEligibleThreadUrl('https://forum.gamer.com.tw/Co.php?bsn=60076&snA=5170434'), true);

  assert.equal(rec.isEligibleThreadUrl('https://forum.gamer.com.tw/C.php?bsn=60076'), false);
  assert.equal(rec.isEligibleThreadUrl('https://forum.gamer.com.tw/C.php?snA=5170434'), false);
  assert.equal(rec.isEligibleThreadUrl('https://forum.gamer.com.tw/C.php?bsn=0&snA=5170434'), false);
  assert.equal(rec.isEligibleThreadUrl('https://forum.gamer.com.tw/C.php?bsn=abc&snA=5170434'), false);
  assert.equal(rec.isEligibleThreadUrl('https://forum.gamer.com.tw/Co.php?bsn=60076'), false);
  assert.equal(rec.isEligibleThreadUrl('https://forum.gamer.com.tw/B.php?bsn=60076&snA=5170434'), false);
});

await test('isBaha410ErrorDocument accurately matches 410 frame and rejects normal pages', () => {
  const err410Doc = makeStubDoc({
    hasMaster: false,
    hasPost: false,
    frameTexts: ['訊息\n此文章/討論串不存在或已被刪除\n確定']
  });
  assert.equal(rec.isBaha410ErrorDocument(err410Doc), true);

  const normalWithMaster = makeStubDoc({
    hasMaster: true,
    hasPost: false,
    frameTexts: ['此文章/討論串不存在或已被刪除']
  });
  assert.equal(rec.isBaha410ErrorDocument(normalWithMaster), false);

  const normalWithPost = makeStubDoc({
    hasMaster: false,
    hasPost: true,
    frameTexts: ['此文章/討論串不存在或已被刪除']
  });
  assert.equal(rec.isBaha410ErrorDocument(normalWithPost), false);

  const otherFrameMsg = makeStubDoc({
    hasMaster: false,
    hasPost: false,
    frameTexts: ['系統維護中，請稍後再試']
  });
  assert.equal(rec.isBaha410ErrorDocument(otherFrameMsg), false);
});

await test('cooldown window enforces anti-loop boundaries cleanly', () => {
  const url = 'https://forum.gamer.com.tw/C.php?bsn=60076&snA=5170434&last=1';
  const storage = makeMemoryStorage();
  const t0 = 1_700_000_000_000;

  assert.equal(rec.canAttemptRecovery(url, storage, t0, 20_000), true);
  assert.equal(rec.recordRecoveryAttempt(url, storage, t0), true);

  assert.equal(rec.canAttemptRecovery(url, storage, t0 + 1, 20_000), false);
  assert.equal(rec.canAttemptRecovery(url, storage, t0 + 19_999, 20_000), false);
  assert.equal(rec.canAttemptRecovery(url, storage, t0 + 20_000, 20_000), true);

  const brokenStorage = {
    getItem() { throw new Error('SecurityError'); },
    setItem() { throw new Error('SecurityError'); }
  };
  assert.equal(rec.canAttemptRecovery(url, brokenStorage, t0, 20_000), false);
  assert.equal(rec.recordRecoveryAttempt(url, brokenStorage, t0), false);
});

await test('probeAndRecover410Cache reloads only on 200 non-410 HTML and records timestamp before reload', async () => {
  const url = 'https://forum.gamer.com.tw/C.php?bsn=60076&snA=5170434&last=1';
  const storage = makeMemoryStorage();
  const doc = makeStubDoc({ frameTexts: [rec.ERROR_MESSAGE] });
  let reloadCount = 0;
  let capturedOpts = null;

  const resOk = await rec.probeAndRecover410Cache(url, {
    document: doc,
    storage,
    nowFn: () => 5000,
    fetchImpl: async (u, opts) => {
      assert.equal(u, url);
      capturedOpts = opts;
      return { ok: true, status: 200, text: async () => '<html><body><section class="c-section" id="post_1"></section></body></html>' };
    },
    reload: () => {
      assert.equal(storage.getItem(rec.buildStorageKey(url)), '5000');
      reloadCount++;
    }
  });
  assert.equal(capturedOpts.credentials, 'include');
  assert.equal(capturedOpts.cache, 'reload');
  assert.equal(resOk.recovered, true);
  assert.equal(reloadCount, 1);
  assert.equal(doc.documentElement.dataset[rec.STATE_DATASET_KEY], 'reloading');

  // Confirmed 410 -> no reload, no cooldown timestamp written
  const storage410 = makeMemoryStorage();
  const doc410 = makeStubDoc({ frameTexts: [rec.ERROR_MESSAGE] });
  let reload410 = 0;
  const res410 = await rec.probeAndRecover410Cache(url, {
    document: doc410,
    storage: storage410,
    fetchImpl: async () => ({ ok: false, status: 410, text: async () => rec.ERROR_MESSAGE }),
    reload: () => { reload410++; }
  });
  assert.equal(res410.recovered, false);
  assert.equal(reload410, 0);
  assert.equal(doc410.documentElement.dataset[rec.STATE_DATASET_KEY], 'confirmed-410');
  assert.equal(storage410.getItem(rec.buildStorageKey(url)), null);

  // Network error -> no reload
  const docErr = makeStubDoc({ frameTexts: [rec.ERROR_MESSAGE] });
  let reloadErr = 0;
  const resErr = await rec.probeAndRecover410Cache(url, {
    document: docErr,
    storage: makeMemoryStorage(),
    fetchImpl: async () => { throw new TypeError('Failed to fetch'); },
    reload: () => { reloadErr++; }
  });
  assert.equal(resErr.recovered, false);
  assert.equal(resErr.reason, 'network-error');
  assert.equal(reloadErr, 0);
  assert.equal(docErr.documentElement.dataset[rec.STATE_DATASET_KEY], 'error');
});

await test('maybeRecoverFrom410Cache blocks re-entry during cooldown and skips non-410 pages', () => {
  const href = 'https://forum.gamer.com.tw/C.php?bsn=60076&snA=5170434&last=1#down';
  const fetchUrl = 'https://forum.gamer.com.tw/C.php?bsn=60076&snA=5170434&last=1';

  // Normal page -> returns false immediately
  const normalDoc = makeStubDoc({ hasPost: true });
  let fetchCalled = 0;
  assert.equal(
    rec.maybeRecoverFrom410Cache({
      document: normalDoc,
      href,
      storage: makeMemoryStorage(),
      fetchImpl: async () => { fetchCalled++; return { ok: true, status: 200, text: async () => '' }; }
    }),
    false
  );
  assert.equal(fetchCalled, 0);

  // 410 page during cooldown -> returns true (early return for content.js) without calling fetch
  const cooldownDoc = makeStubDoc({ frameTexts: [rec.ERROR_MESSAGE] });
  const storage = makeMemoryStorage({ [rec.buildStorageKey(fetchUrl)]: '10000' });
  assert.equal(
    rec.maybeRecoverFrom410Cache({
      document: cooldownDoc,
      href,
      storage,
      now: 15000,
      cooldownMs: 20_000,
      fetchImpl: async () => { fetchCalled++; return { ok: true, status: 200, text: async () => '' }; }
    }),
    true
  );
  assert.equal(fetchCalled, 0);
  assert.equal(cooldownDoc.documentElement.dataset[rec.STATE_DATASET_KEY], 'cooldown');
});

if (process.exitCode) {
  console.error('\nUNIT TESTS FAILED');
  process.exit(1);
} else {
  console.log(`\nALL ${passed} UNIT TESTS PASSED`);
}
