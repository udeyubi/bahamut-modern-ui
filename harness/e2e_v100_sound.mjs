/**
 * E2E verification script for Better Baha v1.0.0 Item #3:
 * Notification Sound Settings (Popup UI) + Runtime Threshold Engine & Cross-Tab Deduplication.
 *
 * Run via:
 *   node harness/gate.mjs --url "https://forum.gamer.com.tw/B.php?bsn=23805" --strict --e2e-script harness/e2e_v100_sound.mjs
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

class SessionClient {
  constructor(cdp, sessionId) {
    this.cdp = cdp;
    this.sessionId = sessionId;
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Map();
    cdp.on('Target.receivedMessageFromTarget', (params) => {
      if (params.sessionId !== this.sessionId) return;
      const msg = JSON.parse(params.message);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(`${msg.error.message} (${msg.error.code})`));
        else resolve(msg.result);
      } else if (msg.method && this.listeners.has(msg.method)) {
        for (const fn of this.listeners.get(msg.method)) fn(msg.params);
      }
    });
  }
  on(method, fn) {
    if (!this.listeners.has(method)) this.listeners.set(method, []);
    this.listeners.get(method).push(fn);
  }
  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.cdp.send('Target.sendMessageToTarget', {
        sessionId: this.sessionId,
        message: JSON.stringify({ id, method, params })
      }).catch(reject);
    });
  }
  async evalJs(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression: `(async () => { return (${expression}); })()`,
      awaitPromise: true,
      returnByValue: true
    });
    if (res.exceptionDetails) {
      throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text);
    }
    return res.result?.value;
  }
  async realClick(selector) {
    const rect = await this.evalJs(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return null;
      el.scrollIntoView({ behavior: 'instant', block: 'center' });
      const r = el.getBoundingClientRect();
      return { x: r.left, y: r.top, w: r.width, h: r.height };
    })()`);
    if (!rect || rect.w <= 0 || rect.h <= 0) {
      throw new Error(`SessionClient.realClick target missing or hidden: ${selector}`);
    }
    const x = Math.round(rect.x + rect.w * 0.5);
    const y = Math.round(rect.y + rect.h * 0.5);
    await this.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    await this.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    await this.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
  }
  async setFileInput(selector, filePaths) {
    const doc = await this.send('DOM.getDocument', { depth: -1 });
    const q = await this.send('DOM.querySelector', {
      nodeId: doc.root.nodeId,
      selector
    });
    if (!q?.nodeId) {
      throw new Error(`File input not found: ${selector}`);
    }
    await this.send('DOM.setFileInputFiles', {
      nodeId: q.nodeId,
      files: filePaths
    });
  }
  async screenshotAbs(absPath) {
    fs.mkdirSync(path.dirname(absPath), { recursive: true });
    const shot = await this.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(absPath, Buffer.from(shot.data, 'base64'));
    return absPath;
  }
}

/** Generate a tiny, 100% valid 16-bit mono PCM WAV chime (~0.2s, ~18 KB). */
function createValidWavBuffer(durationSec = 0.2, sampleRate = 22050, freqHz = 880) {
  const numSamples = Math.floor(sampleRate * durationSec);
  const dataBytes = numSamples * 2;
  const buf = Buffer.alloc(44 + dataBytes);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16); // PCM chunk size
  buf.writeUInt16LE(1, 20); // PCM format
  buf.writeUInt16LE(1, 22); // mono
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28); // byte rate
  buf.writeUInt16LE(2, 32); // block align
  buf.writeUInt16LE(16, 34); // bits per sample
  buf.write('data', 36);
  buf.writeUInt32LE(dataBytes, 40);
  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const env = Math.exp(-t * 14);
    const sample = Math.round(Math.sin(2 * Math.PI * freqHz * t) * env * 12000);
    buf.writeInt16LE(sample, 44 + i * 2);
  }
  return buf;
}

