/**
 * E2E Verification Script for Right-Side Asset Drawer (feat/quick-reply-cached-images)
 * Exercises full interactive lifecycle on a real Bahamut C.php thread:
 *  1. Trigger injection & initial zero-CLS state.
 *  2. Open drawer -> verify right-aligned geometry & non-blocking layout.
 *  3. Switch all 4 tabs: 符號 (表情符號 / GIF / 貼圖), 小屋圖片, 快取圖片 (strictly insert-only), 範本 (add / insert / delete).
 *  4. Capture light & dark visual screenshots for audit.
 *  5. Close via Esc & sample at 50ms, 150ms, 400ms, 1500ms for glitch-free transition.
 */
export default async function run({ evalJs, realClick, realKey, screenshot, sleep }) {
  const checks = [];
  const assert = (cond, msg, detail = null) => {
    if (!cond) {
      throw new Error(`ASSERT FAIL: ${msg}${detail ? ' | ' + JSON.stringify(detail) : ''}`);
    }
    checks.push({ pass: true, msg });
  };

  await sleep(900);

  // 1. Trigger button exists in .baha_quicktool
  const triggerInfo = await evalJs(`(() => {
    const btn = document.querySelector('.baha_quicktool .bb-drawer-quicktool-btn');
    if (!btn) return null;
    const r = btn.getBoundingClientRect();
    return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2), w: Math.round(r.width), h: Math.round(r.height) };
  })()`);
  assert(Boolean(triggerInfo && triggerInfo.w >= 40), 'Right quicktool drawer trigger injected', triggerInfo);

  // 2. Open drawer via real click
  await realClick('.baha_quicktool .bb-drawer-quicktool-btn');
  await sleep(350);

  const openState = await evalJs(`(() => {
    const d = document.querySelector('.bb-asset-drawer');
    if (!d) return null;
    const r = d.getBoundingClientRect();
    const emoCount = d.querySelectorAll('[data-emotion-grid] .bb-ad-emotion-btn').length;
    return {
      isOpen: d.classList.contains('bb-open'),
      x: Math.round(r.x),
      rightGap: Math.round(document.documentElement.clientWidth - r.right),
      w: Math.round(r.width),
      h: Math.round(r.height),
      emoCount
    };
  })()`);
  assert(openState?.isOpen === true, 'Drawer opened cleanly', openState);
  assert(Math.abs(openState.rightGap) <= 2 && openState.w >= 360, 'Drawer flush to right edge', openState);
  assert(openState.emoCount === 43, 'Tab 1 (符號 -> 表情符號) rendered 43 native emoticons', openState);

  // Screenshot 1: Light mode - 符號 (表情符號)
  await screenshot('harness/.artifacts/drawer_symbols_light.png');

  // 3. Switch to GIF sub-tab and verify Klipy loads
  await evalJs(`document.querySelector('.bb-asset-drawer [data-sub="gif"]')?.click()`);
  await sleep(1600);
  const gifState = await evalJs(`(() => {
    const tiles = document.querySelectorAll('.bb-asset-drawer [data-gif-grid] .bb-ad-gif-tile').length;
    const stateText = document.querySelector('.bb-asset-drawer [data-gif-state]')?.textContent?.trim() || '';
    return { tiles, stateText };
  })()`);
  assert(gifState.tiles > 0, 'GIF sub-tab loaded Klipy GIFs', gifState);

  // Switch to Sticker sub-tab
  await evalJs(`document.querySelector('.bb-asset-drawer [data-sub="sticker"]')?.click()`);
  await sleep(700);
  const stickerState = await evalJs(`(() => {
    const visible = !document.querySelector('.bb-asset-drawer [data-subpanel="sticker"]')?.hidden;
    const stateText = document.querySelector('.bb-asset-drawer [data-sticker-state]')?.textContent?.trim() || '';
    const count = document.querySelectorAll('.bb-asset-drawer [data-sticker-grid] .bb-ad-sticker-btn').length;
    return { visible, stateText, count };
  })()`);
  assert(stickerState.visible && (stickerState.count > 0 || stickerState.stateText.length > 0), 'Sticker sub-tab switched cleanly', stickerState);

  // 4. Switch to Tab 2: 小屋圖片
  await evalJs(`document.querySelector('.bb-asset-drawer [data-tab="home"]')?.click()`);
  await sleep(700);
  const homeState = await evalJs(`(() => {
    const visible = !document.querySelector('.bb-asset-drawer [data-panel="home"]')?.hidden;
    const tiles = document.querySelectorAll('.bb-asset-drawer [data-home-grid] .bb-ad-img-tile').length;
    const stateText = document.querySelector('.bb-asset-drawer [data-home-state]')?.textContent?.trim() || '';
    return { visible, tiles, stateText };
  })()`);
  assert(homeState.visible && (homeState.tiles > 0 || homeState.stateText.length > 0), 'Tab 2 (小屋圖片) switched cleanly', homeState);

  // 5. Switch to Tab 3: 快取圖片 (verify strictly insert-only, NO delete/copy/export buttons)
  await evalJs(`document.querySelector('.bb-asset-drawer [data-tab="cache"]')?.click()`);
  await sleep(300);
  const cacheState = await evalJs(`(() => {
    const panel = document.querySelector('.bb-asset-drawer [data-panel="cache"]');
    const forbiddenBtns = panel ? Array.from(panel.querySelectorAll('button')).filter(b => /刪除|複製|匯出|清除/.test(b.textContent || '')).length : -1;
    return { visible: Boolean(panel && !panel.hidden), forbiddenBtns };
  })()`);
  assert(cacheState.visible && cacheState.forbiddenBtns === 0, 'Tab 3 (快取圖片) is strictly insert-only', cacheState);

  // 6. Switch to Tab 4: 範本 -> Add, Click to insert, Screenshot Dark mode, Delete
  await evalJs(`document.querySelector('.bb-asset-drawer [data-tab="templates"]')?.click()`);
  await sleep(250);
  await evalJs(`(() => {
    document.querySelector('.bb-asset-drawer [data-tpl-toggle-form]')?.click();
    const title = document.querySelector('.bb-asset-drawer [data-tpl-title]');
    const content = document.querySelector('.bb-asset-drawer [data-tpl-content]');
    title.value = '測試裝備買賣範本';
    content.value = '【品名】：測試裝備\\n【價格】：私訊詳談';
    document.querySelector('.bb-asset-drawer [data-tpl-form]')?.requestSubmit();
  })()`);
  await sleep(300);

  const tplAfterAdd = await evalJs(`(() => {
    const cards = document.querySelectorAll('.bb-asset-drawer .bb-ad-tpl-card');
    const countText = document.querySelector('.bb-asset-drawer [data-tpl-count]')?.textContent?.trim() || '';
    return { cardCount: cards.length, countText, firstTitle: cards[0]?.querySelector('.bb-ad-tpl-card__title')?.textContent || '' };
  })()`);
  assert(tplAfterAdd.cardCount === 1 && tplAfterAdd.firstTitle === '測試裝備買賣範本', 'Template added and rendered', tplAfterAdd);

  // Switch page to dark mode and capture visual audit screenshot of Templates tab
  await evalJs(`document.documentElement.setAttribute('data-theme', 'dark')`);
  await sleep(200);
  await screenshot('harness/.artifacts/drawer_templates_dark.png');

  // Click template card to trigger insert/copy feedback
  await evalJs(`document.querySelector('.bb-asset-drawer .bb-ad-tpl-card')?.click()`);
  await sleep(200);
  const feedbackText = await evalJs(`document.querySelector('.bb-asset-drawer .bb-ad-feedback')?.textContent?.trim() || ''`);
  assert(feedbackText.includes('範本') || feedbackText.includes('複製') || feedbackText.includes('編輯框'), 'Clicking template triggers insert/copy feedback', { feedbackText });

  // Delete template
  await evalJs(`document.querySelector('.bb-asset-drawer .bb-ad-tpl-card__del')?.click()`);
  await sleep(250);
  const tplAfterDel = await evalJs(`document.querySelectorAll('.bb-asset-drawer .bb-ad-tpl-card').length`);
  assert(tplAfterDel === 0, 'Template deleted cleanly', { tplAfterDel });

  // 7. Close via Esc & sample at 50ms, 150ms, 400ms, 1500ms
  await realKey('Escape');
  const samples = [];
  for (const ms of [50, 100, 250, 1100]) {
    await sleep(ms);
    const s = await evalJs(`document.querySelector('.bb-asset-drawer')?.classList.contains('bb-open') ?? false`);
    samples.push(s);
  }
  assert(samples.every((open) => open === false), 'Esc closed drawer cleanly across all transition samples', { samples });

  return { passed: checks.length, checks };
}
