/**
 * E2E Verification Script for:
 * 1. "看全部" button replacing "看我的文" when viewing filtered author posts (s_author=...),
 *    and navigating cleanly back to the full thread without s_author.
 * 2. Notification pill (.bb-unread-wall-pill) layering & bounds:
 *    - z-index (95) strictly above #BH-menu-path (90) and .c-fixed-header--scroll (89), below .main-nav (100)
 *    - No collision with #BH-menu-path / .c-fixed-header--scroll: can be dragged right up to mainNav.bottom + 4 (48px)
 *    - Interactive hit-testing confirms pill stays on top of .c-fixed-header--scroll when overlapping
 * 3. Compact mode (bb_pill_compact): shrinks button width & text cleanly for docking beside secondary nav.
 */
export async function run(ctx) {
  const { evalJs, realClick, screenshot, sleep, cdp } = ctx;
  const assertions = [];
  const assert = (cond, msg) => {
    if (!cond) throw new Error(`Assertion failed: ${msg}`);
    assertions.push(msg);
  };

  // -------------------------------------------------------
  // 1. Verify "看全部" button on s_author-filtered thread
  // -------------------------------------------------------
  const btnInfo = await evalJs(`(() => {
    const sp = new URLSearchParams(location.search);
    const btn = document.querySelector('.baha_quicktool .bb-my-posts-btn');
    const r = btn?.getBoundingClientRect();
    return {
      sAuthor: sp.get('s_author') || '',
      exists: Boolean(btn),
      isViewAll: Boolean(btn?.classList.contains('bb-view-all-btn')),
      label: btn?.querySelector('.bb-btn-label')?.textContent?.trim() || '',
      href: btn?.getAttribute('href') || '',
      target: btn?.getAttribute('target') || '',
      rect: r ? { w: Math.round(r.width), h: Math.round(r.height) } : null
    };
  })()`);

  assert(Boolean(btnInfo.sAuthor), `Started on s_author-filtered URL (s_author=${btnInfo.sAuthor})`);
  assert(btnInfo.exists && btnInfo.isViewAll, `Found .bb-my-posts-btn.bb-view-all-btn (${JSON.stringify(btnInfo)})`);
  assert(btnInfo.label === '看全部', `Button label is "看全部" (got "${btnInfo.label}")`);
  assert(!btnInfo.href.includes('s_author='), `Href removes s_author (${btnInfo.href})`);
  assert(btnInfo.href.includes('C.php?bsn=79354&snA=7874'), `Href targets full thread (${btnInfo.href})`);
  assert(btnInfo.target === '', `Button navigates in same tab (target="${btnInfo.target}")`);

  await screenshot('harness/.artifacts/verify-view-all-btn.png');

  // Click "看全部" and verify navigation back to the full thread
  const navDone = new Promise((resolve) => {
    const timer = setTimeout(() => resolve({ timedOut: true }), 15000);
    cdp.on('Page.loadEventFired', () => {
      clearTimeout(timer);
      resolve({ timedOut: false });
    });
  });
  await realClick('.baha_quicktool .bb-view-all-btn');
  await navDone;
  await sleep(1000);

  const afterNav = await evalJs(`(() => {
    const sp = new URLSearchParams(location.search);
    return {
      href: location.href,
      sAuthor: sp.get('s_author') || '',
      hasViewAllBtn: Boolean(document.querySelector('.baha_quicktool .bb-view-all-btn')),
      cardCount: document.querySelectorAll('.main-container__center section.c-section.bb-x-card').length
    };
  })()`);

  assert(!afterNav.sAuthor, `Returned to full thread without s_author (${afterNav.href})`);
  assert(!afterNav.hasViewAllBtn, 'View All button is not shown on full thread');
  assert(afterNav.cardCount >= 2, `Full thread rendered all floors (cardCount=${afterNav.cardCount})`);

  // -------------------------------------------------------
  // 2. Verify pill z-index above secondary nav bars & free docking up to .main-nav + 4px
  // -------------------------------------------------------
  const scrollInfo = await evalJs(`(async () => {
    window.scrollTo(0, 900);
    await new Promise(r => setTimeout(r, 350));
    const mainNav = document.querySelector('.main-nav');
    const fixedHeader = document.querySelector('.c-fixed-header--scroll');
    const menuPath = document.querySelector('#BH-menu-path');
    const pill = document.querySelector('.bb-unread-wall-pill');
    // Switch to compact stacked mode and show pill with realistic recent text
    window.dispatchEvent(new CustomEvent('bb:pill-display-setting', { detail: { enabled: true, compact: true } }));
    if (pill) {
      pill.querySelector('.bb-unread-wall-pill-text').textContent = '1/10';
      pill.classList.add('bb-visible', 'bb-unread-wall-pill--recent');
      pill.style.top = '160px';
      pill.style.left = '1360px';
      pill.style.right = 'auto';
    }
    await new Promise(r => setTimeout(r, 250));
    const mnRect = mainNav?.getBoundingClientRect();
    const fhRect = fixedHeader?.getBoundingClientRect();
    const pRect = pill?.getBoundingClientRect();
    const iconRect = pill?.querySelector('.bb-unread-wall-pill-icon')?.getBoundingClientRect();
    const textRect = pill?.querySelector('.bb-unread-wall-pill-text')?.getBoundingClientRect();
    return {
      mainNavBottom: mnRect ? Math.round(mnRect.bottom) : 0,
      mainNavZ: mainNav ? Number(getComputedStyle(mainNav).zIndex) : 0,
      fixedHeaderDisplay: fixedHeader ? getComputedStyle(fixedHeader).display : '',
      fixedHeaderBottom: fhRect ? Math.round(fhRect.bottom) : 0,
      fixedHeaderZ: fixedHeader ? Number(getComputedStyle(fixedHeader).zIndex) : 0,
      menuPathZ: menuPath ? Number(getComputedStyle(menuPath).zIndex) : 0,
      pillZ: pill ? Number(getComputedStyle(pill).zIndex) : 0,
      hasDismissX: Boolean(pill?.querySelector('.bb-unread-wall-pill-dismiss')),
      isCompact: Boolean(pill?.classList.contains('bb-unread-wall-pill--compact')),
      pillWidth: pRect ? Math.round(pRect.width) : 0,
      pillHeight: pRect ? Math.round(pRect.height) : 0,
      iconAboveText: Boolean(iconRect && textRect && iconRect.bottom <= textRect.top + 1),
      iconSize: iconRect ? { w: Math.round(iconRect.width), h: Math.round(iconRect.height) } : null,
      pillStart: pRect ? { cx: Math.round(pRect.left + pRect.width / 2), cy: Math.round(pRect.top + pRect.height / 2), top: Math.round(pRect.top), left: Math.round(pRect.left) } : null
    };
  })()`);

  assert(!scrollInfo.hasDismissX, 'Dismiss X button removed from notification pill');
  assert(scrollInfo.pillZ > scrollInfo.menuPathZ && scrollInfo.pillZ > scrollInfo.fixedHeaderZ, `Pill z-index (${scrollInfo.pillZ}) above #BH-menu-path (${scrollInfo.menuPathZ}) & .c-fixed-header--scroll (${scrollInfo.fixedHeaderZ})`);
  assert(scrollInfo.pillZ < scrollInfo.mainNavZ, `Pill z-index (${scrollInfo.pillZ}) stays below .main-nav (${scrollInfo.mainNavZ})`);
  assert(scrollInfo.isCompact && scrollInfo.iconAboveText, `Compact pill uses vertical stacked layout (icon above text, ${JSON.stringify(scrollInfo)})`);
  assert(scrollInfo.pillWidth <= 64 && scrollInfo.pillHeight >= 58, `Compact stacked pill keeps slim width & full stacked height (${scrollInfo.pillWidth}x${scrollInfo.pillHeight})`);

  // Drag pill upward into the secondary nav band (44..84px) & over .c-fixed-header--scroll
  const { cx, cy } = scrollInfo.pillStart;
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: cx, y: cy });
  await sleep(50);
  await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: cx, y: cy, button: 'left', buttons: 1, clickCount: 1 });
  await sleep(60);
  for (const [dx, targetY] of [[-20, 120], [-40, 80], [-60, 40], [-80, 10]]) {
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: cx + dx, y: targetY, button: 'left', buttons: 1 });
    await sleep(50);
  }

  const duringDrag = await evalJs(`(() => {
    const mainNav = document.querySelector('.main-nav');
    const pill = document.querySelector('.bb-unread-wall-pill');
    const mnRect = mainNav.getBoundingClientRect();
    const pRect = pill.getBoundingClientRect();
    const hitEl = document.elementFromPoint(Math.round(pRect.left + pRect.width / 2), Math.round(pRect.top + pRect.height / 2));
    return {
      mainNavBottom: Math.round(mnRect.bottom),
      pillTop: Math.round(pRect.top),
      pillLeft: Math.round(pRect.left),
      pillOnTopOfSecondaryNav: Boolean(hitEl && (hitEl === pill || pill.contains(hitEl)))
    };
  })()`);

  await screenshot('harness/.artifacts/verify-pill-compact-docked.png');

  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: cx - 80, y: 10, button: 'left', buttons: 0, clickCount: 1 });
  await sleep(200);

  const afterDrag = await evalJs(`(() => {
    const pill = document.querySelector('.bb-unread-wall-pill');
    return {
      pillStyleTop: parseInt(pill.style.top, 10),
      pillStyleLeft: parseInt(pill.style.left, 10)
    };
  })()`);

  assert(
    duringDrag.pillTop === duringDrag.mainNavBottom + 4,
    `Pill freely reaches secondary-nav band and stops cleanly at mainNav.bottom + 4px (${JSON.stringify(duringDrag)})`
  );
  assert(
    duringDrag.pillOnTopOfSecondaryNav,
    `Hit-test confirms pill renders ON TOP of .c-fixed-header--scroll (${JSON.stringify(duringDrag)})`
  );
  assert(
    afterDrag.pillStyleTop === duringDrag.mainNavBottom + 4,
    `Saved inline top preserved at ${duringDrag.mainNavBottom + 4}px after release (${JSON.stringify(afterDrag)})`
  );

  // Verify disabling parent switch hides pill immediately
  const hiddenAfterDisable = await evalJs(`(() => {
    const pill = document.querySelector('.bb-unread-wall-pill');
    pill.classList.add('bb-visible');
    window.dispatchEvent(new CustomEvent('bb:pill-display-setting', { detail: { enabled: false } }));
    return !pill.classList.contains('bb-visible');
  })()`);
  assert(hiddenAfterDisable, 'Disabling bb_pill_enabled immediately hides pill');

  return { ok: true, assertionsCount: assertions.length, btnInfo, afterNav, scrollInfo, duringDrag, afterDrag, hiddenAfterDisable };
}
