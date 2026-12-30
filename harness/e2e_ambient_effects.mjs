/**
 * E2E Verification Script for Ambient Overlay Effects (All 8 Presets, Worker OffscreenCanvas,
 * Live Popup Mini-Preview, Cross-Page Continuity, Back Layer, Clean Unmount)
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
  await sleep(500);

  // 1. Default disabled state on C.php: canvas must NOT exist
  const initialC = await evalJs(`(() => ({
    hasCanvas: Boolean(document.getElementById('bb-ambient-canvas'))
  }))()`);
  assert(initialC.hasCanvas === false, 'Ambient canvas is not mounted when disabled by default', initialC);

  // 2. Open extension popup -> Personalize tab (dark theme)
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
  await sleep(550);

  await realClick('#tabBtnPersonalize');
  await sleep(250);

  const initPopup = await evalJs(`(() => {
    const pills = Array.from(document.querySelectorAll('.bb-ambient-pill')).map((p) => p.dataset.ambientEffect);
    return {
      exists: Boolean(document.getElementById('ambientEffectSection')),
      checked: document.getElementById('ambientEnabledToggle')?.checked,
      subHidden: document.getElementById('ambientSubSettings')?.hidden,
      badge: document.getElementById('ambientCurrentLabel')?.textContent?.trim(),
      pills,
      overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth
    };
  })()`);
  assert(initPopup.exists && initPopup.checked === false && initPopup.subHidden === true, 'Ambient section initializes disabled and collapsed', initPopup);
  assert(initPopup.pills.length === 8, 'All 8 ambient effect pills are rendered', initPopup);
  assert(!initPopup.overflowX, 'Popup Personalize tab has zero horizontal overflow', initPopup);

  // Enable via real click
  await realClick('label[for="ambientEnabledToggle"]');
  await sleep(300);

  await evalJs(`document.getElementById('ambientEffectSection')?.scrollIntoView({ block: 'center' })`);
  await sleep(250);

  // Verify live mini-preview canvas actually drew pixels and zero emojis in badge/pills
  const afterEnable = await evalJs(`(async () => {
    const stored = await new Promise((resolve) => chrome.storage.sync.get({ bb_ambient_effect_settings: null }, resolve));
    const badge = document.getElementById('ambientCurrentLabel')?.textContent?.trim() || '';
    const tag = document.getElementById('ambientPreviewTag')?.textContent?.trim() || '';
    const c = document.getElementById('ambientPreviewCanvas');
    const ctx = c?.getContext('2d');
    let nonZero = 0;
    if (ctx && c.width > 0 && c.height > 0) {
      const data = ctx.getImageData(0, 0, c.width, c.height).data;
      for (let i = 3; i < data.length; i += 32) {
        if (data[i] > 10) nonZero++;
      }
    }
    return {
      checked: document.getElementById('ambientEnabledToggle')?.checked,
      subHidden: document.getElementById('ambientSubSettings')?.hidden,
      badge,
      tag,
      previewNonZero: nonZero,
      stored: stored.bb_ambient_effect_settings,
      overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth
    };
  })()`);
  assert(afterEnable.checked === true && afterEnable.subHidden === false, 'Enabling expands ambient sub-settings', afterEnable);
  assert(afterEnable.badge === '飄雪', 'Badge uses clean text with no emoji', afterEnable);
  assert(afterEnable.previewNonZero > 10, 'Live mini-preview canvas renders visible particles', afterEnable);
  assert(!afterEnable.overflowX, 'Expanded ambient card has zero horizontal overflow', afterEnable);

  await screenshot('harness/.artifacts/verify_ambient_popup_v2_dark.png');

  // Switch to Sakura pill via real click & capture light popup theme too
  await realClick('[data-ambient-effect="sakura"]');
  await sleep(250);
  const afterSakura = await evalJs(`(async () => {
    const stored = await new Promise((resolve) => chrome.storage.sync.get({ bb_ambient_effect_settings: null }, resolve));
    return {
      activePill: document.querySelector('.bb-ambient-pill.is-active')?.dataset?.ambientEffect,
      badge: document.getElementById('ambientCurrentLabel')?.textContent?.trim(),
      stored: stored.bb_ambient_effect_settings
    };
  })()`);
  assert(afterSakura.activePill === 'sakura' && afterSakura.badge === '櫻花' && afterSakura.stored?.effect === 'sakura', 'Sakura pill selects and persists cleanly', afterSakura);

  await cdp.send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-color-scheme', value: 'light' }]
  });
  await sleep(250);
  await screenshot('harness/.artifacts/verify_ambient_popup_v2_light.png');

  // Reload popup to verify persistence & zero TDZ error when landing directly on Personalize tab
  await cdp.send('Page.reload', {});
  await sleep(550);
  const afterReload = await evalJs(`(() => ({
    checked: document.getElementById('ambientEnabledToggle')?.checked,
    activePill: document.querySelector('.bb-ambient-pill.is-active')?.dataset?.ambientEffect
  }))()`);
  assert(afterReload.checked === true && afterReload.activePill === 'sakura', 'Ambient settings persist across popup reload directly on Personalize tab', afterReload);

  // Desktop viewport for C.php / B.php live rendering verification
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: 1440,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false
  });

  const setViaPopup = async (patch) => {
    await cdp.send('Page.navigate', { url: popupUrl });
    await sleep(400);
    await evalJs(`new Promise((resolve) => {
      chrome.storage.sync.get({ bb_ambient_effect_settings: {} }, (res) => {
        const next = { ...res.bb_ambient_effect_settings, ...${JSON.stringify(patch)} };
        chrome.storage.sync.set({ bb_ambient_effect_settings: next }, resolve);
      });
    })`);
    await sleep(100);
    await cdp.send('Page.navigate', { url: cUrl });
    await sleep(1100);
  };

  const inspectCanvasMeta = async () => evalJs(`(() => {
    const c = document.getElementById('bb-ambient-canvas');
    if (!c) return { mounted: false };
    const st = getComputedStyle(c);
    return {
      mounted: true,
      width: c.width,
      height: c.height,
      zIndex: st.zIndex,
      pointerEvents: st.pointerEvents,
      effect: c.dataset.effect,
      layer: c.dataset.layer,
      renderer: c.dataset.renderer,
      rendered: c.dataset.rendered,
      seed: c.dataset.seed
    };
  })()`);

  // 3. Verify Sakura on C.php dark + OffscreenCanvas Worker active
  await setViaPopup({ enabled: true, effect: 'sakura', layer: 'front', density: 70, speed: 100, opacity: 85 });
  await evalJs(`document.documentElement.setAttribute('data-theme', 'dark')`);
  await sleep(450);
  const sakuraMeta = await inspectCanvasMeta();
  assert(
    sakuraMeta.mounted && sakuraMeta.effect === 'sakura' && sakuraMeta.renderer === 'worker' && sakuraMeta.rendered === '1' && sakuraMeta.zIndex === '85',
    'Sakura mounts with OffscreenCanvas Worker rendered=1 and z-index 85',
    sakuraMeta
  );
  await screenshot('harness/.artifacts/verify_ambient_sakura_dark.png');

  // 4. Verify Fireflies, Embers, Meteors, Bubbles on dark C.php (screenshots for visual audit)
  for (const eff of ['fireflies', 'embers', 'meteors', 'bubbles']) {
    await setViaPopup({ enabled: true, effect: eff, layer: 'front', density: 70, speed: 100, opacity: 85 });
    await evalJs(`document.documentElement.setAttribute('data-theme', 'dark')`);
    await sleep(500);
    const meta = await inspectCanvasMeta();
    assert(
      meta.mounted && meta.effect === eff && meta.renderer === 'worker' && meta.rendered === '1',
      `${eff} mounts and renders on OffscreenCanvas Worker`,
      meta
    );
    await screenshot(`harness/.artifacts/verify_ambient_${eff}_dark.png`);
  }

  // 5. Verify Cross-Page Continuity (C.php -> B.php preserves exact seed & advances simTime)
  const beforeNav = await evalJs(`(() => {
    const c = document.getElementById('bb-ambient-canvas');
    const sess = JSON.parse(sessionStorage.getItem('bb_ambient_playback_state_v1') || 'null');
    const cache = JSON.parse(localStorage.getItem('bb_ambient_settings_cache_v1') || 'null');
    return {
      seed: c?.dataset?.seed || '',
      sessSimTime: Number(sess?.simTime || 0),
      cacheEnabled: Boolean(cache?.enabled),
      cacheEffect: cache?.effect || ''
    };
  })()`);
  assert(Boolean(beforeNav.seed) && beforeNav.cacheEnabled && beforeNav.cacheEffect === 'bubbles', 'Seed and settings cache ready before C->B navigation', beforeNav);

  await cdp.send('Page.navigate', { url: 'https://forum.gamer.com.tw/B.php?bsn=60030' });
  await sleep(1200);

  const afterNavB = await evalJs(`(() => {
    const c = document.getElementById('bb-ambient-canvas');
    const sess = JSON.parse(sessionStorage.getItem('bb_ambient_playback_state_v1') || 'null');
    return {
      mounted: Boolean(c),
      effect: c?.dataset?.effect || '',
      renderer: c?.dataset?.renderer || '',
      rendered: c?.dataset?.rendered || '',
      seed: c?.dataset?.seed || '',
      sessSimTime: Number(sess?.simTime || 0)
    };
  })()`);
  assert(
    afterNavB.mounted && afterNavB.effect === 'bubbles' && afterNavB.renderer === 'worker' && afterNavB.rendered === '1' && afterNavB.seed === beforeNav.seed,
    'C.php -> B.php preserves exact seed and runs OffscreenCanvas Worker immediately',
    { beforeNav, afterNavB }
  );
  assert(
    afterNavB.sessSimTime > beforeNav.sessSimTime,
    'C.php -> B.php advances continuous simTime monotonically',
    { beforeSimTime: beforeNav.sessSimTime, afterSimTime: afterNavB.sessSimTime }
  );

  // 6. Verify Back Layer (z-index: -1)
  await setViaPopup({ enabled: true, effect: 'snow', layer: 'back', density: 60, speed: 100, opacity: 75 });
  const backMeta = await inspectCanvasMeta();
  assert(backMeta.mounted && backMeta.zIndex === '-1' && backMeta.layer === 'back', 'Back layer applies z-index -1', backMeta);

  // 7. Verify Disable cleanly unmounts canvas and updates localStorage cache
  await setViaPopup({ enabled: false });
  await sleep(150);
  const off1 = await evalJs(`(() => ({
    hasCanvas: Boolean(document.getElementById('bb-ambient-canvas')),
    cacheEnabled: JSON.parse(localStorage.getItem('bb_ambient_settings_cache_v1') || '{}').enabled
  }))()`);
  await sleep(350);
  const off2 = await evalJs(`Boolean(document.getElementById('bb-ambient-canvas'))`);
  assert(off1.hasCanvas === false && off1.cacheEnabled === false && off2 === false, 'Disabling unmounts canvas cleanly without re-trigger', { off1, off2 });

  return { checksCount: checks.length, checks };
}
