/**
 * v0.9.4 E2E Verification Script for B.php (https://forum.gamer.com.tw/B.php?bsn=60030):
 * 1. Navigation 3-button lifecycle (通知 / 訂閱 / 推薦):
 *    - Logged-out visibility sync (both 訂閱 & 推薦 hidden with notification)
 *    - Logged-in geometry alignment (exact 40x44 button & 24x24 icon matching native siblings)
 *    - Hover tooltip on 推薦 button
 *    - Open 推薦 -> fetches topBar.php?type=light_2 -> parses unread/read/forum/home items,
 *      cover image, board+time, follow toggle (POST home_follow_set.php), footer link
 *    - 通知 <-> 訂閱 <-> 推薦 switching without closing popover or flashing heading/active icons
 *    - Repeat-click smooth close + outside click close + 看板 dialog switch, with 50/150/400/1500ms sampling
 * 2. B.php Quick-Preview dialog:
 *    - Real Co.php floor loaded into split-pane dialog
 *    - window.toastr.options synced with C.php (toast-top-center, 60, 120, false)
 *    - Shared .bb-comment-ring counter in Quick-Preview comment box (normal / warn / over / clear)
 *    - Shared post-card-shared.css rules (including .bb-x-left img.lazyload blank-border suppression)
 *    - Light & dark theme screenshots for visual audit
 */
