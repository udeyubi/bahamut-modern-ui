/**
 * E2E Verification Script for Favorite Sticker Arc Wheel (feat/sticker-wheel)
 * Exercises full interactive lifecycle on a real Bahamut C.php thread & real Quick Preview Card:
 *  1. Seeds 30 real Bahamut favorite stickers into extension chrome.storage.local.
 *  2. Main page C.php comment textarea focus -> opens Wide Arc Wheel (7 visible: 3L + C + 3R):
 *     - Verifies initial progressive load cap (data-sw-loaded === 12 of 30) & bounded virtualized DOM
 *     - Verifies true convex arc geometry (center higher than outer edges, symmetric L/R, above .reply-input)
 *     - Captures Dark & Light screenshots for visual audit
 *  3. Real CDP mouseWheel scrolling over the wheel:
 *     - Rotates center index cleanly
 *     - Dynamically loads next batch (data-sw-loaded grows 12 -> 24)
 *     - Produces 0px scroll on background page
 *  4. Real click on a sticker bubble:
 *     - Inserts exact sticker URL into comment textarea
 *     - Keeps focus inside comment textarea & wheel open
 *  5. Escape closes wheel cleanly across transition samples (50ms, 150ms, 400ms, 1500ms).
 *  6. Real Quick Preview Card (bb:open-reply-wall) comment textarea focus -> opens Compact Arc Wheel
 *     (5 visible: 2L + C + 2R), inserts sticker cleanly, captures screenshot, and closes automatically
 *     when the preview dialog closes.
 */
