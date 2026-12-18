/**
 * E2E Verification Script for Right-Side Asset Drawer (feat/quick-reply-cached-images)
 * Exercises full interactive lifecycle on a real Bahamut C.php thread:
 *  1. Verifies NO unrequested button was added to .baha_quicktool.
 *  2. If logged in (.c-quick-reply .option .toolbar present), opens Quick Reply Modal and verifies
 *     .bb-drawer-qr-btn matches native sibling geometry (24x24, transparent bg, no boxy hover).
 *     If logged out (headless), opens drawer via bb:open-asset-drawer event.
 *  3. Exercises all 4 tabs: 符號 (43 emoticons / Klipy GIFs / 貼圖), 小屋圖片,
 *     快取圖片 (strictly insert-only), 範本 (add / insert / delete).
 *  4. Verifies Esc closes drawer cleanly across transition samples (50ms, 150ms, 400ms, 1500ms).
 */
export default async function run({ cdp, evalJs, realClick, realKey, screenshot, sleep }) {
  const checks = [];
  const assert = (cond, msg, detail = null) => {
    if (!cond) {
      throw new Error(`ASSERT FAIL: ${msg}${detail ? ' | ' + JSON.stringify(detail) : ''}`);
    }
    checks.push({ pass: true, msg });
  };

  await sleep(800);

  // 1. Confirm NO unrequested button in .baha_quicktool
  const hasQuicktoolBtn = await evalJs(`Boolean(document.querySelector('.baha_quicktool .bb-drawer-quicktool-btn'))`);
  assert(hasQuicktoolBtn === false, 'No unrequested button added to .baha_quicktool');

  await evalJs(`document.documentElement.setAttribute('data-theme', 'dark')`);
  await sleep(150);

  // 2. Check if logged-in Quick Reply toolbar exists
  const hasLoggedInToolbar = await evalJs(`Boolean(document.querySelector('.c-quick-reply .option .toolbar button[title="插入圖片"]'))`);

  if (hasLoggedInToolbar) {
    await realClick('.baha_quicktool .bb-quick-reply-btn');
    await sleep(350);

    const toolbarCheck = await evalJs(`(() => {
      const nativeBtn = document.querySelector('.c-quick-reply .option .toolbar button[title="插入圖片"]');
      const ourBtn = document.querySelector('.c-quick-reply .option .toolbar .bb-drawer-qr-btn');
      if (!nativeBtn || !ourBtn) return { found: false };
      const nr = nativeBtn.getBoundingClientRect();
      const or = ourBtn.getBoundingClientRect();
      const oSvg = ourBtn.querySelector('.bb-drawer-qr-icon--default')?.getBoundingClientRect();
      return {
        found: true,
        rev: ourBtn.dataset.bbAdRev,
        nativeRect: { w: Math.round(nr.width), h: Math.round(nr.height), y: Math.round(nr.y) },
        ourRect: { w: Math.round(or.width), h: Math.round(or.height), y: Math.round(or.y), cx: Math.round(or.x + or.width / 2), cy: Math.round(or.y + or.height / 2) },
        ourIcon: oSvg ? { w: Math.round(oSvg.width), h: Math.round(oSvg.height) } : null,
        ourBg: getComputedStyle(ourBtn).backgroundColor
      };
    })()`);

    assert(toolbarCheck.found && toolbarCheck.rev === '2', '.bb-drawer-qr-btn rev=2 present', toolbarCheck);
    assert(Math.abs(toolbarCheck.ourRect.w - toolbarCheck.nativeRect.w) <= 1, 'Toolbar button width matches native sibling', toolbarCheck);
    assert(Math.abs(toolbarCheck.ourRect.h - toolbarCheck.nativeRect.h) <= 1, 'Toolbar button height matches native sibling', toolbarCheck);
    assert(toolbarCheck.ourIcon?.w === 24 && toolbarCheck.ourIcon?.h === 24, 'Toolbar SVG icon is 24x24', toolbarCheck);
    assert(toolbarCheck.ourBg === 'rgba(0, 0, 0, 0)', 'Toolbar button background transparent', toolbarCheck);

    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: toolbarCheck.ourRect.cx, y: toolbarCheck.ourRect.cy });
    await sleep(150);
    const hoverBg = await evalJs(`getComputedStyle(document.querySelector('.bb-drawer-qr-btn')).backgroundColor`);
    assert(hoverBg === 'rgba(0, 0, 0, 0)', 'Hover keeps transparent background', { hoverBg });

    await realClick('.c-quick-reply .option .toolbar .bb-drawer-qr-btn');
    await sleep(350);
  } else {
    // Logged-out headless: open drawer via public custom event
    await evalJs(`window.dispatchEvent(new CustomEvent('bb:open-asset-drawer', { detail: { tab: 'symbols' } }))`);
    await sleep(350);
  }

  // 3. Verify Drawer open & all 4 tabs
  const openState = await evalJs(`(() => {
    const d = document.querySelector('.bb-asset-drawer');
    if (!d) return null;
    const r = d.getBoundingClientRect();
    return {
      isOpen: d.classList.contains('bb-open'),
      rightGap: Math.round(document.documentElement.clientWidth - r.right),
      w: Math.round(r.width),
      emoCount: d.querySelectorAll('[data-emotion-grid] .bb-ad-emotion-btn').length
    };
  })()`);
  assert(openState?.isOpen === true, 'Drawer opened cleanly', openState);
  assert(Math.abs(openState.rightGap) <= 2 && openState.w >= 360, 'Drawer flush to right edge', openState);
  assert(openState.emoCount === 43, 'Tab 1 (符號 -> 表情符號) rendered all 43 native emoticons', openState);

  await screenshot('harness/.artifacts/drawer_dark_audit.png');

  await evalJs(`document.querySelector('.bb-asset-drawer [data-sub="gif"]')?.click()`);
  await sleep(1400);
  const gifTiles = await evalJs(`document.querySelectorAll('.bb-asset-drawer [data-gif-grid] .bb-ad-gif-tile').length`);
  assert(gifTiles > 0, 'GIF sub-tab loaded Klipy GIFs', { gifTiles });

  await evalJs(`document.querySelector('.bb-asset-drawer [data-sub="sticker"]')?.click()`);
  await sleep(500);
  assert(await evalJs(`!document.querySelector('.bb-asset-drawer [data-subpanel="sticker"]')?.hidden`), 'Sticker sub-tab visible');

  await evalJs(`document.querySelector('.bb-asset-drawer [data-tab="home"]')?.click()`);
  await sleep(500);
  assert(await evalJs(`!document.querySelector('.bb-asset-drawer [data-panel="home"]')?.hidden`), 'Tab 2 (小屋圖片) visible');

  await evalJs(`document.querySelector('.bb-asset-drawer [data-tab="cache"]')?.click()`);
  await sleep(250);
  const cacheForbidden = await evalJs(`(() => {
    const p = document.querySelector('.bb-asset-drawer [data-panel="cache"]');
    return Array.from(p.querySelectorAll('button')).filter(b => /刪除|複製|匯出|清除/.test(b.textContent || '')).length;
  })()`);
  assert(cacheForbidden === 0, 'Tab 3 (快取圖片) is strictly insert-only', { cacheForbidden });

  await evalJs(`document.querySelector('.bb-asset-drawer [data-tab="templates"]')?.click()`);
  await sleep(200);
  await evalJs(`(() => {
    document.querySelector('.bb-asset-drawer [data-tpl-toggle-form]')?.click();
    document.querySelector('.bb-asset-drawer [data-tpl-title]').value = '驗證範本';
    document.querySelector('.bb-asset-drawer [data-tpl-content]').value = '第一行\\n第二行';
    document.querySelector('.bb-asset-drawer [data-tpl-form]')?.requestSubmit();
  })()`);
  await sleep(250);
  assert((await evalJs(`document.querySelectorAll('.bb-asset-drawer .bb-ad-tpl-card').length`)) === 1, 'Template saved');

  await evalJs(`document.querySelector('.bb-asset-drawer .bb-ad-tpl-card')?.click()`);
  await sleep(200);
  const tplFeedback = await evalJs(`document.querySelector('.bb-asset-drawer .bb-ad-feedback')?.textContent?.trim() || ''`);
  assert(tplFeedback.includes('範本') || tplFeedback.includes('複製') || tplFeedback.includes('插入'), 'Template click triggered feedback', { tplFeedback });

  await evalJs(`document.querySelector('.bb-asset-drawer .bb-ad-tpl-card__del')?.click()`);
  await sleep(200);
  assert((await evalJs(`document.querySelectorAll('.bb-asset-drawer .bb-ad-tpl-card').length`)) === 0, 'Template deleted');

  // 4. Esc closes drawer cleanly across transition samples
  await realKey('Escape');
  const samples = [];
  for (const ms of [50, 100, 250, 1100]) {
    await sleep(ms);
    samples.push(await evalJs(`document.querySelector('.bb-asset-drawer')?.classList.contains('bb-open') ?? false`));
  }
  assert(samples.every((open) => open === false), 'Esc closed drawer cleanly across all samples', { samples });

  return { passed: checks.length, hasLoggedInToolbar, checks };
}