export async function run(ctx) {
  const { evalJs, realClick, realKey, screenshot, sleep, cdp } = ctx;
  const assertions = [];
  const assert = (cond, msg) => {
    if (!cond) throw new Error(`Assertion failed: ${msg}`);
    assertions.push(msg);
  };

  // -------------------------------------------------------
  // 1. Logged-out visibility sync & zero extension CLS
  // -------------------------------------------------------
  const initialNav = await evalJs(`(() => {
    const noticeLi = document.querySelector('li.main-nav__item.notification');
    const subLi = document.querySelector('li.main-nav__item.bb-subscribe-nav-item');
    const recLi = document.querySelector('li.main-nav__item.bb-recommend-nav-item');
    const boardsLi = document.querySelector('li.main-nav__item.bb-boards-nav-item');
    const noticeHidden = !noticeLi || getComputedStyle(noticeLi).display === 'none';
    const subHidden = !subLi || getComputedStyle(subLi).display === 'none';
    const recHidden = !recLi || getComputedStyle(recLi).display === 'none';
    const cls = Number((window.__bbHarness?.cls || 0).toFixed(5));
    return {
      hasNotice: Boolean(noticeLi),
      hasSub: Boolean(subLi),
      hasRec: Boolean(recLi),
      hasBoards: Boolean(boardsLi),
      recRightAfterSub: Boolean(subLi && subLi.nextElementSibling === recLi),
      noticeHidden,
      subHidden,
      recHidden,
      cls,
      initialToastrPosition: window.toastr?.options?.positionClass || ''
    };
  })()`);

  assert(initialNav.hasNotice && initialNav.hasSub && initialNav.hasRec && initialNav.hasBoards, 'All nav items (通知/訂閱/推薦/看板) exist in DOM');
  assert(initialNav.recRightAfterSub, '推薦 button is placed directly to the right of 訂閱 button');
  if (initialNav.noticeHidden) {
    assert(initialNav.subHidden && initialNav.recHidden, 'When logged out, 訂閱 and 推薦 sync-hide alongside 通知');
  }
  assert(initialNav.cls < 0.01, `B.php CLS below 0.01 (got ${initialNav.cls})`);

  // -------------------------------------------------------
  // 2. Reveal logged-in nav items & verify exact geometry + hover tooltip
  // -------------------------------------------------------
  await evalJs(`(() => {
    const noticeLi = document.querySelector('li.main-nav__item.notification');
    if (noticeLi) noticeLi.style.display = '';
    const chatLi = document.querySelector('li.main-nav__item.bahamut-now');
    if (chatLi) chatLi.style.display = '';
  })()`);
  await sleep(120);

  const navGeo = await evalJs(`(() => {
    const getInfo = (sel, iconSel) => {
      const li = document.querySelector(sel);
      const icon = li?.querySelector(iconSel);
      const r = li?.getBoundingClientRect();
      const ir = icon?.getBoundingClientRect();
      return {
        display: li ? getComputedStyle(li).display : '',
        x: r ? Math.round(r.x) : -1,
        y: r ? Math.round(r.y) : -1,
        w: r ? Math.round(r.width) : 0,
        h: r ? Math.round(r.height) : 0,
        iconW: ir ? Math.round(ir.width) : 0,
        iconH: ir ? Math.round(ir.height) : 0
      };
    };
    return {
      notice: getInfo('li.main-nav__item.notification', '.tool__icon.icon-notice'),
      sub: getInfo('li.main-nav__item.bb-subscribe-nav-item', '.tool__icon.bb-subscribe-nav-icon'),
      rec: getInfo('li.main-nav__item.bb-recommend-nav-item', '.tool__icon.bb-recommend-nav-icon'),
      chat: getInfo('li.main-nav__item.bahamut-now', '.tool__icon.icon-im'),
      boards: getInfo('li.main-nav__item.bb-boards-nav-item', '.tool__icon.bb-boards-nav-icon')
    };
  })()`);

  assert(navGeo.sub.display !== 'none' && navGeo.rec.display !== 'none', `MutationObserver unhid 訂閱 & 推薦 alongside 通知 (${JSON.stringify(navGeo)})`);
  assert(
    navGeo.rec.w === navGeo.notice.w && navGeo.rec.h === navGeo.notice.h && navGeo.rec.y === navGeo.notice.y,
    `推薦 button geometry (${navGeo.rec.w}x${navGeo.rec.h} y=${navGeo.rec.y}) matches native 通知 (${navGeo.notice.w}x${navGeo.notice.h} y=${navGeo.notice.y})`
  );
  assert(
    navGeo.rec.iconW === 24 && navGeo.rec.iconH === 24 && navGeo.rec.iconW === navGeo.notice.iconW,
    `推薦 icon size (${navGeo.rec.iconW}x${navGeo.rec.iconH}) matches native 24x24 icon`
  );
  assert(
    navGeo.notice.x < navGeo.sub.x && navGeo.sub.x < navGeo.rec.x && navGeo.rec.x < navGeo.chat.x,
    `Horizontal order strictly 通知(${navGeo.notice.x}) < 訂閱(${navGeo.sub.x}) < 推薦(${navGeo.rec.x}) < 聊天(${navGeo.chat.x})`
  );

  // Hover tooltip check on 推薦 button
  const recCenter = await evalJs(`(() => {
    const r = document.getElementById('bbRecommendNavBtn').getBoundingClientRect();
    return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
  })()`);
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: recCenter.x, y: recCenter.y });
  await sleep(120);
  const tipVisible = await evalJs(`(() => {
    const tip = document.querySelector('#bbRecommendNavBtn .text-tooltip');
    return { text: tip?.textContent?.trim(), display: tip ? getComputedStyle(tip).display : '', opacity: tip ? getComputedStyle(tip).opacity : '' };
  })()`);
  assert(tipVisible.text === '推薦' && tipVisible.display === 'block' && tipVisible.opacity === '1', `Hover tooltip shown for 推薦 (${JSON.stringify(tipVisible)})`);
  await screenshot('harness/.artifacts/v094-nav-hover-light.png');

  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 20, y: 20 });
  await sleep(100);

  // -------------------------------------------------------
  // 3. Discover a real live Co.php floor from B.php?bsn=60030
  // -------------------------------------------------------
  const discovered = await evalJs(`(async () => {
    const links = Array.from(document.querySelectorAll('a[href*="C.php?bsn=60030"]'));
    const snAs = [];
    for (const a of links) {
      try {
        const u = new URL(a.getAttribute('href'), location.href);
        const snA = u.searchParams.get('snA');
        if (snA && /^\\d+$/.test(snA) && !snAs.includes(snA)) snAs.push(snA);
      } catch (_) {}
      if (snAs.length >= 4) break;
    }
    for (const snA of snAs) {
      try {
        const res = await fetch('/C.php?bsn=60030&snA=' + snA, { credentials: 'include' });
        const html = await res.text();
        const doc = new DOMParser().parseFromString(html, 'text/html');
        const posts = Array.from(doc.querySelectorAll('section.c-section[id^="post_"]'));
        for (const p of posts) {
          const sn = p.id.replace(/^post_/, '');
          const hasTa = Boolean(p.querySelector('.reply-input textarea.content-edit'));
          const commentCount = p.querySelectorAll('.c-reply__item').length;
          if (/^\\d+$/.test(sn) && hasTa) {
            return { bsn: '60030', snA, sn, commentCount };
          }
        }
      } catch (_) {}
    }
    return null;
  })()`);
  assert(Boolean(discovered?.sn), `Discovered real Co.php floor with comment textarea (${JSON.stringify(discovered)})`);

  // -------------------------------------------------------
  // 4. Intercept topBar.php?type=light_2 & home_follow_set.php ONLY (Co.php stays 100% live!)
  // -------------------------------------------------------
  let light2Calls = 0;
  const followCalls = [];
  const sampleLight2Html = `
    <div class="new"><a data-gtm-notification="home" href="https://home.gamer.com.tw/creationDetail.php?sn=6450302" target="_blank">
      <span class="TOP-msgpic"><img src="https://i2.bahamut.com.tw/bahaLOGO_1200x630.jpg"></span>
      <span class="msgname">測試推薦者A</span> 喜歡 <span class="msgname">創作者甲</span> 的發表：
      <p class="title"><span class="link">【聖地巡禮】未讀推薦文章測試標題</span></p>
      <div><span class="time">12分前</span></div>
    </a><a class="msg-ellipsis" name="follow_3_TestUserA" href="javascript:NOTIFY_follow('3', 'TestUserA', 1)"><img src="https://i2.bahamut.com.tw/rss-on.svg" title="取消訂閱他的推薦"/></a></div>
    <div><a data-gtm-notification="forum" href="https://forum.gamer.com.tw/Co.php?bsn=${discovered.bsn}&amp;sn=${discovered.sn}" target="_blank">
      <span class="TOP-msgpic"><img src="https://i2.bahamut.com.tw/icon_notice-hala-b.png"></span>
      <span class="msgname">測試推薦者A</span> 喜歡 <span class="msgname">板友乙</span> 的發表：
      <p class="title"><span class="link">【電腦應用】哈啦區單樓推薦（支援快速預覽）</span></p>
      <div><span class="ST1 board">電腦應用綜合討論 </span><span class="time">1小時前</span></div>
    </a><a class="msg-ellipsis" name="follow_3_TestUserA" href="javascript:NOTIFY_follow('3', 'TestUserA', 1)"><img src="https://i2.bahamut.com.tw/rss-on.svg" title="取消訂閱他的推薦"/></a></div>
  `;

  await cdp.send('Fetch.enable', {
    patterns: [
      { urlPattern: '*api.gamer.com.tw/ajax/common/topBar.php?type=light_2*', requestStage: 'Request' },
      { urlPattern: '*api.gamer.com.tw/ajax/common/home_follow_set.php*', requestStage: 'Request' },
      { urlPattern: '*api.gamer.com.tw/common/v1/navigation_notification.php*', requestStage: 'Request' }
    ]
  });
  cdp.on('Fetch.requestPaused', async (params) => {
    const url = params.request.url;
    try {
      if (url.includes('topBar.php?type=light_2')) {
        light2Calls++;
        await cdp.send('Fetch.fulfillRequest', {
          requestId: params.requestId,
          responseCode: 200,
          responseHeaders: [
            { name: 'Content-Type', value: 'text/html; charset=utf-8' },
            { name: 'Access-Control-Allow-Origin', value: 'https://forum.gamer.com.tw' },
            { name: 'Access-Control-Allow-Credentials', value: 'true' }
          ],
          body: Buffer.from(sampleLight2Html, 'utf8').toString('base64')
        });
      } else if (url.includes('home_follow_set.php')) {
        followCalls.push(params.request.postData || '');
        await cdp.send('Fetch.fulfillRequest', {
          requestId: params.requestId,
          responseCode: 200,
          responseHeaders: [
            { name: 'Content-Type', value: 'application/xml; charset=utf-8' },
            { name: 'Access-Control-Allow-Origin', value: 'https://forum.gamer.com.tw' },
            { name: 'Access-Control-Allow-Credentials', value: 'true' }
          ],
          body: Buffer.from('<?xml version="1.0" encoding="utf-8"?><root><fin>success</fin></root>', 'utf8').toString('base64')
        });
      } else {
        const isSub = url.includes('type=1');
        const payload = {
          data: {
            list: [
              {
                new: false,
                url: `https://forum.gamer.com.tw/Co.php?bsn=${discovered.bsn}&sn=${discovered.sn}`,
                message: isSub ? '訂閱測試訊息' : '通知測試訊息',
                date: '5 分前',
                image: 'https://i2.bahamut.com.tw/icon_notice-hala-b.png',
                switch: { onoff: 1, name: 'ForumComment', id: 1 }
              }
            ]
          }
        };
        await cdp.send('Fetch.fulfillRequest', {
          requestId: params.requestId,
          responseCode: 200,
          responseHeaders: [
            { name: 'Content-Type', value: 'application/json; charset=utf-8' },
            { name: 'Access-Control-Allow-Origin', value: 'https://forum.gamer.com.tw' },
            { name: 'Access-Control-Allow-Credentials', value: 'true' }
          ],
          body: Buffer.from(JSON.stringify(payload), 'utf8').toString('base64')
        });
      }
    } catch (_) {}
  });

  // -------------------------------------------------------
  // 5. Open 推薦 -> verify rendering, follow toggle, screenshots (light & dark)
  // -------------------------------------------------------
  await realClick('#bbRecommendNavBtn', { scrollIntoView: false });
  await sleep(350);

  const recOpen = await evalJs(`(() => {
    const pop = document.querySelector('.main-nav .notice-popover');
    const heading = pop?.querySelector('.bb-notice-popover-heading')?.textContent?.trim() || '';
    const recTab = pop?.querySelector('#bbRecommendTab');
    const items = Array.from(recTab?.querySelectorAll('li.member-service__item') || []);
    const footer = recTab?.querySelector('.bb-recommend-all-link');
    return {
      popVisible: Boolean(pop && getComputedStyle(pop).display !== 'none' && pop.offsetHeight > 0),
      mode: pop?.dataset?.bbMode || '',
      heading,
      recTabVisible: Boolean(recTab && getComputedStyle(recTab).display !== 'none'),
      notifHidden: getComputedStyle(pop.querySelector('#notificationTab')).display === 'none',
      subHidden: getComputedStyle(pop.querySelector('#subscribeTab')).display === 'none',
      recIconActive: Boolean(document.querySelector('#bbRecommendNavBtn .bb-recommend-nav-icon')?.classList.contains('is-active')),
      subIconActive: Boolean(document.querySelector('#bbSubscribeNavBtn .bb-subscribe-nav-icon')?.classList.contains('is-active')),
      noticeIconActive: Boolean(document.querySelector('.main-nav .tool__icon.icon-notice')?.classList.contains('is-active')),
      itemCount: items.length,
      firstUnread: Boolean(items[0]?.classList.contains('new-message')),
      secondUnread: Boolean(items[1]?.classList.contains('new-message')),
      secondTimeText: items[1]?.querySelector('.member-service__time')?.textContent?.trim() || '',
      footerText: footer?.textContent?.trim() || '',
      footerHref: footer?.getAttribute('href') || ''
    };
  })()`);

  assert(light2Calls === 1, `topBar.php?type=light_2 fetched once on first open (calls=${light2Calls})`);
  assert(recOpen.popVisible && recOpen.mode === 'recommend' && recOpen.heading === '推薦', `Popover opened in recommend mode (${JSON.stringify(recOpen)})`);
  assert(recOpen.recTabVisible && recOpen.notifHidden && recOpen.subHidden, 'Only #bbRecommendTab is visible inside .notice-popover');
  assert(recOpen.recIconActive && !recOpen.subIconActive && !recOpen.noticeIconActive, 'Only 推薦 icon has .is-active');
  assert(recOpen.itemCount === 2 && recOpen.firstUnread && !recOpen.secondUnread, 'Parsed 2 items with accurate unread .new-message marking');
  assert(recOpen.secondTimeText === '電腦應用綜合討論 · 1小時前', `Preserved board + time formatting (got "${recOpen.secondTimeText}")`);
  assert(recOpen.footerText === '看所有推薦' && recOpen.footerHref.includes('profile/notification.php') && recOpen.footerHref.includes('t=C'), `Footer link valid (${recOpen.footerHref})`);

  await screenshot('harness/.artifacts/v094-recommend-popover-light.png');
  await evalJs(`document.documentElement.setAttribute('data-theme', 'dark')`);
  await sleep(180);
  await screenshot('harness/.artifacts/v094-recommend-popover-dark.png');
  await evalJs(`document.documentElement.removeAttribute('data-theme')`);
  await sleep(120);

  // Test follow toggle button -> updates BOTH items from TestUserA (unsubscribe -> re-subscribe)
  await evalJs(`(() => {
    const tb = document.querySelector('#bbRecommendTab .member-service__toolbar');
    if (tb) tb.style.opacity = '1';
  })()`);
  await realClick('#bbRecommendTab .bb-recommend-follow-btn', { scrollIntoView: false });
  await sleep(250);
  const afterUnfollow = await evalJs(`(() => {
    const items = Array.from(document.querySelectorAll('#bbRecommendTab li.member-service__item'));
    return {
      silentCount: items.filter((li) => li.classList.contains('mode-silent')).length,
      offBtns: document.querySelectorAll('#bbRecommendTab .bb-recommend-follow-btn.is-off').length,
      firstTitle: document.querySelector('#bbRecommendTab .bb-recommend-follow-btn')?.title || ''
    };
  })()`);
  assert(
    followCalls.length === 1 && followCalls[0].includes('at=3') && followCalls[0].includes('fid=TestUserA') && followCalls[0].includes('at_v=0'),
    `Unfollow POST sent correct params (${followCalls[0]})`
  );
  assert(
    afterUnfollow.silentCount === 2 && afterUnfollow.offBtns === 2 && afterUnfollow.firstTitle === '訂閱他的推薦',
    `Unfollow synced mode-silent & is-off across all TestUserA items (${JSON.stringify(afterUnfollow)})`
  );

  // Toggle back on
  await realClick('#bbRecommendTab .bb-recommend-follow-btn', { scrollIntoView: false });
  await sleep(250);
  const afterRefollow = await evalJs(`({
    silentCount: document.querySelectorAll('#bbRecommendTab li.member-service__item.mode-silent').length,
    firstTitle: document.querySelector('#bbRecommendTab .bb-recommend-follow-btn')?.title || ''
  })`);
  assert(
    followCalls.length === 2 && followCalls[1].includes('at_v=1') && afterRefollow.silentCount === 0 && afterRefollow.firstTitle === '取消訂閱他的推薦',
    `Re-follow restored active state cleanly (${JSON.stringify(afterRefollow)})`
  );

  // -------------------------------------------------------
  // 6. Three-button switching (推薦 -> 訂閱 -> 通知 -> 推薦) & close transition sampling
  // -------------------------------------------------------
  const samplePopover = () =>
    evalJs(`(() => {
      const pop = document.querySelector('.main-nav .notice-popover');
      return {
        visible: Boolean(pop && getComputedStyle(pop).display !== 'none' && pop.offsetHeight > 0),
        mode: pop?.dataset?.bbMode || '',
        heading: pop?.querySelector('.bb-notice-popover-heading')?.textContent?.trim() || '',
        noticeActive: Boolean(document.querySelector('.main-nav .tool__icon.icon-notice')?.classList.contains('is-active')),
        subActive: Boolean(document.querySelector('#bbSubscribeNavBtn .bb-subscribe-nav-icon')?.classList.contains('is-active')),
        recActive: Boolean(document.querySelector('#bbRecommendNavBtn .bb-recommend-nav-icon')?.classList.contains('is-active')),
        recTabShown: getComputedStyle(document.getElementById('bbRecommendTab')).display !== 'none'
      };
    })()`);

  // Switch 推薦 -> 訂閱
  await realClick('#bbSubscribeNavBtn', { scrollIntoView: false });
  for (const delta of [50, 100, 250]) {
    await sleep(delta);
    const s = await samplePopover();
    assert(s.visible && s.mode === 'subscribe' && s.heading === '訂閱' && s.subActive && !s.recActive && !s.noticeActive && !s.recTabShown, `推薦->訂閱 stable at +${delta}ms (${JSON.stringify(s)})`);
  }

  // Switch 訂閱 -> 通知
  await realClick('li.main-nav__item.notification', { scrollIntoView: false });
  for (const delta of [50, 100, 250]) {
    await sleep(delta);
    const s = await samplePopover();
    assert(s.visible && s.mode === 'notice' && s.heading === '通知' && s.noticeActive && !s.subActive && !s.recActive && !s.recTabShown, `訂閱->通知 stable at +${delta}ms (${JSON.stringify(s)})`);
  }

  // Switch 通知 -> 推薦 (should use cache without re-fetching)
  await realClick('#bbRecommendNavBtn', { scrollIntoView: false });
  for (const delta of [50, 100, 250]) {
    await sleep(delta);
    const s = await samplePopover();
    assert(s.visible && s.mode === 'recommend' && s.heading === '推薦' && s.recActive && !s.subActive && !s.noticeActive && s.recTabShown, `通知->推薦 stable at +${delta}ms (${JSON.stringify(s)})`);
  }
  assert(light2Calls === 1, `Switching back to 推薦 used cached list without extra API fetch (calls=${light2Calls})`);

  // Repeat-click 推薦 -> closes popover smoothly, sample at 50 / 150 / 400 / 1500ms
  await realClick('#bbRecommendNavBtn', { scrollIntoView: false });
  for (const [label, delta] of [['50ms', 50], ['150ms', 100], ['400ms', 250], ['1500ms', 1100]]) {
    await sleep(delta);
    const s = await samplePopover();
    assert(!s.recActive && !s.subActive && !s.noticeActive, `No active icon flash during close at ${label} (${JSON.stringify(s)})`);
    if (label === '400ms' || label === '1500ms') {
      assert(!s.visible, `Popover closed completely by ${label}`);
    }
  }

  // Open 推薦 -> click outside on non-link margin -> closes cleanly with no mid-transition icon flash
  await realClick('#bbRecommendNavBtn', { scrollIntoView: false });
  await sleep(260);
  await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 10, y: 200, button: 'left', clickCount: 1 });
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 10, y: 200, button: 'left', clickCount: 1 });
  for (const [label, delta] of [['50ms', 50], ['150ms', 100], ['400ms', 250]]) {
    await sleep(delta);
    const s = await samplePopover();
    assert(!s.recActive && !s.subActive && !s.noticeActive, `Outside click had zero active icon flash at ${label}`);
    if (label === '400ms') assert(!s.visible, 'Outside click closed popover cleanly');
  }

  // Open 推薦 -> click 看板 button -> closes popover & opens Boards Dialog
  await realClick('#bbRecommendNavBtn', { scrollIntoView: false });
  await sleep(260);
  await realClick('#bbBoardsNavBtn', { scrollIntoView: false });
  await sleep(300);
  const boardsOpened = await evalJs(`({
    boardsOpen: Boolean(document.querySelector('.bb-boards-dialog-backdrop.bb-open')),
    popVisible: getComputedStyle(document.querySelector('.main-nav .notice-popover')).display !== 'none'
  })`);
  assert(boardsOpened.boardsOpen && !boardsOpened.popVisible, `Clicking 看板 closed 推薦 popover and opened Boards dialog (${JSON.stringify(boardsOpened)})`);
  await realKey('Escape');
  await sleep(200);

  // -------------------------------------------------------
  // 7. Click Co.php link inside 推薦 popover -> Quick Preview on B.php!
  //    Verify: toastr.options synced + .bb-comment-ring (normal/warn/over/clear) + shared CSS
  // -------------------------------------------------------
  await realClick('#bbRecommendNavBtn', { scrollIntoView: false });
  await sleep(260);
  await realClick('#bbRecommendTab a.member-service__content[href*="Co.php"]', { scrollIntoView: false });
  await sleep(2200); // Live Co.php fetch + lazy forum_c.js & sticker.js

  const previewHydrated = await evalJs(`(() => {
    const dlg = document.querySelector('.bb-notice-dialog-backdrop:not(.bb-notice-wall-backdrop)');
    const body = dlg?.querySelector('.bb-notice-dialog-body');
    const ta = body?.querySelector('.reply-input textarea.content-edit');
    const toastrOpts = window.toastr?.options || null;
    return {
      open: Boolean(dlg?.classList.contains('bb-open')),
      hasLeft: Boolean(body?.querySelector('.bb-x-left')),
      hasRight: Boolean(body?.querySelector('.bb-x-right')),
      hasTextarea: Boolean(ta),
      toastrOpts
    };
  })()`);

  assert(previewHydrated.open && previewHydrated.hasLeft && previewHydrated.hasRight, `Clicking Co.php inside #bbRecommendTab opened split-pane Quick Preview on B.php (${JSON.stringify(previewHydrated)})`);
  assert(
    previewHydrated.toastrOpts?.positionClass === 'toast-top-center' &&
      previewHydrated.toastrOpts?.showDuration === 60 &&
      previewHydrated.toastrOpts?.hideDuration === 120 &&
      previewHydrated.toastrOpts?.tapToDismiss === false,
    `B.php Quick Preview synced window.toastr.options to C.php defaults (${JSON.stringify(previewHydrated.toastrOpts)})`
  );
  assert(previewHydrated.hasTextarea, 'Quick Preview contains real .reply-input textarea.content-edit');

  // Test shared .bb-comment-ring in B.php Quick Preview across normal / warn / over / clear
  async function setCommentTextAndReadRing(text) {
    return evalJs(`(() => {
      const dlg = document.querySelector('.bb-notice-dialog-backdrop:not(.bb-notice-wall-backdrop)');
      const ta = dlg.querySelector('.reply-input textarea.content-edit');
      ta.focus();
      ta.value = ${JSON.stringify(text)};
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      const rings = dlg.querySelectorAll('.bb-comment-ring');
      const ring = rings[0];
      const cs = ring ? getComputedStyle(ring) : null;
      const r = ring ? ring.getBoundingClientRect() : null;
      return {
        ringCount: rings.length,
        visible: Boolean(ring?.classList.contains('is-visible')),
        state: ring?.dataset?.state || '',
        num: ring?.querySelector('.bb-comment-ring__num')?.textContent?.trim() || '',
        title: ring?.title || '',
        w: r ? Math.round(r.width) : 0,
        h: r ? Math.round(r.height) : 0,
        ringColor: cs?.getPropertyValue('--bb-ring-color')?.trim() || ''
      };
    })()`);
  }

  const ringNormal = await setCommentTextAndReadRing('這是一則測試留言'); // 24 bytes
  assert(ringNormal.ringCount === 1 && ringNormal.visible && ringNormal.state === 'normal' && ringNormal.w === 24 && ringNormal.h === 24, `B.php Quick Preview comment ring normal state (${JSON.stringify(ringNormal)})`);

  const ringWarn = await setCommentTextAndReadRing('測'.repeat(75)); // 225 bytes (>= 210, <= 255)
  assert(ringWarn.ringCount === 1 && ringWarn.visible && ringWarn.state === 'warn' && ringWarn.num === '10', `B.php Quick Preview comment ring warn state (${JSON.stringify(ringWarn)})`);
  await sleep(180);
  await screenshot('harness/.artifacts/v094-bpage-preview-ring-light.png');

  const ringOver = await setCommentTextAndReadRing('測'.repeat(90)); // 270 bytes (> 255 -> -5)
  assert(ringOver.ringCount === 1 && ringOver.visible && ringOver.state === 'over' && ringOver.num === '-5', `B.php Quick Preview comment ring over-limit state (${JSON.stringify(ringOver)})`);

  await evalJs(`document.documentElement.setAttribute('data-theme', 'dark')`);
  await sleep(180);
  await screenshot('harness/.artifacts/v094-bpage-preview-ring-dark.png');
  await evalJs(`document.documentElement.removeAttribute('data-theme')`);
  await sleep(120);

  const ringCleared = await setCommentTextAndReadRing('');
  assert(!ringCleared.visible, 'Clearing textarea hid .bb-comment-ring cleanly');

  // Verify shared .bb-x-left img.lazyload rule from post-card-shared.css works in Quick Preview
  const lazyloadStyleCheck = await evalJs(`(() => {
    const content = document.querySelector('.bb-notice-dialog-backdrop:not(.bb-notice-wall-backdrop) .bb-x-left .c-article__content');
    const probe = document.createElement('img');
    probe.className = 'lazyload';
    probe.setAttribute('data-src', 'https://im.bahamut.com.tw/sticker/test.png');
    content.appendChild(probe);
    const cs = getComputedStyle(probe);
    const res = {
      width: cs.width,
      height: cs.height,
      borderStyle: cs.borderTopStyle,
      hasContentDataUri: cs.content.includes('data:image/gif'),
      animationName: cs.animationName
    };
    probe.remove();
    return res;
  })()`);
  assert(
    lazyloadStyleCheck.width === '240px' &&
      lazyloadStyleCheck.height === '240px' &&
      lazyloadStyleCheck.borderStyle === 'none' &&
      lazyloadStyleCheck.hasContentDataUri &&
      lazyloadStyleCheck.animationName === 'bb-skeleton-shimmer',
    `post-card-shared.css fixed .bb-x-left img.lazyload blank-border & 240x240 sticker shimmer (${JSON.stringify(lazyloadStyleCheck)})`
  );

  // Close Quick Preview cleanly
  await realKey('Escape');
  await sleep(220);

  return { ok: true, assertionsCount: assertions.length, light2Calls, followCallsCount: followCalls.length };
}
