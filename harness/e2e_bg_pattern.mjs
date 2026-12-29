/**
 * E2E Verification Script for Custom Forum Background Image & Translucent Glass Cards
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

  // 1. Verify initial default state on B.php (disabled by default)
  const initB = await evalJs(`(() => ({
    active: document.documentElement.getAttribute('data-bb-bg-active'),
    glass: document.documentElement.getAttribute('data-bb-bg-glass')
  }))()`);
  assert(initB.active === null && initB.glass === null, 'B.php starts without active background or glass mode', initB);

  // 2. Open popup and verify custom-image-only UI (no preset pattern grid)
  const popupUrl = `chrome-extension://${extensionId}/src/popup.html`;
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: 356,
    height: 780,
    deviceScaleFactor: 2,
    mobile: false
  });
  await cdp.send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-color-scheme', value: 'dark' }]
  });
  await cdp.send('Page.navigate', { url: popupUrl });
  await sleep(600);

  const popupInit = await evalJs(`(() => ({
    hasSection: Boolean(document.getElementById('bgPatternSection')),
    hasLegacyGrid: Boolean(document.getElementById('bgPatternGrid')),
    enabledChecked: document.getElementById('bgEnabledToggle')?.checked,
    subHidden: document.getElementById('bgPatternSubSettings')?.hidden,
    badge: document.getElementById('bgPatternCurrentLabel')?.textContent?.trim(),
    overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth
  }))()`);
  assert(popupInit.hasSection && !popupInit.hasLegacyGrid, 'Popup has custom background section and no preset pattern grid', popupInit);
  assert(popupInit.enabledChecked === false && popupInit.subHidden === true, 'Background image starts disabled with sub-settings hidden', popupInit);
  assert(popupInit.badge === '未啟用', 'Badge shows 未啟用 by default', popupInit);
  assert(!popupInit.overflowX, 'Popup has zero horizontal overflow', popupInit);

  // Enable via real click
  await evalJs(`document.getElementById('bgPatternSection')?.scrollIntoView({ block: 'center' })`);
  await sleep(150);
  await realClick('label[for="bgEnabledToggle"]');
  await sleep(250);

  // Generate a realistic 640x360 landscape wallpaper via canvas and run through processImageFile
  const uploadRes = await evalJs(`(async () => {
    const c = document.createElement('canvas');
    c.width = 640;
    c.height = 360;
    const ctx = c.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, 640, 360);
    g.addColorStop(0, '#0f2027');
    g.addColorStop(0.5, '#203a43');
    g.addColorStop(1, '#2c5364');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 640, 360);
    // Bright accent circle on right side (subject)
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.arc(500, 180, 95, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f59e0b';
    ctx.beginPath();
    ctx.arc(460, 145, 36, 0, Math.PI * 2);
    ctx.fill();

    const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
    const file = new File([blob], 'demo-wallpaper.png', { type: 'image/png' });
    const record = await window.BahaBgPatternCore.processImageFile(file);
    await new Promise((r) => chrome.storage.local.set({ bb_bg_pattern_custom_v1: record }, r));
    await new Promise((r) => chrome.storage.sync.set({
      bb_bg_pattern_settings: {
        enabled: true,
        fitMode: 'right-fill',
        overlay: 'left-fade',
        bgOpacity: 100,
        cardOpacity: 72,
        cardBlur: true
      }
    }, r));
    await new Promise((r) => setTimeout(r, 250));
    return {
      width: record.width,
      height: record.height,
      leftEdgeColor: record.leftEdgeColor,
      edgeColor: record.edgeColor,
      badge: document.getElementById('bgPatternCurrentLabel')?.textContent?.trim(),
      fileLabel: document.getElementById('bgCustomFileLabel')?.textContent?.trim(),
      previewEmpty: document.getElementById('bgPreviewBox')?.classList.contains('is-empty'),
      cardOpacityVal: document.getElementById('bgCardOpacityVal')?.textContent?.trim(),
      fitMode: document.getElementById('bgCustomFitSelect')?.value
    };
  })()`);
  assert(uploadRes.badge === '已套用' && !uploadRes.previewEmpty, 'Uploaded wallpaper activates preview and 已套用 badge', uploadRes);
  assert(uploadRes.leftEdgeColor?.startsWith('rgb('), 'Left-edge average color extracted', uploadRes);
  assert(uploadRes.fitMode === 'right-fill' && uploadRes.cardOpacityVal === '72%', 'Fit mode and card opacity UI synced', uploadRes);

  await screenshot('harness/.artifacts/verify_bg_popup_dark.png');
  await cdp.send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-color-scheme', value: 'light' }]
  });
  await sleep(200);
  await screenshot('harness/.artifacts/verify_bg_popup_light.png');

  // 3. Verify live B.php (desktop 1440x900): fixed non-repeating wallpaper + translucent glass list
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: 1440,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false
  });
  await cdp.send('Page.navigate', { url: 'https://forum.gamer.com.tw/B.php?bsn=60030' });
  await sleep(1800);

  const bCheck = await evalJs(`(() => {
    const html = document.documentElement;
    const before = getComputedStyle(document.body, '::before');
    const listWrap = document.querySelectorAll('.b-list-wrap')[1] || document.querySelector('.b-list-wrap');
    const row = document.querySelector('.b-list-wrap .b-list__row');
    const modBox = document.querySelector('#BH-slave .FM-rbox14');
    const chatBox = document.querySelector('#BH-slave .now_chatroom-container');
    const tagBtn = document.querySelector('.b-tags__item a:not(.is-active)');
    const listCs = listWrap ? getComputedStyle(listWrap) : null;
    const rowCs = row ? getComputedStyle(row) : null;
    return {
      active: html.getAttribute('data-bb-bg-active'),
      glass: html.getAttribute('data-bb-bg-glass'),
      fit: html.getAttribute('data-bb-bg-fit'),
      beforePos: before.position,
      beforeZ: before.zIndex,
      beforeRepeat: before.backgroundRepeat,
      beforeHasOverlayFeatherAndImg:
        before.backgroundImage.split('linear-gradient(').length === 3 &&
        before.backgroundImage.includes('data:image/'),
      beforeFillColor: before.backgroundColor,
      listBg: listCs?.backgroundColor,
      listBlur: listCs?.backdropFilter,
      rowBg: rowCs?.backgroundColor,
      modBg: modBox ? getComputedStyle(modBox).backgroundColor : null,
      chatBg: chatBox ? getComputedStyle(chatBox).backgroundColor : null,
      tagBg: tagBtn ? getComputedStyle(tagBtn).backgroundColor : null
    };
  })()`);
  assert(bCheck.active === '1' && bCheck.glass === '1' && bCheck.fit === 'right-fill', 'B.php activates right-fill wallpaper and glass mode', bCheck);
  assert(bCheck.beforePos === 'fixed' && bCheck.beforeZ === '-1' && bCheck.beforeHasOverlayFeatherAndImg, 'B.php body::before renders overlay + left-edge feather + wallpaper fixed at z-index -1', bCheck);
  assert(bCheck.beforeRepeat === 'no-repeat, no-repeat, no-repeat', 'Wallpaper does not repeat', bCheck);
  assert(bCheck.listBg?.startsWith('rgba(') && bCheck.listBlur?.includes('blur(10px)'), 'B.php .b-list-wrap is translucent with frosted glass blur', bCheck);
  assert(bCheck.rowBg === 'rgba(0, 0, 0, 0)', 'B.php .b-list__row is transparent (no double-stacked alpha)', bCheck);
  assert(!bCheck.modBg || bCheck.modBg.startsWith('rgba('), 'B.php moderator box (.FM-rbox14) is translucent', bCheck);
  assert(!bCheck.chatBg || bCheck.chatBg.startsWith('rgba('), 'B.php Now! chatroom container is translucent', bCheck);
  assert(!bCheck.tagBg || bCheck.tagBg.startsWith('rgba('), 'B.php category tag buttons are translucent', bCheck);

  await screenshot('harness/.artifacts/verify_bg_bpage_light.png');

  // 4. Verify live C.php: translucent post cards + opaque quick-reply modal
  await cdp.send('Page.navigate', { url: 'https://forum.gamer.com.tw/C.php?bsn=60030&snA=659138' });
  await sleep(1800);

  const cCheck = await evalJs(`(() => {
    const html = document.documentElement;
    const postCard = document.querySelector('section.c-section.bb-x-card > .c-section__main.c-post');
    const modalCard = document.querySelector('section.c-section.bb-reply-modal > .c-section__main.c-quick-reply');
    const postCs = postCard ? getComputedStyle(postCard) : null;
    const modalCs = modalCard ? getComputedStyle(modalCard) : null;
    return {
      active: html.getAttribute('data-bb-bg-active'),
      glass: html.getAttribute('data-bb-bg-glass'),
      postBg: postCs?.backgroundColor,
      postBlur: postCs?.backdropFilter,
      modalBg: modalCs?.backgroundColor
    };
  })()`);
  assert(cCheck.active === '1' && cCheck.glass === '1', 'C.php activates wallpaper and glass mode', cCheck);
  assert(cCheck.postBg?.startsWith('rgba(') && cCheck.postBlur?.includes('blur(10px)'), 'C.php post card is translucent with frosted glass blur', cCheck);
  assert(cCheck.modalBg === 'rgb(255, 255, 255)', 'Quick-reply modal stays crisp & opaque', cCheck);

  await screenshot('harness/.artifacts/verify_bg_cpage_light.png');

  // 5. Reset via popup clear button and confirm clean restoration
  await cdp.send('Page.navigate', { url: popupUrl });
  await sleep(400);
  await evalJs(`document.getElementById('bgCustomClearBtn')?.click()`);
  await sleep(250);

  await cdp.send('Page.navigate', { url: 'https://forum.gamer.com.tw/B.php?bsn=60030' });
  await sleep(1000);
  const bReset = await evalJs(`(() => ({
    active: document.documentElement.getAttribute('data-bb-bg-active'),
    glass: document.documentElement.getAttribute('data-bb-bg-glass')
  }))()`);
  assert(bReset.active === null && bReset.glass === null, 'Clearing image restores default solid background and opaque cards', bReset);

  return { checksCount: checks.length, checks };
}
