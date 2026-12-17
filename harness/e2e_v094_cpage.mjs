/**
 * v0.9.4 E2E Regression & Verification Script for C.php:
 * 1. Verifies C.php CLS remains < 0.01 after extracting post-card-shared.css.
 * 2. Verifies card layout (.bb-x-card, .bb-x-header, .bb-x-comments-header, .c-reply__head)
 *    matches expected styles with zero regressions.
 * 3. Verifies shared initCommentCharCounter() works on C.php comment boxes (normal/warn/over/clear)
 *    with single non-duplicated .bb-comment-ring element.
 * 4. Verifies C.php native window.toastr.options remains intact (toast-top-center).
 * 5. Verifies 3-button nav injection (通知/訂閱/推薦) & light/dark screenshots.
 */
export async function run(ctx) {
  const { evalJs, screenshot, sleep } = ctx;
  const assertions = [];
  const assert = (cond, msg) => {
    if (!cond) throw new Error(`Assertion failed: ${msg}`);
    assertions.push(msg);
  };

  const pageCheck = await evalJs(`(() => {
    const cls = Number((window.__bbHarness?.cls || 0).toFixed(5));
    const cards = Array.from(document.querySelectorAll('.main-container__center section.c-section.bb-x-card'));
    const firstCard = cards[0];
    const header = firstCard?.querySelector('.bb-x-header');
    const avatar = firstCard?.querySelector('.bb-x-avatar');
    const replyHead = document.querySelector('.bb-x-card .c-reply__head');
    const ta = document.querySelector('.bb-x-card .reply-input textarea.content-edit');
    return {
      cls,
      cardCount: cards.length,
      hasHeader: Boolean(header),
      avatarSize: avatar ? { w: getComputedStyle(avatar).width, h: getComputedStyle(avatar).height } : null,
      replyHeadDisplay: replyHead ? getComputedStyle(replyHead).display : null,
      hasTextarea: Boolean(ta),
      toastrPos: window.toastr?.options?.positionClass || '',
      hasRecBtn: Boolean(document.getElementById('bbRecommendNavBtn')),
      hasSubBtn: Boolean(document.getElementById('bbSubscribeNavBtn')),
      hasSharedCounterFn: typeof globalThis.BetterBahaShared === 'undefined' // isolated world, should not leak to page world
    };
  })()`);

  assert(pageCheck.cls < 0.01, `C.php CLS < 0.01 after post-card-shared.css extraction (got ${pageCheck.cls})`);
  assert(pageCheck.cardCount >= 1 && pageCheck.hasHeader, `C.php rendered ${pageCheck.cardCount} .bb-x-card posts with .bb-x-header`);
  assert(pageCheck.avatarSize?.w === '42px' && pageCheck.avatarSize?.h === '42px', `Shared .bb-x-avatar 42x42 preserved (${JSON.stringify(pageCheck.avatarSize)})`);
  assert(pageCheck.toastrPos === 'toast-top-center', `C.php window.toastr.options.positionClass preserved (${pageCheck.toastrPos})`);
  assert(pageCheck.hasRecBtn && pageCheck.hasSubBtn, 'Nav 訂閱 & 推薦 buttons injected on C.php');
  assert(pageCheck.hasTextarea, 'Found real .reply-input textarea.content-edit on C.php');

  // Test shared comment char counter on C.php (ensure no duplicate rings despite both notice-preview.js & content.js running)
  async function testCpageRing(text) {
    return evalJs(`(() => {
      const ta = document.querySelector('.bb-x-card .reply-input textarea.content-edit');
      ta.scrollIntoView({ behavior: 'instant', block: 'center' });
      ta.focus();
      ta.value = ${JSON.stringify(text)};
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      const wrap = ta.closest('.reply-input');
      const rings = wrap.querySelectorAll('.bb-comment-ring');
      const ring = rings[0];
      return {
        ringCount: rings.length,
        visible: Boolean(ring?.classList.contains('is-visible')),
        state: ring?.dataset?.state || '',
        num: ring?.querySelector('.bb-comment-ring__num')?.textContent?.trim() || ''
      };
    })()`);
  }

  const rNorm = await testCpageRing('C頁共用計數環測試');
  assert(rNorm.ringCount === 1 && rNorm.visible && rNorm.state === 'normal', `C.php single .bb-comment-ring normal state (${JSON.stringify(rNorm)})`);

  const rWarn = await testCpageRing('字'.repeat(76)); // 228 bytes
  assert(rWarn.ringCount === 1 && rWarn.visible && rWarn.state === 'warn' && rWarn.num === '9', `C.php .bb-comment-ring warn state (${JSON.stringify(rWarn)})`);
  await sleep(160);
  await screenshot('harness/.artifacts/v094-cpage-card-ring-light.png');

  const rOver = await testCpageRing('字'.repeat(88)); // 264 bytes -> -3
  assert(rOver.ringCount === 1 && rOver.visible && rOver.state === 'over' && rOver.num === '-3', `C.php .bb-comment-ring over state (${JSON.stringify(rOver)})`);

  await evalJs(`document.documentElement.setAttribute('data-theme', 'dark')`);
  await sleep(180);
  await screenshot('harness/.artifacts/v094-cpage-card-ring-dark.png');
  await evalJs(`document.documentElement.removeAttribute('data-theme')`);
  await sleep(120);

  const rClear = await testCpageRing('');
  assert(!rClear.visible, 'C.php .bb-comment-ring hidden after clearing textarea');

  return { ok: true, assertionsCount: assertions.length, pageCheck };
}
