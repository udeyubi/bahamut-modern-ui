/**
 * E2E Verification Script for Bahamut Spoiler Image Layout & Hydration
 * Target: https://forum.gamer.com.tw/C.php?bsn=60111&snA=126056 (real thread with
 * both `<bahamut-swiper-image>` and `a.photoswipe-image` inside `.is-spoiler-text`)
 *
 * Verifies:
 *  1. Initial C.php before lazyload: `.is-spoiler-text:has(a.photoswipe-image)` never
 *     collapses to ~7px wide; maintains proper box width & `position: relative`.
 *  2. Dynamic hydration (autopager / quick-reply auto-load / watcher via `bb:hydrate-posts`):
 *     - `.is-spoiler-text:has(img)` keeps `position: relative` and `::after` strictly
 *       contained inside each spoiler (never covers the whole `section.c-section.bb-x-card`).
 *     - Clicking a spoiler via `realClick` reveals its content & destroys `.spoiler-tippy`.
 *  3. Real Quick Preview (`bb:open-reply-wall`):
 *     - `.is-spoiler-text:has(img)` keeps `position: relative` and `::after` contained
 *       inside each spoiler (never covers the whole `.bb-x-left` pane).
 *     - `.bb-x-header` is topmost via `elementsFromPoint` (unobstructed).
 *     - Clicking a spoiler via `realClick` reveals the image cleanly with zero orphan tippy.
 *     - Closing Quick Preview leaves 0 lingering `.spoiler-tippy`.
 */