export async function run(ctx) {
  const { cdp, extensionId, evalJs, sleep, url } = ctx;
  const assertions = [];
  const assert = (cond, msg) => {
    if (!cond) throw new Error(`Assertion failed: ${msg}`);
    assertions.push(msg);
  };

  const screenshotDir = process.env.BB_SOUND_SHOT_DIR
    ? path.resolve(process.env.BB_SOUND_SHOT_DIR)
    : path.join(ROOT, 'harness', '.artifacts');

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bb-sound-test-'));
  const validWavPath = path.join(tmpDir, 'baha-custom-chime.wav');
  const invalidTxtPath = path.join(tmpDir, 'not-audio.txt');
  const oversizedWavPath = path.join(tmpDir, 'too-big-sound.wav');

  fs.writeFileSync(validWavPath, createValidWavBuffer(0.22, 22050, 987.77));
  fs.writeFileSync(invalidTxtPath, 'this is plain text, not an audio file');
  // > 2 MB file to verify size limit guard
  const bigHeader = createValidWavBuffer(0.05, 22050, 440);
  fs.writeFileSync(oversizedWavPath, Buffer.concat([bigHeader, Buffer.alloc(2.2 * 1024 * 1024)]));

  const createdTargets = [];
  const targetErrors = [];

  async function openTarget(targetUrl, { width = 1440, height = 900, dpr = 1 } = {}) {
    const { targetId } = await cdp.send('Target.createTarget', { url: targetUrl });
    createdTargets.push(targetId);
    const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: false });
    const client = new SessionClient(cdp, sessionId);
    await client.send('Page.enable');
    await client.send('Runtime.enable');
    await client.send('DOM.enable');
    await client.send('Emulation.setDeviceMetricsOverride', {
      width,
      height,
      deviceScaleFactor: dpr,
      mobile: false
    });
    client.on('Runtime.exceptionThrown', (params) => {
      const msg = params.exceptionDetails?.exception?.description || params.exceptionDetails?.text || 'exception';
      targetErrors.push({ targetUrl, msg });
    });
    client.on('Runtime.consoleAPICalled', (params) => {
      if (params.type === 'error') {
        const txt = (params.args || []).map((a) => a.value ?? a.description ?? '').join(' ');
        const topUrl = params.stackTrace?.callFrames?.[0]?.url || '';
        if (topUrl.includes(extensionId) || targetUrl.startsWith('chrome-extension://')) {
          targetErrors.push({ targetUrl, msg: txt });
        }
      }
    });

    // Wait until document readyState === 'complete'
    for (let i = 0; i < 60; i++) {
      const ready = await client.evalJs('document.readyState').catch(() => 'loading');
      if (ready === 'complete') break;
      await sleep(150);
    }
    await sleep(300);
    return client;
  }

  try {
    // =========================================================================
    // PART 1: Popup Notification Sound UI Lifecycle
    // =========================================================================
    const popupUrl = `chrome-extension://${extensionId}/src/popup.html`;
    const popup = await openTarget(popupUrl, { width: 356, height: 740, dpr: 2 });

    await popup.send('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-color-scheme', value: 'light' }]
    });
    await sleep(160);

    // 1.1 Default state (OFF, sub-settings hidden, zero overflow)
    const initPopup = await popup.evalJs(`(() => {
      const sec = document.getElementById('noticeSoundSection');
      const toggle = document.getElementById('noticeSoundEnabledToggle');
      const sub = document.getElementById('noticeSoundSubSettings');
      const label = document.getElementById('noticeSoundFileLabel')?.textContent?.trim();
      const resetBtn = document.getElementById('noticeSoundResetBtn');
      const threshold = document.getElementById('noticeSoundThresholdInput')?.value;
      const volume = document.getElementById('noticeSoundVolumeInput')?.value;
      return {
        hasSection: Boolean(sec),
        checked: Boolean(toggle?.checked),
        subHidden: Boolean(sub?.hidden),
        label,
        resetDisabled: Boolean(resetBtn?.disabled),
        threshold,
        volume,
        overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
      };
    })()`);
    assert(initPopup.hasSection, 'Popup renders #noticeSoundSection card');
    assert(!initPopup.checked && initPopup.subHidden, 'Notification sound defaults to OFF with sub-settings hidden');
    assert(initPopup.label === '內建預設提示音' && initPopup.resetDisabled, 'Default sound label and disabled Reset button');
    assert(initPopup.threshold === '1' && initPopup.volume === '70', `Default threshold=1 & volume=70 (got ${initPopup.threshold}/${initPopup.volume})`);
    assert(initPopup.overflowX <= 0, `Popup default state has zero horizontal overflow (overflowX=${initPopup.overflowX})`);

    await popup.screenshotAbs(path.join(screenshotDir, 'sound-popup-default-light.png'));

    // 1.2 Toggle ON -> sub-settings expand cleanly (Light & Dark screenshots)
    await popup.realClick('label[for="noticeSoundEnabledToggle"]');
    await sleep(200);
    const afterEnable = await popup.evalJs(`(() => ({
      checked: Boolean(document.getElementById('noticeSoundEnabledToggle')?.checked),
      subHidden: Boolean(document.getElementById('noticeSoundSubSettings')?.hidden),
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      popupH: Math.round(document.querySelector('.bb-popup').getBoundingClientRect().height)
    }))()`);
    assert(afterEnable.checked && !afterEnable.subHidden, 'Enabling notification sound expands sub-settings');
    assert(afterEnable.overflowX <= 0, `Expanded sound settings have zero horizontal overflow (h=${afterEnable.popupH}px)`);

    // Resize height to fit expanded popup cleanly for screenshot
    await popup.send('Emulation.setDeviceMetricsOverride', {
      width: 356,
      height: Math.max(760, afterEnable.popupH + 20),
      deviceScaleFactor: 2,
      mobile: false
    });
    await sleep(120);
    await popup.screenshotAbs(path.join(screenshotDir, 'sound-popup-enabled-light.png'));
    await popup.send('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-color-scheme', value: 'dark' }]
    });
    await sleep(160);
    await popup.screenshotAbs(path.join(screenshotDir, 'sound-popup-enabled-dark.png'));
    await popup.send('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-color-scheme', value: 'light' }]
    });
    await sleep(120);

    // 1.3 Test Play button with built-in default Web Audio chime
    await popup.realClick('#noticeSoundTestBtn');
    await sleep(120);
    const playingState = await popup.evalJs(`document.getElementById('noticeSoundTestBtn')?.textContent?.trim()`);
    assert(playingState === '停止' || playingState === '試聽', `Test Play button responded cleanly (${playingState})`);
    await sleep(600);
    const afterPlayState = await popup.evalJs(`document.getElementById('noticeSoundTestBtn')?.textContent?.trim()`);
    assert(afterPlayState === '試聽', `Test Play button returned to idle "試聽" (got "${afterPlayState}")`);

    // 1.4 File validation: reject non-audio file (.txt)
    await popup.setFileInput('#noticeSoundFileInput', [invalidTxtPath]);
    await sleep(220);
    const badTypeState = await popup.evalJs(`(() => ({
      status: document.getElementById('noticeSoundStatus')?.textContent?.trim(),
      isError: document.getElementById('noticeSoundStatus')?.classList.contains('is-error'),
      label: document.getElementById('noticeSoundFileLabel')?.textContent?.trim()
    }))()`);
    assert(badTypeState.isError && badTypeState.status.includes('不支援'), `Non-audio file rejected with clear error (${badTypeState.status})`);
    assert(badTypeState.label === '內建預設提示音', 'Invalid file did not overwrite default sound');

    // 1.5 File validation: reject oversized >2MB audio file
    await popup.setFileInput('#noticeSoundFileInput', [oversizedWavPath]);
    await sleep(220);
    const bigFileState = await popup.evalJs(`(() => ({
      status: document.getElementById('noticeSoundStatus')?.textContent?.trim(),
      isError: document.getElementById('noticeSoundStatus')?.classList.contains('is-error'),
      label: document.getElementById('noticeSoundFileLabel')?.textContent?.trim()
    }))()`);
    assert(bigFileState.isError && bigFileState.status.includes('檔案過大'), `Oversized file rejected with 2MB limit message (${bigFileState.status})`);
    assert(bigFileState.label === '內建預設提示音', 'Oversized file did not overwrite default sound');

    // 1.6 Upload real valid WAV file -> persisted in chrome.storage.local (NOT sync)
    await popup.setFileInput('#noticeSoundFileInput', [validWavPath]);
    await sleep(450);
    const uploadedState = await popup.evalJs(`(async () => {
      const localRes = await new Promise((r) => chrome.storage.local.get('bb_notice_sound_custom_v1', r));
      const syncRes = await new Promise((r) => chrome.storage.sync.get('bb_notice_sound_settings', r));
      return {
        label: document.getElementById('noticeSoundFileLabel')?.textContent?.trim(),
        resetDisabled: Boolean(document.getElementById('noticeSoundResetBtn')?.disabled),
        status: document.getElementById('noticeSoundStatus')?.textContent?.trim(),
        isError: document.getElementById('noticeSoundStatus')?.classList.contains('is-error'),
        localName: localRes?.bb_notice_sound_custom_v1?.name || '',
        hasDataUrl: String(localRes?.bb_notice_sound_custom_v1?.dataUrl || '').startsWith('data:audio/'),
        syncHasDataUrl: JSON.stringify(syncRes || {}).includes('data:audio/')
      };
    })()`);
    assert(!uploadedState.isError && uploadedState.hasDataUrl, `Valid WAV uploaded & stored in chrome.storage.local (${JSON.stringify(uploadedState)})`);
    assert(!uploadedState.syncHasDataUrl, 'Custom audio Data URL is NOT stored in chrome.storage.sync');
    assert(uploadedState.label.includes('baha-custom-chime.wav') && !uploadedState.resetDisabled, `UI displays custom filename & enables Reset (${uploadedState.label})`);

    await popup.screenshotAbs(path.join(screenshotDir, 'sound-popup-custom-file.png'));

    // 1.7 Test Play custom WAV audio
    await popup.realClick('#noticeSoundTestBtn');
    await sleep(400);
    const customTestDone = await popup.evalJs(`document.getElementById('noticeSoundTestBtn')?.textContent?.trim()`);
    assert(customTestDone === '試聽', `Custom WAV test playback completed cleanly (btn="${customTestDone}")`);

    // 1.8 Reset to Default -> removes local custom sound & restores label
    await popup.realClick('#noticeSoundResetBtn');
    await sleep(220);
    const resetState = await popup.evalJs(`(async () => {
      const localRes = await new Promise((r) => chrome.storage.local.get('bb_notice_sound_custom_v1', r));
      return {
        label: document.getElementById('noticeSoundFileLabel')?.textContent?.trim(),
        resetDisabled: Boolean(document.getElementById('noticeSoundResetBtn')?.disabled),
        stored: localRes?.bb_notice_sound_custom_v1 ?? null
      };
    })()`);
    assert(resetState.label === '內建預設提示音' && resetState.resetDisabled && resetState.stored === null, `Reset restored built-in default cleanly (${JSON.stringify(resetState)})`);

    // 1.9 Threshold clamping (0 -> 1, 150 -> 99, then set 3) & volume persistence (80%)
    const thresholdClamp = await popup.evalJs(`(async () => {
      const inp = document.getElementById('noticeSoundThresholdInput');
      const setVal = async (v) => {
        inp.value = String(v);
        inp.dispatchEvent(new Event('change', { bubbles: true }));
        await new Promise((r) => setTimeout(r, 120));
        return inp.value;
      };
      const low = await setVal(0);
      const high = await setVal(150);
      const target = await setVal(3);

      const vol = document.getElementById('noticeSoundVolumeInput');
      vol.value = '80';
      vol.dispatchEvent(new Event('input', { bubbles: true }));
      vol.dispatchEvent(new Event('change', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 150));

      const saved = await new Promise((r) => chrome.storage.sync.get('bb_notice_sound_settings', (res) => r(res.bb_notice_sound_settings)));
      return { low, high, target, volText: document.getElementById('noticeSoundVolumeVal')?.textContent?.trim(), saved };
    })()`);
    assert(thresholdClamp.low === '1' && thresholdClamp.high === '99' && thresholdClamp.target === '3', `Threshold clamped 0->1, 150->99, set to 3 (${JSON.stringify(thresholdClamp)})`);
    assert(thresholdClamp.volText === '80%' && thresholdClamp.saved?.threshold === 3 && thresholdClamp.saved?.volume === 80 && thresholdClamp.saved?.enabled === true, `Settings persisted to chrome.storage.sync (${JSON.stringify(thresholdClamp.saved)})`);

    // 1.10 Master toggle OFF dims #noticeSoundSection, then restore ON
    await popup.realClick('label[for="masterToggle"]');
    await sleep(180);
    const dimmed = await popup.evalJs(`document.getElementById('noticeSoundSection')?.classList.contains('is-disabled')`);
    assert(dimmed, 'Master toggle OFF applies .is-disabled to #noticeSoundSection');
    await popup.realClick('label[for="masterToggle"]');
    await sleep(180);

    // =========================================================================
    // PART 2: Live Bahamut Runtime Threshold Engine + Cross-Tab Deduplication
    // =========================================================================
    // Open a SECOND real Bahamut tab so we test real multi-tab deduplication!
    const tab2 = await openTarget(url, { width: 1280, height: 800, dpr: 1 });
    await sleep(400);

    // Ensure both real Bahamut tabs have the native .main-nav .tool__icon.icon-notice ~ .notification-badge
    const ensureBadgeExpr = `(() => {
      const badge = document.querySelector('.main-nav .tool__icon.icon-notice ~ .notification-badge');
      return Boolean(badge);
    })()`;
    const tab1HasBadge = await evalJs(ensureBadgeExpr);
    const tab2HasBadge = await tab2.evalJs(ensureBadgeExpr);
    assert(tab1HasBadge && tab2HasBadge, `Both real Bahamut tabs have native .notification-badge (tab1=${tab1HasBadge}, tab2=${tab2HasBadge})`);

    // Reset runtime baseline cleanly to 0 for deterministic threshold verification
    await popup.evalJs(`new Promise((r) => chrome.storage.local.set({
      bb_notice_sound_runtime_v1: {
        owner: '__anon__',
        initialized: true,
        baseline: 0,
        lastObservedCount: 0,
        lastPlayedAt: 0,
        lastPlayedTargetCount: 0,
        lastPlayedNonce: '',
        lastPlayedTabId: '',
        playSeq: 0,
        updatedAt: Date.now()
      }
    }, r))`);
    await sleep(200);

    const setBadgeOnPage = (count, visible) => `(() => {
      const badge = document.querySelector('.main-nav .tool__icon.icon-notice ~ .notification-badge');
      if (!badge) return false;
      badge.textContent = ${JSON.stringify(String(count))};
      badge.setAttribute('value', ${JSON.stringify(String(count))});
      badge.style.display = ${JSON.stringify(visible ? 'inline-block' : 'none')};
      return true;
    })()`;

    const readRuntime = () => popup.evalJs(`new Promise((r) => chrome.storage.local.get('bb_notice_sound_runtime_v1', (res) => r(res.bb_notice_sound_runtime_v1)))`);

    // 2.1 Count 0 -> 1 (threshold=3): silent, baseline stays 0, lastObservedCount becomes 1
    await evalJs(setBadgeOnPage(1, true));
    await sleep(320);
    let rt = await readRuntime();
    assert(rt?.playSeq === 0 && rt?.baseline === 0 && rt?.lastObservedCount === 1, `Count 1 (<3) stayed silent (rt=${JSON.stringify(rt)})`);

    // 2.2 Count 1 -> 2 (threshold=3): still silent, baseline stays 0, lastObservedCount becomes 2
    await evalJs(setBadgeOnPage(2, true));
    await sleep(320);
    rt = await readRuntime();
    assert(rt?.playSeq === 0 && rt?.baseline === 0 && rt?.lastObservedCount === 2, `Count 2 (<3) stayed silent (rt=${JSON.stringify(rt)})`);

    // 2.3 SIMULTANEOUS arrival 2 -> 3 across BOTH real Bahamut tabs!
    // Must trigger playSeq === 1 (NOT 2!) proving threshold + cross-tab deduplication!
    await Promise.all([
      evalJs(setBadgeOnPage(3, true)),
      tab2.evalJs(setBadgeOnPage(3, true))
    ]);
    // Sample mid-transition & after settle (50ms, 150ms, 400ms, 1000ms)
    const seqSamples = [];
    for (const dt of [50, 100, 250, 600]) {
      await sleep(dt);
      const snap = await readRuntime();
      seqSamples.push(snap?.playSeq ?? -1);
    }
    rt = await readRuntime();
    assert(
      rt?.playSeq === 1 && rt?.baseline === 3 && rt?.lastObservedCount === 3 && rt?.lastPlayedTargetCount === 3 && Boolean(rt?.lastPlayedTabId),
      `Simultaneous 2->3 across 2 real Bahamut tabs played ONCE (playSeq=${rt?.playSeq}, samples=${JSON.stringify(seqSamples)}, rt=${JSON.stringify(rt)})`
    );

    // 2.4 Repeated poll with same count 3: MUST NOT replay (no polling spam)
    await Promise.all([
      evalJs(setBadgeOnPage(3, true)),
      tab2.evalJs(setBadgeOnPage(3, true))
    ]);
    await sleep(450);
    rt = await readRuntime();
    assert(rt?.playSeq === 1, `Repeated count=3 did not spam playback (playSeq=${rt?.playSeq})`);

    // 2.5 Clear notifications (3 -> 0 / display:none) resets baseline to 0
    await Promise.all([
      evalJs(setBadgeOnPage(0, false)),
      tab2.evalJs(setBadgeOnPage(0, false))
    ]);
    await sleep(350);
    rt = await readRuntime();
    assert(rt?.baseline === 0 && rt?.lastObservedCount === 0 && rt?.playSeq === 1, `Clearing badge reset baseline to 0 cleanly (rt=${JSON.stringify(rt)})`);

    // 2.6 Next wave 0 -> 4 (burst >= threshold 3) triggers playSeq === 2 (once across 2 tabs)
    await Promise.all([
      evalJs(setBadgeOnPage(4, true)),
      tab2.evalJs(setBadgeOnPage(4, true))
    ]);
    await sleep(600);
    rt = await readRuntime();
    assert(rt?.playSeq === 2 && rt?.baseline === 4 && rt?.lastObservedCount === 4, `Post-clear wave 0->4 played once across 2 tabs (rt=${JSON.stringify(rt)})`);

    // Cleanly reset settings back to default before ending
    await popup.realClick('label[for="noticeSoundEnabledToggle"]');
    await sleep(150);

    assert(targetErrors.length === 0, `Zero console/runtime errors across popup and both Bahamut tabs (${JSON.stringify(targetErrors)})`);

    return { ok: true, assertionsCount: assertions.length, seqSamples };
  } finally {
    for (const targetId of createdTargets) {
      await cdp.send('Target.closeTarget', { targetId }).catch(() => {});
    }
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (_) {}
  }
}