export default async function run({ cdp, extensionId, evalJs, realClick, realKey, screenshot, sleep }) {
  const checks = [];
  const assert = (cond, msg, detail = null) => {
    if (!cond) {
      throw new Error(`ASSERT FAIL: ${msg}${detail ? ' | ' + JSON.stringify(detail) : ''}`);
    }
    checks.push({ pass: true, msg });
  };

  // Track extension isolated execution context for real chrome.storage.local seeding
  let extContextId = null;
  const extOrigin = `chrome-extension://${extensionId}`;
  cdp.on('Runtime.executionContextCreated', (params) => {
    if (params?.context?.origin === extOrigin) {
      extContextId = params.context.id;
    }
  });
  await cdp.send('Runtime.disable').catch(() => {});
  await cdp.send('Runtime.enable');
  await sleep(150);

  const evalExt = async (expression) => {
    if (!extContextId) {
      await cdp.send('Runtime.disable').catch(() => {});
      await cdp.send('Runtime.enable');
      await sleep(150);
    }
    if (!extContextId) {
      throw new Error('Extension isolated execution context not found');
    }
    const res = await cdp.send('Runtime.evaluate', {
      contextId: extContextId,
      expression,
      awaitPromise: true,
      returnByValue: true
    });
    if (res.exceptionDetails) {
      throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text);
    }
    return res.result?.value;
  };

  await sleep(500);

  // Seed 30 real Bahamut official stickers across verified packs 1..6 (HTTP 200 on im.bahamut.com.tw)
  await evalExt(`new Promise((resolve) => {
    const packs = [1, 2, 3, 4, 5, 6];
    const favs = [];
    for (let i = 0; i < 30; i++) {
      const g = packs[i % packs.length];
      const s = String((Math.floor(i / packs.length) % 8) + 1).padStart(2, '0');
      favs.push({ sticker_group: g, sticker_img: s });
    }
    chrome.storage.local.set({
      bb_favorite_stickers_v1: favs,
      bb_sticker_names_v1: { '1:01': '龍娘打招呼', '2:01': '測試命名' }
    }, () => resolve(true));
  })`);
  await sleep(250);

  // Dark theme first
  await evalJs(`document.documentElement.setAttribute('data-theme', 'dark')`);
  await sleep(150);

  // In logged-out headless Chromium, Bahamut's forum_c.js binds jQuery click/focus on .content-edit
  // to redirect to user.gamer.com.tw/login.php. Unbind only that logged-out jQuery redirect handler.
  await evalJs(`(() => {
    if (window.User?.Login) {
      window.User.Login.requireLogin = () => true;
      window.User.Login.requireLoginIframe = () => true;
    }
    if (window.jQuery) {
      window.jQuery('.reply-input, .reply-input textarea.content-edit').off('focus focusin click mousedown');
      window.jQuery(document).off('focus click', '.reply-input textarea.content-edit');
      window.jQuery('#BH-master').off('focus click', '.reply-input textarea.content-edit');
    }
    document.querySelectorAll('.reply-input textarea.content-edit').forEach((ta) => {
      ta.removeAttribute('onclick');
      ta.removeAttribute('onfocus');
      ta.readOnly = false;
      ta.disabled = false;
    });
  })()`);

  // Scroll first comment box comfortably into lower-middle of viewport so arc has clear view
  await evalJs(`(() => {
    const ta = document.querySelector('.c-reply .reply-input textarea.content-edit');
    if (ta) {
      const rect = ta.getBoundingClientRect();
      window.scrollBy(0, rect.top - Math.round(window.innerHeight * 0.65));
    }
  })()`);
  await sleep(250);

  // 1. Focus real C.php comment textarea via realClick -> Wide Sticker Arc Wheel opens
  await realClick('.c-reply .reply-input textarea.content-edit');
  await sleep(450);

  const wideState = await evalJs(`(() => {
    const wheel = document.querySelector('.bb-sticker-wheel');
    const ta = document.querySelector('.c-reply .reply-input textarea.content-edit');
    const replyInput = ta?.closest('.reply-input');
    if (!wheel || !replyInput) return null;
    const wr = wheel.getBoundingClientRect();
    const rr = replyInput.getBoundingClientRect();
    const bar = wheel.querySelector('.bb-sw-bar');
    const br = bar ? bar.getBoundingClientRect() : null;
    const items = Array.from(wheel.querySelectorAll('.bb-sw-item')).map((el) => {
      const r = el.getBoundingClientRect();
      return {
        idx: Number(el.dataset.swIdx),
        key: el.dataset.stickerKey,
        isCenter: el.classList.contains('is-center'),
        opacity: Number(getComputedStyle(el).opacity),
        x: Math.round(r.left + r.width / 2),
        top: Math.round(r.top),
        bottom: Math.round(r.bottom),
        w: Math.round(r.width),
        h: Math.round(r.height)
      };
    });
    const visibleItems = items.filter((i) => i.opacity > 0.5).sort((a, b) => a.idx - b.idx);
    const center = visibleItems.find((i) => i.isCenter) || null;
    const leftOuter = visibleItems[0] || null;
    const rightOuter = visibleItems[visibleItems.length - 1] || null;
    return {
      isOpen: wheel.classList.contains('bb-open') && !wheel.hidden,
      mode: wheel.dataset.swMode,
      total: Number(wheel.dataset.swTotal),
      loaded: Number(wheel.dataset.swLoaded),
      centerIdx: Number(wheel.dataset.swCenter),
      mountedCount: items.length,
      visibleCount: visibleItems.length,
      wheelBottom: Math.round(wr.bottom),
      replyTop: Math.round(rr.top),
      barTop: br ? Math.round(br.top) : null,
      center,
      leftOuter,
      rightOuter,
      wheelCenterX: Math.round(wr.left + wr.width / 2),
      wheelCenterY: Math.round(wr.top + wr.height / 2)
    };
  })()`);

  assert(wideState && wideState.isOpen === true, 'Sticker wheel opened on C.php comment textarea focus', wideState);
  assert(wideState.mode === 'wide', 'Main C.php comment box uses wide profile', wideState);
  assert(wideState.total === 30 && wideState.loaded === 12, 'Initial load strictly caps at N=12 of 30 favorites', wideState);
  assert(wideState.mountedCount <= 10 && wideState.visibleCount === 7, 'Wide arc displays 7 visible bubbles (3L + C + 3R) with bounded DOM', wideState);
  assert(wideState.wheelBottom <= wideState.replyTop, 'Wheel sits cleanly above .reply-input without overlapping input', wideState);
  assert(
    wideState.center &&
      wideState.leftOuter &&
      wideState.rightOuter &&
      wideState.center.top + 20 < wideState.leftOuter.top &&
      Math.abs(wideState.leftOuter.top - wideState.rightOuter.top) <= 3,
    'Bubbles form a symmetric convex rainbow arc (center peak higher than outer left/right)',
    { center: wideState.center, leftOuter: wideState.leftOuter, rightOuter: wideState.rightOuter }
  );
  assert(wideState.barTop !== null && wideState.center.bottom < wideState.barTop, 'Frosted control pill sits cleanly below center bubble with zero overlap', wideState);

  await screenshot('harness/.artifacts/wheel_cpage_dark.png');

  // Light theme screenshot
  await evalJs(`document.documentElement.removeAttribute('data-theme')`);
  await sleep(180);
  await screenshot('harness/.artifacts/wheel_cpage_light.png');
  await evalJs(`document.documentElement.setAttribute('data-theme', 'dark')`);
  await sleep(150);

  // 2. Real CDP mouseWheel scrolling over center bubble -> dynamic load 12 -> 24, 0px page scroll
  const pageScrollBefore = await evalJs(`Math.round(window.scrollY)`);
  const wheelHitX = wideState.center.x;
  const wheelHitY = Math.round((wideState.center.top + wideState.center.bottom) / 2);

  for (let i = 0; i < 10; i++) {
    await cdp.send('Input.dispatchMouseEvent', {
      type: 'mouseWheel',
      x: wheelHitX,
      y: wheelHitY,
      deltaX: 0,
      deltaY: 120
    });
    await sleep(45);
  }
  await sleep(450);

  const afterScroll = await evalJs(`(() => {
    const wheel = document.querySelector('.bb-sticker-wheel');
    return {
      pageScrollY: Math.round(window.scrollY),
      loaded: Number(wheel?.dataset?.swLoaded || 0),
      centerIdx: Number(wheel?.dataset?.swCenter || 0),
      mountedCount: wheel?.querySelectorAll('.bb-sw-item').length || 0,
      metaText: wheel?.querySelector('[data-sw-meta]')?.textContent?.trim() || ''
    };
  })()`);
  assert(afterScroll.pageScrollY === pageScrollBefore, 'Scrolling wheel produces 0px scroll on background page', { pageScrollBefore, afterScroll });
  assert(afterScroll.centerIdx > wideState.centerIdx + 4, 'Mouse wheel rotated carousel forward', { before: wideState.centerIdx, after: afterScroll });
  assert(afterScroll.loaded >= 24, 'Dynamic progressive loader expanded loaded window from 12 -> 24+ on scroll', afterScroll);
  assert(afterScroll.mountedCount <= 10, 'DOM bubble count stays virtualized & bounded after dynamic load', afterScroll);

  // 3. Click center sticker bubble via realClick -> inserts URL into textarea & keeps focus
  const centerKeyBeforeClick = await evalJs(`document.querySelector('.bb-sticker-wheel .bb-sw-item.is-center')?.dataset?.stickerKey || null`);
  await realClick('.bb-sticker-wheel .bb-sw-item.is-center', { scrollIntoView: false });
  await sleep(220);

  const afterPick = await evalJs(`(() => {
    const ta = document.querySelector('.c-reply .reply-input textarea.content-edit');
    const wheel = document.querySelector('.bb-sticker-wheel');
    return {
      val: ta?.value || '',
      stillFocused: document.activeElement === ta,
      wheelStillOpen: Boolean(wheel?.classList.contains('bb-open') && !wheel.hidden)
    };
  })()`);
  const [pickedPack, pickedSid] = (centerKeyBeforeClick || '').split(':');
  assert(
    afterPick.val.includes(`https://im.bahamut.com.tw/sticker/${pickedPack}/${pickedSid}.png`),
    'Clicking bubble inserted exact sticker URL into comment textarea',
    { centerKeyBeforeClick, afterPick }
  );
  assert(afterPick.stillFocused === true, 'Clicking bubble preserved focus in comment textarea', afterPick);
  assert(afterPick.wheelStillOpen === true, 'Wheel stayed open after picking a sticker', afterPick);

  // Clear test text from textarea
  await evalJs(`(() => {
    const ta = document.querySelector('.c-reply .reply-input textarea.content-edit');
    if (ta) { ta.value = ''; ta.dispatchEvent(new Event('input', { bubbles: true })); }
  })()`);

  // 4. Esc closes wheel cleanly across transition samples (50, 150, 400, 1500ms)
  await realKey('Escape');
  const escSamples = [];
  for (const ms of [50, 100, 250, 1100]) {
    await sleep(ms);
    escSamples.push(await evalJs(`Boolean(document.querySelector('.bb-sticker-wheel')?.classList.contains('bb-open'))`));
  }
  assert(escSamples.every((open) => open === false), 'Escape closed wheel cleanly across all transition samples', { escSamples });

  // 4b. Top-edge placement flip: when comment box sits near top nav, wheel flips below without overlapping nav or textarea
  await evalJs(`(() => {
    const ta = document.querySelector('.c-reply .reply-input textarea.content-edit');
    if (ta) ta.blur();
    const ri = document.querySelector('.c-reply .reply-input');
    if (ri) {
      const r = ri.getBoundingClientRect();
      window.scrollBy(0, r.top - 110);
    }
  })()`);
  await sleep(250);
  await realClick('.c-reply .reply-input textarea.content-edit', { scrollIntoView: false });
  await sleep(380);
  const belowState = await evalJs(`(() => {
    const wheel = document.querySelector('.bb-sticker-wheel');
    const ri = document.querySelector('.c-reply .reply-input');
    const nav = document.querySelector('.main-nav');
    if (!wheel || !ri) return null;
    const wr = wheel.getBoundingClientRect();
    const rr = ri.getBoundingClientRect();
    const nr = nav ? nav.getBoundingClientRect() : null;
    return {
      isOpen: wheel.classList.contains('bb-open') && !wheel.hidden,
      isBelow: wheel.classList.contains('is-below'),
      placement: wheel.dataset.swPlacement,
      wheelTop: Math.round(wr.top),
      replyBottom: Math.round(rr.bottom),
      navBottom: nr ? Math.round(nr.bottom) : 0
    };
  })()`);
  assert(
    belowState && belowState.isOpen && belowState.isBelow && belowState.placement === 'below',
    'Wheel flips to below placement when comment input is near top navigation bar',
    belowState
  );
  assert(
    belowState.wheelTop >= belowState.replyBottom && belowState.wheelTop >= belowState.navBottom,
    'Flipped wheel does not overlap main-nav or comment reply-input',
    belowState
  );
  await screenshot('harness/.artifacts/wheel_below_flip.png');

  // 4c. Clicking native .comment_icon control inside .reply-input immediately closes wheel
  const hasCommentIconBtn = await evalJs(`Boolean(document.querySelector('.c-reply .reply-input .comment_icon a'))`);
  if (hasCommentIconBtn) {
    await evalJs(`document.querySelector('.c-reply .reply-input .comment_icon a')?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))`);
    await sleep(180);
    const wheelAfterIconClick = await evalJs(`Boolean(document.querySelector('.bb-sticker-wheel')?.classList.contains('bb-open'))`);
    assert(wheelAfterIconClick === false, 'Clicking .comment_icon button inside .reply-input closes sticker wheel');
  }

  // 4d. Opening Quick Reply modal automatically closes sticker wheel
  await evalJs(`(() => {
    const ta = document.querySelector('.c-reply .reply-input textarea.content-edit');
    if (ta) {
      ta.blur();
      ta.scrollIntoView({ block: 'center' });
    }
  })()`);
  await sleep(150);
  await realClick('.c-reply .reply-input textarea.content-edit', { scrollIntoView: false });
  await sleep(320);
  const wheelReopened = await evalJs(`Boolean(document.querySelector('.bb-sticker-wheel')?.classList.contains('bb-open'))`);
  assert(wheelReopened === true, 'Wheel reopened before Quick Reply modal check');
  const hasQrModal = await evalJs(`Boolean(document.querySelector('section.c-section.bb-reply-modal'))`);
  if (hasQrModal) {
    await evalJs(`document.querySelector('section.c-section.bb-reply-modal')?.classList.add('bb-open')`);
    await sleep(220);
    const wheelAfterQrOpen = await evalJs(`Boolean(document.querySelector('.bb-sticker-wheel')?.classList.contains('bb-open'))`);
    assert(wheelAfterQrOpen === false, 'Opening Quick Reply modal automatically closes sticker wheel');
    await evalJs(`document.querySelector('section.c-section.bb-reply-modal')?.classList.remove('bb-open')`);
    await sleep(150);
  } else {
    await realKey('Escape');
    await sleep(150);
  }

  // 4e. Mirror timestamp sync uses authoritative META_KEY.updatedAt without fabricating Date.now()
  const explicitTs = Date.now() - 12000;
  await evalJs(`localStorage.removeItem('bb_favorite_stickers_mirror_v1')`);
  await evalExt(`new Promise((resolve) => {
    chrome.storage.local.set({
      bb_favorite_stickers_v1: [{ sticker_group: 1, sticker_img: '01' }],
      bb_favorite_stickers_meta_v1: { updatedAt: ${explicitTs} }
    }, () => resolve(true));
  })`);
  await sleep(250);
  const syncedMirrorTs = await evalJs(`(() => {
    try { return JSON.parse(localStorage.getItem('bb_favorite_stickers_mirror_v1') || 'null')?.updatedAt ?? null; }
    catch (_) { return null; }
  })()`);
  assert(
    syncedMirrorTs === explicitTs,
    'storage.onChanged mirror sync preserves exact META_KEY.updatedAt instead of fabricating Date.now()',
    { explicitTs, syncedMirrorTs }
  );
  // Restore seeded 30 favorites for preview card test
  await evalExt(`new Promise((resolve) => {
    const packs = [1, 2, 3, 4, 5, 6];
    const favs = [];
    for (let i = 0; i < 30; i++) {
      const g = packs[i % packs.length];
      const s = String((Math.floor(i / packs.length) % 8) + 1).padStart(2, '0');
      favs.push({ sticker_group: g, sticker_img: s });
    }
    chrome.storage.local.set({
      bb_favorite_stickers_v1: favs,
      bb_favorite_stickers_meta_v1: { updatedAt: Date.now() }
    }, () => resolve(true));
  })`);
  await sleep(200);

  // 5. Real Quick Preview Card (bb:open-reply-wall) -> Compact Arc Wheel (5 visible: 2L + C + 2R)
  await evalJs(`window.dispatchEvent(new CustomEvent('bb:open-reply-wall', {
    detail: {
      fetchUrl: 'https://forum.gamer.com.tw/C.php?bsn=60030&snA=518915&last=1',
      openUrl: 'https://forum.gamer.com.tw/C.php?bsn=60030&snA=518915&last=1',
      title: '快速預覽卡片測試'
    }
  }))`);

  // Wait for real preview card comment textarea to render
  const waitStart = Date.now();
  while (Date.now() - waitStart < 8000) {
    const ready = await evalJs(`Boolean(document.querySelector('.bb-notice-dialog-backdrop.bb-open .bb-wall-card--active .bb-x-right .reply-input textarea.content-edit'))`);
    if (ready) break;
    await sleep(200);
  }
  await sleep(400);

  await evalJs(`(() => {
    if (window.jQuery) {
      window.jQuery('.bb-notice-dialog-backdrop .reply-input, .bb-notice-dialog-backdrop .reply-input textarea.content-edit').off('focus focusin click mousedown');
    }
    document.querySelectorAll('.bb-notice-dialog-backdrop .reply-input textarea.content-edit').forEach((ta) => {
      ta.removeAttribute('onclick');
      ta.removeAttribute('onfocus');
      ta.readOnly = false;
      ta.disabled = false;
    });
  })()`);

  await realClick('.bb-notice-dialog-backdrop.bb-open .bb-wall-card--active .bb-x-right .reply-input textarea.content-edit', { scrollIntoView: false });
  await sleep(450);

  const compactState = await evalJs(`(() => {
    const wheel = document.querySelector('.bb-sticker-wheel');
    const backdrop = document.querySelector('.bb-notice-dialog-backdrop.bb-open');
    const ta = backdrop?.querySelector('.bb-wall-card--active .bb-x-right .reply-input textarea.content-edit');
    const replyInput = ta?.closest('.reply-input');
    if (!wheel || !backdrop || !replyInput) return null;
    const wr = wheel.getBoundingClientRect();
    const rr = replyInput.getBoundingClientRect();
    const items = Array.from(wheel.querySelectorAll('.bb-sw-item')).map((el) => {
      const r = el.getBoundingClientRect();
      return {
        idx: Number(el.dataset.swIdx),
        key: el.dataset.stickerKey,
        isCenter: el.classList.contains('is-center'),
        opacity: Number(getComputedStyle(el).opacity),
        top: Math.round(r.top),
        bottom: Math.round(r.bottom)
      };
    });
    const visibleItems = items.filter((i) => i.opacity > 0.5).sort((a, b) => a.idx - b.idx);
    return {
      isOpen: wheel.classList.contains('bb-open') && !wheel.hidden,
      mode: wheel.dataset.swMode,
      loaded: Number(wheel.dataset.swLoaded),
      visibleCount: visibleItems.length,
      wheelZ: Number(getComputedStyle(wheel).zIndex),
      backdropZ: Number(getComputedStyle(backdrop).zIndex),
      wheelBottom: Math.round(wr.bottom),
      replyTop: Math.round(rr.top),
      centerTop: visibleItems.find((i) => i.isCenter)?.top ?? null,
      leftOuterTop: visibleItems[0]?.top ?? null,
      rightOuterTop: visibleItems[visibleItems.length - 1]?.top ?? null
    };
  })()`);

  assert(compactState && compactState.isOpen === true, 'Sticker wheel opened inside Quick Preview Card comment box', compactState);
  assert(compactState.mode === 'compact', 'Quick Preview Card uses compact profile', compactState);
  assert(compactState.visibleCount === 5, 'Compact arc displays 5 visible bubbles (2L + C + 2R)', compactState);
  assert(compactState.wheelZ > compactState.backdropZ, 'Wheel z-index sits cleanly above Quick Preview Dialog backdrop', compactState);
  assert(compactState.wheelBottom <= compactState.replyTop, 'Compact wheel sits cleanly above preview card comment input', compactState);
  assert(
    compactState.centerTop !== null &&
      compactState.leftOuterTop !== null &&
      compactState.centerTop + 12 < compactState.leftOuterTop &&
      Math.abs(compactState.leftOuterTop - compactState.rightOuterTop) <= 3,
    'Compact arc forms a symmetric convex arch',
    compactState
  );

  await screenshot('harness/.artifacts/wheel_preview_card_dark.png');

  // Click center bubble inside preview card -> inserts into preview card's textarea!
  await realClick('.bb-sticker-wheel .bb-sw-item.is-center', { scrollIntoView: false });
  await sleep(220);
  const previewPickedVal = await evalJs(`document.querySelector('.bb-notice-dialog-backdrop.bb-open .bb-wall-card--active .bb-x-right .reply-input textarea.content-edit')?.value || ''`);
  assert(previewPickedVal.includes('https://im.bahamut.com.tw/sticker/'), 'Clicking bubble inside Quick Preview Card inserts sticker URL into preview textarea', { previewPickedVal });

  // Closing the Quick Preview Dialog must automatically close the wheel too
  await realClick('.bb-notice-dialog-backdrop.bb-open .bb-wall-card--active button[aria-label="關閉"]', { scrollIntoView: false });
  await sleep(300);
  const wheelAfterDialogClose = await evalJs(`Boolean(document.querySelector('.bb-sticker-wheel')?.classList.contains('bb-open'))`);
  assert(wheelAfterDialogClose === false, 'Closing Quick Preview Dialog automatically closes sticker wheel');

  // Clean up test storage
  await evalExt(`new Promise((resolve) => {
    chrome.storage.local.remove([
      'bb_favorite_stickers_v1', 'bb_favorite_stickers_meta_v1',
      'bb_recent_stickers_v1', 'bb_recent_stickers_meta_v1',
      'bb_sticker_names_v1', 'bb_sticker_names_meta_v1'
    ], () => resolve(true));
  })`);
  await evalJs(`(() => {
    localStorage.removeItem('bb_favorite_stickers_mirror_v1');
    localStorage.removeItem('bb_recent_stickers_mirror_v1');
    localStorage.removeItem('bb_sticker_names_mirror_v1');
  })()`);

  return { passed: checks.length, checks };
}
