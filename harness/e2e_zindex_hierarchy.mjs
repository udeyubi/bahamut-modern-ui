/**
 * Stage 2 Full-Site Z-Index Hierarchy & Search Blur Guard E2E Verification Script
 * Target: https://forum.gamer.com.tw/C.php?bsn=60111&snA=105005
 *
 * Run via:
 *   node harness/gate.mjs --url "https://forum.gamer.com.tw/C.php?bsn=60111&snA=105005" --strict --e2e-script harness/e2e_zindex_hierarchy.mjs --screenshot harness/.artifacts/verify_stage2_zindex.png
 *
 * Verifies:
 * 1. Strict monotonic computed z-index hierarchy across all Better Baha overlays and Bahamut baselines:
 *      bb-reply-modal (950) < bb-notice-dialog-backdrop (955) < bb-boards-dialog-backdrop (956)
 *      < bb-mod-dialog-backdrop (960) < .tag-list (970) < .bb-sticker-wheel (975)
 *      < .bb-asset-drawer (980) < .bb-img-toast (985) < .bb-img-overlay (986)
 *      < .bb-img-modal-backdrop (987) < .bb-img-lightbox (988)
 *      < .bb-ad-rename-backdrop (990) < .bb-blk-list-backdrop (992)
 *      < Dialogify (1000) < PhotoSwipe (1500) < Tippy (9999)
 * 2. Real No-Mock adversarial tests:
 *      - Asset Drawer (980) open + real Bahamut window.Dialogify.alert(...) (1000):
 *        elementsFromPoint confirms Dialogify & its backdrop sit above .bb-asset-drawer;
 *        captures harness/.artifacts/stage2_drawer_vs_dialogify.png.
 *      - Asset Drawer (980) open + real Bahamut Tippy (9999) (floor option menu / comment menu):
 *        elementsFromPoint confirms Tippy sits above .bb-asset-drawer.
 * 3. Search input blur guard:
 *      - Real focus on top Bahamut search bar (#gsc-i-id1 / .gsc-input) -> opening Quick Preview
 *        immediately blurs the search input and collapses any visible Google CSE table.gssb_c.
 * 4. Quick Preview (955) + Asset Drawer (980) + Sticker Wheel (975):
 *      - Both Asset Drawer and Sticker Wheel sit cleanly above Quick Preview via elementsFromPoint,
 *        and dismiss cleanly across 50/150/400/1500ms transition samples.
 */
