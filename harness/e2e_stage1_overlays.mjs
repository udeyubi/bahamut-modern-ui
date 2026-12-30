/**
 * Stage 1 Overlays E2E Verification Script
 * Target: https://forum.gamer.com.tw/C.php?bsn=60111&snA=105005
 *
 * Verifies:
 * 1. Quick Reply Modal (`body.bb-reply-modal-open`):
 *    - All 6 newly covered `editor.js` / `baharte.css` floating overlays resolve to
 *      computed z-index 960..964 (> `bb-reply-modal` 950 and < `.tag-list` 970)
 *      with strict relative ordering preserved.
 * 2. Quick Preview / Reply Wall (Dark Mode):
 *    - `.tippy-reply-menu` (comment `⋮` menu): mounts inside `.bb-notice-dialog-backdrop`,
 *      topmost via `elementsFromPoint`, dark theme crisp contrast (screenshot saved),
 *      first Escape & backdrop click close only menu (sampled 50/150/400ms).
 *    - `.tippy-gpbp-list` & comment `.gp-count`/`.bp-count`: mounts inside
 *      `.bb-notice-dialog-backdrop`, topmost via `elementsFromPoint`, wheel on backdrop
 *      does not switch cards while open, first Escape & backdrop click close only `#gpbpList`.
 *    - `.edittime[data-tippy-content]` (comment date): mounts inside
 *      `.bb-notice-dialog-backdrop`, topmost via `elementsFromPoint`, first Escape &
 *      backdrop click close only commentDate bubble (sampled 50/150/400ms).
 *    - Closing dialog while Tippy & real `GamerCard` (`.usercard`) are open leaves
 *      0 open/lingering Tippy and 0 `GamerCard` popovers.
 */
