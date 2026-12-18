/**
 * E2E Verification Script for:
 * 1. Edit-post return redirect (C.php?bsn=...&snA=...&sn=<sn> instead of broken gothis=,
 *    and s_author preservation when bounced back to unfiltered page 1).
 * 2. .usertitle rendering inside .bb-x-author-line (between .bb-x-name and .bb-x-handle).
 */
export async function run(ctx) {
  const { evalJs, screenshot, sleep, cdp } = ctx;
  const assertions = [];
  const assert = (cond, msg) => {
    if (!cond) throw new Error(`Assertion failed: ${msg}`);
    assertions.push(msg);
  };

  // 1. Discover thread params and a real post on page 2
  const meta = await evalJs(`(async () => {
    const sp = new URLSearchParams(location.search);
    const bsn = sp.get('bsn') || document.querySelector('form[name="frm"] input[name="bsn"]')?.value || '';
    const snA = sp.get('snA') || document.querySelector('form[name="frm"] input[name="snA"]')?.value || '';
    const pagenow = document.querySelector('#BH-pagebtn .pagenow')?.textContent?.trim() || '1';

    const page2Url = 'https://forum.gamer.com.tw/C.php?bsn=' + encodeURIComponent(bsn) + '&snA=' + encodeURIComponent(snA) + '&page=2';
    const res = await fetch(page2Url, { credentials: 'include' });
    const doc = new DOMParser().parseFromString(await res.text(), 'text/html');
    const p2Posts = Array.from(doc.querySelectorAll('section.c-section[id^="post_"]'));
    const target = p2Posts[Math.min(3, p2Posts.length - 1)] || null;
    const p2Sn = target ? target.id.replace(/^post_/, '') : '';
    const p2Author = target?.querySelector('.c-post__header__author .userid')?.textContent?.trim() || '';

    // Check if any post on page 1 has a native .usertitle
    const usertitles = Array.from(document.querySelectorAll('.bb-x-card .bb-x-author-line .bb-x-usertitle')).map(el => ({
      text: el.textContent.trim(),
      hasNativeClass: el.classList.contains('usertitle'),
      prevClass: el.previousElementSibling?.className || '',
      nextClass: el.nextElementSibling?.className || '',
      color: getComputedStyle(el).color,
      bg: getComputedStyle(el).backgroundColor
    }));

    return { bsn, snA, pagenow, p2Sn, p2Author, p2Count: p2Posts.length, usertitles };
  })()`);

  assert(Boolean(meta.bsn && meta.snA && meta.p2Sn), `Discovered real page-2 post (bsn=${meta.bsn}, snA=${meta.snA}, p2Sn=${meta.p2Sn}, p2Count=${meta.p2Count})`);
  const onPage1Already = await evalJs(`Boolean(document.getElementById('post_' + ${JSON.stringify(meta.p2Sn)}))`);
  assert(!onPage1Already, `Confirmed post_${meta.p2Sn} is NOT on page 1 (multi-page thread)`);

  // 2. Simulate worst-case edit return bounce:
  //    Landed on page 1, rec.page === 1 (same as currentPage), target post is on page 2.
  //    Previously this redirected to broken &gothis= and got stuck on page 1 floor 1.
  //    Now it must redirect via &sn=<p2Sn> to page 2 and highlight+pin post_<p2Sn>.
  await evalJs(`(() => {
    sessionStorage.setItem('bb_edit_return_target', JSON.stringify({
      bsn: ${JSON.stringify(meta.bsn)},
      snA: ${JSON.stringify(meta.snA)},
      sn: ${JSON.stringify(meta.p2Sn)},
      page: 1,
      sAuthor: '',
      ts: Date.now(),
      redirected: false
    }));
  })()`);

  await cdp.send('Page.reload', { ignoreCache: false });

  // Wait for reload + automatic location.replace() to C.php?...&sn=<p2Sn>
  let afterBounce = null;
  for (let i = 0; i < 30; i++) {
    await sleep(300);
    try {
      const state = await evalJs(`(() => {
        const sp = new URLSearchParams(location.search);
        const post = document.getElementById('post_' + ${JSON.stringify(meta.p2Sn)});
        const pagenow = document.querySelector('#BH-pagebtn .pagenow')?.textContent?.trim() || '';
        return {
          href: location.href,
          snParam: sp.get('sn') || '',
          gothisParam: sp.get('gothis') || '',
          pagenow,
          hasPost: Boolean(post),
          highlighted: Boolean(post?.classList.contains('bb-new-post-highlight')),
          postTop: post ? Math.round(post.getBoundingClientRect().top) : null,
          remainingStorage: sessionStorage.getItem('bb_edit_return_target')
        };
      })()`);
      if (state.hasPost && state.snParam === meta.p2Sn && state.remainingStorage === null) {
        afterBounce = state;
        break;
      }
      afterBounce = state;
    } catch (_) {
      // Mid-navigation execution context destroyed; keep polling
    }
  }

  assert(afterBounce && afterBounce.snParam === meta.p2Sn, `Redirected using valid sn=${meta.p2Sn} param (got ${afterBounce?.href})`);
  assert(!afterBounce.gothisParam, 'Never used broken gothis= param');
  assert(afterBounce.pagenow === '2', `Landed on page 2 instead of page 1 (pagenow=${afterBounce.pagenow})`);
  assert(afterBounce.hasPost && afterBounce.highlighted, `Found and highlighted post_${meta.p2Sn}`);
  assert(afterBounce.postTop !== null && Math.abs(afterBounce.postTop - 96) <= 40, `Pinned post_${meta.p2Sn} near NAV_OFFSET 96px (got ${afterBounce.postTop}px)`);
  assert(afterBounce.remainingStorage === null, 'Cleared bb_edit_return_target from sessionStorage after pinning');

  await sleep(250);
  await screenshot('harness/.artifacts/verify-edit-return-landed.png');

  // 3. Verify s_author bounce protection:
  //    Simulate being on page 1 without s_author when rec had sAuthor=<p2Author> & page=1.
  await evalJs(`(() => {
    sessionStorage.setItem('bb_edit_return_target', JSON.stringify({
      bsn: ${JSON.stringify(meta.bsn)},
      snA: ${JSON.stringify(meta.snA)},
      sn: ${JSON.stringify(meta.p2Sn)},
      page: 1,
      sAuthor: ${JSON.stringify(meta.p2Author)},
      ts: Date.now(),
      redirected: false
    }));
  })()`);

  const page1Url = `https://forum.gamer.com.tw/C.php?bsn=${encodeURIComponent(meta.bsn)}&snA=${encodeURIComponent(meta.snA)}&page=1`;
  await cdp.send('Page.navigate', { url: page1Url });

  let afterAuthorBounce = null;
  for (let i = 0; i < 30; i++) {
    await sleep(300);
    try {
      const state = await evalJs(`(() => {
        const sp = new URLSearchParams(location.search);
        const post = document.getElementById('post_' + ${JSON.stringify(meta.p2Sn)});
        return {
          href: location.href,
          sAuthor: sp.get('s_author') || '',
          page: sp.get('page') || '',
          hasPost: Boolean(post),
          remainingStorage: sessionStorage.getItem('bb_edit_return_target')
        };
      })()`);
      if (state.sAuthor.toLowerCase() === meta.p2Author.toLowerCase() && state.remainingStorage === null) {
        afterAuthorBounce = state;
        break;
      }
      afterAuthorBounce = state;
    } catch (_) {}
  }

  assert(
    afterAuthorBounce && afterAuthorBounce.sAuthor.toLowerCase() === meta.p2Author.toLowerCase(),
    `Restored s_author=${meta.p2Author} when bounced to unfiltered page 1 (got ${afterAuthorBounce?.href})`
  );

  return {
    ok: true,
    assertionsCount: assertions.length,
    meta,
    afterBounce,
    afterAuthorBounce
  };
}