export default async function run({ evalJs, realClick, screenshot, sleep }) {
  const checks = [];
  const assert = (cond, msg, detail = null) => {
    if (!cond) {
      throw new Error(`ASSERT FAIL: ${msg}${detail ? ' | ' + JSON.stringify(detail) : ''}`);
    }
    checks.push({ pass: true, msg });
  };

  await sleep(500);

  // === Case 1: Initial C.php BEFORE scrolling (unloaded lazyload images) ===
  const initialBeforeScroll = await evalJs(`(() => {
    const items = Array.from(document.querySelectorAll('.main-container__center .c-article__content .is-spoiler-text'));
    return items.map((el, i) => {
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      const hasPhoto = Boolean(el.querySelector('a.photoswipe-image'));
      const after = getComputedStyle(el, '::after');
      return {
        i,
        hasPhoto,
        pos: cs.position,
        w: Math.round(r.width),
        h: Math.round(r.height),
        afterW: Math.round(parseFloat(after.width) || 0),
        afterH: Math.round(parseFloat(after.height) || 0)
      };
    });
  })()`);

  assert(initialBeforeScroll.length >= 2, 'Found real .is-spoiler-text elements on C.php', initialBeforeScroll);
  const photoSpoilers = initialBeforeScroll.filter((s) => s.hasPhoto);
  assert(photoSpoilers.length >= 1, 'Found real .is-spoiler-text wrapping a.photoswipe-image', initialBeforeScroll);
  for (const s of photoSpoilers) {
    assert(s.pos === 'relative', `Initial C.php spoiler #${s.i} has position: relative`, s);
    assert(s.w >= 200, `Initial C.php spoiler #${s.i} does not collapse before lazyload (w=${s.w} >= 200)`, s);
    assert(Math.abs(s.afterW - s.w) <= 4 && Math.abs(s.afterH - s.h) <= 4, `Initial C.php spoiler #${s.i} ::after stays contained inside spoiler box`, s);
  }

  // === Case 2: Dynamic Hydration (autopager / quick-reply auto-load / watcher path) ===
  const dynSetup = await evalJs(`(async () => {
    const res = await fetch(location.href, { credentials: 'include' });
    const html = await res.text();
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const srcPost = Array.from(doc.querySelectorAll('section.c-section[id^="post_"]'))
      .find((p) => p.querySelector('.is-spoiler-text img'));
    if (!srcPost) return { ok: false };

    const imported = document.importNode(srcPost, true);
    const dynId = 'post_bb_dyn_spoiler_test';
    imported.id = dynId;
    imported.classList.add('bb-x-card');
    // Minimal card wrapper matching content.js dynamic card styling
    const center = document.querySelector('.main-container__center');
    center.appendChild(imported);

    // Dispatch exact bb:hydrate-posts event used by autopager / quick-reply auto-load / watcher
    window.dispatchEvent(new CustomEvent('bb:hydrate-posts', { detail: { postIds: [dynId] } }));
    return { ok: true, dynId };
  })()`);
  assert(dynSetup.ok, 'Fetched & dynamically appended real post with spoiler images via bb:hydrate-posts', dynSetup);
  await sleep(450);

  // Scroll dynamic card into view
  await evalJs(`(() => {
    const dyn = document.getElementById('post_bb_dyn_spoiler_test');
    const sp = dyn?.querySelector('.is-spoiler-text:has(a.photoswipe-image)') || dyn?.querySelector('.is-spoiler-text');
    if (sp) sp.scrollIntoView({ behavior: 'instant', block: 'center' });
  })()`);
  await sleep(500);

  const dynCheck = await evalJs(`(() => {
    const dyn = document.getElementById('post_bb_dyn_spoiler_test');
    const cardRect = dyn.getBoundingClientRect();
    const spoilers = Array.from(dyn.querySelectorAll('.c-article__content .is-spoiler-text'));
    return {
      cardW: Math.round(cardRect.width),
      cardH: Math.round(cardRect.height),
      count: spoilers.length,
      spoilers: spoilers.map((el, i) => {
        const r = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        const after = getComputedStyle(el, '::after');
        return {
          i,
          pos: cs.position,
          w: Math.round(r.width),
          h: Math.round(r.height),
          afterW: Math.round(parseFloat(after.width) || 0),
          afterH: Math.round(parseFloat(after.height) || 0),
          hasTippy: Boolean(el._tippy),
          bound: el.dataset.bbSpoilerBound === '1'
        };
      })
    };
  })()`);

  assert(dynCheck.count >= 2, 'Dynamic hydrated post contains real image spoilers', dynCheck);
  for (const s of dynCheck.spoilers) {
    assert(s.pos === 'relative', `Dynamic hydrated spoiler #${s.i} has position: relative`, s);
    assert(s.bound && s.hasTippy, `Dynamic hydrated spoiler #${s.i} hydrated with click & Tippy`, s);
    assert(s.afterH < dynCheck.cardH - 50, `Dynamic hydrated spoiler #${s.i} ::after does NOT cover entire card`, { s, cardH: dynCheck.cardH });
    assert(Math.abs(s.afterW - s.w) <= 4 && Math.abs(s.afterH - s.h) <= 4, `Dynamic hydrated spoiler #${s.i} ::after matches spoiler box`, s);
  }

  await screenshot('harness/.artifacts/verify_spoiler_dynamic_card.png');

  // Click a spoiler on the dynamically hydrated card -> must reveal!
  const beforeDynCount = dynCheck.count;
  await realClick('#post_bb_dyn_spoiler_test .c-article__content .is-spoiler-text:has(a.photoswipe-image)', { scrollIntoView: true });
  await sleep(300);
  const afterDynReveal = await evalJs(`(() => {
    const dyn = document.getElementById('post_bb_dyn_spoiler_test');
    const remaining = dyn.querySelectorAll('.c-article__content .is-spoiler-text').length;
    const orphanTippy = document.querySelectorAll('[data-tippy-root] .spoiler-tippy').length;
    return { remaining, orphanTippy };
  })()`);
  assert(afterDynReveal.remaining === beforeDynCount - 1, 'Clicking dynamic hydrated spoiler reveals its image', { beforeDynCount, afterDynReveal });
  assert(afterDynReveal.orphanTippy === 0, 'No orphan .spoiler-tippy left after revealing dynamic spoiler', afterDynReveal);

  // Clean up test node before Quick Preview test
  await evalJs(`document.getElementById('post_bb_dyn_spoiler_test')?.remove()`);

  // === Case 3: Real Quick Preview / Reply Wall (`bb:open-reply-wall`) ===
  await evalJs(`window.dispatchEvent(new CustomEvent('bb:open-reply-wall', {
    detail: {
      fetchUrl: location.href,
      openUrl: location.href,
      title: '防雷圖片快速預覽驗證'
    }
  }))`);

  const t0 = Date.now();
  while (Date.now() - t0 < 8000) {
    const ready = await evalJs(`Boolean(document.querySelector('.bb-notice-dialog-backdrop.bb-open .bb-wall-card--active .bb-x-left .is-spoiler-text'))`);
    if (ready) break;
    await sleep(200);
  }
  await sleep(600);

  const previewCheck = await evalJs(`(() => {
    const left = document.querySelector('.bb-notice-dialog-backdrop.bb-open .bb-wall-card--active .bb-x-left');
    const leftRect = left.getBoundingClientRect();
    const header = left.querySelector('.bb-x-header');
    const headerRect = header ? header.getBoundingClientRect() : null;
    const hcx = headerRect ? Math.round(headerRect.left + headerRect.width / 2) : 0;
    const hcy = headerRect ? Math.round(headerRect.top + headerRect.height / 2) : 0;
    const topAtHeader = headerRect ? document.elementsFromPoint(hcx, hcy)[0] : null;
    const headerVisible = Boolean(topAtHeader && header && (header.contains(topAtHeader) || topAtHeader === header));

    const spoilers = Array.from(left.querySelectorAll('.c-article__content .is-spoiler-text')).map((el, i) => {
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      const after = getComputedStyle(el, '::after');
      return {
        i,
        pos: cs.position,
        w: Math.round(r.width),
        h: Math.round(r.height),
        afterW: Math.round(parseFloat(after.width) || 0),
        afterH: Math.round(parseFloat(after.height) || 0),
        hasTippy: Boolean(el._tippy),
        bound: el.dataset.bbSpoilerBound === '1'
      };
    });
    return {
      leftW: Math.round(leftRect.width),
      leftH: Math.round(leftRect.height),
      headerVisible,
      topAtHeaderTag: topAtHeader ? topAtHeader.tagName + '.' + (topAtHeader.className || '') : null,
      count: spoilers.length,
      spoilers
    };
  })()`);

  assert(previewCheck.count >= 2, 'Quick Preview rendered real image spoilers', previewCheck);
  assert(previewCheck.headerVisible === true, 'Quick Preview author header (.bb-x-header) is unobstructed (NOT buried under spoiler ::after)', previewCheck);
  for (const s of previewCheck.spoilers) {
    assert(s.pos === 'relative', `Quick Preview spoiler #${s.i} has position: relative`, s);
    assert(s.bound && s.hasTippy, `Quick Preview spoiler #${s.i} hydrated with click & Tippy`, s);
    assert(Math.abs(s.afterW - s.w) <= 4 && Math.abs(s.afterH - s.h) <= 4, `Quick Preview spoiler #${s.i} ::after stays contained (not 717x701 full-pane wall)`, s);
  }

  await screenshot('harness/.artifacts/verify_spoiler_preview_masked.png');

  // Scroll first photo spoiler into view inside preview left pane and click it to reveal
  await evalJs(`(() => {
    const left = document.querySelector('.bb-notice-dialog-backdrop.bb-open .bb-wall-card--active .bb-x-left');
    const sp = left?.querySelector('.c-article__content .is-spoiler-text:has(a.photoswipe-image)') || left?.querySelector('.c-article__content .is-spoiler-text');
    if (sp) sp.scrollIntoView({ behavior: 'instant', block: 'center' });
  })()`);
  await sleep(250);

  await realClick('.bb-notice-dialog-backdrop.bb-open .bb-wall-card--active .bb-x-left .c-article__content .is-spoiler-text:has(a.photoswipe-image)', { scrollIntoView: false });
  await sleep(350);

  const previewAfterReveal = await evalJs(`(() => {
    const left = document.querySelector('.bb-notice-dialog-backdrop.bb-open .bb-wall-card--active .bb-x-left');
    const remaining = left?.querySelectorAll('.c-article__content .is-spoiler-text').length ?? -1;
    const orphanTippy = document.querySelectorAll('[data-tippy-root] .spoiler-tippy').length;
    return { remaining, orphanTippy };
  })()`);
  assert(previewAfterReveal.remaining === previewCheck.count - 1, 'Clicking spoiler inside Quick Preview reveals its image', { before: previewCheck.count, previewAfterReveal });
  assert(previewAfterReveal.orphanTippy === 0, 'No orphan .spoiler-tippy after revealing inside Quick Preview', previewAfterReveal);

  await screenshot('harness/.artifacts/verify_spoiler_preview_revealed.png');

  // Close Quick Preview cleanly
  await realClick('.bb-notice-dialog-backdrop.bb-open .bb-wall-card--active button[aria-label="關閉"]', { scrollIntoView: false });
  for (const ms of [50, 150, 400]) {
    await sleep(ms);
  }
  const afterClose = await evalJs(`(() => ({
    backdropOpen: Boolean(document.querySelector('.bb-notice-dialog-backdrop.bb-open')),
    spoilerTippies: document.querySelectorAll('[data-tippy-root] .spoiler-tippy').length
  }))()`);
  assert(afterClose.backdropOpen === false && afterClose.spoilerTippies === 0, 'Closing Quick Preview leaves zero lingering .spoiler-tippy', afterClose);

  return { passed: checks.length, checks };
}
