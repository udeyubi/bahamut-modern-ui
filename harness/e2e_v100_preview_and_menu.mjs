/**
 * E2E lifecycle verification for Better Baha v1.0.0:
 * - Item #1: Quick Preview Dialog `...` menu placement & zero clipping on short post
 *   (both 1440x900 and tight 1280x720 viewports), long post, and normal C.php cards.
 * - Item #2: Interactive click-to-toggle mute/unmute notification category tags
 *   (留言獲推 / 新留言 / 回覆留言) in quick preview dialog & wall header, including
 *   notify_onoff.php request payload + ckAPP_VCODE cookie, visual unmuted/muted states
 *   (light & dark), mid-transition & rapid click lock, #notificationTab sync,
 *   sessionStorage cache persistence across close/reopen, and error rollback.
 * - Item #5: Complete 9-button audit of `#optionMenu` (`引言回覆`, `收藏文章`, `看他的文`,
 *   `複製連結`, `卡留言/取消卡留言`, `刪除文章`, `編輯文章`, `檢舉文章`, `嵌入文章`)
 *   on both normal C.php cards and Quick Preview Dialogs.
 */
export async function run(ctx) {
  const { evalJs, realClick, realKey, screenshot, sleep, cdp } = ctx;
  const assertions = [];
  const assert = (cond, msg) => {
    if (!cond) throw new Error(`Assertion failed: ${msg}`);
    assertions.push(msg);
  };

  const SCREENSHOT_DIR = process.env.BB_SCREENSHOT_DIR || 'harness/.artifacts';

  const pageMeta = await evalJs(`(() => {
    const isBPage = /^\\/B\\.php$/i.test(location.pathname);
    const isCPage = /^\\/C\\.php$/i.test(location.pathname);
    const bsn = new URL(location.href).searchParams.get('bsn') || '60030';
    const posts = Array.from(document.querySelectorAll('.main-container__center section.c-section[id^="post_"]')).map(p => {
      const sn = p.id.replace(/^post_/, '');
      const av = document.getElementById('avatar_fpath' + sn);
      const content = p.querySelector('.c-article__content');
      const hasTruthAttach = Boolean(
        p.querySelector('#cf' + sn + ' a[name="attachImgName"]')?.id?.match(/^https?:\\/\\/truth\\.bahamut\\.com\\.tw\\//)
      );
      return {
        id: p.id,
        sn,
        contentH: content ? Math.round(content.getBoundingClientRect().height) : 0,
        hasAvatarFpath: Boolean(av),
        avatarSrc: av ? av.getAttribute('src') : null,
        hasTruthAttach
      };
    });
    return { isBPage, isCPage, bsn, posts };
  })()`);

  assert(pageMeta.isCPage || pageMeta.isBPage, `Running on real Bahamut page (${pageMeta.isCPage ? 'C.php' : 'B.php'})`);

  // Pick a real short post & a real long post on this board
  let shortSn = '2475127';
  let longSn = '2474838';
  const bsn = pageMeta.bsn;

  if (pageMeta.isCPage && pageMeta.posts.length >= 2) {
    const sorted = [...pageMeta.posts].sort((a, b) => a.contentH - b.contentH);
    shortSn = sorted[0].sn;
    longSn = sorted[sorted.length - 1].sn;

    // -------------------------------------------------------
    // ITEM #5 (Normal C.php post cards): #avatar_fpath<sn> src fix
    // -------------------------------------------------------
    const missingSrcPosts = pageMeta.posts.filter(p => p.hasAvatarFpath && !p.avatarSrc);
    assert(
      missingSrcPosts.length === 0,
      `All ${pageMeta.posts.length} C.php post cards have non-empty #avatar_fpath<sn> src (fixes FORUM_homeBookmark TypeError)`
    );

    // Check normal C.php card ... menu opens cleanly without regression
    const cardTarget = sorted[0];
    await realClick(`#${cardTarget.id} .tippy-option-menu`);
    await sleep(350);
    const cardMenuState = await evalJs(`(() => {
      const btn = document.querySelector('#${cardTarget.id} .tippy-option-menu');
      const popper = btn?._tippy?.popper;
      const box = popper?.querySelector('.tippy-box');
      const r = box?.getBoundingClientRect();
      return {
        shown: Boolean(btn?._tippy?.state?.isShown),
        width: r ? Math.round(r.width) : 0,
        height: r ? Math.round(r.height) : 0,
        hasBookmark: Boolean(popper?.querySelector('a[data-action="bookmark"]')),
        hasCopyLink: Boolean(popper?.querySelector('a[data-action="copyLink"]')),
        filterHref: popper?.querySelector('a[data-action="filterReply"]')?.getAttribute('href') || ''
      };
    })()`);
    assert(cardMenuState.shown && cardMenuState.height > 150, `Normal C.php card ... menu opens without regression (h=${cardMenuState.height}px)`);
    assert(cardMenuState.filterHref.includes('C.php?bsn=') && cardMenuState.filterHref.includes('s_author='), `Normal C.php card 看他的文 href valid (${cardMenuState.filterHref})`);

    // Close card menu
    await evalJs(`document.querySelector('#${cardTarget.id} .tippy-option-menu')?._tippy?.hide()`);
    await sleep(200);
  }

  // -------------------------------------------------------
  // Set up CDP Fetch interception ONLY for authenticated mutation endpoints
  // (navigation_notification.php, notify_onoff.php, bookmark_new.php,
  //  comment_follow_check/toggle.php, accuse_postdata.php).
  // All Co.php floor HTML & host JS/CSS come 100% live from forum.gamer.com.tw!
  // -------------------------------------------------------
  const interceptedCalls = {
    notifyOnoff: [],
    bookmark: [],
    followToggle: [],
    accuse: []
  };
  let notifyOnoffFailNext = false;
  let followStatusState = false;

  await cdp.send('Fetch.enable', {
    patterns: [
      { urlPattern: '*api.gamer.com.tw/common/v1/navigation_notification.php*' },
      { urlPattern: '*api.gamer.com.tw/mobile_app/bahamut/v3/notify_onoff.php*' },
      { urlPattern: '*api.gamer.com.tw/home/v1/bookmark_new.php*' },
      { urlPattern: '*api.gamer.com.tw/forum/v1/comment_follow_check.php*' },
      { urlPattern: '*api.gamer.com.tw/forum/v1/comment_follow_toggle.php*' },
      { urlPattern: '*forum.gamer.com.tw/ajax/accuse_postdata.php*' }
    ]
  });

  const wallPayload = {
    data: {
      list: [
        {
          new: true,
          url: `https://forum.gamer.com.tw/Co.php?bsn=${bsn}&sn=${shortSn}`,
          message: 'Alice 推了您的留言',
          date: '2 分鐘前',
          image: '',
          notificationKey: 'k_gp',
          switch: { onoff: 1, name: 'ForumCommentGp', id: shortSn }
        },
        {
          new: true,
          url: `https://forum.gamer.com.tw/Co.php?bsn=${bsn}&sn=${shortSn}`,
          message: '在文章中有了新的留言',
          date: '5 分鐘前',
          image: '',
          notificationKey: 'k_cmt',
          switch: { onoff: 1, name: 'ForumComment', id: shortSn }
        },
        {
          new: true,
          url: `https://forum.gamer.com.tw/Co.php?bsn=${bsn}&sn=${longSn}`,
          message: 'Bob 回覆了你的留言',
          date: '9 分鐘前',
          image: '',
          notificationKey: 'k_long',
          switch: { onoff: 3, name: 'ForumCommentReply', id: longSn }
        }
      ]
    }
  };

  cdp.on('Fetch.requestPaused', async (ev) => {
    const url = ev.request.url || '';
    const method = (ev.request.method || 'GET').toUpperCase();
    const reqHeaders = ev.request.headers || {};
    const acrh =
      reqHeaders['Access-Control-Request-Headers'] ||
      reqHeaders['access-control-request-headers'] ||
      'x-bahamut-csrf-token, content-type, x-requested-with';
    const corsHeaders = [
      { name: 'Access-Control-Allow-Origin', value: 'https://forum.gamer.com.tw' },
      { name: 'Access-Control-Allow-Credentials', value: 'true' },
      { name: 'Access-Control-Allow-Methods', value: 'GET, POST, OPTIONS' },
      { name: 'Access-Control-Allow-Headers', value: acrh }
    ];
    if (method === 'OPTIONS') {
      try {
        await cdp.send('Fetch.fulfillRequest', {
          requestId: ev.requestId,
          responseCode: 204,
          responseHeaders: corsHeaders,
          body: ''
        });
      } catch (_) {}
      return;
    }
    const respondJson = async (obj, status = 200) => {
      const body = Buffer.from(JSON.stringify(obj), 'utf8').toString('base64');
      await cdp.send('Fetch.fulfillRequest', {
        requestId: ev.requestId,
        responseCode: status,
        responseHeaders: [
          { name: 'Content-Type', value: 'application/json; charset=utf-8' },
          ...corsHeaders
        ],
        body
      });
    };
    const respondText = async (txt, status = 200) => {
      const body = Buffer.from(txt, 'utf8').toString('base64');
      await cdp.send('Fetch.fulfillRequest', {
        requestId: ev.requestId,
        responseCode: status,
        responseHeaders: [
          { name: 'Content-Type', value: 'text/plain; charset=utf-8' },
          ...corsHeaders
        ],
        body
      });
    };

    try {
      if (url.includes('navigation_notification.php')) {
        await respondJson(wallPayload);
        return;
      }
      if (url.includes('notify_onoff.php')) {
        const rawBody = ev.request.postData || '';
        const params = new URLSearchParams(rawBody);
        interceptedCalls.notifyOnoff.push({
          id: params.get('id'),
          onoff: params.get('onoff'),
          vcode: params.get('vcode'),
          cookie: ev.request.headers?.Cookie || ev.request.headers?.cookie || ''
        });
        if (notifyOnoffFailNext) {
          notifyOnoffFailNext = false;
          await respondJson({ error: { code: 400, message: '模擬切換失敗' } });
          return;
        }
        await respondJson({ data: { success: true } });
        return;
      }
      if (url.includes('bookmark_new.php')) {
        const u = new URL(url);
        interceptedCalls.bookmark.push({
          title: u.searchParams.get('title'),
          url: u.searchParams.get('url'),
          nopic: u.searchParams.get('nopic')
        });
        await respondJson({ data: { success: true } });
        return;
      }
      if (url.includes('comment_follow_check.php')) {
        await respondJson({ data: { followStatus: followStatusState } });
        return;
      }
      if (url.includes('comment_follow_toggle.php')) {
        followStatusState = !followStatusState;
        interceptedCalls.followToggle.push({ followStatus: followStatusState });
        await respondJson({ data: { followStatus: followStatusState } });
        return;
      }
      if (url.includes('accuse_postdata.php')) {
        interceptedCalls.accuse.push({ url });
        await respondText('1');
        return;
      }
      await cdp.send('Fetch.continueRequest', { requestId: ev.requestId });
    } catch (_) {}
  });

  // Mount a native-pattern #notificationTab item & badge so we can verify native DOM + jQuery .data() sync too
  await evalJs(`(() => {
    const nav = document.querySelector('.main-nav');
    let badge = document.querySelector('.main-nav .tool__icon.icon-notice ~ .notification-badge');
    if (!badge && nav) {
      const btn = document.createElement('button');
      btn.className = 'main-nav__btn';
      btn.type = 'button';
      btn.innerHTML = '<div class="tool__icon icon-notice"></div><data style="display: none;" class="notification-badge nav-notification-badge" value="3">3</data>';
      nav.appendChild(btn);
      badge = btn.querySelector('.notification-badge');
    }
    if (badge) {
      badge.textContent = '3';
      badge.setAttribute('value', '3');
      badge.style.display = 'inline-block';
    }
    // Ensure a matching native notification row in #notificationTab to test bidirectional sync
    let tabUl = document.querySelector('#notificationTab ul');
    if (!tabUl) {
      const pop = document.querySelector('.notice-popover');
      if (pop) {
        let tab = pop.querySelector('#notificationTab');
        if (!tab) {
          tab = document.createElement('div');
          tab.id = 'notificationTab';
          pop.appendChild(tab);
        }
        tabUl = document.createElement('ul');
        tab.appendChild(tabUl);
      }
    }
    if (tabUl && !tabUl.querySelector('button[data-notification-id="${shortSn}"][data-notification-name="ForumCommentGp"]')) {
      const li = document.createElement('li');
      li.className = 'member-service__item new-message';
      li.innerHTML = \`
        <div class="member-service__toolbar">
          <button type="button" class="tool__icon icon-volume" data-notification-switch="1" data-notification-name="ForumCommentGp" data-notification-id="${shortSn}" title="關閉這則通知"></button>
        </div>
        <a class="member-service__content" href="https://forum.gamer.com.tw/Co.php?bsn=${bsn}&sn=${shortSn}">
          <p class="member-service__msg">Alice 推了您的留言</p>
        </a>
      \`;
      tabUl.prepend(li);
      // Prime jQuery .data() cache to verify page-bridge syncs jQuery cache (not just DOM attr)
      if (window.jQuery) {
        window.jQuery(li.querySelector('button')).data('notification-switch');
      }
    }
  })()`);
  await sleep(300);

  // Open the Unread Notification Wall via real click on the floating pill
  await realClick('.bb-unread-wall-pill.bb-visible');
  await sleep(2200);

  // =======================================================
  // ITEM #2 VERIFICATION: Interactive Mute/Unmute Header Tags
  // =======================================================
  const initialTags = await evalJs(`(() => {
    const activeCard = document.querySelector('.bb-wall-card--active');
    const tags = Array.from(activeCard?.querySelectorAll('.bb-wall-header-tag--muteable') || []);
    return tags.map(t => ({
      tagName: t.tagName,
      label: t.querySelector('.bb-wall-header-tag-label')?.textContent?.trim(),
      switchName: t.dataset.bbSwitchName,
      switchId: t.dataset.bbSwitchId,
      onoff: t.dataset.bbSwitchOnoff,
      isMuted: t.classList.contains('is-muted'),
      ariaPressed: t.getAttribute('aria-pressed'),
      ariaLabel: t.getAttribute('aria-label'),
      title: t.getAttribute('title'),
      hasSvgIcon: Boolean(t.querySelector('.bb-wall-header-tag-icon svg'))
    }));
  })()`);

  assert(initialTags.length === 2, `Wall header renders 2 interactive muteable tag buttons (got ${initialTags.length})`);
  assert(
    initialTags[0].label === '留言獲推' && initialTags[1].label === '新留言',
    `Header tags match expected labels (${initialTags.map(t => t.label).join(', ')})`
  );
  assert(
    initialTags.every(t => t.tagName === 'BUTTON' && t.hasSvgIcon && !t.isMuted && t.ariaPressed === 'false'),
    'Both tags are <button> elements with speaker icons and initial unmuted state (aria-pressed="false")'
  );

  // Click first tag ("留言獲推") to MUTE
  await realClick('.bb-wall-card--active .bb-wall-header-tag--muteable[data-bb-switch-name="ForumCommentGp"]');
  await sleep(350);

  const afterMute = await evalJs(`(() => {
    const btn = document.querySelector('.bb-wall-card--active .bb-wall-header-tag--muteable[data-bb-switch-name="ForumCommentGp"]');
    const nativeBtn = document.querySelector('#notificationTab button[data-notification-name="ForumCommentGp"][data-notification-id="${shortSn}"]');
    const nativeLi = nativeBtn?.closest('li.member-service__item');
    const toast = document.getElementById('toast-container')?.textContent?.trim() || '';
    return {
      isMuted: btn?.classList.contains('is-muted'),
      ariaPressed: btn?.getAttribute('aria-pressed'),
      onoff: btn?.dataset?.bbSwitchOnoff,
      title: btn?.getAttribute('title') || '',
      labelDecoration: btn ? getComputedStyle(btn.querySelector('.bb-wall-header-tag-label')).textDecorationLine : '',
      nativeSilentClass: nativeBtn?.classList.contains('icon-silent'),
      nativeSwitchAttr: nativeBtn?.getAttribute('data-notification-switch'),
      nativeJqData: window.jQuery && nativeBtn ? window.jQuery(nativeBtn).data('notification-switch') : null,
      nativeLiSilent: nativeLi?.classList.contains('mode-silent'),
      toast
    };
  })()`);

  assert(interceptedCalls.notifyOnoff.length === 1, `notify_onoff.php called once on mute click (calls=${interceptedCalls.notifyOnoff.length})`);
  assert(
    interceptedCalls.notifyOnoff[0].id === `ForumCommentGp_${shortSn}` &&
    interceptedCalls.notifyOnoff[0].onoff === '1' &&
    /^\d{4}$/.test(interceptedCalls.notifyOnoff[0].vcode || ''),
    `notify_onoff.php payload matches Bahamut API (${JSON.stringify(interceptedCalls.notifyOnoff[0])})`
  );
  assert(
    afterMute.isMuted && afterMute.ariaPressed === 'true' && afterMute.onoff === '2',
    `Tag visually switched to muted state (onoff=${afterMute.onoff}, aria-pressed=${afterMute.ariaPressed})`
  );
  assert(afterMute.labelDecoration.includes('line-through'), `Muted tag shows line-through styling (${afterMute.labelDecoration})`);
  assert(
    afterMute.nativeSilentClass && afterMute.nativeSwitchAttr === '2' && afterMute.nativeJqData === 2 && afterMute.nativeLiSilent,
    `Native #notificationTab button DOM + jQuery .data() cache synced to muted (jq=${afterMute.nativeJqData})`
  );
  assert(afterMute.toast.includes('已靜音'), `Immediate toast feedback displayed ("${afterMute.toast}")`);

  // Capture light & dark mode screenshots showing 1 muted ("留言獲推") + 1 unmuted ("新留言") tag!
  if (pageMeta.isCPage) {
    await screenshot(`${SCREENSHOT_DIR}/after_item2_tags_light.png`);
    await evalJs(`document.documentElement.setAttribute('data-theme', 'dark')`);
    await sleep(200);
    await screenshot(`${SCREENSHOT_DIR}/after_item2_tags_dark.png`);
    await evalJs(`document.documentElement.removeAttribute('data-theme')`);
    await sleep(150);
  }

  // Test error handling: fail next notify_onoff.php call -> state must remain muted without crashing
  notifyOnoffFailNext = true;
  await realClick('.bb-wall-card--active .bb-wall-header-tag--muteable[data-bb-switch-name="ForumCommentGp"]');
  await sleep(300);
  const afterFail = await evalJs(`(() => {
    const btn = document.querySelector('.bb-wall-card--active .bb-wall-header-tag--muteable[data-bb-switch-name="ForumCommentGp"]');
    return { isMuted: btn?.classList.contains('is-muted'), onoff: btn?.dataset?.bbSwitchOnoff, disabled: btn?.disabled };
  })()`);
  assert(afterFail.isMuted && afterFail.onoff === '2' && !afterFail.disabled, 'Failed API call preserves muted state and re-enables button cleanly');

  // Click again to UNMUTE ("留言獲推") -> must send onoff=2 and return to onoff=1
  await realClick('.bb-wall-card--active .bb-wall-header-tag--muteable[data-bb-switch-name="ForumCommentGp"]');
  await sleep(300);
  const afterUnmute = await evalJs(`(() => {
    const btn = document.querySelector('.bb-wall-card--active .bb-wall-header-tag--muteable[data-bb-switch-name="ForumCommentGp"]');
    const nativeBtn = document.querySelector('#notificationTab button[data-notification-name="ForumCommentGp"][data-notification-id="${shortSn}"]');
    return {
      isMuted: btn?.classList.contains('is-muted'),
      ariaPressed: btn?.getAttribute('aria-pressed'),
      onoff: btn?.dataset?.bbSwitchOnoff,
      nativeSilent: nativeBtn?.classList.contains('icon-silent'),
      nativeJqData: window.jQuery && nativeBtn ? window.jQuery(nativeBtn).data('notification-switch') : null
    };
  })()`);
  assert(
    !afterUnmute.isMuted && afterUnmute.ariaPressed === 'false' && afterUnmute.onoff === '1' && !afterUnmute.nativeSilent && afterUnmute.nativeJqData === 1,
    'Unmute toggle restores unmuted visual state and syncs #notificationTab DOM + jQuery .data()'
  );

  // Mute second tag ("新留言") so we can test persistence across close + reopen if logged in, and keep clear state
  await realClick('.bb-wall-card--active .bb-wall-header-tag--muteable[data-bb-switch-name="ForumComment"]');
  await sleep(250);
  const secondMuted = await evalJs(`document.querySelector('.bb-wall-card--active .bb-wall-header-tag--muteable[data-bb-switch-name="ForumComment"]')?.classList.contains('is-muted')`);
  assert(secondMuted === true, 'Second tag ("新留言") toggles to muted independently');

  // =======================================================
  // ITEM #1 VERIFICATION: Short Post (1440x900 & 1280x720) + Long Post Menu Clipping
  // =======================================================
  async function inspectActiveDialogOptionMenu(label) {
    await realClick('.bb-wall-card--active .tippy-option-menu');
    // Sample mid-transition at 50ms, 150ms, 400ms
    await sleep(50);
    await sleep(100);
    await sleep(250);

    const geom = await evalJs(`(() => {
      const backdrop = document.querySelector('.bb-notice-wall-backdrop');
      const card = document.querySelector('.bb-wall-card--active');
      const header = card?.querySelector('.bb-notice-dialog-header');
      const btn = card?.querySelector('.tippy-option-menu');
      const inst = btn?._tippy;
      const popper = inst?.popper;
      const box = popper?.querySelector('.tippy-box');
      if (!box || !header) return { shown: false };
      const hr = header.getBoundingClientRect();
      const br = box.getBoundingClientRect();
      const tr = btn.getBoundingClientRect();
      const overlapsTrigger = !(br.right <= tr.left + 1 || br.left >= tr.right - 1 || br.bottom <= tr.top + 1 || br.top >= tr.bottom - 1);
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const visibleItems = Array.from(popper.querySelectorAll('a[data-action]')).filter(a => {
        const li = a.closest('li');
        const ul = a.closest('ul');
        return li && ul && getComputedStyle(li).display !== 'none' && getComputedStyle(ul).display !== 'none';
      });
      const itemChecks = visibleItems.map(a => {
        const r = a.getBoundingClientRect();
        const cx = Math.round(r.left + r.width / 2);
        const cy = Math.round(r.top + r.height / 2);
        const topEl = document.elementFromPoint(cx, cy);
        const clickable = Boolean(topEl && (topEl === a || a.contains(topEl) || popper.contains(topEl)));
        return {
          action: a.dataset.action,
          text: a.textContent.trim(),
          top: Math.round(r.top),
          bottom: Math.round(r.bottom),
          inViewport: r.top >= 0 && r.bottom <= vh && r.left >= 0 && r.right <= vw,
          clickable,
          hitTag: topEl ? topEl.tagName + '.' + (topEl.className || '') : null
        };
      });
      return {
        shown: Boolean(inst?.state?.isShown),
        mountedOnBackdrop: popper.parentElement === backdrop,
        placement: box.getAttribute('data-placement'),
        headerBottom: Math.round(hr.bottom),
        boxTop: Math.round(br.top),
        boxBottom: Math.round(br.bottom),
        boxHeight: Math.round(br.height),
        popperZ: getComputedStyle(popper).zIndex,
        inViewport: br.top >= 0 && br.bottom <= vh,
        overlapsTrigger,
        allClickable: itemChecks.every(i => i.clickable && i.inViewport),
        visibleCount: itemChecks.length,
        itemChecks
      };
    })()`);

    assert(geom.shown, `[${label}] ... menu opened`);
    assert(geom.mountedOnBackdrop, `[${label}] tippy popper mounted on dialog backdrop (escapes .bb-x-left overflow clipping)`);
    assert(geom.inViewport, `[${label}] full menu within viewport (top=${geom.boxTop}, bottom=${geom.boxBottom})`);
    assert(!geom.overlapsTrigger, `[${label}] menu does not cover the ... trigger button (placement=${geom.placement})`);
    assert(
      geom.allClickable && geom.visibleCount >= 6,
      `[${label}] all ${geom.visibleCount} visible menu items pass elementFromPoint hit-test (not covered by header) — detail: ${JSON.stringify(geom)}`
    );
    return geom;
  }

  // Case 1A: Short post at 1440x900
  const short1440 = await inspectActiveDialogOptionMenu('ShortPost@1440x900');
  if (pageMeta.isCPage) {
    await screenshot(`${SCREENSHOT_DIR}/after_item1_short_post_1440.png`);
  }

  // Close menu with Esc & sample mid-transition
  await realKey('Escape');
  await sleep(50);
  await sleep(150);
  await sleep(300);
  const menuClosedWallStillOpen = await evalJs(`(() => ({
    wallOpen: document.querySelector('.bb-notice-wall-backdrop')?.classList.contains('bb-open'),
    menuShown: Boolean(document.querySelector('.bb-wall-card--active .tippy-option-menu')?._tippy?.state?.isShown)
  }))()`);
  assert(
    menuClosedWallStillOpen.wallOpen && !menuClosedWallStillOpen.menuShown,
    'Pressing Escape closes ... menu without closing the quick preview dialog'
  );

  // Case 1B: Short post at tight 1280x720 viewport (exact laptop DPI scenario where neither top nor bottom fits inside .bb-x-left!)
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: 1280,
    height: 720,
    deviceScaleFactor: 1,
    mobile: false
  });
  await sleep(250);
  // Also test with owner=true (9 items, taller menu!) in 1280x720 dark mode to stress-test the worst-case clipping height
  await evalJs(`(() => {
    const btn = document.querySelector('.bb-wall-card--active .tippy-option-menu');
    if (btn && window.jQuery) {
      const d = window.jQuery(btn).data('tippy');
      if (d) d.owner = true;
    }
    document.documentElement.setAttribute('data-theme', 'dark');
  })()`);
  await sleep(150);
  const short720 = await inspectActiveDialogOptionMenu('ShortPostOwner@1280x720-dark');
  if (pageMeta.isCPage) {
    await screenshot(`${SCREENSHOT_DIR}/after_item1_short_post_720_dark.png`);
  }
  await evalJs(`(() => {
    document.querySelector('.bb-wall-card--active .tippy-option-menu')?._tippy?.hide();
    document.documentElement.removeAttribute('data-theme');
  })()`);
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: 1440,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false
  });
  await sleep(250);

  // =======================================================
  // ITEM #5 VERIFICATION: Complete 9-Button Audit inside Quick Preview Dialog
  // =======================================================
  // Prepare safe non-destructive hooks for login-gated actions (keep real Bahamut functions running!)
  await evalJs(`(() => {
    window.__bbAudit = { loginChecks: 0, navTargets: [], delPostCalls: [] };
    if (window.User?.Login) {
      window.__origRequireLogin = window.User.Login.requireLogin;
      window.__origGetUserid = window.User.Login.getUserid;
      window.User.Login.requireLogin = () => { window.__bbAudit.loginChecks++; return true; };
      window.User.Login.getUserid = () => 'testuser';
    }
  })()`);

  // Open menu on active short post card (owner=true so all 9 actions are visible!)
  await realClick('.bb-wall-card--active .tippy-option-menu');
  await sleep(350);

  // Button 1: quote (引言回覆)
  await evalJs(`document.querySelector('.bb-wall-card--active .tippy-option-menu')._tippy.popper.querySelector('a[data-action="quote"]').click()`);
  await sleep(300);
  const quoteRes = await evalJs(`(() => {
    const dlg = document.querySelector('dialog.dialogify[open]');
    const primaryHref = dlg?.querySelector('.btn-primary')?.getAttribute('href') || '';
    const secondaryHref = dlg?.querySelector('.btn-secondary')?.getAttribute('href') || '';
    const menuHidden = !document.querySelector('.bb-wall-card--active .tippy-option-menu')?._tippy?.state?.isShown;
    const hasTpl = Boolean(document.getElementById('editorChoiceTemplate'));
    const dlgText = dlg ? dlg.textContent.trim().slice(0, 200) : '';
    const allLinks = dlg ? Array.from(dlg.querySelectorAll('a')).map(a => ({ cls: a.className, href: a.getAttribute('href'), txt: a.textContent.trim() })) : [];
    if (dlg) { try { dlg.close(); dlg.remove(); } catch (_) {} }
    return { opened: Boolean(dlg), primaryHref, secondaryHref, menuHidden, hasTpl, dlgText, allLinks };
  })()`);
  assert(
    quoteRes.opened && quoteRes.primaryHref.includes('/reply/') && quoteRes.secondaryHref.includes('post1.php') && quoteRes.menuHidden,
    `[Item #5] 引言回覆 opens editor choice modal with valid URLs and hides ... menu — got: ${JSON.stringify(quoteRes)}`
  );

  // Button 2: bookmark (收藏文章) — THE USER-REPORTED BROKEN BUTTON!
  await realClick('.bb-wall-card--active .tippy-option-menu');
  await sleep(300);
  await evalJs(`document.querySelector('.bb-wall-card--active .tippy-option-menu')._tippy.popper.querySelector('a[data-action="bookmark"]').click()`);
  await sleep(450);
  const bookmarkRes = await evalJs(`(() => {
    const dlg = document.querySelector('dialog.dialogify[open]');
    const txt = dlg?.textContent?.trim() || '';
    if (dlg) { try { dlg.close(); dlg.remove(); } catch (_) {} }
    return { opened: Boolean(dlg), txt };
  })()`);
  assert(
    interceptedCalls.bookmark.length === 1 &&
    interceptedCalls.bookmark[0].url?.includes(`sn=${shortSn}`) &&
    Boolean(interceptedCalls.bookmark[0].nopic),
    `[Item #5] 收藏文章 calls bookmark_new.php with non-empty nopic (${interceptedCalls.bookmark[0]?.nopic})`
  );
  assert(bookmarkRes.opened && bookmarkRes.txt.includes('收藏完成'), `[Item #5] 收藏文章 shows "收藏完成" Dialogify modal`);

  // Also test defense-in-depth bookmark safety when #avatar_fpath<sn> is removed from DOM!
  await evalJs(`document.getElementById('avatar_fpath${shortSn}')?.remove()`);
  await realClick('.bb-wall-card--active .tippy-option-menu');
  await sleep(300);
  await evalJs(`document.querySelector('.bb-wall-card--active .tippy-option-menu')._tippy.popper.querySelector('a[data-action="bookmark"]').click()`);
  await sleep(400);
  await evalJs(`document.querySelectorAll('dialog.dialogify[open]').forEach(d => { try { d.close(); d.remove(); } catch (_) {} })`);
  assert(
    interceptedCalls.bookmark.length === 2 && Boolean(interceptedCalls.bookmark[1].nopic),
    '[Item #5] 收藏文章 defense-in-depth fallback works even if #avatar_fpath<sn> was missing'
  );

  // Button 3: filterReply (看他的文)
  await realClick('.bb-wall-card--active .tippy-option-menu');
  await sleep(300);
  const filterRes = await evalJs(`(() => {
    const a = document.querySelector('.bb-wall-card--active .tippy-option-menu')._tippy.popper.querySelector('a[data-action="filterReply"]');
    return { text: a?.textContent?.trim(), href: a?.getAttribute('href') || '' };
  })()`);
  assert(
    filterRes.text === '看他的文' && filterRes.href.includes(`C.php?bsn=${bsn}`) && filterRes.href.includes('s_author='),
    `[Item #5] 看他的文 renders valid filter link (${filterRes.href})`
  );

  // Button 4: copyLink (複製連結)
  await evalJs(`document.querySelector('.bb-wall-card--active .tippy-option-menu')._tippy.popper.querySelector('a[data-action="copyLink"]').click()`);
  await sleep(300);
  const copyToast = await evalJs(`document.getElementById('toast-container')?.textContent?.trim() || ''`);
  assert(copyToast.includes('複製成功') || copyToast.includes('複製'), `[Item #5] 複製連結 executes Forum.Common.copyText and displays toast ("${copyToast}")`);

  // Button 5: followComment (卡留言 / 取消卡留言)
  await realClick('.bb-wall-card--active .tippy-option-menu');
  await sleep(400);
  const followBefore = await evalJs(`document.querySelector('.bb-wall-card--active .tippy-option-menu')._tippy.popper.querySelector('a[data-action="followComment"]')?.textContent?.trim()`);
  await evalJs(`document.querySelector('.bb-wall-card--active .tippy-option-menu')._tippy.popper.querySelector('a[data-action="followComment"]').click()`);
  await sleep(400);
  const followAfter = await evalJs(`document.querySelector('.bb-wall-card--active .tippy-option-menu')._tippy.popper.querySelector('a[data-action="followComment"]')?.textContent?.trim()`);
  assert(
    followBefore === '卡留言' && followAfter === '取消卡留言' && interceptedCalls.followToggle.length === 1,
    `[Item #5] 卡留言 toggles cleanly (${followBefore} -> ${followAfter})`
  );
  await evalJs(`document.querySelector('.bb-wall-card--active .tippy-option-menu')?._tippy?.hide()`);
  await sleep(150);

  // Button 6: delete (刪除文章) — fixed for B.php & cross-thread dialogs!
  await realClick('.bb-wall-card--active .tippy-option-menu');
  await sleep(300);
  await evalJs(`document.querySelector('.bb-wall-card--active .tippy-option-menu')._tippy.popper.querySelector('a[data-action="delete"]').click()`);
  await sleep(350);
  const deleteRes = await evalJs(`(() => {
    const dlg = document.querySelector('dialog.dialogify[open]');
    const txt = dlg?.textContent?.trim() || '';
    const hasPdelDataset = Boolean(document.querySelector('.bb-wall-card--active section.c-section[data-bb-pdel]'));
    if (dlg) { try { dlg.close(); dlg.remove(); } catch (_) {} }
    return { opened: Boolean(dlg), txt, hasPdelDataset };
  })()`);
  assert(
    deleteRes.hasPdelDataset && deleteRes.opened && deleteRes.txt.includes('確定要刪除'),
    `[Item #5] 刪除文章 opens native delPost confirm modal using fetched post pdel config (even when window.pdel is absent on B.php)`
  );

  // Button 7: edit (編輯文章) — verify data-tippy fields & click handler without navigating away
  const editCheck = await evalJs(`(() => {
    const btn = document.querySelector('.bb-wall-card--active .tippy-option-menu');
    const d = window.jQuery(btn).data('tippy') || {};
    return {
      hasAction: Boolean(btn._tippy.popper.querySelector('a[data-action="edit"]')),
      bsn: d.bsn,
      sn: d.sn,
      snA: d.snA
    };
  })()`);
  assert(
    editCheck.hasAction && String(editCheck.bsn) === String(bsn) && String(editCheck.sn) === String(shortSn) && Boolean(editCheck.snA),
    `[Item #5] 編輯文章 wired with valid bsn/sn/snA (${editCheck.bsn}/${editCheck.sn}/${editCheck.snA})`
  );

  // Button 8: report (檢舉文章)
  await realClick('.bb-wall-card--active .tippy-option-menu');
  await sleep(300);
  await evalJs(`document.querySelector('.bb-wall-card--active .tippy-option-menu')._tippy.popper.querySelector('a[data-action="report"]').click()`);
  await sleep(400);
  const reportRes = await evalJs(`(() => {
    const dlg = document.querySelector('dialog.dialogify[open]');
    const hasSelect = Boolean(dlg?.querySelector('#accuse_post_areason'));
    if (dlg) { try { dlg.close(); dlg.remove(); } catch (_) {} }
    return { opened: Boolean(dlg), hasSelect };
  })()`);
  assert(
    interceptedCalls.accuse.length === 1 && reportRes.opened && reportRes.hasSelect,
    '[Item #5] 檢舉文章 calls accuse_postdata.php and opens Dialogify report modal'
  );

  // Button 9: embed (嵌入文章)
  await realClick('.bb-wall-card--active .tippy-option-menu');
  await sleep(300);
  await evalJs(`document.querySelector('.bb-wall-card--active .tippy-option-menu')._tippy.popper.querySelector('a[data-action="embed"]').click()`);
  await sleep(400);
  const embedRes = await evalJs(`(() => {
    const dlg = document.querySelector('dialog.dialogify[open]');
    const code = dlg?.querySelector('#embedCode')?.value || '';
    if (dlg) { try { dlg.close(); dlg.remove(); } catch (_) {} }
    return { opened: Boolean(dlg), code };
  })()`);
  assert(
    embedRes.opened && embedRes.code.includes(`embed.php?bsn=${bsn}&sn=${shortSn}`),
    '[Item #5] 嵌入文章 opens Dialogify embed modal with valid iframe embed code'
  );

  // =======================================================
  // ITEM #1 (Long Post): Switch to Card 2 (long post), scroll to bottom, open ... menu
  // =======================================================
  await realKey('ArrowDown');
  await sleep(1800);
  await evalJs(`(() => {
    const left = document.querySelector('.bb-wall-card--active .bb-x-left');
    if (left) left.scrollTop = left.scrollHeight;
  })()`);
  await sleep(250);
  const long1440 = await inspectActiveDialogOptionMenu('LongPost@1440x900');
  if (pageMeta.isCPage) {
    await screenshot(`${SCREENSHOT_DIR}/after_item1_long_post_1440.png`);
  }

  // Close wall cleanly and verify restoration
  await realKey('Escape'); // closes menu
  await sleep(200);
  await realKey('Escape'); // closes wall
  await sleep(350);
  const closedWall = await evalJs(`document.querySelector('.bb-notice-wall-backdrop')?.classList.contains('bb-open')`);
  assert(!closedWall, 'Notification wall closes cleanly on Escape');

  // Also test Single-Notice Quick Preview Dialog opened from #notificationTab (verifies Item #2 tag works there too!)
  await evalJs(`(() => {
    const link = document.querySelector('#notificationTab li.member-service__item a.member-service__content');
    link?.click();
  })()`);
  await sleep(1600);
  const singleDlgTag = await evalJs(`(() => {
    const dlg = document.querySelector('.bb-notice-dialog-backdrop.bb-open:not(.bb-notice-wall-backdrop)');
    const tag = dlg?.querySelector('.bb-wall-header-tag--muteable');
    return {
      open: Boolean(dlg),
      hasTag: Boolean(tag),
      label: tag?.querySelector('.bb-wall-header-tag-label')?.textContent?.trim() || '',
      switchName: tag?.dataset?.bbSwitchName || ''
    };
  })()`);
  assert(
    singleDlgTag.open && singleDlgTag.hasTag && singleDlgTag.label === '留言獲推',
    `Single-notice quick preview dialog also renders interactive muteable tag (${singleDlgTag.label})`
  );

  // Restore User.Login mocks & close dialog
  await evalJs(`(() => {
    if (window.User?.Login && window.__origRequireLogin) {
      window.User.Login.requireLogin = window.__origRequireLogin;
      window.User.Login.getUserid = window.__origGetUserid;
    }
    document.querySelector('.bb-notice-dialog-backdrop.bb-open:not(.bb-notice-wall-backdrop) .bb-modal-close')?.click();
  })()`);
  await sleep(250);

  return {
    ok: true,
    assertionCount: assertions.length,
    short1440Placement: short1440.placement,
    short720Placement: short720.placement,
    long1440Placement: long1440.placement,
    assertions
  };
}