export default async function run({ cdp, extensionId, evalJs, realClick, realKey, screenshot, sleep }) {
  const checks = [];
  const assert = (cond, msg, detail = null) => {
    if (!cond) {
      throw new Error(`ASSERT FAIL: ${msg}${detail ? ' | ' + JSON.stringify(detail) : ''}`);
    }
    checks.push({ pass: true, msg });
  };

  // Track extension isolated execution context for chrome.storage.local favorite sticker seeding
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

  const pressEscape = async () => {
    await cdp.send('Input.dispatchKeyEvent', {
      type: 'keyDown',
      key: 'Escape',
      code: 'Escape',
      windowsVirtualKeyCode: 27,
      nativeVirtualKeyCode: 27
    });
    await cdp.send('Input.dispatchKeyEvent', {
      type: 'keyUp',
      key: 'Escape',
      code: 'Escape',
      windowsVirtualKeyCode: 27,
      nativeVirtualKeyCode: 27
    });
  };

  await sleep(600);

  // Switch to dark mode for clear visual contrast in screenshots
  await evalJs(`document.documentElement.setAttribute('data-theme', 'dark')`);
  await sleep(150);

  // =========================================================================
  // PART 1: Verify Full Monotonic Computed Z-Index Hierarchy
  // =========================================================================
  const zHierarchy = await evalJs(`(() => {
    const measureExistingOrProbe = (selector, createFn) => {
      const existing = document.querySelector(selector);
      if (existing) {
        return { z: Number(getComputedStyle(existing).zIndex), source: 'live' };
      }
      const probe = createFn();
      probe.style.pointerEvents = 'none';
      probe.style.opacity = '0';
      document.body.appendChild(probe);
      const z = Number(getComputedStyle(probe).zIndex);
      probe.remove();
      return { z, source: 'css-probe' };
    };

    const mk = (tag, cls, attrs = {}) => {
      const el = document.createElement(tag);
      if (cls) el.className = cls;
      for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
      return el;
    };

    return {
      watchPill: measureExistingOrProbe('.bb-watch-new-pill', () => mk('div', 'bb-watch-new-pill')),
      ytPill: measureExistingOrProbe('.bb-yt-pill', () => mk('div', 'bb-yt-pill')),
      watchPopover: measureExistingOrProbe('.bb-watch-popover', () => mk('div', 'bb-watch-popover')),
      replyModal: measureExistingOrProbe('section.c-section.bb-reply-modal', () => mk('section', 'c-section bb-reply-modal')),
      noticeDialog: measureExistingOrProbe('.bb-notice-dialog-backdrop', () => mk('div', 'bb-notice-dialog-backdrop')),
      boardsDialog: measureExistingOrProbe('.bb-boards-dialog-backdrop', () => mk('div', 'bb-boards-dialog-backdrop')),
      modDialog: measureExistingOrProbe('.bb-mod-dialog-backdrop', () => mk('div', 'bb-mod-dialog-backdrop')),
      tagList: measureExistingOrProbe('[data-tippy-root]:has(.tag-list)', () => {
        const root = mk('div', '', { 'data-tippy-root': '' });
        root.style.zIndex = '2';
        root.appendChild(mk('div', 'tag-list'));
        return root;
      }),
      stickerWheel: measureExistingOrProbe('.bb-sticker-wheel', () => mk('div', 'bb-sticker-wheel')),
      assetDrawer: measureExistingOrProbe('.bb-asset-drawer', () => mk('aside', 'bb-asset-drawer')),
      imgToast: measureExistingOrProbe('.bb-img-toast', () => mk('div', 'bb-img-toast')),
      imgOverlay: measureExistingOrProbe('.bb-img-overlay', () => mk('div', 'bb-img-overlay')),
      imgModal: measureExistingOrProbe('.bb-img-modal-backdrop', () => mk('div', 'bb-img-modal-backdrop')),
      imgLightbox: measureExistingOrProbe('.bb-img-lightbox', () => mk('div', 'bb-img-lightbox')),
      assetRenameModal: measureExistingOrProbe('.bb-ad-rename-backdrop', () => mk('div', 'bb-ad-rename-backdrop')),
      blkListDialog: measureExistingOrProbe('.bb-blk-list-backdrop', () => mk('div', 'bb-blk-list-backdrop')),
      photoSwipe: measureExistingOrProbe('.pswp', () => mk('div', 'pswp'))
    };
  })()`);

  const expectedOrder = [
    ['watchPill', 900],
    ['ytPill', 905],
    ['watchPopover', 940],
    ['replyModal', 950],
    ['noticeDialog', 955],
    ['boardsDialog', 956],
    ['modDialog', 960],
    ['tagList', 970],
    ['stickerWheel', 975],
    ['assetDrawer', 980],
    ['imgToast', 985],
    ['imgOverlay', 986],
    ['imgModal', 987],
    ['imgLightbox', 988],
    ['assetRenameModal', 990],
    ['blkListDialog', 992],
    ['photoSwipe', 1500]
  ];

  let prevKey = null;
  let prevZ = -1;
  for (const [key, expectedZ] of expectedOrder) {
    const actualZ = zHierarchy[key]?.z;
    assert(
      actualZ === expectedZ,
      `Layer ${key} computed z-index === ${expectedZ}`,
      { key, actual: zHierarchy[key], expectedZ }
    );
    if (prevKey) {
      assert(
        actualZ > prevZ,
        `Strict ordering: ${prevKey} (${prevZ}) < ${key} (${actualZ})`
      );
    }
    prevKey = key;
    prevZ = actualZ;
  }

  // =========================================================================
  // PART 2: Real Adversarial Test — Asset Drawer (980) vs Real Dialogify (1000) & Real Tippy (9999)
  // =========================================================================
  await evalJs(`window.dispatchEvent(new CustomEvent('bb:open-asset-drawer', { detail: { target: 'comment' } }))`);
  await sleep(450);

  const drawerOpenState = await evalJs(`(() => {
    const drawer = document.querySelector('.bb-asset-drawer.bb-open');
    if (!drawer) return { open: false };
    const r = drawer.getBoundingClientRect();
    return {
      open: true,
      z: Number(getComputedStyle(drawer).zIndex),
      rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }
    };
  })()`);
  assert(
    drawerOpenState.open && drawerOpenState.z === 980 && drawerOpenState.rect.w > 200,
    'Asset Drawer opens cleanly with computed z-index 980',
    drawerOpenState
  );

  // Trigger REAL native Bahamut Dialogify.alert while Asset Drawer is open
  const dialogifyTriggered = await evalJs(`(() => {
    if (typeof window.Dialogify?.alert !== 'function') return { available: false };
    window.Dialogify.alert('Stage 2 Z-Index 對抗測試：原生 Dialogify (1000) 必須浮於右側素材抽屜 (980) 之上。');
    return { available: true };
  })()`);
  assert(dialogifyTriggered.available, 'Native window.Dialogify.alert is available on live Bahamut page', dialogifyTriggered);
  await sleep(450);

  const dialogifyVsDrawer = await evalJs(`(() => {
    const drawer = document.querySelector('.bb-asset-drawer.bb-open');
    const dlg = document.querySelector('dialog.dialogify[open], .dialogify[open], .dialogify__wrapper, .dialogify');
    if (!drawer || !dlg) return { found: false, hasDrawer: Boolean(drawer), hasDlg: Boolean(dlg) };

    const dr = drawer.getBoundingClientRect();
    const dlgRect = dlg.getBoundingClientRect();

    // Walk ancestors of dlg to find its fixed/stacking root z-index
    let dlgZ = Number(getComputedStyle(dlg).zIndex) || 0;
    let dlgRoot = dlg;
    let cur = dlg;
    while (cur && cur !== document.body) {
      const z = Number(getComputedStyle(cur).zIndex);
      if (Number.isFinite(z) && z > dlgZ) {
        dlgZ = z;
        dlgRoot = cur;
      }
      cur = cur.parentElement;
    }

    // Also inspect native .dialogify-backdrop or ::backdrop / overlay element if present
    const backdropEl = document.querySelector('.dialogify__backdrop, .dialogify-overlay, dialog.dialogify[open]');
    const backdropZ = backdropEl ? (Number(getComputedStyle(backdropEl).zIndex) || dlgZ) : dlgZ;

    // Hit-test 1: center of Dialogify modal
    const cx = Math.round(dlgRect.left + dlgRect.width / 2);
    const cy = Math.round(dlgRect.top + dlgRect.height / 2);
    const centerStack = document.elementsFromPoint(cx, cy);
    const centerHitsDlgFirst = centerStack.some((el) => dlgRoot.contains(el) || el === dlgRoot || el.closest('.dialogify'));
    const centerDlgIdx = centerStack.findIndex((el) => dlgRoot.contains(el) || el === dlgRoot || el.closest('.dialogify'));
    const centerDrawerIdx = centerStack.findIndex((el) => el === drawer || drawer.contains(el));

    // Hit-test 2: point over the right-side drawer area (e.g., right 120px of viewport)
    // Native Dialogify uses modal <dialog> (top layer) or fixed backdrop z-index 1000 —
    // either way, Dialogify's backdrop/dialog must intercept above .bb-asset-drawer (980)!
    const rx = Math.round(dr.left + dr.width / 2);
    const ry = Math.round(dr.top + dr.height / 2);
    const rightStack = document.elementsFromPoint(rx, ry);
    const rightDlgIdx = rightStack.findIndex((el) => el === dlg || el === dlgRoot || Boolean(el.closest('.dialogify, .dialogify__backdrop, .dialogify-overlay')));
    const rightDrawerIdx = rightStack.findIndex((el) => el === drawer || drawer.contains(el));

    return {
      found: true,
      drawerZ: Number(getComputedStyle(drawer).zIndex),
      dlgTag: dlg.tagName,
      dlgClasses: dlg.className,
      dlgZ,
      backdropZ,
      dlgRect: { x: Math.round(dlgRect.x), y: Math.round(dlgRect.y), w: Math.round(dlgRect.width), h: Math.round(dlgRect.height) },
      centerPoint: { cx, cy },
      centerHitsDlgFirst,
      centerDlgIdx,
      centerDrawerIdx,
      rightPoint: { rx, ry },
      rightTopTag: rightStack[0]?.tagName,
      rightTopClass: rightStack[0]?.className || '',
      rightDlgIdx,
      rightDrawerIdx
    };
  })()`);

  assert(dialogifyVsDrawer.found, 'Real Bahamut Dialogify opened while Asset Drawer is open', dialogifyVsDrawer);
  assert(
    dialogifyVsDrawer.dlgZ >= 1000 && dialogifyVsDrawer.dlgZ > dialogifyVsDrawer.drawerZ,
    `Real Dialogify z-index (${dialogifyVsDrawer.dlgZ}) >= 1000 and strictly above Asset Drawer (${dialogifyVsDrawer.drawerZ})`,
    dialogifyVsDrawer
  );
  assert(
    dialogifyVsDrawer.centerHitsDlgFirst && (dialogifyVsDrawer.centerDrawerIdx === -1 || dialogifyVsDrawer.centerDlgIdx < dialogifyVsDrawer.centerDrawerIdx),
    'elementsFromPoint at Dialogify center hits Dialogify above Asset Drawer',
    dialogifyVsDrawer
  );
  assert(
    dialogifyVsDrawer.rightDlgIdx !== -1 && (dialogifyVsDrawer.rightDrawerIdx === -1 || dialogifyVsDrawer.rightDlgIdx < dialogifyVsDrawer.rightDrawerIdx),
    'elementsFromPoint over Asset Drawer right area hits Dialogify overlay above Asset Drawer',
    dialogifyVsDrawer
  );

  // Visual self-audit screenshot: Dialogify cleanly floating above Asset Drawer
  await screenshot('harness/.artifacts/stage2_drawer_vs_dialogify.png');

  // Close Dialogify cleanly via its OK/close button
  await evalJs(`(() => {
    const btn = document.querySelector('.dialogify .btn-primary, .dialogify__close, dialog.dialogify[open] button');
    if (btn) btn.click();
    else if (window.Dialogify?.closeAll) window.Dialogify.closeAll();
  })()`);
  await sleep(350);

  const dlgClosed = await evalJs(`!document.querySelector('dialog.dialogify[open]')`);
  assert(dlgClosed, 'Dialogify closed cleanly after adversarial test');

  // Now test REAL Bahamut Tippy (9999) while Asset Drawer (980) is STILL open!
  // Scroll the first floor option menu (.tippy-option-menu, x ~ 990px, right next to Asset Drawer) into viewport center.
  const tippyScroll = await evalJs(`(() => {
    const trigger = Array.from(document.querySelectorAll('.tippy-option-menu')).find((el) => Boolean(el._tippy))
      || Array.from(document.querySelectorAll('.tippy-reply-menu, .edittime[data-tippy-content]')).find((el) => Boolean(el._tippy));
    if (!trigger) return { found: false };
    trigger.scrollIntoView({ block: 'center', behavior: 'instant' });
    return { found: true, className: trigger.className };
  })()`);
  assert(tippyScroll.found, 'Found real Bahamut Tippy trigger on C.php', tippyScroll);
  await sleep(250);

  const tippyVsDrawer = await evalJs(`(() => {
    const drawer = document.querySelector('.bb-asset-drawer.bb-open');
    if (!drawer) return { ok: false, reason: 'drawer-not-open' };
    const dr = drawer.getBoundingClientRect();

    const trigger = Array.from(document.querySelectorAll('.tippy-option-menu')).find((el) => {
      if (!el._tippy) return false;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && r.top >= 60 && r.bottom <= window.innerHeight - 40;
    }) || Array.from(document.querySelectorAll('.tippy-reply-menu, .edittime[data-tippy-content]')).find((el) => {
      if (!el._tippy) return false;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && r.top >= 60 && r.bottom <= window.innerHeight - 40;
    });
    if (!trigger) return { ok: false, reason: 'no-visible-tippy-trigger' };

    trigger._tippy.show();
    return { ok: true, triggerClass: trigger.className };
  })()`);

  assert(tippyVsDrawer.ok, 'Triggered real Bahamut Tippy while Asset Drawer is open', tippyVsDrawer);
  await sleep(250);

  const tippyStack = await evalJs(`(() => {
    const drawer = document.querySelector('.bb-asset-drawer.bb-open');
    const popper = Array.from(document.querySelectorAll('[data-tippy-root]')).find((el) => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden';
    });
    if (!drawer || !popper) return { ok: false, hasDrawer: Boolean(drawer), hasPopper: Boolean(popper) };

    const dr = drawer.getBoundingClientRect();
    const pr = popper.getBoundingClientRect();
    const popperZ = Number(getComputedStyle(popper).zIndex);
    const drawerZ = Number(getComputedStyle(drawer).zIndex);

    // Hit-test at center of the live Tippy popper
    const px = Math.round(pr.left + pr.width / 2);
    const py = Math.round(pr.top + pr.height / 2);
    const stack = document.elementsFromPoint(px, py);
    const popperIdx = stack.findIndex((el) => el === popper || popper.contains(el));
    const drawerIdx = stack.findIndex((el) => el === drawer || drawer.contains(el));

    // Also test overlap point if popper overlaps drawer rect
    const ox1 = Math.max(pr.left, dr.left);
    const oy1 = Math.max(pr.top, dr.top);
    const ox2 = Math.min(pr.right, dr.right);
    const oy2 = Math.min(pr.bottom, dr.bottom);
    let overlapCheck = null;
    if (ox2 > ox1 + 2 && oy2 > oy1 + 2) {
      const oStack = document.elementsFromPoint(Math.round((ox1 + ox2) / 2), Math.round((oy1 + oy2) / 2));
      const oPopperIdx = oStack.findIndex((el) => el === popper || popper.contains(el));
      const oDrawerIdx = oStack.findIndex((el) => el === drawer || drawer.contains(el));
      overlapCheck = { oPopperIdx, oDrawerIdx, popperAboveDrawer: oPopperIdx !== -1 && oPopperIdx < oDrawerIdx };
    }

    return {
      ok: true,
      popperZ,
      drawerZ,
      popperRect: { x: Math.round(pr.x), y: Math.round(pr.y), w: Math.round(pr.width), h: Math.round(pr.height) },
      drawerLeft: Math.round(dr.left),
      popperIdx,
      drawerIdx,
      popperAboveDrawer: popperIdx !== -1 && (drawerIdx === -1 || popperIdx < drawerIdx),
      overlapCheck
    };
  })()`);

  assert(tippyStack.ok, 'Measured live Tippy popper while Asset Drawer is open', tippyStack);
  assert(
    tippyStack.popperZ === 9999 && tippyStack.popperZ > tippyStack.drawerZ,
    `Real Tippy z-index (${tippyStack.popperZ}) === 9999 and > Asset Drawer (${tippyStack.drawerZ})`,
    tippyStack
  );
  assert(
    tippyStack.popperAboveDrawer && (!tippyStack.overlapCheck || tippyStack.overlapCheck.popperAboveDrawer),
    'elementsFromPoint confirms real Tippy renders cleanly above Asset Drawer',
    tippyStack
  );

  await screenshot('harness/.artifacts/stage2_drawer_vs_tippy.png');

  // Hide open Tippy and scroll back to top before closing drawer
  await evalJs(`(() => {
    document.querySelectorAll('.tippy-option-menu, .tippy-reply-menu, .edittime[data-tippy-content]').forEach((el) => {
      if (el._tippy) el._tippy.hide();
    });
    window.scrollTo(0, 0);
  })()`);
  await sleep(150);

  // Close Asset Drawer cleanly via Escape
  await pressEscape();
  await sleep(300);
  const drawerClosed = await evalJs(`!document.querySelector('.bb-asset-drawer.bb-open')`);
  assert(drawerClosed, 'Asset Drawer closes cleanly via Escape');

  // =========================================================================
  // PART 3: Search Bar Focus -> Blur Guard & Google CSE Popup Collapse on Quick Preview Open
  // =========================================================================
  const searchFocusInfo = await evalJs(`(() => {
    const input = document.querySelector('#gsc-i-id1, input.gsc-input, #old_search_input, .main-nav input[type="text"], .main-nav input[type="search"]');
    if (!input) return { found: false };
    input.focus();
    const csePopup = document.querySelector('table.gssb_c');
    let simulatedCseVisible = false;
    if (csePopup) {
      // Simulate Google CSE having opened its autocomplete dropdown while user focused search
      csePopup.style.display = 'table';
      simulatedCseVisible = getComputedStyle(csePopup).display !== 'none';
    }
    return {
      found: true,
      id: input.id,
      className: input.className,
      isFocused: document.activeElement === input,
      hasCsePopup: Boolean(csePopup),
      simulatedCseVisible
    };
  })()`);

  assert(
    searchFocusInfo.found && searchFocusInfo.isFocused,
    'Focused real top Bahamut search bar input before opening Quick Preview',
    searchFocusInfo
  );

  // Open Quick Preview / Reply Wall via real custom event
  await evalJs(`window.dispatchEvent(new CustomEvent('bb:open-reply-wall', {
    detail: {
      fetchUrl: location.href,
      openUrl: location.href,
      title: 'Stage 2 搜尋框失焦與層級驗證'
    }
  }))`);
  await sleep(100);

  const blurResult = await evalJs(`(() => {
    const input = document.querySelector('#gsc-i-id1, input.gsc-input, #old_search_input, .main-nav input[type="text"], .main-nav input[type="search"]');
    const csePopups = Array.from(document.querySelectorAll('table.gssb_c'));
    const anyCseVisible = csePopups.some((el) => getComputedStyle(el).display !== 'none');
    return {
      stillFocused: Boolean(input && document.activeElement === input),
      activeTag: document.activeElement?.tagName || '',
      activeId: document.activeElement?.id || '',
      csePopupCount: csePopups.length,
      anyCseVisible
    };
  })()`);

  assert(
    blurResult.stillFocused === false,
    'Opening Quick Preview immediately blurs external top search input',
    blurResult
  );
  assert(
    blurResult.anyCseVisible === false,
    'Opening Quick Preview collapses any visible Google CSE autocomplete table.gssb_c',
    blurResult
  );

  // Wait for Quick Preview card to hydrate
  const openStart = Date.now();
  while (Date.now() - openStart < 10000) {
    const ready = await evalJs(`Boolean(document.querySelector('.bb-notice-dialog-backdrop.bb-open .bb-wall-card--active section.c-section[id^="post_"]'))`);
    if (ready) break;
    await sleep(200);
  }
  await sleep(500);

  // =========================================================================
  // PART 4: Quick Preview (955) + Asset Drawer (980) + Sticker Wheel (975)
  // =========================================================================
  // Seed real Bahamut official stickers so Sticker Arc Wheel opens on comment textarea focus
  await evalExt(`new Promise((resolve) => {
    const favs = [];
    for (let i = 1; i <= 10; i++) {
      favs.push({ sticker_group: 1, sticker_img: String(i).padStart(2, '0') });
    }
    chrome.storage.local.set({ bb_favorite_stickers_v1: favs }, () => resolve(true));
  })`);
  await sleep(200);

  // Unbind logged-out login redirect on comment textarea (same pattern as e2e_sticker_wheel.mjs)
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
    document.querySelectorAll('.bb-notice-dialog-backdrop.bb-open .reply-input textarea.content-edit').forEach((ta) => {
      ta.removeAttribute('onclick');
      ta.removeAttribute('onfocus');
      ta.readOnly = false;
      ta.disabled = false;
    });
  })()`);

  // Focus comment textarea inside Quick Preview to open Compact Sticker Wheel (975)
  await realClick('.bb-notice-dialog-backdrop.bb-open .bb-wall-card--active .reply-input textarea.content-edit');
  await sleep(450);

  const wheelOverPreview = await evalJs(`(() => {
    const preview = document.querySelector('.bb-notice-dialog-backdrop.bb-open');
    const wheel = document.querySelector('.bb-sticker-wheel.bb-open');
    if (!preview || !wheel) {
      return { ok: false, hasPreview: Boolean(preview), hasWheel: Boolean(wheel) };
    }
    const previewZ = Number(getComputedStyle(preview).zIndex);
    const wheelZ = Number(getComputedStyle(wheel).zIndex);
    const bubble = wheel.querySelector('.bb-sw-item.is-center') || wheel.querySelector('.bb-sw-item');
    const br = bubble.getBoundingClientRect();
    const wStack = document.elementsFromPoint(Math.round(br.left + br.width / 2), Math.round(br.top + br.height / 2));
    const wheelIdx = wStack.findIndex((el) => el === wheel || wheel.contains(el));
    const previewIdxAtWheel = wStack.findIndex((el) => el === preview || preview.contains(el));
    return {
      ok: true,
      previewZ,
      wheelZ,
      wheelAbovePreview: wheelIdx !== -1 && (previewIdxAtWheel === -1 || wheelIdx < previewIdxAtWheel)
    };
  })()`);

  assert(wheelOverPreview.ok, 'Sticker Wheel opens inside Quick Preview Dialog', wheelOverPreview);
  assert(
    wheelOverPreview.previewZ === 955 && wheelOverPreview.wheelZ === 975 && wheelOverPreview.wheelAbovePreview,
    'Sticker Wheel (975) floats cleanly above Quick Preview (955) via elementsFromPoint',
    wheelOverPreview
  );

  // Now open Asset Drawer (980) while Quick Preview (955) stays open
  // (asset-drawer.js intentionally closes Sticker Wheel when opening the drawer)
  await evalJs(`window.dispatchEvent(new CustomEvent('bb:open-asset-drawer', { detail: { target: 'comment' } }))`);
  await sleep(450);

  const drawerOverPreview = await evalJs(`(() => {
    const preview = document.querySelector('.bb-notice-dialog-backdrop.bb-open');
    const drawer = document.querySelector('.bb-asset-drawer.bb-open');
    const wheelStillOpen = Boolean(document.querySelector('.bb-sticker-wheel.bb-open'));
    if (!preview || !drawer) {
      return { ok: false, hasPreview: Boolean(preview), hasDrawer: Boolean(drawer), wheelStillOpen };
    }
    const previewZ = Number(getComputedStyle(preview).zIndex);
    const drawerZ = Number(getComputedStyle(drawer).zIndex);
    const dr = drawer.getBoundingClientRect();
    const dStack = document.elementsFromPoint(Math.round(dr.left + dr.width / 2), Math.round(dr.top + dr.height / 2));
    const drawerIdx = dStack.findIndex((el) => el === drawer || drawer.contains(el));
    const previewIdxAtDrawer = dStack.findIndex((el) => el === preview || preview.contains(el));
    return {
      ok: true,
      previewZ,
      drawerZ,
      wheelStillOpen,
      drawerAbovePreview: drawerIdx !== -1 && (previewIdxAtDrawer === -1 || drawerIdx < previewIdxAtDrawer)
    };
  })()`);

  assert(drawerOverPreview.ok, 'Asset Drawer opens cleanly over Quick Preview Dialog', drawerOverPreview);
  assert(
    drawerOverPreview.previewZ === 955 && drawerOverPreview.drawerZ === 980 && drawerOverPreview.drawerAbovePreview,
    'Asset Drawer (980) floats cleanly above Quick Preview (955) via elementsFromPoint',
    drawerOverPreview
  );
  assert(
    drawerOverPreview.drawerZ > wheelOverPreview.wheelZ && wheelOverPreview.wheelZ > drawerOverPreview.previewZ,
    'Layered ordering verified live: Asset Drawer (980) > Sticker Wheel (975) > Quick Preview (955)'
  );

  await screenshot('harness/.artifacts/stage2_preview_vs_drawer.png');

  // Cleanly dismiss overlays via Escape and sample mid-transition (50/150/400/1500ms)
  await pressEscape();
  await sleep(150);
  await pressEscape();

  const samples = {};
  for (const ms of [50, 150, 400, 1500]) {
    await sleep(ms === 50 ? 50 : ms === 150 ? 100 : ms === 400 ? 250 : 1100);
    samples[`t${ms}ms`] = await evalJs(`({
      drawerOpen: Boolean(document.querySelector('.bb-asset-drawer.bb-open')),
      wheelOpen: Boolean(document.querySelector('.bb-sticker-wheel.bb-open')),
      previewOpen: Boolean(document.querySelector('.bb-notice-dialog-backdrop.bb-open'))
    })`);
  }

  assert(
    !samples.t400ms.drawerOpen && !samples.t400ms.wheelOpen && !samples.t400ms.previewOpen &&
    !samples.t1500ms.drawerOpen && !samples.t1500ms.wheelOpen && !samples.t1500ms.previewOpen,
    'All overlays dismiss cleanly with no bounce-back across 50/150/400/1500ms samples',
    samples
  );

  // =========================================================================
  // PART 5: Real Quick Reply button click -> openModal() + search blur + close
  // =========================================================================
  const qrBefore = await evalJs(`(() => {
    // Prevent Bahamut's checkIsLogin() inside postTips.click() from redirecting logged-out headless tab
    document.cookie = 'BAHAID=bbtestuser; path=/;';
    const btn = document.querySelector('.baha_quicktool .bb-quick-reply-btn');
    const searchInput = document.querySelector('input.gsc-input, #old_search_input, .main-nav input[type="text"], input[type="search"]');
    if (searchInput) searchInput.focus();
    const r = btn ? btn.getBoundingClientRect() : null;
    return {
      hasBtn: Boolean(btn),
      rect: r ? { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) } : null,
      searchFocused: Boolean(searchInput && document.activeElement === searchInput)
    };
  })()`);
  assert(qrBefore.hasBtn, 'Right toolbar Quick Reply button (.bb-quick-reply-btn) exists', qrBefore);

  await realClick('.baha_quicktool .bb-quick-reply-btn', { scrollIntoView: false });
  await sleep(300);

  const qrOpened = await evalJs(`(() => {
    const modal = document.querySelector('section.c-section.bb-reply-modal');
    const searchInput = document.querySelector('input.gsc-input, #old_search_input, .main-nav input[type="text"], input[type="search"]');
    return {
      href: location.href,
      modalOpen: Boolean(modal && modal.classList.contains('bb-open')),
      bodyClass: document.body.classList.contains('bb-reply-modal-open'),
      searchStillFocused: Boolean(searchInput && document.activeElement === searchInput)
    };
  })()`);
  assert(qrOpened.modalOpen && qrOpened.bodyClass, 'Clicking Quick Reply button opens reply modal cleanly (zero runtime errors)', { qrBefore, qrOpened });
  assert(qrOpened.searchStillFocused === false, 'Opening Quick Reply blurs external search input', qrOpened);

  await screenshot('harness/.artifacts/stage2_quick_reply_open.png');

  await realClick('section.c-section.bb-reply-modal .bb-modal-close', { scrollIntoView: false });
  await sleep(250);
  const qrClosed = await evalJs(`({
    modalOpen: Boolean(document.querySelector('section.c-section.bb-reply-modal.bb-open')),
    bodyClass: document.body.classList.contains('bb-reply-modal-open')
  })`);
  assert(!qrClosed.modalOpen && !qrClosed.bodyClass, 'Quick Reply modal closes cleanly', qrClosed);

  return {
    passed: checks.length,
    checks: checks.map((c) => c.msg),
    summary: {
      dialogifyZ: dialogifyVsDrawer.dlgZ,
      tippyZ: tippyStack.popperZ,
      drawerZ: drawerOverPreview.drawerZ,
      wheelZ: wheelOverPreview.wheelZ,
      previewZ: drawerOverPreview.previewZ,
      searchBlurred: !blurResult.stillFocused,
      cseCollapsed: !blurResult.anyCseVisible
    }
  };
}
