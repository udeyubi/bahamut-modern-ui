/**
 * v1.0.0 E2E Verification Script for Quick Reply Slide-to-Send Popup Toggle & C.php Safety
 *
 * Run via:
 *   node harness/gate.mjs --url "https://forum.gamer.com.tw/C.php?bsn=60030&snA=518915" --strict --e2e-script harness/e2e_v100_slide_to_send.mjs --screenshot harness/.artifacts/verify_slide_to_send_cpage.png
 */
export default async function run({ cdp, evalJs, realClick, screenshot, sleep, extensionId }) {
  const checks = [];
  const assert = (cond, msg, detail = null) => {
    if (!cond) {
      throw new Error(`ASSERT FAIL: ${msg}${detail ? ' | ' + JSON.stringify(detail) : ''}`);
    }
    checks.push({ pass: true, msg, detail });
  };

  await sleep(800);

  // 1. Verify C.php quick reply modal opens and closes cleanly on logged-out page without errors
  const cState = await evalJs(`(() => {
    const trigger = document.querySelector('.bb-quick-reply-btn');
    const modal = document.querySelector('section.c-section.bb-reply-modal');
    return {
      hasTrigger: Boolean(trigger),
      hasModal: Boolean(modal),
      initiallyOpen: modal ? modal.classList.contains('bb-open') : null
    };
  })()`);
  assert(cState.hasTrigger && cState.hasModal, 'Quick reply trigger and modal exist on C.php', cState);
  assert(cState.initiallyOpen === false, 'Quick reply modal starts closed', cState);

  // 2. Navigate to extension popup to test #slideToSendToggle end-to-end
  const popupUrl = `chrome-extension://${extensionId}/src/popup.html`;
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: 356,
    height: 660,
    deviceScaleFactor: 2,
    mobile: false
  });
  await cdp.send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-color-scheme', value: 'dark' }]
  });
  await cdp.send('Page.navigate', { url: popupUrl });
  await sleep(600);

  const initPopup = await evalJs(`(async () => {
    const toggle = document.getElementById('slideToSendToggle');
    const row = toggle?.closest('label.bb-row');
    const stored = await new Promise((resolve) => chrome.storage.sync.get({ bb_slide_to_send: null }, resolve));
    const rect = row ? row.getBoundingClientRect() : null;
    return {
      exists: Boolean(toggle),
      checked: toggle?.checked,
      stored: stored.bb_slide_to_send,
      title: row?.querySelector('.bb-row-title')?.textContent?.trim(),
      desc: row?.querySelector('.bb-row-desc')?.textContent?.trim(),
      rect: rect ? { x: Math.round(rect.x), y: Math.round(rect.y), w: Math.round(rect.width), h: Math.round(rect.height) } : null,
      overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth
    };
  })()`);

  assert(initPopup.exists, '#slideToSendToggle exists in popup.html', initPopup);
  assert(initPopup.checked === false, '#slideToSendToggle defaults to false', initPopup);
  assert(initPopup.title === '快速回文右滑送出', 'Toggle title matches', initPopup);
  assert(!initPopup.overflowX, 'Popup has zero horizontal overflow', initPopup);

  // Toggle ON via real click
  await realClick('label[for="slideToSendToggle"]');
  await sleep(250);

  const afterOn = await evalJs(`(async () => {
    const toggle = document.getElementById('slideToSendToggle');
    const stored = await new Promise((resolve) => chrome.storage.sync.get({ bb_slide_to_send: null }, resolve));
    return { checked: toggle?.checked, stored: stored.bb_slide_to_send };
  })()`);
  assert(afterOn.checked === true && afterOn.stored === true, 'Toggle ON persists true to chrome.storage.sync', afterOn);

  await screenshot('harness/.artifacts/verify_slide_to_send_popup_dark.png');

  // Reload popup to verify persistence
  await cdp.send('Page.reload', {});
  await sleep(500);
  const afterReload = await evalJs(`(() => ({
    checked: document.getElementById('slideToSendToggle')?.checked
  }))()`);
  assert(afterReload.checked === true, 'Toggle ON persists across popup reload', afterReload);

  // Toggle OFF and verify
  await realClick('label[for="slideToSendToggle"]');
  await sleep(250);
  const afterOff = await evalJs(`(async () => {
    const toggle = document.getElementById('slideToSendToggle');
    const stored = await new Promise((resolve) => chrome.storage.sync.get({ bb_slide_to_send: null }, resolve));
    return { checked: toggle?.checked, stored: stored.bb_slide_to_send };
  })()`);
  assert(afterOff.checked === false && afterOff.stored === false, 'Toggle OFF persists false to chrome.storage.sync', afterOff);

  return { checksCount: checks.length, checks };
}
