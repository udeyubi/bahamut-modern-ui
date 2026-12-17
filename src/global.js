(() => {
  'use strict';

  // Synchronously flag collapsed B.php Now! chatroom at document_start so bpage.css
  // reserves the collapsed height instead of 560px when user has collapsed it.
  if (location.hostname === 'forum.gamer.com.tw' && /^\/B\.php$/i.test(location.pathname)) {
    try {
      const bsn = new URLSearchParams(location.search).get('bsn');
      if (bsn && /^\d+$/.test(bsn) && localStorage.getItem(`FORUM_IM_${bsn}`)) {
        document.documentElement?.classList.add('bb-bpage-chat-collapsed');
      }
    } catch (_) {}
  }

  function bindNativeTooltip(btn) {
    if (!btn || btn.dataset.bbTooltipBound === '1') return;
    btn.dataset.bbTooltipBound = '1';

    const showTip = () => {
      const tip = btn.querySelector('.text-tooltip');
      if (!tip) return;
      tip.style.display = 'block';
      tip.style.visibility = 'visible';
      tip.style.opacity = '1';
    };

    const hideTip = () => {
      const tip = btn.querySelector('.text-tooltip');
      if (!tip) return;
      tip.style.display = 'none';
      tip.style.visibility = 'hidden';
      tip.style.opacity = '0';
    };

    btn.addEventListener('mouseenter', showTip);
    btn.addEventListener('mouseleave', hideTip);
    btn.addEventListener('click', hideTip);
  }

  function hideAllTooltips() {
    document.querySelectorAll('.main-nav .text-tooltip').forEach((tip) => {
      tip.style.display = 'none';
      tip.style.visibility = 'hidden';
      tip.style.opacity = '0';
    });
  }

  function isElementVisible(el) {
    if (!el || !el.isConnected) return false;
    const cs = getComputedStyle(el);
    return cs.display !== 'none' && cs.visibility !== 'hidden' && el.offsetHeight > 0;
  }

  function isInlineHidden(el) {
    if (!el) return true;
    const inlineDisplay = (el.style.display || '').trim().toLowerCase();
    if (inlineDisplay === 'none') return true;
    if (inlineDisplay && inlineDisplay !== 'none') return false;
    try {
      return getComputedStyle(el).display === 'none';
    } catch (_) {
      return false;
    }
  }

  function extractBoardsFromSidebar(selector) {
    const container = document.querySelector(selector);
    if (!container) return [];
    const seen = new Set();
    const list = [];
    container.querySelectorAll('a[href*="B.php"]').forEach((a) => {
      const href = a.getAttribute('href') || '';
      const name = a.textContent?.trim()?.replace(/\s+/g, ' ') || '';
      if (!href || !name || seen.has(href)) return;
      seen.add(href);
      const imgEl = a.querySelector('img');
      const img = imgEl?.getAttribute('src') || imgEl?.getAttribute('data-src') || '';
      list.push({ name, href, img });
    });
    return list;
  }

  // =========================================================
  // Boards Dialog (lazy-created once document.body exists)
  // =========================================================
  let boardsDialogController = null;

  function ensureBoardsDialog() {
    if (boardsDialogController) return boardsDialogController;
    if (!document.body) return null;

    const backdrop = document.createElement('div');
    backdrop.className = 'bb-boards-dialog-backdrop';
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.setAttribute('aria-label', '我的看板');
    backdrop.innerHTML = `
      <div class="bb-boards-dialog-card">
        <div class="bb-boards-dialog-header">
          <div class="bb-boards-dialog-title">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M21.41 11.58l-9-9C12.05 2.22 11.55 2 11 2H4c-1.1 0-2 .9-2 2v7c0 .55.22 1.05.59 1.42l9 9c.36.36.86.58 1.41.58s1.05-.22 1.41-.59l7-7c.37-.36.59-.86.59-1.41s-.23-1.06-.59-1.42zM5.5 7C4.67 7 4 6.33 4 5.5S4.67 4 5.5 4 7 4.67 7 5.5 6.33 7 5.5 7z"/>
            </svg>
            <span>我的看板</span>
          </div>
          <div class="bb-boards-dialog-search-wrap">
            <input type="search" class="bb-boards-dialog-search" placeholder="篩選看板…" autocomplete="off" />
          </div>
          <div class="bb-boards-dialog-actions">
            <a class="bb-boards-dialog-home" href="https://forum.gamer.com.tw/" target="_blank" rel="noopener">哈啦區 ↗</a>
            <button type="button" class="bb-boards-dialog-close" title="關閉 (Esc)" aria-label="關閉">✕</button>
          </div>
        </div>
        <div class="bb-boards-dialog-body"></div>
      </div>
    `;
    document.body.appendChild(backdrop);

    const searchInput = backdrop.querySelector('.bb-boards-dialog-search');
    const bodyEl = backdrop.querySelector('.bb-boards-dialog-body');
    const closeBtn = backdrop.querySelector('.bb-boards-dialog-close');

    let cachedHistory = [];
    let cachedFavorites = [];

    function renderBoardCard(board) {
      const a = document.createElement('a');
      a.className = 'bb-board-item';
      a.href = board.href;
      a.target = '_blank';
      a.rel = 'noopener';
      a.title = board.name;

      const thumb = document.createElement('div');
      thumb.className = 'bb-board-thumb';
      if (board.img) {
        const img = document.createElement('img');
        img.src = board.img;
        img.alt = board.name;
        img.loading = 'lazy';
        thumb.appendChild(img);
      } else {
        thumb.textContent = board.name.slice(0, 1);
      }

      const label = document.createElement('span');
      label.className = 'bb-board-name';
      label.textContent = board.name;

      a.appendChild(thumb);
      a.appendChild(label);
      return a;
    }

    function renderBoards(query = '') {
      const q = query.trim().toLowerCase();
      const filterList = (arr) => (q ? arr.filter((b) => b.name.toLowerCase().includes(q)) : arr);

      const history = filterList(cachedHistory);
      const favorites = filterList(cachedFavorites);

      bodyEl.innerHTML = '';

      if (history.length === 0 && favorites.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'bb-boards-empty';
        empty.textContent = q ? `找不到符合「${query.trim()}」的看板` : '目前沒有可顯示的看板（請先登入或於哈啦區追蹤看板）';
        bodyEl.appendChild(empty);
        return;
      }

      if (history.length > 0) {
        const sec = document.createElement('div');
        sec.className = 'bb-boards-section';
        const heading = document.createElement('div');
        heading.className = 'bb-boards-section-title';
        heading.textContent = `最近閱覽 (${history.length})`;
        const grid = document.createElement('div');
        grid.className = 'bb-boards-grid bb-boards-grid--recent';
        history.forEach((b) => grid.appendChild(renderBoardCard(b)));
        sec.appendChild(heading);
        sec.appendChild(grid);
        bodyEl.appendChild(sec);
      }

      if (favorites.length > 0) {
        const sec = document.createElement('div');
        sec.className = 'bb-boards-section';
        const heading = document.createElement('div');
        heading.className = 'bb-boards-section-title';
        heading.textContent = `我的哈啦板 (${favorites.length})`;
        const grid = document.createElement('div');
        grid.className = 'bb-boards-grid';
        favorites.forEach((b) => grid.appendChild(renderBoardCard(b)));
        sec.appendChild(heading);
        sec.appendChild(grid);
        bodyEl.appendChild(sec);
      }
    }

    function open() {
      cachedHistory = extractBoardsFromSidebar('.main-sidebar__left .boardHistory');
      cachedFavorites = extractBoardsFromSidebar('.main-sidebar__left .favoriteBoard');
      searchInput.value = '';
      renderBoards('');
      backdrop.classList.add('bb-open');
      document.querySelector('#bbBoardsNavBtn .bb-boards-nav-icon')?.classList.add('is-active');
      requestAnimationFrame(() => {
        searchInput.focus();
      });
    }

    function close() {
      backdrop.classList.remove('bb-open');
      document.querySelector('#bbBoardsNavBtn .bb-boards-nav-icon')?.classList.remove('is-active');
    }

    function isOpen() {
      return backdrop.classList.contains('bb-open');
    }

    closeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      close();
    });

    let mousedownOnBackdrop = false;
    backdrop.addEventListener('mousedown', (e) => {
      e.stopPropagation();
      mousedownOnBackdrop = e.target === backdrop;
    });
    backdrop.addEventListener('click', (e) => {
      e.stopPropagation();
      if (mousedownOnBackdrop && e.target === backdrop) {
        close();
      }
      mousedownOnBackdrop = false;
    });

    backdrop.addEventListener(
      'wheel',
      (e) => {
        const cs = getComputedStyle(bodyEl);
        const scrollable =
          bodyEl.contains(e.target) &&
          (cs.overflowY === 'auto' || cs.overflowY === 'scroll') &&
          bodyEl.scrollHeight > bodyEl.clientHeight + 1;
        if (scrollable) {
          const atTop = bodyEl.scrollTop <= 0 && e.deltaY < 0;
          const atBottom = bodyEl.scrollTop + bodyEl.clientHeight >= bodyEl.scrollHeight - 1 && e.deltaY > 0;
          if (atTop || atBottom) e.preventDefault();
          return;
        }
        e.preventDefault();
      },
      { passive: false }
    );

    searchInput.addEventListener('input', () => {
      renderBoards(searchInput.value);
    });

    bodyEl.addEventListener('click', (e) => {
      const link = e.target.closest('a.bb-board-item');
      if (link) {
        close();
      }
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && isOpen()) {
        close();
      }
    });

    boardsDialogController = { open, close, isOpen };
    return boardsDialogController;
  }

  function closeBoardsDialogIfOpen() {
    if (boardsDialogController?.isOpen()) {
      boardsDialogController.close();
    }
  }

  // =========================================================
  // Notice / Subscribe / Recommend Popover Split Controller
  // =========================================================
  const RECOMMEND_API_URL = 'https://api.gamer.com.tw/ajax/common/topBar.php?type=light_2';
  const RECOMMEND_FOLLOW_API_URL = 'https://api.gamer.com.tw/ajax/common/home_follow_set.php';
  const TOP_BAR_WORKER_IFRAME_URL = 'https://api.gamer.com.tw/worker/top_bar.html?v=2022111501';
  const FALLBACK_RECOMMEND_COVER = 'https://i2.bahamut.com.tw/icon_notice-baha.png';

  let isInternalNoticeClick = false;
  let isPopoverClosing = false;
  let popoverObserverBound = false;
  let noticeIconObserverBound = false;
  let subBadgeObserverBound = false;
  let outsideClickGuardBound = false;
  let popoverOpenTimer = null;
  let recommendReopenUntil = 0;

  let recommendFetched = false;
  let recommendLoading = false;
  let recommendRequestSeq = 0;
  let recommendUnreadCount = 0;

  let workerBridgePort = null;
  let workerBridgeIframe = null;
  let workerBridgeStarted = false;
  let lastWorkerPingAt = 0;

  function resolveBahaUserId() {
    const cookieMatch = document.cookie.match(/(?:^|;\s*)BAHAID=([^;]+)/);
    if (cookieMatch?.[1]) {
      try {
        return decodeURIComponent(cookieMatch[1]).trim();
      } catch (_) {
        return cookieMatch[1].trim();
      }
    }
    const homeHref =
      document.querySelector('.member__content .main-nav__link')?.getAttribute('href') ||
      document.querySelector('.member-popover .member-popover__info')?.getAttribute('href') ||
      '';
    const match = homeHref.match(/home\.gamer\.com\.tw\/([^/?#]+)/i);
    return match ? match[1].trim() : '';
  }

  function buildAllRecommendUrl() {
    const uid = resolveBahaUserId();
    return uid
      ? `https://home.gamer.com.tw/profile/notification.php?owner=${encodeURIComponent(uid)}&t=C`
      : 'https://home.gamer.com.tw/profile/notification.php?t=C';
  }

  function resolveSafeHttpUrl(rawUrl, baseUrl = 'https://home.gamer.com.tw/') {
    if (typeof rawUrl !== 'string' || !rawUrl.trim()) return '';
    try {
      const parsed = new URL(rawUrl.trim(), baseUrl);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.toString();
      }
    } catch (_) {}
    return '';
  }

  function ensureNoticePopoverHeading(popover, mode) {
    if (!popover) return;
    popover.dataset.bbMode = mode;
    let heading = popover.querySelector(':scope > .bb-notice-popover-heading');
    if (!heading) {
      heading = document.createElement('div');
      heading.className = 'member-service__heading bb-notice-popover-heading';
      popover.insertBefore(heading, popover.firstChild);
    }
    heading.textContent = mode === 'subscribe' ? '訂閱' : mode === 'recommend' ? '推薦' : '通知';
  }

  function setActiveClass(el, active) {
    if (!el) return;
    const has = el.classList.contains('is-active');
    if (active && !has) el.classList.add('is-active');
    else if (!active && has) el.classList.remove('is-active');
  }

  function cancelPopoverOpenAnim(popover) {
    if (popoverOpenTimer) {
      clearTimeout(popoverOpenTimer);
      popoverOpenTimer = null;
    }
    if (!popover) return;
    popover.style.transition = '';
    popover.style.height = '';
    popover.style.overflow = '';
  }

  function openPopoverSmoothly(popover) {
    if (!popover) return;
    cancelPopoverOpenAnim(popover);
    if (isElementVisible(popover)) {
      popover.style.display = 'block';
      return;
    }
    popover.style.display = 'block';
    popover.style.overflow = 'hidden';
    popover.style.height = 'auto';
    const targetHeight = popover.scrollHeight;
    if (targetHeight <= 0) {
      popover.style.height = '';
      popover.style.overflow = '';
      return;
    }
    popover.style.height = '0px';
    void popover.offsetHeight;
    popover.style.transition = 'height 0.18s ease';
    popover.style.height = `${targetHeight}px`;
    popoverOpenTimer = setTimeout(() => {
      popoverOpenTimer = null;
      popover.style.transition = '';
      popover.style.height = '';
      popover.style.overflow = '';
    }, 190);
  }

  function syncTopbarActiveIcons() {
    const popover = document.querySelector('.main-nav .notice-popover');
    const noticeIcon = document.querySelector('.main-nav .tool__icon.icon-notice');
    const subIcon = document.querySelector('#bbSubscribeNavBtn .bb-subscribe-nav-icon');
    const recIcon = document.querySelector('#bbRecommendNavBtn .bb-recommend-nav-icon');
    if (!popover) return;

    const visible = isElementVisible(popover);
    if (!visible) {
      isPopoverClosing = false;
      setActiveClass(subIcon, false);
      setActiveClass(recIcon, false);
      return;
    }

    if (isPopoverClosing) {
      setActiveClass(noticeIcon, false);
      setActiveClass(subIcon, false);
      setActiveClass(recIcon, false);
      return;
    }

    const mode = popover.dataset.bbMode;
    if (mode === 'subscribe') {
      setActiveClass(noticeIcon, false);
      setActiveClass(recIcon, false);
      setActiveClass(subIcon, true);
    } else if (mode === 'recommend') {
      setActiveClass(noticeIcon, false);
      setActiveClass(subIcon, false);
      setActiveClass(recIcon, true);
    } else if (mode === 'notice') {
      setActiveClass(subIcon, false);
      setActiveClass(recIcon, false);
      setActiveClass(noticeIcon, true);
    }
  }

  function syncSubscribeBadge() {
    const srcBadge = document.querySelector('.notice-popover .notice-popover__item[data-target="#subscribeTab"] .notification-badge');
    const dstBadge = document.querySelector('#bbSubscribeNavBtn .bb-subscribe-badge');
    if (!srcBadge || !dstBadge) return;

    const text = (srcBadge.textContent || '').trim();
    const num = Number(text);
    const srcHidden = isInlineHidden(srcBadge);
    if (!srcHidden && num > 0) {
      if (dstBadge.textContent !== text) dstBadge.textContent = text;
      if (dstBadge.getAttribute('value') !== text) dstBadge.setAttribute('value', text);
      if (dstBadge.style.display !== '') dstBadge.style.display = '';
    } else {
      if (dstBadge.textContent !== '') dstBadge.textContent = '';
      if (dstBadge.hasAttribute('value')) dstBadge.removeAttribute('value');
      if (dstBadge.style.display !== 'none') dstBadge.style.display = 'none';
    }
  }

  function renderRecommendBadge() {
    const dstBadge = document.querySelector('#bbRecommendNavBtn .bb-recommend-badge');
    if (!dstBadge) return;

    const num = Number(recommendUnreadCount) || 0;
    if (num > 0) {
      const text = String(num);
      if (dstBadge.textContent !== text) dstBadge.textContent = text;
      if (dstBadge.getAttribute('value') !== text) dstBadge.setAttribute('value', text);
      if (dstBadge.style.display !== '') dstBadge.style.display = '';
    } else {
      if (dstBadge.textContent !== '') dstBadge.textContent = '';
      if (dstBadge.hasAttribute('value')) dstBadge.removeAttribute('value');
      if (dstBadge.style.display !== 'none') dstBadge.style.display = 'none';
    }
  }

  function setRecommendBadgeCount(count, { invalidateCache = false } = {}) {
    const next = Math.max(0, Number(count) || 0);
    const prev = recommendUnreadCount;
    recommendUnreadCount = next;
    renderRecommendBadge();

    if (invalidateCache && next > 0 && next !== prev) {
      const popover = document.querySelector('.main-nav .notice-popover');
      const viewingRecommend =
        popover && isElementVisible(popover) && !isPopoverClosing && popover.dataset.bbMode === 'recommend';
      if (!viewingRecommend) {
        recommendFetched = false;
      }
    }
  }

  function teardownRecommendWorkerBridge() {
    try { workerBridgePort?.close(); } catch (_) {}
    try { workerBridgeIframe?.remove(); } catch (_) {}
    workerBridgePort = null;
    workerBridgeIframe = null;
    workerBridgeStarted = false;
  }

  function initRecommendWorkerBridge() {
    if (workerBridgeStarted || !document.body) return;
    const noticeLi = document.querySelector('li.main-nav__item.notification');
    if (!resolveBahaUserId() && (!noticeLi || isInlineHidden(noticeLi))) return;

    workerBridgeStarted = true;
    lastWorkerPingAt = Date.now();
    try {
      const channel = new MessageChannel();
      const iframe = document.createElement('iframe');
      iframe.style.display = 'none';
      iframe.setAttribute('aria-hidden', 'true');
      iframe.src = TOP_BAR_WORKER_IFRAME_URL;

      workerBridgePort = channel.port1;
      workerBridgeIframe = iframe;

      iframe.onload = () => {
        try {
          iframe.contentWindow?.postMessage('BahamutTopBarInit', 'https://api.gamer.com.tw', [channel.port2]);
          channel.port1.postMessage({ action: 'getNotificationNumber' });
        } catch (_) {}
      };

      channel.port1.onmessage = (event) => {
        const msg = event?.data;
        if (!msg || typeof msg !== 'object') return;
        if (msg.action === 'ping') {
          lastWorkerPingAt = Date.now();
          try {
            channel.port1.postMessage({ action: 'pong', data: msg.data });
          } catch (_) {}
        } else if (msg.action === 'showNotificationNumber' && Array.isArray(msg.data)) {
          lastWorkerPingAt = Date.now();
          setRecommendBadgeCount(Number(msg.data[2]) || 0, { invalidateCache: true });
        } else if (msg.action === 'syncTab' && msg.data?.type === 'light_2') {
          setRecommendBadgeCount(0);
        }
      };

      document.body.appendChild(iframe);
    } catch (_) {
      teardownRecommendWorkerBridge();
    }
  }

  function broadcastTopBarSyncLight2() {
    if (!document.body) return;
    try {
      const channel = new MessageChannel();
      const iframe = document.createElement('iframe');
      iframe.style.display = 'none';
      iframe.setAttribute('aria-hidden', 'true');
      iframe.src = TOP_BAR_WORKER_IFRAME_URL;
      let cleaned = false;
      const cleanup = () => {
        if (cleaned) return;
        cleaned = true;
        try { channel.port1.close(); } catch (_) {}
        try { iframe.remove(); } catch (_) {}
      };
      iframe.onload = () => {
        try {
          iframe.contentWindow?.postMessage('BahamutTopBarInit', 'https://api.gamer.com.tw', [channel.port2]);
          channel.port1.postMessage({ action: 'syncTab', data: { type: 'light_2' } });
        } catch (_) {}
        setTimeout(cleanup, 1500);
      };
      iframe.onerror = cleanup;
      document.body.appendChild(iframe);
      setTimeout(cleanup, 5000);
    } catch (_) {}
  }

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    if (workerBridgeStarted && Date.now() - lastWorkerPingAt > 25000) {
      teardownRecommendWorkerBridge();
      initRecommendWorkerBridge();
    }
  });

  function ensureRecommendTab(popover) {
    if (!popover) return null;
    let recTab = popover.querySelector('#bbRecommendTab');
    if (recTab) {
      const footerLink = recTab.querySelector('.bb-recommend-all-link');
      if (footerLink) footerLink.href = buildAllRecommendUrl();
      return recTab;
    }

    recTab = document.createElement('div');
    recTab.className = 'member-service__container';
    recTab.id = 'bbRecommendTab';
    recTab.style.display = 'none';

    const listEl = document.createElement('ul');
    listEl.className = 'member-service__wrapper bb-recommend-content';

    const footerLink = document.createElement('a');
    footerLink.className = 'member-service__link bb-recommend-all-link';
    footerLink.href = buildAllRecommendUrl();
    footerLink.target = '_blank';
    footerLink.rel = 'noopener';
    footerLink.textContent = '看所有推薦';

    recTab.appendChild(listEl);
    recTab.appendChild(footerLink);
    popover.appendChild(recTab);

    // Guard against stale async navigation.js #r() completions hiding #bbRecommendTab
    // when user rapidly switched from 通知/訂閱 -> 推薦 while a fetch was in flight.
    const tabObs = new MutationObserver(() => {
      if (
        popover.dataset.bbMode === 'recommend' &&
        isElementVisible(popover) &&
        !isPopoverClosing &&
        recTab.style.display === 'none'
      ) {
        const notifTab = popover.querySelector('#notificationTab');
        const subTab = popover.querySelector('#subscribeTab');
        if (notifTab) notifTab.style.display = 'none';
        if (subTab) subTab.style.display = 'none';
        recTab.style.display = '';
      }
    });
    tabObs.observe(recTab, { attributes: true, attributeFilter: ['style'] });

    // Delegated follow/unfollow click handler (POST home_follow_set.php)
    recTab.addEventListener('click', async (e) => {
      const followBtn = e.target.closest('button.bb-recommend-follow-btn');
      if (followBtn) {
        e.preventDefault();
        e.stopPropagation();
        if (followBtn.disabled) return;

        const at = followBtn.dataset.followAt || '3';
        const fid = followBtn.dataset.followFid || '';
        const curVal = Number(followBtn.dataset.followVal) === 0 ? 0 : 1;
        if (!fid) return;

        const nextVal = (1 + curVal) % 2;
        const matchingBtns = Array.from(recTab.querySelectorAll('button.bb-recommend-follow-btn')).filter(
          (b) => b.dataset.followAt === at && b.dataset.followFid === fid
        );
        matchingBtns.forEach((b) => { b.disabled = true; });

        try {
          const body = new URLSearchParams({
            at,
            fid,
            at_v: String(nextVal),
            time: String(Date.now())
          });
          const res = await fetch(RECOMMEND_FOLLOW_API_URL, {
            method: 'POST',
            credentials: 'include',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' },
            body: body.toString()
          });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const xmlText = await res.text();
          const xmlDoc = new DOMParser().parseFromString(xmlText, 'text/xml');
          const errMsg = xmlDoc.querySelector('errMsg')?.textContent?.trim();
          const fin = xmlDoc.querySelector('fin')?.textContent?.trim();
          if (errMsg) {
            console.warn('[Better Baha] Recommend follow API error:', errMsg);
            return;
          }
          if (fin === 'success') {
            const titleText = nextVal === 1 ? '取消訂閱他的推薦' : '訂閱他的推薦';
            matchingBtns.forEach((b) => {
              b.dataset.followVal = String(nextVal);
              b.classList.toggle('is-off', nextVal === 0);
              b.title = titleText;
              b.setAttribute('aria-label', titleText);
              b.closest('li.member-service__item')?.classList.toggle('mode-silent', nextVal === 0);
            });
          }
        } catch (err) {
          console.warn('[Better Baha] Recommend follow toggle failed:', err);
        } finally {
          matchingBtns.forEach((b) => { b.disabled = false; });
        }
        return;
      }

      const retryBtn = e.target.closest('button.bb-recommend-retry');
      if (retryBtn) {
        e.preventDefault();
        e.stopPropagation();
        recommendFetched = false;
        void loadRecommendList(popover, { force: true });
      }
    });

    return recTab;
  }

  function parseRecommendHtml(html) {
    const doc = new DOMParser().parseFromString(html || '', 'text/html');
    const items = [];
    for (const row of Array.from(doc.body.children)) {
      if (row.tagName !== 'DIV') continue;
      const mainLink = row.querySelector('a:not(.msg-ellipsis)');
      const href = resolveSafeHttpUrl(mainLink?.getAttribute('href') || '');
      if (!mainLink || !href) continue;

      const isUnread = row.classList.contains('new');
      const rawCover = mainLink.querySelector('.TOP-msgpic img')?.getAttribute('src') || '';
      const coverSrc = resolveSafeHttpUrl(rawCover) || FALLBACK_RECOMMEND_COVER;
      const titleText = mainLink.querySelector('p.title')?.textContent?.trim() || '';
      const boardText = mainLink.querySelector('.board')?.textContent?.trim() || '';
      const timeText = mainLink.querySelector('.time')?.textContent?.trim() || '';

      // Extract leading actor/action segments (e.g. "<msgname> 喜歡 <msgname> 的發表：") safely
      const msgParts = [];
      const cloned = mainLink.cloneNode(true);
      cloned.querySelectorAll('.TOP-msgpic, p.title').forEach((n) => n.remove());
      cloned.querySelectorAll('div').forEach((d) => {
        if (d.querySelector('.time, .board')) d.remove();
      });
      for (const node of Array.from(cloned.childNodes)) {
        if (node.nodeType === Node.TEXT_NODE) {
          const t = node.textContent.replace(/\s+/g, ' ');
          if (t.trim()) msgParts.push({ type: 'text', text: t });
        } else if (node.nodeType === Node.ELEMENT_NODE) {
          const t = node.textContent.replace(/\s+/g, ' ').trim();
          if (!t) continue;
          msgParts.push({
            type: node.classList.contains('msgname') ? 'name' : 'text',
            text: t
          });
        }
      }

      // Extract follow toggle params from a.msg-ellipsis
      let follow = null;
      const ellipsis = row.querySelector('a.msg-ellipsis');
      if (ellipsis) {
        const ellHref = ellipsis.getAttribute('href') || '';
        const callMatch = ellHref.match(/NOTIFY_follow\(\s*['"]?(\d+)['"]?\s*,\s*['"]([^'"]+)['"]\s*,\s*(\d+)\s*\)/);
        const imgEl = ellipsis.querySelector('img');
        const imgSrc = imgEl?.getAttribute('src') || '';
        const imgTitle = imgEl?.getAttribute('title') || '';
        if (callMatch) {
          follow = {
            at: callMatch[1],
            fid: callMatch[2],
            val: Number(callMatch[3]) === 0 ? 0 : 1,
            title: imgTitle
          };
        } else {
          const nameAttr = ellipsis.getAttribute('name') || '';
          const nameMatch = nameAttr.match(/^follow_(\d+)_(.+)$/);
          if (nameMatch) {
            follow = {
              at: nameMatch[1],
              fid: nameMatch[2],
              val: /rss-off/i.test(imgSrc) ? 0 : 1,
              title: imgTitle
            };
          }
        }
      }

      items.push({ isUnread, href, coverSrc, msgParts, titleText, boardText, timeText, follow });
    }
    return items;
  }

  function renderRecommendItems(listEl, items) {
    listEl.replaceChildren();

    if (!items.length) {
      const emptyLi = document.createElement('li');
      emptyLi.className = 'bb-recommend-state';
      emptyLi.textContent = '目前沒有推薦訊息';
      listEl.appendChild(emptyLi);
      return;
    }

    const frag = document.createDocumentFragment();
    for (const item of items) {
      const li = document.createElement('li');
      li.className = 'member-service__item';
      if (item.isUnread) li.classList.add('new-message');
      if (item.follow && item.follow.val === 0) li.classList.add('mode-silent');

      if (item.follow) {
        const toolbar = document.createElement('div');
        toolbar.className = 'member-service__toolbar';
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'tool__icon bb-recommend-follow-btn';
        if (item.follow.val === 0) btn.classList.add('is-off');
        btn.dataset.followAt = item.follow.at;
        btn.dataset.followFid = item.follow.fid;
        btn.dataset.followVal = String(item.follow.val);
        const label = item.follow.title || (item.follow.val === 1 ? '取消訂閱他的推薦' : '訂閱他的推薦');
        btn.title = label;
        btn.setAttribute('aria-label', label);
        toolbar.appendChild(btn);
        li.appendChild(toolbar);
      }

      const link = document.createElement('a');
      link.className = 'member-service__content';
      link.href = item.href;
      link.target = '_blank';
      link.rel = 'noopener';

      const cover = document.createElement('div');
      cover.className = 'member-service__cover';
      const img = document.createElement('img');
      img.className = 'member-service__img';
      img.src = item.coverSrc;
      img.loading = 'lazy';
      img.alt = '';
      img.addEventListener('error', () => {
        if (img.src !== FALLBACK_RECOMMEND_COVER) {
          img.src = FALLBACK_RECOMMEND_COVER;
        }
      });
      cover.appendChild(img);
      if (item.isUnread) {
        const dot = document.createElement('data');
        dot.className = 'notification-badge';
        cover.appendChild(dot);
      }

      const inner = document.createElement('div');
      inner.className = 'member-service__inner row';

      const msgP = document.createElement('p');
      msgP.className = 'member-service__msg';
      for (const part of item.msgParts) {
        if (part.type === 'name') {
          const span = document.createElement('span');
          span.className = 'notice-popover__title';
          span.textContent = part.text;
          msgP.appendChild(span);
        } else {
          msgP.appendChild(document.createTextNode(part.text));
        }
      }
      if (item.titleText) {
        if (item.msgParts.length > 0) {
          msgP.appendChild(document.createElement('br'));
        }
        const titleSpan = document.createElement('span');
        titleSpan.className = 'bb-recommend-item-title';
        titleSpan.textContent = item.titleText;
        msgP.appendChild(titleSpan);
      }

      const timeEl = document.createElement('time');
      timeEl.className = 'member-service__time';
      timeEl.textContent =
        item.boardText && item.timeText
          ? `${item.boardText} · ${item.timeText}`
          : item.boardText || item.timeText;

      inner.appendChild(msgP);
      inner.appendChild(timeEl);

      link.appendChild(cover);
      link.appendChild(inner);
      li.appendChild(link);
      frag.appendChild(li);
    }

    listEl.appendChild(frag);
  }

  async function loadRecommendList(popover, { force = false } = {}) {
    const recTab = ensureRecommendTab(popover);
    if (!recTab) return;
    const listEl = recTab.querySelector('.bb-recommend-content');
    if (!listEl) return;

    if (recommendFetched && !force) return;
    if (recommendLoading && !force) return;

    const reqSeq = ++recommendRequestSeq;
    recommendLoading = true;

    listEl.innerHTML = `
      <li class="bb-recommend-state" aria-busy="true">
        <span class="bb-recommend-spinner" aria-hidden="true"></span>
        <span>載入推薦中…</span>
      </li>
    `;

    try {
      const res = await fetch(RECOMMEND_API_URL, { credentials: 'include' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const html = await res.text();
      if (reqSeq !== recommendRequestSeq) return;

      const items = parseRecommendHtml(html);
      cancelPopoverOpenAnim(popover);
      renderRecommendItems(listEl, items);
      recommendFetched = true;

      setRecommendBadgeCount(0);
      broadcastTopBarSyncLight2();
    } catch (_) {
      if (reqSeq !== recommendRequestSeq) return;
      cancelPopoverOpenAnim(popover);
      listEl.replaceChildren();
      const errLi = document.createElement('li');
      errLi.className = 'bb-recommend-state';
      const errText = document.createElement('span');
      errText.textContent = '推薦訊息載入失敗';
      const retryBtn = document.createElement('button');
      retryBtn.type = 'button';
      retryBtn.className = 'bb-recommend-retry';
      retryBtn.textContent = '重新載入';
      errLi.appendChild(errText);
      errLi.appendChild(retryBtn);
      listEl.appendChild(errLi);
    } finally {
      if (reqSeq === recommendRequestSeq) {
        recommendLoading = false;
      }
    }
  }

  function bindPopoverObservers() {
    const popover = document.querySelector('.main-nav .notice-popover');
    if (popover && !popoverObserverBound) {
      popoverObserverBound = true;
      const obs = new MutationObserver(() => {
        if (!isElementVisible(popover)) {
          if (
            recommendReopenUntil > Date.now() &&
            popover.dataset.bbMode === 'recommend' &&
            !isPopoverClosing
          ) {
            recommendReopenUntil = 0;
            openPopoverSmoothly(popover);
            syncTopbarActiveIcons();
            return;
          }
          isPopoverClosing = false;
        }
        syncTopbarActiveIcons();
      });
      obs.observe(popover, { attributes: true, attributeFilter: ['style', 'class'] });
    }

    const noticeIcon = document.querySelector('.main-nav .tool__icon.icon-notice');
    if (noticeIcon && !noticeIconObserverBound) {
      noticeIconObserverBound = true;
      const obs = new MutationObserver(() => {
        syncTopbarActiveIcons();
      });
      obs.observe(noticeIcon, { attributes: true, attributeFilter: ['class'] });
    }

    const srcBadge = document.querySelector('.notice-popover .notice-popover__item[data-target="#subscribeTab"] .notification-badge');
    if (srcBadge && !subBadgeObserverBound) {
      subBadgeObserverBound = true;
      syncSubscribeBadge();
      const obs = new MutationObserver(syncSubscribeBadge);
      obs.observe(srcBadge, { attributes: true, childList: true, characterData: true, subtree: true });
    }

    if (!outsideClickGuardBound) {
      outsideClickGuardBound = true;
      document.addEventListener(
        'click',
        (e) => {
          if (isInternalNoticeClick) return;
          const pop = document.querySelector('.main-nav .notice-popover');
          if (!pop || !isElementVisible(pop) || isPopoverClosing) return;
          const target = e.target;
          if (
            target.closest('.notice-popover') ||
            target.closest('li.main-nav__item.notification') ||
            target.closest('li.bb-subscribe-nav-item') ||
            target.closest('li.bb-recommend-nav-item')
          ) {
            return;
          }
          // Clicking outside or on 聊天 / 勇者選單 / 看板 triggers slideUp — prevent active icon flash mid-animation
          isPopoverClosing = true;
          cancelPopoverOpenAnim(pop);
          document.querySelector('.main-nav .tool__icon.icon-notice')?.classList.remove('is-active');
          document.querySelector('#bbSubscribeNavBtn .bb-subscribe-nav-icon')?.classList.remove('is-active');
          document.querySelector('#bbRecommendNavBtn .bb-recommend-nav-icon')?.classList.remove('is-active');
        },
        true
      );
    }
  }

  function closeOtherNativePopovers() {
    closeBoardsDialogIfOpen();

    const chatPopover = document.querySelector('.main-nav .chat-popover');
    if (isElementVisible(chatPopover)) {
      document.querySelector('.main-nav .bahamut-now')?.click();
    }

    const memberPopover = document.querySelector('.main-nav .member-popover');
    if (isElementVisible(memberPopover)) {
      document.querySelector('.main-nav .main-nav__dropdown')?.click();
    }
  }

  function closeNoticePopover(popover) {
    if (!popover) return;
    isPopoverClosing = true;
    recommendReopenUntil = 0;
    cancelPopoverOpenAnim(popover);
    // Keep popover.dataset.bbMode and heading untouched during slideUp to prevent mid-transition flash
    document.querySelector('.main-nav .tool__icon.icon-notice')?.classList.remove('is-active');
    document.querySelector('#bbSubscribeNavBtn .bb-subscribe-nav-icon')?.classList.remove('is-active');
    document.querySelector('#bbRecommendNavBtn .bb-recommend-nav-icon')?.classList.remove('is-active');

    const noticeLi = document.querySelector('li.main-nav__item.notification');
    if (noticeLi) {
      isInternalNoticeClick = true;
      noticeLi.click();
      isInternalNoticeClick = false;
    }

    // Fallback in case Bahamut's logged-in click handler isn't bound (e.g. logged-out edge case)
    setTimeout(() => {
      if (isPopoverClosing && popover.isConnected && isElementVisible(popover)) {
        // Check if jQuery slideUp is already animating height (inline overflow: hidden)
        const isAnimating = popover.style.overflow === 'hidden' && popover.style.height !== '';
        if (!isAnimating) {
          popover.style.display = 'none';
          isPopoverClosing = false;
          syncTopbarActiveIcons();
        }
      }
    }, 30);
  }

  function bindNoticeCaptureHandler(noticeLi) {
    if (!noticeLi || noticeLi.dataset.bbNoticeSplitBound === '1') return;
    noticeLi.dataset.bbNoticeSplitBound = '1';

    noticeLi.addEventListener(
      'click',
      (e) => {
        if (isInternalNoticeClick) return;
        hideAllTooltips();
        bindPopoverObservers();

        const popover = document.querySelector('.main-nav .notice-popover');
        if (!popover) return;

        closeBoardsDialogIfOpen();

        const openNow = isElementVisible(popover) && !isPopoverClosing;
        const mode = popover.dataset.bbMode || 'notice';

        if (openNow && (mode === 'subscribe' || mode === 'recommend')) {
          // Switch directly from 訂閱 / 推薦 -> 通知 without closing popover
          e.preventDefault();
          e.stopPropagation();
          e.stopImmediatePropagation();

          isPopoverClosing = false;
          cancelPopoverOpenAnim(popover);
          ensureNoticePopoverHeading(popover, 'notice');
          document.querySelector('#bbSubscribeNavBtn .bb-subscribe-nav-icon')?.classList.remove('is-active');
          document.querySelector('#bbRecommendNavBtn .bb-recommend-nav-icon')?.classList.remove('is-active');
          document.querySelector('.main-nav .tool__icon.icon-notice')?.classList.add('is-active');

          const recTab = popover.querySelector('#bbRecommendTab');
          if (recTab) recTab.style.display = 'none';
          const noticeTab = popover.querySelector('#notificationTab');
          if (noticeTab) noticeTab.style.display = 'none';
          popover.querySelector('.notice-popover__item[data-target="#notificationTab"]')?.click();
          requestAnimationFrame(syncTopbarActiveIcons);
          return;
        }

        if (openNow && mode === 'notice') {
          // Toggle off: keep data-bb-mode intact during slideUp so there is no mid-animation flash
          isPopoverClosing = true;
          cancelPopoverOpenAnim(popover);
          document.querySelector('#bbSubscribeNavBtn .bb-subscribe-nav-icon')?.classList.remove('is-active');
          document.querySelector('#bbRecommendNavBtn .bb-recommend-nav-icon')?.classList.remove('is-active');
          return;
        }

        // Opening from closed (or mid-close) into 通知 mode
        isPopoverClosing = false;
        cancelPopoverOpenAnim(popover);
        ensureNoticePopoverHeading(popover, 'notice');
        const recTab = popover.querySelector('#bbRecommendTab');
        if (recTab) recTab.style.display = 'none';
        document.querySelector('#bbSubscribeNavBtn .bb-subscribe-nav-icon')?.classList.remove('is-active');
        document.querySelector('#bbRecommendNavBtn .bb-recommend-nav-icon')?.classList.remove('is-active');
        requestAnimationFrame(syncTopbarActiveIcons);
      },
      true
    );
  }

  // =========================================================
  // Topbar Button Injection (runs immediately at document_start)
  // =========================================================
  function syncSubscribeVisibility(noticeLi, targetLi) {
    if (!noticeLi || !targetLi) return;
    const targetDisplay = isInlineHidden(noticeLi) ? 'none' : '';
    if (targetLi.style.display !== targetDisplay) {
      targetLi.style.display = targetDisplay;
    }
  }

  function injectSubscribeButton() {
    const noticeLi = document.querySelector('li.main-nav__item.notification');
    if (!noticeLi) return false;

    bindNoticeCaptureHandler(noticeLi);
    bindPopoverObservers();

    let subLi = document.querySelector('li.main-nav__item.bb-subscribe-nav-item');
    if (!subLi) {
      subLi = document.createElement('li');
      subLi.className = 'main-nav__item bb-subscribe-nav-item';
      subLi.innerHTML = `
        <button type="button" id="bbSubscribeNavBtn" class="main-nav__btn bb-subscribe-nav-btn" aria-label="訂閱">
          <div class="tool__icon bb-subscribe-nav-icon" aria-hidden="true"></div>
          <div class="text-tooltip">訂閱</div>
          <data style="display:none;" class="notification-badge nav-notification-badge bb-subscribe-badge"></data>
        </button>
      `;
      syncSubscribeVisibility(noticeLi, subLi);
      noticeLi.insertAdjacentElement('afterend', subLi);

      const visObs = new MutationObserver(() => {
        syncSubscribeVisibility(noticeLi, subLi);
        const recLiNow = document.querySelector('li.main-nav__item.bb-recommend-nav-item');
        syncSubscribeVisibility(noticeLi, recLiNow);
        if (!isInlineHidden(noticeLi) && document.body) {
          initRecommendWorkerBridge();
        }
      });
      visObs.observe(noticeLi, { attributes: true, attributeFilter: ['style', 'class'] });

      const subBtn = subLi.querySelector('#bbSubscribeNavBtn');
      bindNativeTooltip(subBtn);

      subBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        hideAllTooltips();
        bindPopoverObservers();

        const popover = document.querySelector('.main-nav .notice-popover');
        if (!popover) return;

        const openNow = isElementVisible(popover) && !isPopoverClosing;
        if (openNow && popover.dataset.bbMode === 'subscribe') {
          closeNoticePopover(popover);
          return;
        }

        // Open or switch to 訂閱 mode
        isPopoverClosing = false;
        cancelPopoverOpenAnim(popover);
        closeOtherNativePopovers();
        ensureNoticePopoverHeading(popover, 'subscribe');
        document.querySelector('.main-nav .tool__icon.icon-notice')?.classList.remove('is-active');
        document.querySelector('#bbRecommendNavBtn .bb-recommend-nav-icon')?.classList.remove('is-active');
        subLi.querySelector('.bb-subscribe-nav-icon')?.classList.add('is-active');

        const recTab = popover.querySelector('#bbRecommendTab');
        if (recTab) recTab.style.display = 'none';
        const subTab = popover.querySelector('#subscribeTab');
        if (subTab) subTab.style.display = 'none';
        popover.querySelector('.notice-popover__item[data-target="#subscribeTab"]')?.click();
        requestAnimationFrame(syncTopbarActiveIcons);
      });
    } else {
      syncSubscribeVisibility(noticeLi, subLi);
    }

    syncSubscribeBadge();
    return true;
  }

  function injectRecommendButton() {
    const noticeLi = document.querySelector('li.main-nav__item.notification');
    const subLi = document.querySelector('li.main-nav__item.bb-subscribe-nav-item');
    if (!noticeLi || !subLi) return false;

    let recLi = document.querySelector('li.main-nav__item.bb-recommend-nav-item');
    if (!recLi) {
      recLi = document.createElement('li');
      recLi.className = 'main-nav__item bb-recommend-nav-item';
      recLi.innerHTML = `
        <button type="button" id="bbRecommendNavBtn" class="main-nav__btn bb-recommend-nav-btn" aria-label="推薦">
          <div class="tool__icon bb-recommend-nav-icon" aria-hidden="true"></div>
          <div class="text-tooltip">推薦</div>
          <data style="display:none;" class="notification-badge nav-notification-badge bb-recommend-badge"></data>
        </button>
      `;
      syncSubscribeVisibility(noticeLi, recLi);
      subLi.insertAdjacentElement('afterend', recLi);

      const recBtn = recLi.querySelector('#bbRecommendNavBtn');
      bindNativeTooltip(recBtn);

      recBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        hideAllTooltips();
        bindPopoverObservers();

        const popover = document.querySelector('.main-nav .notice-popover');
        if (!popover) return;

        const openNow = isElementVisible(popover) && !isPopoverClosing;
        if (openNow && popover.dataset.bbMode === 'recommend') {
          closeNoticePopover(popover);
          return;
        }

        const wasClosing = isPopoverClosing;
        // Open or switch to 推薦 mode without closing popover
        isPopoverClosing = false;
        recommendReopenUntil = wasClosing ? Date.now() + 350 : 0;
        closeOtherNativePopovers();
        ensureNoticePopoverHeading(popover, 'recommend');

        const notifTab = popover.querySelector('#notificationTab');
        const subTab = popover.querySelector('#subscribeTab');
        const recTab = ensureRecommendTab(popover);
        if (notifTab) notifTab.style.display = 'none';
        if (subTab) subTab.style.display = 'none';
        if (recTab) recTab.style.display = '';

        document.querySelector('.main-nav .tool__icon.icon-notice')?.classList.remove('is-active');
        document.querySelector('#bbSubscribeNavBtn .bb-subscribe-nav-icon')?.classList.remove('is-active');
        recLi.querySelector('.bb-recommend-nav-icon')?.classList.add('is-active');

        const shouldRefresh = recommendUnreadCount > 0 || !recommendFetched;
        if (recommendUnreadCount > 0) {
          setRecommendBadgeCount(0);
          broadcastTopBarSyncLight2();
        }

        if (!openNow) {
          openPopoverSmoothly(popover);
        } else {
          cancelPopoverOpenAnim(popover);
          popover.style.display = 'block';
        }

        if (shouldRefresh) {
          void loadRecommendList(popover, { force: true });
        }
        requestAnimationFrame(syncTopbarActiveIcons);
      });
    } else {
      syncSubscribeVisibility(noticeLi, recLi);
    }

    renderRecommendBadge();
    return true;
  }

  function injectBoardsButton() {
    const chatItem = document.querySelector('li.main-nav__item.bahamut-now');
    if (!chatItem) return false;

    if (!document.getElementById('bbBoardsNavBtn')) {
      const navLi = document.createElement('li');
      navLi.className = 'main-nav__item bb-boards-nav-item';
      navLi.innerHTML = `
        <button type="button" id="bbBoardsNavBtn" class="main-nav__btn bb-boards-nav-btn" aria-label="我的看板">
          <div class="tool__icon bb-boards-nav-icon" aria-hidden="true"></div>
          <span class="text-tooltip">看板</span>
        </button>
      `;
      chatItem.insertAdjacentElement('afterend', navLi);

      const navBtn = navLi.querySelector('#bbBoardsNavBtn');
      bindNativeTooltip(navBtn);

      navBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        hideAllTooltips();

        const dlg = ensureBoardsDialog();
        if (!dlg) return;

        if (dlg.isOpen()) {
          dlg.close();
        } else {
          const popover = document.querySelector('.main-nav .notice-popover');
          if (isElementVisible(popover)) {
            closeNoticePopover(popover);
          }
          const chatPopover = document.querySelector('.main-nav .chat-popover');
          if (isElementVisible(chatPopover)) {
            document.querySelector('.main-nav .bahamut-now')?.click();
          }
          const memberPopover = document.querySelector('.main-nav .member-popover');
          if (isElementVisible(memberPopover)) {
            document.querySelector('.main-nav .main-nav__dropdown')?.click();
          }
          dlg.open();
        }
      });
    }

    return true;
  }

  // =========================================================
  // Detected Blacklist Dialog (Page-Level Spacious Modal)
  // Triggered from Popup "偵測到 N 人" underlined link
  // =========================================================
  let blkListDialogController = null;

  function ensureBlacklistListDialog() {
    if (blkListDialogController) return blkListDialogController;
    if (!document.body) return null;

    const BLK_CORE = globalThis.BahaBlacklistCore;
    if (!BLK_CORE) return null;

    const backdrop = document.createElement('div');
    backdrop.className = 'bb-blk-list-backdrop';
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.setAttribute('aria-label', '已偵測到的黑名單');
    backdrop.innerHTML = `
      <div class="bb-blk-list-card">
        <div class="bb-blk-list-header">
          <div class="bb-blk-list-title">
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <circle cx="8" cy="8" r="6"></circle>
              <line x1="3.75" y1="3.75" x2="12.25" y2="12.25"></line>
            </svg>
            <span>已偵測到的黑名單</span>
            <span class="bb-blk-list-count">0</span>
          </div>
          <div class="bb-blk-list-search-wrap">
            <input type="search" class="bb-blk-list-search" placeholder="搜尋帳號、暱稱、看板或文章標題…" autocomplete="off" />
          </div>
          <button type="button" class="bb-blk-list-close" title="關閉 (Esc)" aria-label="關閉">✕</button>
        </div>
        <div class="bb-blk-list-body"></div>
        <div class="bb-blk-list-footer">
          <span class="bb-blk-list-hint">點擊帳號可開啟小屋，點擊來源可開啟討論串</span>
          <button type="button" class="bb-blk-list-done">關閉</button>
        </div>
      </div>
    `;
    document.body.appendChild(backdrop);

    const countEl = backdrop.querySelector('.bb-blk-list-count');
    const searchWrap = backdrop.querySelector('.bb-blk-list-search-wrap');
    const searchInput = backdrop.querySelector('.bb-blk-list-search');
    const bodyEl = backdrop.querySelector('.bb-blk-list-body');
    const closeBtn = backdrop.querySelector('.bb-blk-list-close');
    const doneBtn = backdrop.querySelector('.bb-blk-list-done');

    let latestCache = {};

    function renderList() {
      const fullList = BLK_CORE.getBlockedList(latestCache);
      const query = (searchInput.value || '').trim().toLowerCase();
      const filtered = query
        ? fullList.filter((item) => {
            const hay = [
              item.uid,
              item.nick,
              item.where?.title || '',
              item.where?.board || ''
            ]
              .join(' ')
              .toLowerCase();
            return hay.includes(query);
          })
        : fullList;

      countEl.textContent = String(fullList.length);
      searchWrap.hidden = fullList.length === 0;
      bodyEl.textContent = '';

      if (fullList.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'bb-blk-list-empty';
        empty.textContent = '目前尚未偵測到任何將你加入黑名單的使用者。';
        bodyEl.appendChild(empty);
        return;
      }

      if (filtered.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'bb-blk-list-empty';
        empty.textContent = `找不到符合「${searchInput.value.trim()}」的黑名單紀錄。`;
        bodyEl.appendChild(empty);
        return;
      }

      const frag = document.createDocumentFragment();
      for (const item of filtered) {
        const card = document.createElement('article');
        card.className = 'bb-blk-list-item';

        const top = document.createElement('div');
        top.className = 'bb-blk-list-item-top';

        const who = document.createElement('div');
        who.className = 'bb-blk-list-who';

        if (item.nick) {
          const nickEl = document.createElement('span');
          nickEl.className = 'bb-blk-list-nick';
          nickEl.textContent = item.nick;
          nickEl.title = item.nick;
          who.appendChild(nickEl);
        }

        const uidLink = document.createElement('a');
        uidLink.className = 'bb-blk-list-uid';
        uidLink.href = `https://home.gamer.com.tw/${encodeURIComponent(item.uid)}`;
        uidLink.target = '_blank';
        uidLink.rel = 'noopener noreferrer';
        uidLink.textContent = item.uid;
        uidLink.title = `開啟 ${item.uid} 的巴哈小屋`;
        who.appendChild(uidLink);

        const times = document.createElement('div');
        times.className = 'bb-blk-list-times';
        const firstStr = BLK_CORE.formatTime(item.detectedAt);
        const lastStr = BLK_CORE.formatTime(item.lastCheckedAt);
        times.textContent =
          firstStr === lastStr
            ? `偵測時間：${firstStr}`
            : `首次偵測：${firstStr}　·　最後確認：${lastStr}`;

        top.appendChild(who);
        top.appendChild(times);
        card.appendChild(top);

        const whereWrap = document.createElement('div');
        whereWrap.className = 'bb-blk-list-where';

        if (item.where && (item.where.title || item.where.url)) {
          if (item.where.board) {
            const boardEl = document.createElement('span');
            boardEl.className = 'bb-blk-list-board';
            boardEl.textContent = item.where.board;
            whereWrap.appendChild(boardEl);
          }

          const linkText = item.where.title || item.where.url;
          if (item.where.url) {
            const linkEl = document.createElement('a');
            linkEl.className = 'bb-blk-list-link';
            linkEl.href = item.where.url;
            linkEl.target = '_blank';
            linkEl.rel = 'noopener noreferrer';
            linkEl.textContent = `${linkText} ↗`;
            linkEl.title = linkText;
            whereWrap.appendChild(linkEl);
          } else if (linkText) {
            const titleEl = document.createElement('span');
            titleEl.className = 'bb-blk-list-link';
            titleEl.textContent = linkText;
            whereWrap.appendChild(titleEl);
          }
        } else {
          const legacyEl = document.createElement('span');
          legacyEl.className = 'bb-blk-list-legacy';
          legacyEl.textContent = '舊版快取紀錄（尚未記錄偵測文章，下次於文章遇見將自動補齊）';
          whereWrap.appendChild(legacyEl);
        }

        card.appendChild(whereWrap);
        frag.appendChild(card);
      }

      bodyEl.appendChild(frag);
    }

    function isOpen() {
      return backdrop.classList.contains('bb-open');
    }

    function close() {
      backdrop.classList.remove('bb-open');
    }

    function open() {
      closeBoardsDialogIfOpen();
      searchInput.value = '';
      refreshOwner();
      backdrop.classList.add('bb-open');
      renderList();
      bodyEl.scrollTop = 0;
      if (!searchWrap.hidden) requestAnimationFrame(() => searchInput.focus());
    }

    searchInput.addEventListener('input', renderList);

    let mousedownOnBackdrop = false;
    backdrop.addEventListener('mousedown', (e) => {
      e.stopPropagation();
      mousedownOnBackdrop = e.target === backdrop;
    });
    backdrop.addEventListener('click', (e) => {
      e.stopPropagation();
      if (mousedownOnBackdrop && e.target === backdrop) close();
      mousedownOnBackdrop = false;
    });
    backdrop.addEventListener(
      'wheel',
      (e) => {
        if (!bodyEl.contains(e.target)) {
          e.preventDefault();
        }
      },
      { passive: false }
    );

    closeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      close();
    });
    doneBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      close();
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && isOpen()) {
        close();
      }
    });

    const refreshOwner = BLK_CORE.watchPageCache((uid, next) => {
      latestCache = next || {};
      if (!next) {
        close();
        searchInput.value = '';
        bodyEl.replaceChildren();
        countEl.textContent = '0';
      } else if (isOpen()) {
        renderList();
      }
    });

    blkListDialogController = { open, close, isOpen };
    return blkListDialogController;
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg?.type === 'bb:open-blk-list-dialog') {
      const ctrl = ensureBlacklistListDialog();
      if (ctrl) {
        ctrl.open();
        sendResponse({ ok: true });
      } else {
        sendResponse({ ok: false });
      }
      return true;
    }
  });

  function tryInjectAll() {
    const hasSub = injectSubscribeButton();
    const hasRec = injectRecommendButton();
    const hasBoards = injectBoardsButton();
    if (document.body) {
      ensureBoardsDialog();
      bindPopoverObservers();
      initRecommendWorkerBridge();
    }
    return hasSub && hasRec && hasBoards;
  }

  // Immediate attempt + MutationObserver at document_start so buttons appear before first paint
  tryInjectAll();

  const rootObserver = new MutationObserver(() => {
    tryInjectAll();
    if (
      document.getElementById('bbSubscribeNavBtn') &&
      document.getElementById('bbRecommendNavBtn') &&
      document.getElementById('bbBoardsNavBtn') &&
      document.querySelector('.main-nav .notice-popover')
    ) {
      bindPopoverObservers();
      if (document.readyState !== 'loading') {
        rootObserver.disconnect();
      }
    }
  });

  if (document.documentElement) {
    rootObserver.observe(document.documentElement, { childList: true, subtree: true });
  }

  if (document.readyState === 'loading') {
    document.addEventListener(
      'DOMContentLoaded',
      () => {
        tryInjectAll();
        rootObserver.disconnect();
      },
      { once: true }
    );
  } else {
    rootObserver.disconnect();
  }
})();