export default async function run({ cdp, evalJs, realClick, realKey, screenshot, sleep }) {
  const checks = [];
  const assert = (cond, msg, detail = null) => {
    if (!cond) {
      throw new Error(`ASSERT FAIL: ${msg}${detail ? ' | ' + JSON.stringify(detail) : ''}`);
    }
    checks.push({ pass: true, msg });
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

  const clickPoint = async (x, y) => {
    await cdp.send('Input.dispatchMouseEvent', {
      type: 'mouseMoved',
      x,
      y,
      button: 'none',
      clickCount: 0
    });
    await cdp.send('Input.dispatchMouseEvent', {
      type: 'mousePressed',
      x,
      y,
      button: 'left',
      clickCount: 1
    });
    await cdp.send('Input.dispatchMouseEvent', {
      type: 'mouseReleased',
      x,
      y,
      button: 'left',
      clickCount: 1
    });
  };

  const hoverSelector = async (selector) => {
    const pt = await evalJs(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return null;
      el.scrollIntoView({ block: 'center', inline: 'nearest' });
      const r = el.getBoundingClientRect();
      return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
    })()`);
    if (!pt) return null;
    await cdp.send('Input.dispatchMouseEvent', {
      type: 'mouseMoved',
      x: pt.x,
      y: pt.y,
      button: 'none',
      clickCount: 0
    });
    return pt;
  };

  const sampleTransition = async (probeExpr) => {
    const samples = [];
    for (const ms of [50, 150, 400]) {
      await sleep(ms);
      samples.push({ afterMs: ms, state: await evalJs(probeExpr) });
    }
    return samples;
  };

  await sleep(400);

  // =========================================================================
  // PART 1: Quick Reply Modal (`body.bb-reply-modal-open`) 6 editor.js z-index
  // =========================================================================
  const editorZReport = await evalJs(`(() => {
    const modal = document.querySelector('section.c-section.bb-reply-modal');
    const hadOpenClass = document.body.classList.contains('bb-reply-modal-open');
    document.body.classList.add('bb-reply-modal-open');

    // Measure actual modal z-index if present; otherwise probe section.c-section.bb-reply-modal
    let modalProbe = null;
    let modalZ = modal ? Number(getComputedStyle(modal).zIndex) : NaN;
    if (!Number.isFinite(modalZ)) {
      modalProbe = document.createElement('section');
      modalProbe.className = 'c-section bb-reply-modal';
      document.body.appendChild(modalProbe);
      modalZ = Number(getComputedStyle(modalProbe).zIndex);
    }

    const specs = [
      { key: 'tableContextMenu', id: '_bhrteTableContextMenu', cls: '', expected: 960 },
      { key: 'tableSubContextMenu', id: '_bhrteTableSubContextMenu', cls: '', expected: 961 },
      { key: 'bahaRtePopup', id: '', cls: 'bahaRte_popup', expected: 962 },
      { key: 'editorResizerHoverDiv', id: 'editorResizerHoverDiv', cls: '', expected: 962 },
      { key: 'bhrteTipmask', id: 'bhrte_tipmask', cls: '', expected: 963 },
      { key: 'bhrteTip', id: 'bhrte_tip', cls: '', expected: 964 }
    ];

    const created = [];
    const results = {};
    for (const s of specs) {
      let el = s.id ? document.getElementById(s.id) : document.querySelector('div.' + s.cls);
      if (!el) {
        el = document.createElement('div');
        if (s.id) el.id = s.id;
        if (s.cls) el.className = s.cls;
        el.style.position = 'fixed';
        document.body.appendChild(el);
        created.push(el);
      }
      results[s.key] = {
        computedZ: Number(getComputedStyle(el).zIndex),
        expected: s.expected
      };
    }

    for (const el of created) el.remove();
    if (modalProbe) modalProbe.remove();
    if (!hadOpenClass) document.body.classList.remove('bb-reply-modal-open');

    return { modalZ, results };
  })()`);

  assert(editorZReport.modalZ === 950, 'Quick reply modal has z-index 950', editorZReport);
  for (const [key, info] of Object.entries(editorZReport.results)) {
    assert(
      info.computedZ === info.expected && info.computedZ > editorZReport.modalZ && info.computedZ < 970,
      `editor.js overlay ${key} computed z-index=${info.computedZ} (expected ${info.expected}, > 950 and < 970)`,
      info
    );
  }
  assert(
    editorZReport.results.tableSubContextMenu.computedZ > editorZReport.results.tableContextMenu.computedZ,
    '#_bhrteTableSubContextMenu (961) > #_bhrteTableContextMenu (960)'
  );
  assert(
    editorZReport.results.bhrteTip.computedZ > editorZReport.results.bhrteTipmask.computedZ,
    '#bhrte_tip (964) > #bhrte_tipmask (963)'
  );

  // =========================================================================
  // PART 2: Quick Preview / Reply Wall (Dark Mode) Native Tippy Mounting & Dismissal
  // =========================================================================
  await evalJs(`(() => {
    document.documentElement.setAttribute('data-theme', 'dark');
  })()`);
  await sleep(150);

  await evalJs(`window.dispatchEvent(new CustomEvent('bb:open-reply-wall', {
    detail: {
      fetchUrl: location.href,
      openUrl: location.href,
      title: 'Stage 1 浮層實機驗證'
    }
  }))`);

  // Wait for active card to mount and hydrate
  const openStart = Date.now();
  while (Date.now() - openStart < 10000) {
    const ready = await evalJs(`Boolean(document.querySelector('.bb-notice-dialog-backdrop.bb-open .bb-wall-card--active section.c-section[id^="post_"]'))`);
    if (ready) break;
    await sleep(200);
  }
  await sleep(600);

  // Find a floor card that has comments (.tippy-reply-menu + .edittime[data-tippy-content]) AND numeric .tippy-gpbp-list
  let foundCard = null;
  for (let step = 0; step < 12; step++) {
    const info = await evalJs(`(() => {
      const card = document.querySelector('.bb-notice-dialog-backdrop.bb-open .bb-wall-card--active');
      if (!card) return null;
      const replyMenus = Array.from(card.querySelectorAll('.tippy-reply-menu')).filter((el) => Boolean(el._tippy));
      const gpBpBtns = Array.from(card.querySelectorAll('.tippy-gpbp-list')).filter(
        (el) => Boolean(el._tippy) && /^\\d+$/.test((el.textContent || '').trim())
      );
      const cmtGpBtns = Array.from(card.querySelectorAll('.c-reply .gp-count, .c-reply .bp-count')).filter(
        (el) => Boolean(el._tippy) && /^\\d+$/.test((el.textContent || '').trim())
      );
      const dates = Array.from(
        card.querySelectorAll('.reply-content__header .edittime[data-tippy-content], .reply-content__footer .edittime[data-tippy-content]')
      ).filter((el) => Boolean(el._tippy));
      const slotIdx = Number(card.closest('[data-bb-reply-slot]')?.dataset?.bbReplySlot ?? -1);
      const totalSlots = document.querySelectorAll('.bb-notice-dialog-backdrop.bb-open .bb-reply-wall-slot').length;
      return {
        slotIdx,
        totalSlots,
        replyMenuCount: replyMenus.length,
        gpBpCount: gpBpBtns.length,
        cmtGpCount: cmtGpBtns.length,
        dateCount: dates.length
      };
    })()`);

    if (info && info.replyMenuCount > 0 && info.gpBpCount > 0 && info.dateCount > 0) {
      foundCard = info;
      break;
    }
    if (!info || info.slotIdx <= 0) break;
    await realKey('ArrowUp');
    await sleep(600);
  }

  assert(
    Boolean(foundCard && foundCard.replyMenuCount > 0 && foundCard.gpBpCount > 0 && foundCard.dateCount > 0),
    'Found hydrated Quick Preview floor card with .tippy-reply-menu, numeric .tippy-gpbp-list, and .edittime[data-tippy-content]',
    foundCard
  );

  // Helper to inspect an open Tippy root matching a predicate inside the document
  const inspectTippy = (kind) =>
    evalJs(`(() => {
      const backdrop = document.querySelector('.bb-notice-dialog-backdrop.bb-open');
      const roots = Array.from(document.querySelectorAll('[data-tippy-root]'));
      const match = roots.find((r) => {
        const box = r.querySelector('.tippy-box');
        if (!box || box.getAttribute('data-state') === 'hidden') return false;
        const cs = getComputedStyle(box);
        if (cs.display === 'none' || cs.visibility === 'hidden') return false;
        if (${JSON.stringify(kind)} === 'reply-menu') return Boolean(r.querySelector('.dropdown-menu'));
        if (${JSON.stringify(kind)} === 'gpbp-list') return Boolean(r.querySelector('#gpbpList'));
        if (${JSON.stringify(kind)} === 'comment-date') {
          return box.matches('.tippy-box[data-theme~="gpbp"]') && r.dataset.bbDialogTippy === 'comment-date';
        }
        return false;
      });
      if (!match) {
        return {
          open: false,
          backdropOpen: Boolean(backdrop),
          totalRoots: roots.length
        };
      }
      const box = match.querySelector('.tippy-box');
      const rect = box.getBoundingClientRect();
      const cx = Math.round(rect.left + rect.width / 2);
      const cy = Math.round(rect.top + rect.height / 2);
      const inViewport = cx >= 0 && cy >= 0 && cx < window.innerWidth && cy < window.innerHeight;
      const rootCs = getComputedStyle(match);
      const origPe = match.style.pointerEvents;
      const wasPointerEventsNone = rootCs.pointerEvents === 'none';
      if (wasPointerEventsNone) match.style.pointerEvents = 'auto';
      const stack = inViewport ? document.elementsFromPoint(cx, cy) : [];
      if (wasPointerEventsNone) match.style.pointerEvents = origPe;
      const topEl = stack[0] || null;
      const hitInsideTippy = Boolean(topEl && (topEl === match || topEl.closest('[data-tippy-root]') === match));
      const firstLink = match.querySelector('.dropdown-menu ul li a');
      return {
        open: true,
        backdropOpen: Boolean(backdrop),
        mountedInBackdrop: Boolean(backdrop && backdrop.contains(match)),
        rootPosition: rootCs.position,
        rootZIndex: Number(rootCs.zIndex),
        wasPointerEventsNone,
        theme: box.getAttribute('data-theme') || '',
        state: box.getAttribute('data-state') || '',
        opacity: Number(getComputedStyle(box).opacity),
        boxBg: getComputedStyle(box).backgroundColor,
        linkColor: firstLink ? getComputedStyle(firstLink).color : null,
        rect: {
          left: Math.round(rect.left),
          top: Math.round(rect.top),
          width: Math.round(rect.width),
          height: Math.round(rect.height)
        },
        hitPoint: { cx, cy, inViewport },
        topHitTag: topEl ? topEl.tagName + '.' + (topEl.className || '') : null,
        hitInsideTippy
      };
    })()`);

  const waitForTippyOpen = async (kind, timeoutMs = 2500) => {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      const info = await inspectTippy(kind);
      if (info.open && info.state === 'visible' && info.opacity >= 0.99 && info.rect.height > 10) {
        return info;
      }
      await sleep(70);
    }
    return inspectTippy(kind);
  };

  // --- 2A. `.tippy-reply-menu` (留言 `⋮` 選單) ---
  const openReplyMenu = async () => {
    const target = await evalJs(`(() => {
      const card = document.querySelector('.bb-notice-dialog-backdrop.bb-open .bb-wall-card--active');
      const item = card?.querySelector('.c-reply__item:has(.tippy-reply-menu)');
      const btn = item?.querySelector('.tippy-reply-menu');
      if (!item || !btn) return null;
      item.scrollIntoView({ block: 'center', inline: 'nearest' });
      const ir = item.getBoundingClientRect();
      return { ix: Math.round(ir.left + ir.width / 2), iy: Math.round(ir.top + ir.height / 2) };
    })()`);
    assert(Boolean(target), 'Found comment item with .tippy-reply-menu');
    // Hover comment item so native CSS makes .more.tippy-reply-menu visible
    await cdp.send('Input.dispatchMouseEvent', {
      type: 'mouseMoved',
      x: target.ix,
      y: target.iy,
      button: 'none',
      clickCount: 0
    });
    await sleep(120);
    const btnPt = await evalJs(`(() => {
      const card = document.querySelector('.bb-notice-dialog-backdrop.bb-open .bb-wall-card--active');
      const btn = card?.querySelector('.c-reply__item .tippy-reply-menu');
      if (!btn) return null;
      const r = btn.getBoundingClientRect();
      return {
        x: Math.round(r.left + r.width / 2),
        y: Math.round(r.top + r.height / 2),
        vis: getComputedStyle(btn).visibility
      };
    })()`);
    assert(Boolean(btnPt && btnPt.x > 0 && btnPt.y > 0), 'Resolved .tippy-reply-menu click coordinates', btnPt);
    await clickPoint(btnPt.x, btnPt.y);
    return waitForTippyOpen('reply-menu');
  };

  const replyMenuOpen = await openReplyMenu();
  assert(replyMenuOpen.open === true, '.tippy-reply-menu opens inside Quick Preview', replyMenuOpen);
  assert(replyMenuOpen.mountedInBackdrop === true, '.tippy-reply-menu mounts inside .bb-notice-dialog-backdrop', replyMenuOpen);
  assert(replyMenuOpen.hitInsideTippy === true, '.tippy-reply-menu is topmost in elementsFromPoint hit-test', replyMenuOpen);
  assert(replyMenuOpen.theme.includes('dark'), '.tippy-reply-menu applies dark theme in dark mode', replyMenuOpen);
  assert(replyMenuOpen.linkColor === 'rgb(228, 228, 231)', '.tippy-reply-menu dark mode link contrast matches #e4e4e7', replyMenuOpen);

  // Capture dark mode screenshot for visual self-audit
  await screenshot('harness/.artifacts/stage1_preview_reply_menu_dark.png');

  // First Escape closes only .tippy-reply-menu; dialog stays open (sampled 50/150/400ms)
  await pressEscape();
  const replyEscSamples = await sampleTransition(`(() => {
    const backdrop = document.querySelector('.bb-notice-dialog-backdrop.bb-open');
    const openMenu = Array.from(document.querySelectorAll('[data-tippy-root]')).some((r) => {
      const box = r.querySelector('.tippy-box');
      return box && box.getAttribute('data-state') !== 'hidden' && r.querySelector('.dropdown-menu');
    });
    return { backdropOpen: Boolean(backdrop), openMenu };
  })()`);
  assert(
    replyEscSamples.every((s) => s.state.backdropOpen === true && s.state.openMenu === false),
    'First Escape closes only .tippy-reply-menu and keeps Quick Preview open across 50/150/400ms',
    replyEscSamples
  );

  // Re-open .tippy-reply-menu and click backdrop -> closes only menu; dialog stays open
  const replyMenuReopen = await openReplyMenu();
  assert(replyMenuReopen.open === true, '.tippy-reply-menu reopens cleanly after Escape', replyMenuReopen);
  await clickPoint(24, 220);
  const replyBackdropSamples = await sampleTransition(`(() => {
    const backdrop = document.querySelector('.bb-notice-dialog-backdrop.bb-open');
    const openMenu = Array.from(document.querySelectorAll('[data-tippy-root]')).some((r) => {
      const box = r.querySelector('.tippy-box');
      return box && box.getAttribute('data-state') !== 'hidden' && r.querySelector('.dropdown-menu');
    });
    return { backdropOpen: Boolean(backdrop), openMenu };
  })()`);
  assert(
    replyBackdropSamples.every((s) => s.state.backdropOpen === true && s.state.openMenu === false),
    'Backdrop click closes only .tippy-reply-menu and keeps Quick Preview open across 50/150/400ms',
    replyBackdropSamples
  );

  // --- 2B. `.tippy-gpbp-list` (推／噓名單) ---
  const openGpBpList = async () => {
    const pt = await evalJs(`(() => {
      const card = document.querySelector('.bb-notice-dialog-backdrop.bb-open .bb-wall-card--active');
      const btn = Array.from(card?.querySelectorAll('.tippy-gpbp-list') || []).find(
        (el) => Boolean(el._tippy) && /^\\d+$/.test((el.textContent || '').trim())
      );
      if (!btn) return null;
      btn.scrollIntoView({ block: 'center', inline: 'nearest' });
      const r = btn.getBoundingClientRect();
      return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), text: btn.textContent.trim() };
    })()`);
    assert(Boolean(pt), 'Found numeric .tippy-gpbp-list button in active Quick Preview card', pt);
    await clickPoint(pt.x, pt.y);
    return waitForTippyOpen('gpbp-list');
  };

  const gpBpOpen = await openGpBpList();
  assert(gpBpOpen.open === true, '.tippy-gpbp-list opens #gpbpList inside Quick Preview', gpBpOpen);
  assert(gpBpOpen.mountedInBackdrop === true, '.tippy-gpbp-list mounts inside .bb-notice-dialog-backdrop', gpBpOpen);
  assert(gpBpOpen.hitInsideTippy === true, '#gpbpList is topmost in elementsFromPoint hit-test', gpBpOpen);
  assert(gpBpOpen.theme.includes('dark'), '#gpbpList applies dark theme in dark mode', gpBpOpen);

  // Wheel on backdrop while #gpbpList is open must NOT switch cards
  const slotBeforeWheel = await evalJs(`Number(document.querySelector('.bb-notice-dialog-backdrop.bb-open .bb-wall-card--active')?.closest('[data-bb-reply-slot]')?.dataset?.bbReplySlot ?? -1)`);
  await cdp.send('Input.dispatchMouseEvent', {
    type: 'mouseWheel',
    x: 24,
    y: 220,
    deltaX: 0,
    deltaY: 200
  });
  await sleep(300);
  const slotAfterWheel = await evalJs(`Number(document.querySelector('.bb-notice-dialog-backdrop.bb-open .bb-wall-card--active')?.closest('[data-bb-reply-slot]')?.dataset?.bbReplySlot ?? -1)`);
  assert(slotBeforeWheel === slotAfterWheel, 'Wheel on backdrop does not switch cards while #gpbpList is open', { slotBeforeWheel, slotAfterWheel });

  // First Escape closes only #gpbpList; dialog stays open
  await pressEscape();
  const gpBpEscSamples = await sampleTransition(`(() => {
    const backdrop = document.querySelector('.bb-notice-dialog-backdrop.bb-open');
    const openGpBp = Array.from(document.querySelectorAll('[data-tippy-root]')).some((r) => {
      const box = r.querySelector('.tippy-box');
      return box && box.getAttribute('data-state') !== 'hidden' && r.querySelector('#gpbpList');
    });
    return { backdropOpen: Boolean(backdrop), openGpBp };
  })()`);
  assert(
    gpBpEscSamples.every((s) => s.state.backdropOpen === true && s.state.openGpBp === false),
    'First Escape closes only #gpbpList and keeps Quick Preview open across 50/150/400ms',
    gpBpEscSamples
  );

  // Re-open #gpbpList and click backdrop -> closes only #gpbpList; dialog stays open
  const gpBpReopen = await openGpBpList();
  assert(gpBpReopen.open === true, '#gpbpList reopens cleanly after Escape', gpBpReopen);
  await clickPoint(24, 220);
  const gpBpBackdropSamples = await sampleTransition(`(() => {
    const backdrop = document.querySelector('.bb-notice-dialog-backdrop.bb-open');
    const openGpBp = Array.from(document.querySelectorAll('[data-tippy-root]')).some((r) => {
      const box = r.querySelector('.tippy-box');
      return box && box.getAttribute('data-state') !== 'hidden' && r.querySelector('#gpbpList');
    });
    return { backdropOpen: Boolean(backdrop), openGpBp };
  })()`);
  assert(
    gpBpBackdropSamples.every((s) => s.state.backdropOpen === true && s.state.openGpBp === false),
    'Backdrop click closes only #gpbpList and keeps Quick Preview open across 50/150/400ms',
    gpBpBackdropSamples
  );

  // --- 2C. `.edittime[data-tippy-content]` (留言時間) ---
  const openCommentDate = async () => {
    const pt = await evalJs(`(() => {
      const card = document.querySelector('.bb-notice-dialog-backdrop.bb-open .bb-wall-card--active');
      const el = card?.querySelector('.reply-content__header .edittime[data-tippy-content], .reply-content__footer .edittime[data-tippy-content]');
      if (!el) return null;
      el.scrollIntoView({ block: 'center', inline: 'nearest' });
      const r = el.getBoundingClientRect();
      return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
    })()`);
    assert(Boolean(pt), 'Found .edittime[data-tippy-content] inside active Quick Preview card', pt);
    await clickPoint(pt.x, pt.y);
    return waitForTippyOpen('comment-date');
  };

  const dateOpen = await openCommentDate();
  assert(dateOpen.open === true, '.edittime[data-tippy-content] bubble opens inside Quick Preview', dateOpen);
  assert(dateOpen.mountedInBackdrop === true, 'commentDate Tippy mounts inside .bb-notice-dialog-backdrop', dateOpen);
  assert(dateOpen.hitInsideTippy === true, 'commentDate Tippy is topmost in elementsFromPoint hit-test', dateOpen);

  // First Escape closes only commentDate bubble; dialog stays open
  await pressEscape();
  const dateEscSamples = await sampleTransition(`(() => {
    const backdrop = document.querySelector('.bb-notice-dialog-backdrop.bb-open');
    const openDate = Array.from(document.querySelectorAll('[data-tippy-root]')).some((r) => {
      const box = r.querySelector('.tippy-box');
      return box && box.getAttribute('data-state') !== 'hidden' && r.dataset.bbDialogTippy === 'comment-date';
    });
    return { backdropOpen: Boolean(backdrop), openDate };
  })()`);
  assert(
    dateEscSamples.every((s) => s.state.backdropOpen === true && s.state.openDate === false),
    'First Escape closes only commentDate bubble and keeps Quick Preview open across 50/150/400ms',
    dateEscSamples
  );

  // Re-open commentDate and click backdrop -> closes only commentDate; dialog stays open
  const dateReopen = await openCommentDate();
  assert(dateReopen.open === true, 'commentDate bubble reopens cleanly after Escape', dateReopen);
  await clickPoint(24, 220);
  const dateBackdropSamples = await sampleTransition(`(() => {
    const backdrop = document.querySelector('.bb-notice-dialog-backdrop.bb-open');
    const openDate = Array.from(document.querySelectorAll('[data-tippy-root]')).some((r) => {
      const box = r.querySelector('.tippy-box');
      return box && box.getAttribute('data-state') !== 'hidden' && r.dataset.bbDialogTippy === 'comment-date';
    });
    return { backdropOpen: Boolean(backdrop), openDate };
  })()`);
  assert(
    dateBackdropSamples.every((s) => s.state.backdropOpen === true && s.state.openDate === false),
    'Backdrop click closes only commentDate bubble and keeps Quick Preview open across 50/150/400ms',
    dateBackdropSamples
  );

  // --- 2D. Closing dialog cleanly hides BOTH open Tippy AND body-mounted GamerCard (.usercard) ---
  const menuBeforeClose = await openReplyMenu();
  assert(menuBeforeClose.open === true, 'Reply menu open prior to dialog close');

  // Trigger real GamerCard hover on visible author avatar inside the active card (GamerCard delay is 600ms)
  const hoveredUser = await hoverSelector(
    '.bb-notice-dialog-backdrop.bb-open .bb-wall-card--active .bb-x-avatar-link.gamercard[data-gamercard-userid]'
  );
  assert(Boolean(hoveredUser && hoveredUser.x > 0 && hoveredUser.y > 0), 'Hovered visible author .gamercard avatar', hoveredUser);

  let gamerCardOpened = false;
  const gcStart = Date.now();
  while (Date.now() - gcStart < 2000) {
    gamerCardOpened = await evalJs(`(() => {
      return Array.from(document.querySelectorAll('[data-tippy-root]')).some((r) => {
        const box = r.querySelector('.tippy-box');
        return box && box.getAttribute('data-state') !== 'hidden' && r.querySelector('.usercard');
      });
    })()`);
    if (gamerCardOpened) break;
    await sleep(100);
  }
  assert(gamerCardOpened === true, 'Real GamerCard (.usercard) opened on document.body before closing dialog');

  // Close Quick Preview dialog via close button
  await realClick('.bb-notice-dialog-backdrop.bb-open .bb-wall-card--active button[aria-label="關閉"]', { scrollIntoView: false });
  const closeSamples = await sampleTransition(`(() => {
    const backdropOpen = Boolean(document.querySelector('.bb-notice-dialog-backdrop.bb-open'));
    const openTippies = Array.from(document.querySelectorAll('[data-tippy-root]')).filter((r) => {
      const box = r.querySelector('.tippy-box');
      if (!box || box.getAttribute('data-state') === 'hidden') return false;
      const cs = getComputedStyle(box);
      return cs.display !== 'none' && cs.visibility !== 'hidden';
    });
    const openUsercards = openTippies.filter((r) => r.querySelector('.usercard'));
    return {
      backdropOpen,
      openTippyCount: openTippies.length,
      openUsercardCount: openUsercards.length
    };
  })()`);

  const finalClose = closeSamples[closeSamples.length - 1].state;
  assert(finalClose.backdropOpen === false, 'Quick Preview dialog closed cleanly', closeSamples);
  assert(finalClose.openTippyCount === 0, 'Zero lingering Tippy popovers after closing Quick Preview', closeSamples);
  assert(finalClose.openUsercardCount === 0, 'Zero lingering GamerCard (.usercard) popovers after closing Quick Preview', closeSamples);

  return { passed: checks.length, checks };
}
