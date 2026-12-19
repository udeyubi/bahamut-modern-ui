/**
 * E2E Verification Script for #down / last=1 / #quickPostAnchor / #post_<id> anchor alignment
 * and pinElementToTop hidden/fixed target safety.
 *
 * Run via:
 *   node harness/gate.mjs --url "https://forum.gamer.com.tw/C.php?bsn=60030&snA=518915" --strict --e2e-script harness/e2e_hash_down_anchor.mjs --screenshot harness/.artifacts/verify_hash_down.png
 */
export default async function run({ cdp, evalJs, screenshot, sleep }) {
  const checks = [];
  const assert = (cond, msg, detail = null) => {
    if (!cond) {
      throw new Error(`ASSERT FAIL: ${msg}${detail ? ' | ' + JSON.stringify(detail) : ''}`);
    }
    checks.push({ pass: true, msg, detail });
  };

  const navigateAndWait = async (url) => {
    const loaded = new Promise((resolve) => {
      const handler = () => resolve();
      cdp.on('Page.loadEventFired', handler);
    });
    await cdp.send('Page.navigate', { url });
    await Promise.race([loaded, sleep(10000)]);
    await sleep(600);
  };

  const sampleLastFloor = async (label) => {
    return evalJs(`(() => {
      const posts = [...document.querySelectorAll('.main-container__center section.c-section[id^="post_"]')];
      const last = posts[posts.length - 1];
      const rect = last ? last.getBoundingClientRect() : null;
      const maxScrollY = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
      return {
        label: ${JSON.stringify(label)},
        href: location.href,
        hash: location.hash,
        scrollY: Math.round(window.scrollY),
        maxScrollY: Math.round(maxScrollY),
        atBottom: Math.abs(window.scrollY - maxScrollY) <= 4,
        innerHeight: window.innerHeight,
        scrollHeight: document.documentElement.scrollHeight,
        postCount: posts.length,
        dividerCount: document.querySelectorAll('.bb-page-divider').length,
        lastId: last ? last.id : null,
        lastFloor: last ? (last.querySelector('.floor')?.dataset?.floor || last.querySelector('.floor')?.textContent?.trim()) : null,
        lastTop: rect ? Math.round(rect.top) : null,
        lastBottom: rect ? Math.round(rect.bottom) : null
      };
    })()`);
  };

  const isPinnedOrClamped = (s) =>
    (s.lastTop !== null && Math.abs(s.lastTop - 96) <= 12) ||
    (s.atBottom && s.lastTop !== null && s.lastTop >= 96 && s.lastTop < s.innerHeight);

  // =========================================================================
  // 1. Navigate to real C.php?...&last=1#down and verify last-floor alignment
  // =========================================================================
  const downUrl = 'https://forum.gamer.com.tw/C.php?bsn=60030&snA=518915&last=1#down';
  await navigateAndWait(downUrl);

  const downSamples = [];
  for (const delay of [0, 150, 250, 600]) {
    if (delay) await sleep(delay);
    downSamples.push(await sampleLastFloor(`down+${delay}`));
  }

  const sDown = downSamples[downSamples.length - 1];
  assert(sDown.postCount > 0 && sDown.lastId, '#down page rendered posts', sDown);
  assert(sDown.dividerCount === 0, 'No spurious loadPrevPage on #down initial load', sDown);
  assert(isPinnedOrClamped(sDown), '#down lands cleanly on last floor (top≈96px or bottom-clamped)', downSamples);

  // Trigger 4 ResizeObserver height mutations above lastPost while pinElementToTop is active
  // (also inject a hidden div right after a[name="down"] to mirror logged-in #fe_balloon_toolbar)
  const resizeSamples = [];
  for (let i = 1; i <= 4; i++) {
    await evalJs(`(() => {
      const first = document.querySelector('.main-container__center section.c-section[id^="post_"]');
      if (first) {
        let spacer = first.querySelector('.__bb_test_spacer');
        if (!spacer) {
          spacer = document.createElement('div');
          spacer.className = '__bb_test_spacer';
          first.appendChild(spacer);
        }
        spacer.style.height = '${i * 90}px';
      }
    })()`);
    await sleep(140);
    resizeSamples.push(await sampleLastFloor(`resize-${i}`));
  }

  assert(
    resizeSamples.every(isPinnedOrClamped),
    '#down stays pinned on last floor with zero -96px drift across 4 ResizeObserver height changes',
    resizeSamples
  );

  await evalJs(`document.querySelectorAll('.__bb_test_spacer').forEach(el => el.remove())`);
  await sleep(300);
  const settledDown = await sampleLastFloor('down-settled');
  assert(isPinnedOrClamped(settledDown), '#down remains pinned after layout settles', settledDown);

  await screenshot('harness/.artifacts/verify_hash_down_landed.png');

  // Verify real user wheel scroll immediately releases pin tracking
  const beforeWheelY = settledDown.scrollY;
  for (let i = 0; i < 4; i++) {
    await cdp.send('Input.dispatchMouseEvent', {
      type: 'mouseWheel',
      x: 600,
      y: 400,
      deltaX: 0,
      deltaY: -200
    });
    await sleep(60);
  }
  await sleep(350);
  const afterWheel = await sampleLastFloor('down-after-wheel');
  assert(
    afterWheel.scrollY < beforeWheelY - 100,
    'User wheel scroll releases pin tracking immediately',
    { beforeWheelY, afterWheelY: afterWheel.scrollY }
  );

  // =========================================================================
  // 2. Verify #quickPostAnchor (whose sibling is position:fixed .bb-reply-modal)
  //    does NOT repeatedly drift by -96px on ResizeObserver
  // =========================================================================
  const quickAnchorUrl = 'https://forum.gamer.com.tw/C.php?bsn=60030&snA=518915&last=1#quickPostAnchor';
  await navigateAndWait(quickAnchorUrl);
  const qBefore = await sampleLastFloor('quick-before-resize');
  for (let i = 1; i <= 4; i++) {
    await evalJs(`(() => {
      const first = document.querySelector('.main-container__center section.c-section[id^="post_"]');
      if (first) {
        let spacer = first.querySelector('.__bb_test_spacer');
        if (!spacer) {
          spacer = document.createElement('div');
          spacer.className = '__bb_test_spacer';
          first.appendChild(spacer);
        }
        spacer.style.height = '${i * 75}px';
      }
    })()`);
    await sleep(140);
  }
  await evalJs(`document.querySelectorAll('.__bb_test_spacer').forEach(el => el.remove())`);
  await sleep(250);
  const qAfter = await sampleLastFloor('quick-after-resize');
  assert(
    Math.abs(qAfter.scrollY - qBefore.scrollY) <= 40,
    '#quickPostAnchor does not drift repeatedly by -96px across ResizeObserver events',
    { qBefore, qAfter }
  );

  // =========================================================================
  // 3. Verify normal floor hash anchor (#post_<id>) still aligns to top≈96px
  // =========================================================================
  const midPostId = await evalJs(`(() => {
    const posts = [...document.querySelectorAll('.main-container__center section.c-section[id^="post_"]')];
    const mid = posts[Math.floor(posts.length / 2)];
    return mid ? mid.id : null;
  })()`);
  assert(Boolean(midPostId), 'Found mid-page post id for standard hash anchor check', { midPostId });

  const midHashUrl = `https://forum.gamer.com.tw/C.php?bsn=60030&snA=518915&page=3#${midPostId}`;
  await navigateAndWait(midHashUrl);
  const midCheck = await evalJs(`(() => {
    const el = document.getElementById(${JSON.stringify(midPostId)});
    const rect = el ? el.getBoundingClientRect() : null;
    return {
      id: ${JSON.stringify(midPostId)},
      found: Boolean(el),
      top: rect ? Math.round(rect.top) : null,
      scrollY: Math.round(window.scrollY)
    };
  })()`);
  assert(
    midCheck.found && midCheck.top !== null && Math.abs(midCheck.top - 96) <= 12,
    'Standard #post_<id> hash anchor still aligns cleanly to top≈96px',
    midCheck
  );

  return { ok: true, checksCount: checks.length, checks };
}
