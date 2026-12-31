/**
 * E2E Verification Script for Sticker Favorites (feat/sticker-favorites)
 * Exercises full interactive lifecycle on a real Bahamut C.php thread:
 *  1. Intercepts only `api.gamer.com.tw/sticker/v1/my_stickers.php` via CDP Fetch so the
 *     real unpacked extension renders real Bahamut official sticker PNGs (im.bahamut.com.tw)
 *     including visible packs, a hidden pack (visible:false), and an expired pack.
 *  2. Verifies Favorites is NOT auto-selected on open ("不用預設開啟").
 *  3. Verifies pack strip order & geometry: [store, settings, recent, favorites, visible packs...].
 *  4. Verifies top-left ✎ and top-right ★ have zero overlap and ★ click does not trigger insert.
 *  5. Verifies add/remove favorite, Favorites tab count (N / 500), empty state, and real reload persistence.
 *  6. Verifies hidden-pack favorite retention, expired-pack filtering, cross-tab storage sync,
 *     and 500-sticker cap enforcement via the extension's real chrome.storage.local.
 *  7. Captures Dark & Light mode screenshots for visual audit.
 */
class SessionClient {
  constructor(cdp, sessionId) {
    this.cdp = cdp;
    this.sessionId = sessionId;
    this.nextId = 1;
    this.pending = new Map();
    cdp.on('Target.receivedMessageFromTarget', (params) => {
      if (params.sessionId !== this.sessionId) return;
      const msg = JSON.parse(params.message);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(`${msg.error.message} (${msg.error.code})`));
        else resolve(msg.result);
      }
    });
  }
  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.cdp
        .send('Target.sendMessageToTarget', {
          sessionId: this.sessionId,
          message: JSON.stringify({ id, method, params })
        })
        .catch(reject);
    });
  }
  async evalJs(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression: `(async () => { return (${expression}); })()`,
      awaitPromise: true,
      returnByValue: true
    });
    if (res.exceptionDetails) {
      throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text);
    }
    return res.result?.value;
  }
}

