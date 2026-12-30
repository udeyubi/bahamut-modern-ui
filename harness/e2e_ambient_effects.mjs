/**
 * E2E Verification Script for Ambient Overlay Effects (Snow, Maple, Rain)
 *
 * Run via:
 *   node harness/gate.mjs --url "https://forum.gamer.com.tw/C.php?bsn=60030&snA=518915" --strict --e2e-script harness/e2e_ambient_effects.mjs
 */
export default async function run({ cdp, evalJs, realClick, screenshot, sleep, extensionId }) {
  const checks = [];
  const assert = (cond, msg, detail = null) => {
    if (!cond) {
      throw new Error(`ASSERT FAIL: ${msg}${detail ? ' | ' + JSON.stringify(detail) : ''}`);
    }
    checks.push({ pass: true, msg, detail });
  };

  const cUrl = await evalJs('location.href');
  await sleep(600);

  // 1. Default disabled state on C.php: canvas must NOT exist
  const initialC = await evalJs(`(() => ({
    hasCanvas: Boolean(document.getElementById('bb-ambient-canvas'))
  }))()`);
  assert(initialC.hasCanvas === false, 'Ambient canvas is not mounted when disabled by default', initialC);

  // 2. Open extension popup -> Personalize tab
  const popupUrl = `chrome-extension://${extensionId}/src/popup.html`;
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: 356,
    height: 700,
    deviceScaleFactor: 2,
    mobile: false
  });
  await cdp.send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-color-scheme', value: 'dark' }]
  });
  await cdp.send('Page.navigate', { url: popupUrl });
  await sleep(600);

  await realClick('#tabBtnPersonalize');
  await sleep(250);

  const initPopup = await evalJs(`(() => {
    const sec = document.getElementById('ambientEffectSection');
    const toggle = document.getElementById('ambientEnabledToggle');
    const sub = document.getElementById('ambientSubSettings');
    const badge = document.getElementById('ambientCurrentLabel')?.textContent?.trim();
    return {
      exists: Boolean(sec),
      checked: toggle?.checked,
      subHidden: sub?.hidden,
      badge,
      overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth
    };
  })()`);
  assert(initPopup.exists && initPopup.checked === false && initPopup.subHidden === true, 'Ambient section initializes disabled and collapsed', initPopup);
  assert(initPopup.badge === '未啟用', 'Badge starts as 未啟用', initPopup);
  assert(!initPopup.overflowX, 'Popup Personalize tab has zero horizontal overflow', initPopup);

  // Enable via real click
  await realClick('label[for="ambientEnabledToggle"]');
  await sleep(250);

  // Scroll ambient card into view for clean visual audit
  await evalJs(`document.getElementById('ambientEffectSection')?.scrollIntoView({ block: 'center' })`);
  await sleep(150);

  const afterEnable = await evalJs(`(async () => {
    const stored = await new Promise((resolve) => chrome.storage.sync.get({ bb_ambient_effect_settings: null }, resolve));
    return {
      checked: document.getElementById('ambientEnabledToggle')?.checked,
      subHidden: document.getElementById('ambientSubSettings')?.hidden,
      badge: document.getElementById('ambientCurrentLabel')?.textContent?.trim(),
      stored: stored.bb_ambient_effect_settings,
      overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth
    };
  })()`);
  assert(afterEnable.checked === true && afterEnable.subHidden === false, 'Enabling expands ambient sub-settings', afterEnable);
  assert(afterEnable.stored?.enabled === true && afterEnable.stored?.effect === 'snow', 'Storage persists snow enabled', afterEnable);
  assert(!afterEnable.overflowX, 'Expanded ambient card has zero horizontal overflow', afterEnable);

  await screenshot('harness/.artifacts/verify_ambient_popup_dark.png');

  // Click Maple chip and verify
  await realClick('[data-ambient-effect="maple"]');
  await sleep(200);
  const afterMaple = await evalJs(`(async () => {
    const stored = await new Promise((resolve) => chrome.storage.sync.get({ bb_ambient_effect_settings: null }, resolve));
    const activeChip = document.querySelector('.bb-ambient-chip.is-active')?.dataset?.ambientEffect;
    return {
      activeChip,
      badge: document.getElementById('ambientCurrentLabel')?.textContent?.trim(),
      stored: stored.bb_ambient_effect_settings
    };
  })()`);
  assert(afterMaple.activeChip === 'maple' && afterMaple.stored?.effect === 'maple', 'Maple chip selects and persists maple', afterMaple);

  // Reload popup to verify persistence
  await cdp.send('Page.reload', {});
  await sleep(550);
  const afterReload = await evalJs(`(() => ({
    checked: document.getElementById('ambientEnabledToggle')?.checked,
    activeChip: document.querySelector('.bb-ambient-chip.is-active')?.dataset?.ambientEffect
  }))()`);
  assert(afterReload.checked === true && afterReload.activeChip === 'maple', 'Ambient settings persist across popup reload', afterReload);

  // Helper to update ambient settings via popup's storage before navigating, or inside C.php via storage
  // Navigate back to C.php at desktop viewport 1440x900
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: 1440,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false
  });
  await cdp.send('Page.navigate', { url: cUrl });
  await sleep(1600);

  // Helper to sample canvas non-transparent pixel count & motion delta
  const inspectCanvas = async () => evalJs(`(async () => {
    const c = document.getElementById('bb-ambient-canvas');
    if (!c) return { mounted: false };
    const st = getComputedStyle(c);
    const ctx = c.getContext('2d');
    const sample = () => {
      const data = ctx.getImageData(0, 0, c.width, c.height).data;
      let nonZero = 0;
      let hash = 0;
      for (let i = 3; i < data.length; i += 64) {
        if (data[i] > 8) {
          nonZero++;
          hash = (hash + data[i] * ((i >> 2) % 97)) % 1000000007;
        }
      }
      return { nonZero, hash };
    };
    const s1 = sample();
    await new Promise((r) => setTimeout(r, 260));
    const s2 = sample();
    return {
      mounted: true,
      width: c.width,
      height: c.height,
      zIndex: st.zIndex,
      pointerEvents: st.pointerEvents,
      position: st.position,
      effect: c.dataset.effect,
      layer: c.dataset.layer,
      nonZero1: s1.nonZero,
      nonZero2: s2.nonZero,
      animated: s1.hash !== s2.hash
    };
  })()`);

  // 3. Verify Maple on C.php (light theme default)
  const mapleLight = await inspectCanvas();
  assert(
    mapleLight.mounted && mapleLight.effect === 'maple' && mapleLight.zIndex === '85' && mapleLight.pointerEvents === 'none',
    'Maple mounts on C.php with z-index 85 and pointer-events none',
    mapleLight
  );
  assert(mapleLight.nonZero1 > 20 && mapleLight.animated, 'Maple renders visible animated pixels on light C.php', mapleLight);
  await screenshot('harness/.artifacts/verify_ambient_maple_light.png');

  // Switch C.php to dark theme (matching Bahamut's html[data-theme="dark"]) and capture Maple dark
  await evalJs(`document.documentElement.setAttribute('data-theme', 'dark')`);
  await sleep(450);
  await screenshot('harness/.artifacts/verify_ambient_maple_dark.png');

  // Now switch effects via popup page in a second check? Better: navigate back to popup to flip effects & layer, then inspect C.php!
  // Actually let's toggle Snow and Rain via popup to test full real-user sync flow!
  const setViaPopup = async (patch) => {
    await cdp.send('Page.navigate', { url: popupUrl });
    await sleep(450);
    await evalJs(`new Promise((resolve) => {
      chrome.storage.sync.get({ bb_ambient_effect_settings: {} }, (res) => {
        const next = { ...res.bb_ambient_effect_settings, ...${JSON.stringify(patch)} };
        chrome.storage.sync.set({ bb_ambient_effect_settings: next }, resolve);
      });
    })`);
    await sleep(120);
    await cdp.send('Page.navigate', { url: cUrl });
    await sleep(1300);
  };

  // 4. Verify Snow (dark + light)
  await setViaPopup({ enabled: true, effect: 'snow', layer: 'front', density: 70, speed: 100, opacity: 85 });
  const snowLight = await inspectCanvas();
  assert(snowLight.mounted && snowLight.effect === 'snow' && snowLight.nonZero1 > 15 && snowLight.animated, 'Snow renders visible animated pixels on light C.php', snowLight);
  await screenshot('harness/.artifacts/verify_ambient_snow_light.png');

  await evalJs(`document.documentElement.setAttribute('data-theme', 'dark')`);
  await sleep(450);
  const snowDark = await inspectCanvas();
  assert(snowDark.nonZero1 > 15 && snowDark.animated, 'Snow renders visible animated pixels on dark C.php', snowDark);
  await screenshot('harness/.artifacts/verify_ambient_snow_dark.png');

  // 5. Verify Rain (dark + back layer)
  await setViaPopup({ enabled: true, effect: 'rain', layer: 'front', density: 70, speed: 100, opacity: 85 });
  await evalJs(`document.documentElement.setAttribute('data-theme', 'dark')`);
  await sleep(450);
  const rainDark = await inspectCanvas();
  assert(rainDark.mounted && rainDark.effect === 'rain' && rainDark.nonZero1 > 10 && rainDark.animated, 'Rain renders visible animated streaks on dark C.php', rainDark);
  await screenshot('harness/.artifacts/verify_ambient_rain_dark.png');

  // 5b. Verify Cross-Page Continuity (C.php -> B.php preserves exact seed & advances simTime without reset)
  const beforeNav = await evalJs(`(() => {
    const c = document.getElementById('bb-ambient-canvas');
    const sess = JSON.parse(sessionStorage.getItem('bb_ambient_playback_state_v1') || 'null');
    const cache = JSON.parse(localStorage.getItem('bb_ambient_settings_cache_v1') || 'null');
    return {
      seed: c?.dataset?.seed || '',
      sessSeed: sess?.seed ? String(sess.seed) : '',
      sessSimTime: Number(sess?.simTime || 0),
      cacheEnabled: Boolean(cache?.enabled),
      cacheEffect: cache?.effect || ''
    };
  })()`);
  assert(Boolean(beforeNav.seed) && beforeNav.cacheEnabled && beforeNav.cacheEffect === 'rain', 'Playback seed and localStorage settings cache exist before navigation', beforeNav);

  // Navigate directly to B.php in same tab to test real pagehide -> document_start handoff
  await cdp.send('Page.navigate', { url: 'https://forum.gamer.com.tw/B.php?bsn=60030' });
  await sleep(1400);

  const afterNavB = await evalJs(`(() => {
    const c = document.getElementById('bb-ambient-canvas');
    const sess = JSON.parse(sessionStorage.getItem('bb_ambient_playback_state_v1') || 'null');
    return {
      mounted: Boolean(c),
      effect: c?.dataset?.effect || '',
      seed: c?.dataset?.seed || '',
      sessSeed: sess?.seed ? String(sess.seed) : '',
      sessSimTime: Number(sess?.simTime || 0)
    };
  })()`);
  assert(
    afterNavB.mounted && afterNavB.effect === 'rain' && afterNavB.seed === beforeNav.seed,
    'Navigating C.php -> B.php preserves exact ambient particle seed',
    { beforeNav, afterNavB }
  );
  assert(
    afterNavB.sessSimTime > beforeNav.sessSimTime,
    'Navigating C.php -> B.php advances continuous simTime instead of resetting to 0',
    { beforeSimTime: beforeNav.sessSimTime, afterSimTime: afterNavB.sessSimTime }
  );

  // 6. Verify Back Layer (z-index: -1)
  await setViaPopup({ enabled: true, effect: 'rain', layer: 'back', density: 60, speed: 100, opacity: 75 });
  const rainBack = await inspectCanvas();
  assert(rainBack.mounted && rainBack.zIndex === '-1' && rainBack.layer === 'back', 'Back layer applies z-index -1 behind content cards', rainBack);

  // 7. Verify Disable cleanly unmounts canvas and updates localStorage cache (sampled at 150ms & 500ms)
  await setViaPopup({ enabled: false });
  await sleep(150);
  const off1 = await evalJs(`(() => ({
    hasCanvas: Boolean(document.getElementById('bb-ambient-canvas')),
    cacheEnabled: JSON.parse(localStorage.getItem('bb_ambient_settings_cache_v1') || '{}').enabled
  }))()`);
  await sleep(350);
  const off2 = await evalJs(`Boolean(document.getElementById('bb-ambient-canvas'))`);
  assert(off1.hasCanvas === false && off1.cacheEnabled === false && off2 === false, 'Disabling unmounts ambient canvas and clears cached enabled flag', { off1, off2 });

  return { checksCount: checks.length, checks };
}
