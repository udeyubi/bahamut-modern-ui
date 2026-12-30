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
  assert(initPopup.pills.length === 5, 'All 5 ambient effect pills are rendered', initPopup);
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

  // Switch to Standard quality via real click & verify persistence, then back to High
  await realClick('[data-ambient-quality="standard"]');
  await sleep(220);
  const afterStd = await evalJs(`(async () => {
    const stored = await new Promise((resolve) => chrome.storage.sync.get({ bb_ambient_effect_settings: null }, resolve));
    return {
      activeQuality: document.querySelector('[data-ambient-quality].is-active')?.dataset?.ambientQuality,
      tag: document.getElementById('ambientPreviewTag')?.textContent?.trim(),
      stored: stored.bb_ambient_effect_settings
    };
  })()`);
  assert(afterStd.activeQuality === 'standard' && afterStd.stored?.quality === 'standard', 'Quality switches to standard and persists', afterStd);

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
    activePill: document.querySelector('.bb-ambient-pill.is-active')?.dataset?.ambientEffect,
    activeQuality: document.querySelector('[data-ambient-quality].is-active')?.dataset?.ambientQuality
  }))()`);
  assert(
    afterReload.checked === true && afterReload.activePill === 'sakura' && afterReload.activeQuality === 'standard',
    'Ambient settings (including quality=standard) persist across popup reload directly on Personalize tab',
    afterReload
  );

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
      quality: c.dataset.quality,
      layer: c.dataset.layer,
      renderer: c.dataset.renderer,
      rendered: c.dataset.rendered,
      seed: c.dataset.seed
    };
  })()`);

  // 3. Verify all 5 upgraded effects on dark C.php (OffscreenCanvas Worker active + boot canvas cleaned up)
  for (const eff of ['snow', 'maple', 'rain', 'sakura', 'meteors']) {
    await setViaPopup({ enabled: true, effect: eff, quality: 'high', layer: 'front', density: 70, speed: 100, opacity: 88 });
    await evalJs(`document.documentElement.setAttribute('data-theme', 'dark')`);
    await sleep(550);
    const meta = await inspectCanvasMeta();
    const hasStaleBoot = await evalJs(`Boolean(document.getElementById('bb-ambient-boot'))`);
    assert(
      meta.mounted && meta.effect === eff && meta.quality === 'high' && meta.renderer === 'worker' && meta.rendered === '1' && !hasStaleBoot,
      `${eff} (high) mounts on OffscreenCanvas Worker and cleans up Frame-0 boot canvas`,
      { meta, hasStaleBoot }
    );
    await screenshot(`harness/.artifacts/verify_ambient_v2_${eff}_dark.png`);
  }

  // 3b. Verify Standard quality mode on live C.php
  await setViaPopup({ enabled: true, effect: 'maple', quality: 'standard', layer: 'front', density: 70, speed: 100, opacity: 88 });
  await evalJs(`document.documentElement.setAttribute('data-theme', 'dark')`);
  await sleep(450);
  const stdMeta = await inspectCanvasMeta();
  assert(stdMeta.mounted && stdMeta.effect === 'maple' && stdMeta.quality === 'standard' && stdMeta.renderer === 'worker' && stdMeta.rendered === '1', 'Standard quality mode runs on Worker with dataset.quality=standard', stdMeta);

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
  assert(Boolean(beforeNav.seed) && beforeNav.cacheEnabled && beforeNav.cacheEffect === 'maple', 'Seed and settings cache ready before C->B navigation', beforeNav);

  await cdp.send('Page.navigate', { url: 'https://forum.gamer.com.tw/B.php?bsn=60030' });
  await sleep(1200);

  const afterNavB = await evalJs(`(() => {
    const c = document.getElementById('bb-ambient-canvas');
    const sess = JSON.parse(sessionStorage.getItem('bb_ambient_playback_state_v1') || 'null');
    return {
      mounted: Boolean(c),
      effect: c?.dataset?.effect || '',
      quality: c?.dataset?.quality || '',
      renderer: c?.dataset?.renderer || '',
      rendered: c?.dataset?.rendered || '',
      seed: c?.dataset?.seed || '',
      sessSimTime: Number(sess?.simTime || 0)
    };
  })()`);
  assert(
    afterNavB.mounted && afterNavB.effect === 'maple' && afterNavB.quality === 'standard' && afterNavB.renderer === 'worker' && afterNavB.rendered === '1' && afterNavB.seed === beforeNav.seed,
    'C.php -> B.php preserves exact seed and quality=standard on OffscreenCanvas Worker immediately',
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