export default async function run({ cdp, extensionId, evalJs, realClick, realKey, screenshot, sleep }) {
  const checks = [];
  const assert = (cond, msg, detail = null) => {
    if (!cond) {
      throw new Error(`ASSERT FAIL: ${msg}${detail ? ' | ' + JSON.stringify(detail) : ''}`);
    }
    checks.push({ pass: true, msg });
  };

  // Real official Bahamut sticker packs (verified HTTP 200 on im.bahamut.com.tw/sticker/{id}/{sid}.png)
  const stickerApiPayload = {
    data: {
      list: [
        {
          id: 1,
          name: '官方測試貼圖一',
          visible: true,
          period: 0,
          startTime: 0,
          stickers: ['01', '02', '03', '04', '05', '06', '07', '08']
        },
        {
          id: 2,
          name: '官方測試貼圖二',
          visible: true,
          period: 0,
          startTime: 0,
          stickers: ['01', '02', '03', '04']
        },
        {
          id: 3,
          name: '官方測試貼圖三',
          visible: true,
          period: 0,
          startTime: 0,
          stickers: ['01', '02', '03', '04']
        },
        {
          id: 4,
          name: '已隱藏貼圖包',
          visible: false,
          period: 0,
          startTime: 0,
          stickers: ['01', '02']
        },
        {
          id: 5,
          name: '已過期貼圖包',
          visible: true,
          period: 86400000,
          startTime: 1000000,
          stickers: ['01', '02']
        }
      ]
    }
  };

  // Open an isolated chrome-extension://<id>/src/popup.html target (flatten: false) for stable
  // chrome.storage.local operations across Page.reload and iframe churn on the forum tab.
  const popupUrl = `chrome-extension://${extensionId}/src/popup.html`;
  const { targetId: popupTargetId } = await cdp.send('Target.createTarget', { url: popupUrl });
  const { sessionId: popupSessionId } = await cdp.send('Target.attachToTarget', {
    targetId: popupTargetId,
    flatten: false
  });
  const popup = new SessionClient(cdp, popupSessionId);
  await popup.send('Page.enable');
  await sleep(300);
  await cdp.send('Page.bringToFront');
  await sleep(150);

  const evalExt = (expression) => popup.evalJs(expression);

  try {

  // Intercept ONLY my_stickers.php so headless unauthenticated browser receives owned packs
  await cdp.send('Fetch.enable', {
    patterns: [{ urlPattern: '*api.gamer.com.tw/sticker/v1/my_stickers.php*' }]
  });
  const encodedBody = Buffer.from(JSON.stringify(stickerApiPayload), 'utf8').toString('base64');
  cdp.on('Fetch.requestPaused', async (params) => {
    try {
      await cdp.send('Fetch.fulfillRequest', {
        requestId: params.requestId,
        responseCode: 200,
        responseHeaders: [
          { name: 'Content-Type', value: 'application/json; charset=utf-8' },
          { name: 'Access-Control-Allow-Origin', value: 'https://forum.gamer.com.tw' },
          { name: 'Access-Control-Allow-Credentials', value: 'true' }
        ],
        body: encodedBody
      });
    } catch (_) {}
  });

  await sleep(500);

  // Start clean: clear sticker caches in extension storage & localStorage mirrors
  await evalExt(`new Promise((resolve) => {
    chrome.storage.local.remove([
      'bb_favorite_stickers_v1', 'bb_favorite_stickers_meta_v1',
      'bb_recent_stickers_v1', 'bb_recent_stickers_meta_v1',
      'bb_sticker_names_v1', 'bb_sticker_names_meta_v1'
    ], () => resolve(true));
  })`);
  await evalJs(`(() => {
    localStorage.removeItem('hahamut_stickered');
    localStorage.removeItem('bb_favorite_stickers_mirror_v1');
    localStorage.removeItem('bb_recent_stickers_mirror_v1');
    localStorage.removeItem('bb_sticker_names_mirror_v1');
  })()`);

  // Dark theme first
  await evalJs(`document.documentElement.setAttribute('data-theme', 'dark')`);
  await sleep(150);

  // Open drawer -> 符號 -> 貼圖
  await evalJs(`window.dispatchEvent(new CustomEvent('bb:open-asset-drawer', { detail: { tab: 'symbols' } }))`);
  await sleep(300);
  await realClick('.bb-asset-drawer [data-sub="sticker"]');
  await sleep(700);

  // 1. Verify pack strip structure, geometry, and that Favorites is NOT auto-selected
  const stripState = await evalJs(`(() => {
    const strip = document.querySelector('.bb-asset-drawer [data-sticker-packs]');
    if (!strip) return null;
    const children = Array.from(strip.children);
    const items = children.map((el) => {
      const r = el.getBoundingClientRect();
      return {
        tag: el.tagName,
        packId: el.dataset.packId || null,
        title: el.title,
        active: el.classList.contains('is-active'),
        w: Math.round(r.width),
        h: Math.round(r.height),
        y: Math.round(r.top)
      };
    });
    const title = document.querySelector('.bb-asset-drawer [data-sticker-title]')?.textContent?.trim() || '';
    const tileCount = document.querySelectorAll('.bb-asset-drawer .bb-ad-sticker-btn').length;
    return { items, title, tileCount };
  })()`);

  assert(stripState && stripState.items.length === 7, 'Pack strip has 7 items (store, settings, recent, favorites, 3 visible non-expired packs)', stripState);
  assert(stripState.items[2].packId === 'recent', 'Index 2 is recent (clock)', stripState.items[2]);
  assert(stripState.items[3].packId === 'favorites', 'Index 3 is favorites (star)', stripState.items[3]);
  assert(stripState.items[3].active === false, 'Favorites is NOT auto-selected on open', stripState.items[3]);
  assert(stripState.items[4].packId === '1' && stripState.items[4].active === true, 'Default opens first pack when recent is empty', stripState.items[4]);
  assert(
    !stripState.items.some((i) => i.packId === '4' || i.packId === '5'),
    'Hidden pack (4) and expired pack (5) excluded from pack strip',
    stripState.items
  );
  assert(
    stripState.items[2].w === 36 &&
      stripState.items[2].h === 36 &&
      stripState.items[3].w === 36 &&
      stripState.items[3].h === 36 &&
      Math.abs(stripState.items[2].y - stripState.items[3].y) <= 1,
    'Favorites tab button matches Recent button geometry (36x36, aligned y)',
    { recent: stripState.items[2], favorites: stripState.items[3] }
  );
  assert(stripState.tileCount === 8, 'Pack 1 rendered 8 stickers', stripState);

  // 2. Hover first sticker & check corner geometry (✎ top-left vs ★ top-right, zero overlap)
  const firstTileCenter = await evalJs(`(() => {
    const t = document.querySelector('.bb-asset-drawer .bb-ad-sticker-btn[data-sticker-key="1:01"]');
    const r = t.getBoundingClientRect();
    return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
  })()`);
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: firstTileCenter.x, y: firstTileCenter.y });
  await sleep(180);

  const cornerGeo = await evalJs(`(() => {
    const tile = document.querySelector('.bb-asset-drawer .bb-ad-sticker-btn[data-sticker-key="1:01"]');
    const edit = tile.querySelector('.bb-ad-sticker-edit');
    const fav = tile.querySelector('.bb-ad-sticker-fav');
    const tr = tile.getBoundingClientRect();
    const er = edit.getBoundingClientRect();
    const fr = fav.getBoundingClientRect();
    return {
      editOpacity: Number(getComputedStyle(edit).opacity),
      favOpacity: Number(getComputedStyle(fav).opacity),
      editLeftOffset: Math.round(er.left - tr.left),
      favRightOffset: Math.round(tr.right - fr.right),
      gapBetween: Math.round(fr.left - er.right),
      editSize: { w: Math.round(er.width), h: Math.round(er.height) },
      favSize: { w: Math.round(fr.width), h: Math.round(fr.height) }
    };
  })()`);
  assert(cornerGeo.editOpacity > 0.9 && cornerGeo.favOpacity > 0.9, 'Hover reveals both ✎ and ★ buttons', cornerGeo);
  assert(cornerGeo.gapBetween >= 20, 'Top-left ✎ and top-right ★ have generous separation with zero overlap', cornerGeo);

  // 3. Click ★ on 1:01 and 1:03 via realClick -> verify added without inserting or closing drawer
  await realClick('.bb-asset-drawer .bb-ad-sticker-btn[data-sticker-key="1:01"] .bb-ad-sticker-fav');
  await sleep(200);
  const afterFav1 = await evalJs(`(() => {
    const btn = document.querySelector('.bb-asset-drawer .bb-ad-sticker-btn[data-sticker-key="1:01"] .bb-ad-sticker-fav');
    const fb = document.querySelector('.bb-asset-drawer .bb-ad-feedback')?.textContent?.trim() || '';
    const isOpen = document.querySelector('.bb-asset-drawer')?.classList.contains('bb-open');
    return {
      isFavorited: btn?.classList.contains('is-favorited'),
      pressed: btn?.getAttribute('aria-pressed'),
      feedback: fb,
      isOpen
    };
  })()`);
  assert(afterFav1.isFavorited === true && afterFav1.pressed === 'true', '1:01 marked as favorited', afterFav1);
  assert(afterFav1.feedback === '已加入最愛', 'Feedback confirms added to favorites (did not trigger insert)', afterFav1);
  assert(afterFav1.isOpen === true, 'Drawer stayed open', afterFav1);

  await realClick('.bb-asset-drawer .bb-ad-sticker-btn[data-sticker-key="1:03"] .bb-ad-sticker-fav');
  await sleep(200);

  // Move mouse away and verify favorited stars stay permanently visible (opacity === 1)
  // while ✎ edit button does NOT stay stuck visible from mouse-click focus on ★
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 10, y: 10 });
  await sleep(220);
  const starPersistence = await evalJs(`(() => {
    const f1 = document.querySelector('.bb-asset-drawer .bb-ad-sticker-btn[data-sticker-key="1:01"] .bb-ad-sticker-fav');
    const f2 = document.querySelector('.bb-asset-drawer .bb-ad-sticker-btn[data-sticker-key="1:02"] .bb-ad-sticker-fav');
    const e3 = document.querySelector('.bb-asset-drawer .bb-ad-sticker-btn[data-sticker-key="1:03"] .bb-ad-sticker-edit');
    return {
      favOpacity: Number(getComputedStyle(f1).opacity),
      unfavOpacity: Number(getComputedStyle(f2).opacity),
      clickedTileEditOpacity: Number(getComputedStyle(e3).opacity)
    };
  })()`);
  assert(
    starPersistence.favOpacity === 1 &&
      starPersistence.unfavOpacity === 0 &&
      starPersistence.clickedTileEditOpacity === 0,
    'Favorited star stays visible while unfavorited star & clicked-tile ✎ hide cleanly after mouse leaves',
    starPersistence
  );

  // Hover 1:02 to show both hover-state icons alongside permanently starred 1:01 & 1:03 in screenshot
  const tile2Center = await evalJs(`(() => {
    const t = document.querySelector('.bb-asset-drawer .bb-ad-sticker-btn[data-sticker-key="1:02"]');
    const r = t.getBoundingClientRect();
    return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
  })()`);
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: tile2Center.x, y: tile2Center.y });
  await sleep(200);
  await screenshot('harness/.artifacts/drawer_favorites_pack_dark.png');

  // 4. Switch to ★ Favorites tab via realClick
  await realClick('.bb-asset-drawer .bb-ad-pack-btn[data-pack-id="favorites"]');
  await sleep(300);

  const favTabState = await evalJs(`(() => {
    const btn = document.querySelector('.bb-asset-drawer .bb-ad-pack-btn[data-pack-id="favorites"]');
    const title = document.querySelector('.bb-asset-drawer [data-sticker-title]')?.textContent?.trim() || '';
    const keys = Array.from(document.querySelectorAll('.bb-asset-drawer .bb-ad-sticker-btn')).map(el => el.dataset.stickerKey);
    return { active: btn?.classList.contains('is-active'), title, keys };
  })()`);
  assert(favTabState.active === true, 'Favorites tab is active', favTabState);
  assert(favTabState.title === '最愛貼圖（2 / 500）', 'Favorites heading shows count / 500', favTabState);
  assert(
    favTabState.keys.length === 2 && favTabState.keys[0] === '1:03' && favTabState.keys[1] === '1:01',
    'Favorites renders in newest-first order [1:03, 1:01]',
    favTabState
  );

  await screenshot('harness/.artifacts/drawer_favorites_dark.png');

  // Light theme screenshot of Favorites tab
  await evalJs(`document.documentElement.removeAttribute('data-theme')`);
  await sleep(200);
  await screenshot('harness/.artifacts/drawer_favorites_light.png');
  await evalJs(`document.documentElement.setAttribute('data-theme', 'dark')`);
  await sleep(150);

  // 5. Click sticker inside Favorites to insert -> records in recent, keeps Favorites intact
  await realClick('.bb-asset-drawer .bb-ad-sticker-btn[data-sticker-key="1:03"]', { offsetXRatio: 0.5, offsetYRatio: 0.65 });
  await sleep(250);
  const afterInsert = await evalJs(`(() => {
    const fb = document.querySelector('.bb-asset-drawer .bb-ad-feedback')?.textContent?.trim() || '';
    const keys = Array.from(document.querySelectorAll('.bb-asset-drawer .bb-ad-sticker-btn')).map(el => el.dataset.stickerKey);
    return { fb, keys };
  })()`);
  assert(afterInsert.fb.includes('貼圖'), 'Clicking sticker inside Favorites triggers insert/copy', afterInsert);
  assert(afterInsert.keys.length === 2, 'Favorites list unchanged after clicking sticker to insert', afterInsert);

  // 6. Unfavorite 1:03 inside Favorites -> removes immediately
  await realClick('.bb-asset-drawer .bb-ad-sticker-btn[data-sticker-key="1:03"] .bb-ad-sticker-fav');
  await sleep(220);
  const afterRemoveOne = await evalJs(`(() => {
    const title = document.querySelector('.bb-asset-drawer [data-sticker-title]')?.textContent?.trim() || '';
    const keys = Array.from(document.querySelectorAll('.bb-asset-drawer .bb-ad-sticker-btn')).map(el => el.dataset.stickerKey);
    const fb = document.querySelector('.bb-asset-drawer .bb-ad-feedback')?.textContent?.trim() || '';
    return { title, keys, fb };
  })()`);
  assert(afterRemoveOne.title === '最愛貼圖（1 / 500）' && afterRemoveOne.keys.length === 1 && afterRemoveOne.keys[0] === '1:01', 'Unfavoriting inside Favorites removes tile immediately', afterRemoveOne);
  assert(afterRemoveOne.fb === '已從最愛移除', 'Feedback confirms removal', afterRemoveOne);

  // Unfavorite last remaining (1:01) -> verify empty state
  await realClick('.bb-asset-drawer .bb-ad-sticker-btn[data-sticker-key="1:01"] .bb-ad-sticker-fav');
  await sleep(220);
  const emptyFavState = await evalJs(`(() => {
    const title = document.querySelector('.bb-asset-drawer [data-sticker-title]')?.textContent?.trim() || '';
    const state = document.querySelector('.bb-asset-drawer [data-sticker-state]');
    return { title, stateHidden: state?.hidden, stateText: state?.textContent?.trim() || '' };
  })()`);
  assert(emptyFavState.title === '最愛貼圖（0 / 500）' && emptyFavState.stateHidden === false && emptyFavState.stateText.includes('★'), 'Empty Favorites state renders guidance message', emptyFavState);

  // Re-add 1:01 and 1:02 from Pack 1 so we can test full Page.reload persistence
  await realClick('.bb-asset-drawer .bb-ad-pack-btn[data-pack-id="1"]');
  await sleep(220);
  await realClick('.bb-asset-drawer .bb-ad-sticker-btn[data-sticker-key="1:01"] .bb-ad-sticker-fav');
  await sleep(150);
  await realClick('.bb-asset-drawer .bb-ad-sticker-btn[data-sticker-key="1:02"] .bb-ad-sticker-fav');
  await sleep(250);

  // Verify stored in chrome.storage.local
  const storedBeforeReload = await evalExt(`new Promise((resolve) => {
    chrome.storage.local.get('bb_favorite_stickers_v1', (res) => resolve(res.bb_favorite_stickers_v1));
  })`);
  assert(
    Array.isArray(storedBeforeReload) &&
      storedBeforeReload.length === 2 &&
      storedBeforeReload[0].sticker_group === 1 &&
      storedBeforeReload[0].sticker_img === '02' &&
      storedBeforeReload[1].sticker_img === '01',
    'Favorites persisted to chrome.storage.local',
    storedBeforeReload
  );

  // 7. Full Page.reload -> reopen drawer -> default is recent (NOT favorites!), favorites restored
  const loaded = new Promise((resolve) => {
    cdp.on('Page.loadEventFired', () => resolve());
  });
  await cdp.send('Page.reload', {});
  await Promise.race([loaded, sleep(10000)]);
  await sleep(800);

  await evalJs(`document.documentElement.setAttribute('data-theme', 'dark')`);
  await evalJs(`window.dispatchEvent(new CustomEvent('bb:open-asset-drawer'))`);
  await sleep(700);

  const afterReloadDefault = await evalJs(`(() => {
    const activePack = document.querySelector('.bb-asset-drawer .bb-ad-pack-btn.is-active')?.dataset?.packId || null;
    return { activePack };
  })()`);
  assert(afterReloadDefault.activePack === 'recent', 'After reload, Sticker subtab defaults to recent (NOT favorites)', afterReloadDefault);

  await realClick('.bb-asset-drawer .bb-ad-pack-btn[data-pack-id="favorites"]');
  await sleep(250);
  const afterReloadFavs = await evalJs(`(() => {
    const keys = Array.from(document.querySelectorAll('.bb-asset-drawer .bb-ad-sticker-btn')).map(el => el.dataset.stickerKey);
    const title = document.querySelector('.bb-asset-drawer [data-sticker-title]')?.textContent?.trim() || '';
    return { keys, title };
  })()`);
  assert(
    afterReloadFavs.title === '最愛貼圖（2 / 500）' &&
      afterReloadFavs.keys[0] === '1:02' &&
      afterReloadFavs.keys[1] === '1:01',
    'Persisted favorites restored accurately after full page reload',
    afterReloadFavs
  );

  // 7b. Simulate extension reinstall / chrome.storage.local wipe -> auto-recover from forum localStorage mirror!
  await evalExt(`new Promise((resolve) => {
    chrome.storage.local.remove(['bb_favorite_stickers_v1', 'bb_favorite_stickers_meta_v1'], () => resolve(true));
  })`);
  const loadedAfterWipe = new Promise((resolve) => {
    cdp.on('Page.loadEventFired', () => resolve());
  });
  await cdp.send('Page.reload', {});
  await Promise.race([loadedAfterWipe, sleep(10000)]);
  await sleep(800);

  await evalJs(`document.documentElement.setAttribute('data-theme', 'dark')`);
  await evalJs(`window.dispatchEvent(new CustomEvent('bb:open-asset-drawer'))`);
  await sleep(700);
  await realClick('.bb-asset-drawer .bb-ad-pack-btn[data-pack-id="favorites"]');
  await sleep(250);

  const afterWipeRecovery = await evalJs(`(() => {
    const keys = Array.from(document.querySelectorAll('.bb-asset-drawer .bb-ad-sticker-btn')).map(el => el.dataset.stickerKey);
    const title = document.querySelector('.bb-asset-drawer [data-sticker-title]')?.textContent?.trim() || '';
    return { keys, title };
  })()`);
  const backfilledStorage = await evalExt(`new Promise((resolve) => {
    chrome.storage.local.get('bb_favorite_stickers_v1', (res) => resolve(res.bb_favorite_stickers_v1));
  })`);
  assert(
    afterWipeRecovery.title === '最愛貼圖（2 / 500）' &&
      afterWipeRecovery.keys[0] === '1:02' &&
      afterWipeRecovery.keys[1] === '1:01' &&
      Array.isArray(backfilledStorage) &&
      backfilledStorage.length === 2,
    'Favorites auto-recovered from localStorage mirror and backfilled into chrome.storage.local after storage wipe',
    { afterWipeRecovery, backfilledStorage }
  );

  // 8. Test hidden pack retention + expired pack filtering + cross-tab storage.onChanged + 500-cap
  // Seed 499 items (pack 4 hidden + pack 5 expired + synthetic pack 2 items) + 1 more = 500 total
  await evalExt(`new Promise((resolve) => {
    const list = [
      { sticker_group: 4, sticker_img: '01' }, // hidden owned pack -> MUST stay visible in Favorites
      { sticker_group: 5, sticker_img: '01' }  // expired pack -> MUST be filtered out of grid
    ];
    for (let i = 1; i <= 498; i++) {
      list.push({ sticker_group: 2, sticker_img: String(i).padStart(3, '0') });
    }
    chrome.storage.local.set({ bb_favorite_stickers_v1: list }, () => resolve(true));
  })`);
  await sleep(350);

  const afterCrossTabSync = await evalJs(`(() => {
    const keys = Array.from(document.querySelectorAll('.bb-asset-drawer .bb-ad-sticker-btn')).map(el => el.dataset.stickerKey);
    const title = document.querySelector('.bb-asset-drawer [data-sticker-title]')?.textContent?.trim() || '';
    return {
      count: keys.length,
      title,
      hasHiddenPackSticker: keys.includes('4:01'),
      hasExpiredPackSticker: keys.includes('5:01')
    };
  })()`);
  assert(afterCrossTabSync.hasHiddenPackSticker === true, 'Favorite from hidden owned pack (4:01) still displays in Favorites', afterCrossTabSync);
  assert(afterCrossTabSync.hasExpiredPackSticker === false, 'Favorite from expired pack (5:01) is filtered out', afterCrossTabSync);
  assert(afterCrossTabSync.count === 499 && afterCrossTabSync.title === '最愛貼圖（499 / 500）', 'Cross-tab storage.onChanged live-updated Favorites grid', afterCrossTabSync);

  // Now switch to Pack 1 and try starring 1:01 -> must be rejected by 500-item cap!
  await realClick('.bb-asset-drawer .bb-ad-pack-btn[data-pack-id="1"]');
  await sleep(220);
  await realClick('.bb-asset-drawer .bb-ad-sticker-btn[data-sticker-key="1:01"] .bb-ad-sticker-fav');
  await sleep(220);
  const capCheck = await evalJs(`(() => {
    const btn = document.querySelector('.bb-asset-drawer .bb-ad-sticker-btn[data-sticker-key="1:01"] .bb-ad-sticker-fav');
    const fb = document.querySelector('.bb-asset-drawer .bb-ad-feedback')?.textContent?.trim() || '';
    return { isFavorited: btn?.classList.contains('is-favorited'), fb };
  })()`);
  const storedCountAtCap = await evalExt(`new Promise((resolve) => {
    chrome.storage.local.get('bb_favorite_stickers_v1', (res) => resolve((res.bb_favorite_stickers_v1 || []).length));
  })`);
  assert(capCheck.isFavorited === false, '501st sticker rejected when at 500-item cap', capCheck);
  assert(capCheck.fb === '最愛貼圖已達上限（500 張）', 'Cap warning feedback displayed', capCheck);
  assert(storedCountAtCap === 500, 'Storage remained strictly capped at 500 items', { storedCountAtCap });

  // Clean up test storage and close drawer via Esc across transition samples
  await evalExt(`new Promise((resolve) => {
    chrome.storage.local.remove([
      'bb_favorite_stickers_v1', 'bb_favorite_stickers_meta_v1',
      'bb_recent_stickers_v1', 'bb_recent_stickers_meta_v1'
    ], () => resolve(true));
  })`);
  await evalJs(`(() => {
    localStorage.removeItem('bb_favorite_stickers_mirror_v1');
    localStorage.removeItem('bb_recent_stickers_mirror_v1');
  })()`);
  await realKey('Escape');
  const samples = [];
  for (const ms of [50, 100, 250, 1100]) {
    await sleep(ms);
    samples.push(await evalJs(`document.querySelector('.bb-asset-drawer')?.classList.contains('bb-open') ?? false`));
  }
  assert(samples.every((open) => open === false), 'Esc closed drawer cleanly across all transition samples', { samples });

  return { passed: checks.length, checks };
  } finally {
    await cdp.send('Target.closeTarget', { targetId: popupTargetId }).catch(() => {});
  }
}
