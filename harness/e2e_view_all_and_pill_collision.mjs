/**
 * E2E Verification Script for:
 * 1. "看全部" button replacing "看我的文" when viewing filtered author posts (s_author=...),
 *    and navigating cleanly back to the full thread without s_author.
 * 2. Notification pill (.bb-unread-wall-pill) top-nav collision detection when scrolled down
 *    on C.php where #BH-menu-path hides and .c-fixed-header--scroll appears at y=44..84.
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
      title: btn?.getAttribute('title') || '',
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
  // 2. Verify notification pill does NOT collide with .c-fixed-header--scroll when scrolled
  // -------------------------------------------------------
  const scrollInfo = await evalJs(`(async () => {
    window.scrollTo(0, 900);
    await new Promise(r => setTimeout(r, 350));
    const fixedHeader = document.querySelector('.c-fixed-header--scroll');
    const menuPath = document.querySelector('#BH-menu-path');
    const pill = document.querySelector('.bb-unread-wall-pill');
    // Make pill visible for real drag verification
    if (pill) {
      pill.querySelector('.bb-unread-wall-pill-text').textContent = '最近通知 (1/3)';
      pill.classList.add('bb-visible', 'bb-unread-wall-pill--recent');
      pill.style.top = '160px';
      pill.style.left = '1260px';
      pill.style.right = 'auto';
    }
    await new Promise(r => setTimeout(r, 250));
    const fhRect = fixedHeader?.getBoundingClientRect();
    const mpRect = menuPath?.getBoundingClientRect();
    const pRect = pill?.getBoundingClientRect();
    return {
      scrollY: window.scrollY,
      fixedHeaderDisplay: fixedHeader ? getComputedStyle(fixedHeader).display : '',
      fixedHeaderBottom: fhRect ? Math.round(fhRect.bottom) : 0,
      menuPathBottom: mpRect ? Math.round(mpRect.bottom) : 0,
      pillStart: pRect ? { cx: Math.round(pRect.left + pRect.width / 2), cy: Math.round(pRect.top + pRect.height / 2), top: Math.round(pRect.top), left: Math.round(pRect.left) } : null
    };
  })()`);

  assert(scrollInfo.fixedHeaderDisplay !== 'none' && scrollInfo.fixedHeaderBottom >= 80, `Sticky .c-fixed-header--scroll active while scrolled (${JSON.stringify(scrollInfo)})`);
  assert(scrollInfo.pillStart !== null, 'Found .bb-unread-wall-pill');

  // Drag pill aggressively upward to y=15 (trying to slam into .c-fixed-header--scroll & .main-nav)
  const { cx, cy } = scrollInfo.pillStart;
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: cx, y: cy });
  await sleep(50);
  await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: cx, y: cy, button: 'left', buttons: 1, clickCount: 1 });
  await sleep(60);
  for (const [dx, targetY] of [[-20, 130], [-60, 100], [-100, 60], [-140, 20]]) {
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: cx + dx, y: targetY, button: 'left', buttons: 1 });
    await sleep(50);
  }

  // Sample right before release (while dragging & fully visible)
  const duringDrag = await evalJs(`(() => {
    const fixedHeader = document.querySelector('.c-fixed-header--scroll');
    const pill = document.querySelector('.bb-unread-wall-pill');
    const fhRect = fixedHeader.getBoundingClientRect();
    const pRect = pill.getBoundingClientRect();
    return {
      fixedHeaderBottom: Math.round(fhRect.bottom),
      pillTop: Math.round(pRect.top),
      pillStyleTop: parseInt(pill.style.top, 10),
      pillLeft: Math.round(pRect.left),
      gapPx: Math.round(pRect.top - fhRect.bottom)
    };
  })()`);

  await screenshot('harness/.artifacts/verify-pill-header-clearance.png');

  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: cx - 140, y: 20, button: 'left', buttons: 0, clickCount: 1 });
  await sleep(200);

  const afterDrag = await evalJs(`(() => {
    const fixedHeader = document.querySelector('.c-fixed-header--scroll');
    const pill = document.querySelector('.bb-unread-wall-pill');
    const fhRect = fixedHeader.getBoundingClientRect();
    return {
      fixedHeaderBottom: Math.round(fhRect.bottom),
      pillStyleTop: parseInt(pill.style.top, 10),
      pillStyleLeft: parseInt(pill.style.left, 10)
    };
  })()`);

  assert(
    duringDrag.pillLeft < scrollInfo.pillStart.left - 80,
    `Drag actually moved pill horizontally (${scrollInfo.pillStart.left} -> ${duringDrag.pillLeft})`
  );
  assert(
    duringDrag.pillTop < scrollInfo.pillStart.top - 40,
    `Drag actually moved pill upward (${scrollInfo.pillStart.top} -> ${duringDrag.pillTop})`
  );
  assert(
    duringDrag.pillTop === duringDrag.fixedHeaderBottom + 8,
    `Pill clamped cleanly at fixedHeaderBottom + 8px during drag (${JSON.stringify(duringDrag)})`
  );
  assert(
    afterDrag.pillStyleTop === afterDrag.fixedHeaderBottom + 8,
    `Saved inline top stayed clamped at fixedHeaderBottom + 8px after release (${JSON.stringify(afterDrag)})`
  );

  return { ok: true, assertionsCount: assertions.length, btnInfo, afterNav, scrollInfo, duringDrag, afterDrag };
}
