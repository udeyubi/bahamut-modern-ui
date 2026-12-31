/**
 * E2E Verification Script for Sticky Thread Title Bar Drag-Selection & Scroll Stability
 * Target: https://forum.gamer.com.tw/C.php?bsn=60111&snA=105005
 *
 * Verifies:
 *  1. At scrollY=0: sticky title bar is hidden (pointer-events: none), #BH-menu-path visible.
 *  2. At scrollY=1500:
 *     - .c-fixed-header--scroll.bb-header-slot uses position: fixed aligned to #BH-menu-path
 *       left/width at top:44px (z-index 89 < #BH-menu-path 90).
 *     - Real CDP drag L->R across .title selects title text with 0px scroll jump.
 *     - Real CDP drag R->L with upward drift selects title text with 0px scroll jump and
 *       never selects #BH-menu-path text.
 *     - Screenshot captured with active title text selection for visual audit.
 *  3. Scroll up (1500 -> 1200): #BH-menu-path slides back down over title bar (topmost via elementsFromPoint).
 *  4. Scroll to top (0): title bar hides cleanly across 50/150/400ms samples.
 *  5. Viewport resize while scrolled down: left & width stay aligned with #BH-menu-path (+/- 1px).
 */
export default async function run({ cdp, evalJs, screenshot, sleep }) {
  const checks = [];
  const assert = (cond, msg, detail = null) => {
    if (!cond) {
      throw new Error(`ASSERT FAIL: ${msg}${detail ? ' | ' + JSON.stringify(detail) : ''}`);
    }
    checks.push({ pass: true, msg });
  };

  await sleep(500);

  // 1. Initial top-of-page state
  const topState = await evalJs(`(() => {
    const fixed = document.querySelector('.c-fixed-header--scroll.bb-header-slot');
    const cs = fixed ? getComputedStyle(fixed) : null;
    return {
      scrollY: window.scrollY,
      hasFixed: Boolean(fixed),
      isShown: Boolean(fixed?.classList.contains('bb-show')),
      pos: cs?.position,
      pe: cs?.pointerEvents,
      opacity: cs ? Number(cs.opacity) : null
    };
  })()`);
  assert(topState.hasFixed && topState.pos === 'fixed', 'Sticky title bar uses position: fixed', topState);
  assert(!topState.isShown && topState.pe === 'none' && topState.opacity === 0, 'Sticky title bar starts hidden at scrollY=0', topState);

  // 2. Scroll down -> title bar appears aligned with #BH-menu-path
  await evalJs(`window.scrollTo(0, 1500)`);
  await sleep(350);

  const scrolledState = await evalJs(`(() => {
    const menu = document.getElementById('BH-menu-path');
    const fixed = document.querySelector('.c-fixed-header--scroll.bb-header-slot');
    const title = fixed?.querySelector('.c-menu__scrolldown .title');
    const mr = menu?.getBoundingClientRect();
    const fr = fixed?.getBoundingClientRect();
    const tr = title?.getBoundingClientRect();
    const fcs = fixed ? getComputedStyle(fixed) : null;
    const mcs = menu ? getComputedStyle(menu) : null;
    const tcs = title ? getComputedStyle(title) : null;
    return {
      scrollY: window.scrollY,
      shown: Boolean(fixed?.classList.contains('bb-show')),
      fixedZ: Number(fcs?.zIndex),
      menuZ: Number(mcs?.zIndex),
      menuLeft: mr ? Math.round(mr.left) : null,
      menuWidth: mr ? Math.round(mr.width) : null,
      menuTop: mr ? Math.round(mr.top) : null,
      fixedLeft: fr ? Math.round(fr.left) : null,
      fixedWidth: fr ? Math.round(fr.width) : null,
      fixedTop: fr ? Math.round(fr.top) : null,
      fixedHeight: fr ? Math.round(fr.height) : null,
      titleUserSelect: tcs?.userSelect,
      menuUserSelect: mcs?.userSelect,
      titleRect: tr ? { x: Math.round(tr.left), y: Math.round(tr.top), w: Math.round(tr.width), h: Math.round(tr.height) } : null,
      titleText: title?.textContent?.trim() || ''
    };
  })()`);

  assert(scrolledState.shown, 'Title bar shows when scrolled down', scrolledState);
  assert(scrolledState.fixedZ === 89 && scrolledState.menuZ === 90, 'Layering kept: title bar (89) behind #BH-menu-path (90)', scrolledState);
  assert(
    Math.abs(scrolledState.fixedLeft - scrolledState.menuLeft) <= 1 &&
      Math.abs(scrolledState.fixedWidth - scrolledState.menuWidth) <= 1 &&
      scrolledState.fixedTop === 44 &&
      scrolledState.fixedHeight === 40,
    'Fixed title bar aligns exactly with #BH-menu-path horizontal slot at top:44px',
    scrolledState
  );
  assert(scrolledState.titleUserSelect === 'text' && scrolledState.menuUserSelect === 'none', 'Title is selectable while tucked #BH-menu-path has user-select: none', scrolledState);

  // 2a. Real CDP drag L->R across title
  const tr = scrolledState.titleRect;
  const startX = tr.x + 15;
  const endX = tr.x + Math.min(240, tr.w - 20);
  const midY = tr.y + Math.round(tr.h / 2);

  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: startX, y: midY });
  await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: startX, y: midY, button: 'left', clickCount: 1 });
  for (let step = 1; step <= 10; step++) {
    const x = Math.round(startX + ((endX - startX) * step) / 10);
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y: midY, button: 'left', buttons: 1 });
    await sleep(30);
  }
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: endX, y: midY, button: 'left', clickCount: 1 });
  await sleep(250);

  const dragLR = await evalJs(`(() => {
    const sel = window.getSelection();
    const titleEl = document.querySelector('.c-fixed-header--scroll .c-menu__scrolldown .title');
    return {
      scrollY: window.scrollY,
      selectedText: sel ? sel.toString() : '',
      anchorInsideTitle: Boolean(sel?.anchorNode && titleEl?.contains(sel.anchorNode)),
      focusInsideTitle: Boolean(sel?.focusNode && titleEl?.contains(sel.focusNode))
    };
  })()`);

  assert(Math.abs(dragLR.scrollY - 1500) <= 2, 'L->R drag selection causes 0px scroll jump', dragLR);
  assert(
    dragLR.selectedText.length >= 4 &&
      scrolledState.titleText.includes(dragLR.selectedText.trim()) &&
      !dragLR.selectedText.includes('文章列表') &&
      !dragLR.selectedText.includes('精華區'),
    'L->R drag selects actual thread title text (not #BH-menu-path)',
    { dragLR, titleText: scrolledState.titleText }
  );
  assert(dragLR.anchorInsideTitle && dragLR.focusInsideTitle, 'Selection range stays cleanly inside .title', dragLR);

  await screenshot('harness/.artifacts/verify_sticky_title_selected.png');

  // 2b. Real CDP drag R->L drifting upward toward y=44 edge
  await evalJs(`window.getSelection()?.removeAllRanges()`);
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: endX, y: midY });
  await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: endX, y: midY, button: 'left', clickCount: 1 });
  for (let step = 1; step <= 10; step++) {
    const x = Math.round(endX - ((endX - startX) * step) / 10);
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y: midY - 12, button: 'left', buttons: 1 });
    await sleep(35);
  }
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: startX, y: midY - 12, button: 'left', clickCount: 1 });
  await sleep(250);

  const dragRL = await evalJs(`(() => ({
    scrollY: window.scrollY,
    selectedText: window.getSelection()?.toString() || ''
  }))()`);
  assert(Math.abs(dragRL.scrollY - 1500) <= 2, 'R->L upward-drift drag causes 0px scroll jump', dragRL);
  assert(
    dragRL.selectedText.length >= 4 &&
      scrolledState.titleText.includes(dragRL.selectedText.trim()) &&
      !dragRL.selectedText.includes('測試區') &&
      !dragRL.selectedText.includes('板規'),
    'R->L upward-drift drag selects only thread title (never #BH-menu-path)',
    dragRL
  );

  await evalJs(`window.getSelection()?.removeAllRanges()`);

  // 3. Scroll UP (1500 -> 1200): #BH-menu-path slides back down over title bar
  await evalJs(`window.scrollTo(0, 1200)`);
  await sleep(300);
  const scrollUpState = await evalJs(`(() => {
    const menu = document.getElementById('BH-menu-path');
    const mr = menu.getBoundingClientRect();
    const topEl = document.elementsFromPoint(Math.round(mr.left + 120), Math.round(mr.top + 20))[0];
    return {
      menuTop: Math.round(mr.top),
      menuCoversTitle: Boolean(topEl && menu.contains(topEl)),
      topTag: topEl ? topEl.tagName + '.' + (topEl.className || '') : null
    };
  })()`);
  assert(scrollUpState.menuTop === 44 && scrollUpState.menuCoversTitle, 'Scrolling up slides #BH-menu-path cleanly over title bar', scrollUpState);

  // 4. Viewport resize while scrolled down -> geometry stays aligned
  await evalJs(`window.scrollTo(0, 1600)`);
  await sleep(250);
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: 1180,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false
  });
  await sleep(300);
  const resizedState = await evalJs(`(() => {
    const mr = document.getElementById('BH-menu-path').getBoundingClientRect();
    const fr = document.querySelector('.c-fixed-header--scroll.bb-header-slot').getBoundingClientRect();
    return {
      menuLeft: Math.round(mr.left),
      menuWidth: Math.round(mr.width),
      fixedLeft: Math.round(fr.left),
      fixedWidth: Math.round(fr.width)
    };
  })()`);
  assert(
    Math.abs(resizedState.fixedLeft - resizedState.menuLeft) <= 1 &&
      Math.abs(resizedState.fixedWidth - resizedState.menuWidth) <= 1,
    'Viewport resize keeps fixed title bar aligned with #BH-menu-path (+/- 1px)',
    resizedState
  );

  // Restore viewport
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: 1440,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false
  });
  await sleep(200);

  // 5. Scroll back to top (0): title bar hides cleanly across 50/150/400ms samples
  await evalJs(`window.scrollTo(0, 0)`);
  const topSamples = [];
  for (const ms of [50, 150, 400]) {
    await sleep(ms === 50 ? 50 : ms === 150 ? 100 : 250);
    topSamples.push(
      await evalJs(`(() => {
        const fixed = document.querySelector('.c-fixed-header--scroll.bb-header-slot');
        return {
          shown: Boolean(fixed?.classList.contains('bb-show')),
          pe: fixed ? getComputedStyle(fixed).pointerEvents : null
        };
      })()`)
    );
  }
  assert(topSamples.every((s) => !s.shown && s.pe === 'none'), 'Scrolling back to top cleanly hides title bar across 50/150/400ms samples', topSamples);

  return { passed: checks.length, checks };
}
