/**
 * E2E Verification Script for Custom Forum Background Pattern (B.php & C.php + Popup)
 *
 * Run via:
 *   node harness/gate.mjs --url "https://forum.gamer.com.tw/B.php?bsn=60030" --strict --e2e-script harness/e2e_bg_pattern.mjs --screenshot harness/.artifacts/verify_bg_gate.png
 */
export default async function run({ cdp, evalJs, realClick, screenshot, sleep, extensionId }) {
  const checks = [];
  const assert = (cond, msg, detail = null) => {
    if (!cond) {
      throw new Error(`ASSERT FAIL: ${msg}${detail ? ' | ' + JSON.stringify(detail) : ''}`);
    }
    checks.push({ pass: true, msg, detail });
  };

  await sleep(600);

  // 1. Verify initial default state on B.php (pattern === 'none')
  const initB = await evalJs(`(() => {
    const html = document.documentElement;
    const before = getComputedStyle(document.body, '::before');
    return {
      active: html.getAttribute('data-bb-bg-active'),
      pattern: html.getAttribute('data-bb-bg-pattern'),
      beforeContent: before.content
    };
  })()`);
  assert(initB.active === null, 'B.php starts without active background pattern by default', initB);

  // 2. Open popup and verify swatch picker UI
  const popupUrl = `chrome-extension://${extensionId}/src/popup.html`;
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: 356,
    height: 760,
    deviceScaleFactor: 2,
    mobile: false
  });
  await cdp.send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-color-scheme', value: 'dark' }]
  });
  await cdp.send('Page.navigate', { url: popupUrl });
  await sleep(600);

  const popupInit = await evalJs(`(() => {
    const section = document.getElementById('bgPatternSection');
    const swatches = Array.from(document.querySelectorAll('#bgPatternGrid .bb-bg-swatch'));
    const sub = document.getElementById('bgPatternSubSettings');
    const badge = document.getElementById('bgPatternCurrentLabel')?.textContent?.trim();
    const activeSwatch = swatches.find((s) => s.getAttribute('aria-checked') === 'true');
    return {
      exists: Boolean(section),
      swatchCount: swatches.length,
      activeId: activeSwatch?.dataset.patternId || null,
      badge,
      subHidden: sub?.hidden,
      overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth
    };
  })()`);
  assert(popupInit.exists, '#bgPatternSection exists in popup', popupInit);
  assert(popupInit.swatchCount === 9, 'Popup renders all 9 background swatches', popupInit);
  assert(popupInit.activeId === 'none' && popupInit.badge === '預設純色', 'Default selection is none (預設純色)', popupInit);
  assert(popupInit.subHidden === true, 'Sub-settings hidden when pattern is none', popupInit);
  assert(!popupInit.overflowX, 'Popup has zero horizontal overflow', popupInit);

  // Scroll swatch section into view and click 'waves'
  await evalJs(`document.getElementById('bgPatternSection')?.scrollIntoView({ block: 'center' })`);
  await sleep(150);
  await realClick('#bgPatternGrid .bb-bg-swatch[data-pattern-id="waves"]');
  await sleep(250);

  // Set opacity slider to 85% and dispatch change
  await evalJs(`(() => {
    const input = document.getElementById('bgPatternOpacityInput');
    input.value = '85';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);
  await sleep(250);

  const afterWaves = await evalJs(`(async () => {
    const stored = await new Promise((r) => chrome.storage.sync.get('bb_bg_pattern_settings', r));
    return {
      badge: document.getElementById('bgPatternCurrentLabel')?.textContent?.trim(),
      subHidden: document.getElementById('bgPatternSubSettings')?.hidden,
      opacityVal: document.getElementById('bgPatternOpacityVal')?.textContent?.trim(),
      stored: stored.bb_bg_pattern_settings
    };
  })()`);
  assert(afterWaves.badge === '青海波紋', 'Badge updates to 青海波紋', afterWaves);
  assert(afterWaves.subHidden === false, 'Sub-settings become visible', afterWaves);
  assert(afterWaves.opacityVal === '85%', 'Opacity readout shows 85%', afterWaves);
  assert(
    afterWaves.stored?.pattern === 'waves' && afterWaves.stored?.opacity === 85,
    'Pattern and opacity persisted to chrome.storage.sync',
    afterWaves
  );

  await screenshot('harness/.artifacts/verify_bg_popup_dark.png');

  // Also capture popup in light mode
  await cdp.send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-color-scheme', value: 'light' }]
  });
  await sleep(200);
  await screenshot('harness/.artifacts/verify_bg_popup_light.png');

  // 3. Navigate back to desktop B.php and verify live pattern rendering (light & dark)
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: 1440,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false
  });
  await cdp.send('Page.navigate', { url: 'https://forum.gamer.com.tw/B.php?bsn=60030' });
  await sleep(1800);

  const bActive = await evalJs(`(() => {
    const html = document.documentElement;
    const before = getComputedStyle(document.body, '::before');
    return {
      active: html.getAttribute('data-bb-bg-active'),
      pattern: html.getAttribute('data-bb-bg-pattern'),
      position: before.position,
      zIndex: before.zIndex,
      pointerEvents: before.pointerEvents,
      opacity: before.opacity,
      hasSvgBg: before.backgroundImage.includes('data:image/svg+xml'),
      bgSize: before.backgroundSize,
      localCache: localStorage.getItem('bb_bg_pattern_cache_v1')
    };
  })()`);
  assert(bActive.active === '1' && bActive.pattern === 'waves', 'B.php applies waves pattern automatically', bActive);
  assert(
    bActive.position === 'fixed' && bActive.zIndex === '-1' && bActive.pointerEvents === 'none',
    'B.php body::before layer is fixed, z-index -1, pointer-events none',
    bActive
  );
  assert(bActive.hasSvgBg && Math.abs(parseFloat(bActive.opacity) - 0.85) < 0.02, 'B.php body::before renders SVG at 0.85 opacity', bActive);
  assert(Boolean(bActive.localCache), 'localStorage cache written for zero-FOUC reloads', bActive);

  await screenshot('harness/.artifacts/verify_bg_bpage_light.png');

  // Verify dark mode swap on B.php
  const bDarkBg = await evalJs(`(() => {
    document.documentElement.setAttribute('data-theme', 'dark');
    const before = getComputedStyle(document.body, '::before');
    return {
      bgImage: before.backgroundImage,
      usesDarkTint: before.backgroundImage.includes('32b8c6')
    };
  })()`);
  assert(bDarkBg.usesDarkTint, 'B.php switches to dark-mode pattern tint under data-theme="dark"', bDarkBg);
  await sleep(150);
  await screenshot('harness/.artifacts/verify_bg_bpage_dark.png');

  // 4. Navigate to C.php (thread detail) and verify pattern renders there too
  await cdp.send('Page.navigate', { url: 'https://forum.gamer.com.tw/C.php?bsn=60030&snA=659138' });
  await sleep(1800);

  const cActive = await evalJs(`(() => {
    const html = document.documentElement;
    const before = getComputedStyle(document.body, '::before');
    return {
      active: html.getAttribute('data-bb-bg-active'),
      pattern: html.getAttribute('data-bb-bg-pattern'),
      hasSvgBg: before.backgroundImage.includes('data:image/svg+xml'),
      opacity: before.opacity,
      zIndex: before.zIndex
    };
  })()`);
  assert(cActive.active === '1' && cActive.pattern === 'waves', 'C.php applies waves pattern automatically', cActive);
  assert(cActive.hasSvgBg && Math.abs(parseFloat(cActive.opacity) - 0.85) < 0.02, 'C.php body::before renders SVG at 0.85 opacity', cActive);
  await screenshot('harness/.artifacts/verify_bg_cpage_light.png');

  await evalJs(`document.documentElement.setAttribute('data-theme', 'dark')`);
  await sleep(150);
  await screenshot('harness/.artifacts/verify_bg_cpage_dark.png');

  // 5. Test custom image storage + cover/tile fit modes + reset to none via popup
  await cdp.send('Page.navigate', { url: popupUrl });
  await sleep(500);

  const customResult = await evalJs(`(async () => {
    // 1x1 teal PNG data URL
    const sampleDataUrl = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    await new Promise((r) => chrome.storage.local.set({
      bb_bg_pattern_custom_v1: {
        name: 'test-bg.png',
        size: 68,
        type: 'image/png',
        dataUrl: sampleDataUrl,
        updatedAt: Date.now()
      }
    }, r));
    await new Promise((r) => chrome.storage.sync.set({
      bb_bg_pattern_settings: { pattern: 'custom', opacity: 50, customFit: 'tile' }
    }, r));
    await new Promise((r) => setTimeout(r, 200));
    return {
      customBlockHidden: document.getElementById('bgCustomImageBlock')?.hidden,
      fileLabel: document.getElementById('bgCustomFileLabel')?.textContent?.trim(),
      fitValue: document.getElementById('bgCustomFitSelect')?.value,
      clearDisabled: document.getElementById('bgCustomClearBtn')?.disabled
    };
  })()`);
  assert(customResult.customBlockHidden === false, 'Custom image block visible when pattern is custom', customResult);
  assert(customResult.fileLabel?.includes('test-bg.png'), 'Custom file label displays filename', customResult);
  assert(customResult.fitValue === 'tile' && customResult.clearDisabled === false, 'Fit select and clear button reflect stored custom image', customResult);

  // Verify custom image renders on C.php
  await cdp.send('Page.navigate', { url: 'https://forum.gamer.com.tw/C.php?bsn=60030&snA=659138' });
  await sleep(1200);
  const cCustom = await evalJs(`(() => {
    const html = document.documentElement;
    const before = getComputedStyle(document.body, '::before');
    return {
      active: html.getAttribute('data-bb-bg-active'),
      pattern: html.getAttribute('data-bb-bg-pattern'),
      hasPngBg: before.backgroundImage.includes('data:image/png;base64,'),
      repeat: before.backgroundRepeat,
      opacity: before.opacity
    };
  })()`);
  assert(cCustom.active === '1' && cCustom.pattern === 'custom' && cCustom.hasPngBg, 'C.php renders custom uploaded image', cCustom);
  assert(cCustom.repeat === 'repeat' && Math.abs(parseFloat(cCustom.opacity) - 0.5) < 0.02, 'Custom tile mode and 50% opacity applied', cCustom);

  // Reset back to default 'none' via popup clear button
  await cdp.send('Page.navigate', { url: popupUrl });
  await sleep(400);
  await evalJs(`document.getElementById('bgCustomClearBtn')?.click()`);
  await sleep(250);

  // Confirm B.php returns cleanly to default solid background
  await cdp.send('Page.navigate', { url: 'https://forum.gamer.com.tw/B.php?bsn=60030' });
  await sleep(1000);
  const bReset = await evalJs(`(() => ({
    active: document.documentElement.getAttribute('data-bb-bg-active'),
    pattern: document.documentElement.getAttribute('data-bb-bg-pattern')
  }))()`);
  assert(bReset.active === null && bReset.pattern === null, 'Resetting to none removes background pattern cleanly', bReset);

  return { checksCount: checks.length, checks };
}
