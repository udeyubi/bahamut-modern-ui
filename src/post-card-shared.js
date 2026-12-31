(() => {
  'use strict';

  if (globalThis.BetterBahaShared) return;

  const SPECIAL_POST_CLASSES = [
    'c-post--feature',
    'c-post--manager',
    'c-post--expert',
    'c-post--donate'
  ];

  const CO_TEMPLATE_IDS = [
    'optionMenu',
    'postInfo',
    'replyMenu',
    'editorChoiceTemplate',
    'manageMenu'
  ];

  const FALLBACK_CO_ASSETS = {
    forumC: 'https://i2.bahamut.com.tw/js/forum_c.js',
    sticker: 'https://i2.bahamut.com.tw/js/plugins/sticker.js',
    bahaGifCss: 'https://i2.bahamut.com.tw/css/plugins/baha_gif.css'
  };

  function resolveMyUserId() {
    const cookieMatch = document.cookie.match(/(?:^|;\s*)BAHAID=([^;]+)/);
    if (cookieMatch?.[1]) {
      try {
        return decodeURIComponent(cookieMatch[1]).trim();
      } catch (_) {
        return cookieMatch[1].trim();
      }
    }
    const homeLink =
      document.querySelector('.c-reply__editor .reply-avatar')?.getAttribute('href') ||
      document.querySelector('.TOP-my a[href*="home.gamer.com.tw/"], .member-popover a[href*="home.gamer.com.tw/"]')?.getAttribute('href') ||
      '';
    const idMatch = homeLink.match(/home\.gamer\.com\.tw\/([^/?#]+)/i);
    return idMatch ? idMatch[1].trim() : '';
  }

  function buildSmallAvatarUrl(userid, fallbackSrc) {
    const id = (userid || '').trim().toLowerCase();
    if (id.length >= 2) {
      return `https://avatar2.bahamut.com.tw/avataruserpic/${id[0]}/${id[1]}/${id}/${id}_s.png`;
    }
    return fallbackSrc || 'https://i2.bahamut.com.tw/noface160.png';
  }

  function resolveFloorHref(postEl, floorEl, fallbackFloorHref) {
    const rawHref = floorEl?.getAttribute('href')?.trim() || '';
    if (rawHref && rawHref !== '#' && !/^javascript:/i.test(rawHref)) {
      return rawHref;
    }
    if (fallbackFloorHref) {
      return fallbackFloorHref;
    }
    const snMatch = (postEl?.id || '').match(/^post_(\d+)$/);
    const bsn =
      postEl?.querySelector('textarea[data-bsn]')?.getAttribute('data-bsn') ||
      new URLSearchParams(location.search).get('bsn') ||
      '';
    if (snMatch && bsn) {
      return `Co.php?bsn=${encodeURIComponent(bsn)}&sn=${encodeURIComponent(snMatch[1])}`;
    }
    return location.href;
  }

  let cachedThreadThumbUrl = null;
  function getThreadThumbnailUrl() {
    if (cachedThreadThumbUrl !== null) return cachedThreadThumbUrl;
    const raw = (
      document.querySelector('meta[name="thumbnail"]')?.getAttribute('content') ||
      document.querySelector('meta[property="og:image"]')?.getAttribute('content') ||
      ''
    ).trim();
    if (!raw || !/^https?:\/\//i.test(raw)) {
      cachedThreadThumbUrl = '';
      return '';
    }
    if (/i2\.bahamut\.com\.tw\/bahaLOGO/i.test(raw) || /\/FORUM\/thread_thumbnail\//i.test(raw)) {
      cachedThreadThumbUrl = '';
      return '';
    }
    cachedThreadThumbUrl = raw;
    return raw;
  }

  function buildTwitterHeader(postEl, options = {}) {
    const usernameEl = postEl.querySelector('.c-post__header__author .username');
    const usertitleEl = postEl.querySelector('.c-post__header__author .usertitle');
    const useridEl = postEl.querySelector('.c-post__header__author .userid');
    const floorEl = postEl.querySelector('.c-post__header__author .floor');
    const postCountEl = postEl.querySelector('.c-post__header__author .postcount');
    const headerInfoEl = postEl.querySelector('.c-post__header__info');
    const timeEls = headerInfoEl ? Array.from(headerInfoEl.querySelectorAll('.edittime')) : [];
    const mobileEl = headerInfoEl?.querySelector('a.mobile') || null;
    const sideAvatarImg = postEl.querySelector('.c-user__avatar img');
    const userLevelEl = postEl.querySelector('.c-user__side .userlevel');
    const honorEl = postEl.querySelector('.c-user__honor');

    const username = usernameEl?.textContent?.trim() || '勇者';
    const userid = useridEl?.textContent?.trim() || '';
    const profileHref = usernameEl?.getAttribute('href') || (userid ? `https://home.gamer.com.tw/${userid}` : 'javascript:;');
    const floorText = floorEl?.textContent?.trim() || '';
    const floorHref = resolveFloorHref(postEl, floorEl, options.fallbackFloorHref);
    const fallbackAvatar = sideAvatarImg?.getAttribute('data-src') || sideAvatarImg?.getAttribute('src') || '';
    const avatarUrl = buildSmallAvatarUrl(userid, fallbackAvatar);

    // Ensure native #avatar_fpath<sn> inside hidden .c-section__side always has `src`
    // populated; Bahamut's FORUM_homeBookmark() reads jQuery("#avatar_fpath"+sn).attr("src").replace(...)
    // which throws TypeError when lazysizes skips display:none images.
    if (sideAvatarImg && !sideAvatarImg.getAttribute('src')) {
      const resolvedSideSrc = fallbackAvatar || avatarUrl;
      if (resolvedSideSrc) {
        sideAvatarImg.loading = 'lazy';
        sideAvatarImg.setAttribute('src', resolvedSideSrc);
      }
    }

    const xHeader = document.createElement('div');
    xHeader.className = 'bb-x-header';

    const avatarWrap = document.createElement('div');
    avatarWrap.className = 'bb-x-avatar-wrap';

    const avatarLink = document.createElement('a');
    avatarLink.className = 'bb-x-avatar-link';
    avatarLink.href = profileHref;
    avatarLink.target = '_blank';
    avatarLink.rel = 'noopener';
    if (userid) {
      avatarLink.classList.add('gamercard');
      avatarLink.setAttribute('data-gamercard-userid', userid);
    }

    const avatarImg = document.createElement('img');
    avatarImg.className = 'bb-x-avatar';
    avatarImg.src = avatarUrl;
    avatarImg.alt = username;
    avatarImg.addEventListener('error', () => {
      if (fallbackAvatar && avatarImg.src !== fallbackAvatar) {
        avatarImg.src = fallbackAvatar;
      }
    });
    avatarLink.appendChild(avatarImg);
    avatarWrap.appendChild(avatarLink);

    if (userLevelEl) {
      userLevelEl.classList.add('bb-x-level');
      avatarWrap.appendChild(userLevelEl);
    }

    const metaDiv = document.createElement('div');
    metaDiv.className = 'bb-x-author-meta';

    const lineDiv = document.createElement('div');
    lineDiv.className = 'bb-x-author-line';

    const nameLink = document.createElement('a');
    nameLink.className = 'bb-x-name';
    nameLink.href = profileHref;
    nameLink.target = '_blank';
    nameLink.rel = 'noopener';
    nameLink.textContent = username;
    lineDiv.appendChild(nameLink);

    const usertitleText = usertitleEl?.textContent?.trim() || '';
    if (usertitleEl && usertitleText) {
      usertitleEl.classList.add('bb-x-usertitle');
      lineDiv.appendChild(usertitleEl);
    }

    if (userid) {
      const handleLink = document.createElement('a');
      handleLink.className = 'bb-x-handle';
      handleLink.href = profileHref;
      handleLink.target = '_blank';
      handleLink.rel = 'noopener';
      handleLink.textContent = userid;
      lineDiv.appendChild(handleLink);
    }

    for (const tEl of timeEls) {
      const dot = document.createElement('span');
      dot.className = 'bb-x-dot';
      dot.textContent = '·';
      tEl.classList.add('bb-x-time');
      lineDiv.appendChild(dot);
      lineDiv.appendChild(tEl);
    }

    if (mobileEl) {
      mobileEl.classList.add('bb-x-mobile');
      lineDiv.appendChild(mobileEl);
    }

    metaDiv.appendChild(lineDiv);

    if (honorEl) {
      const rawHonors = (honorEl.getAttribute('data-honors') || '').trim();
      if (rawHonors || honorEl.childElementCount > 0) {
        honorEl.classList.add('bb-x-honors');
        metaDiv.appendChild(honorEl);
      }
    }

    if (floorText) {
      const floorElOut = document.createElement('a');
      floorElOut.className = 'bb-x-floor';
      floorElOut.textContent = floorText;
      floorElOut.href = floorHref;
      floorElOut.title = '只看此樓';
      if (options.openInNewTab) {
        floorElOut.target = '_blank';
        floorElOut.rel = 'noopener';
      }
      xHeader.appendChild(floorElOut);
    }

    xHeader.appendChild(avatarWrap);
    xHeader.appendChild(metaDiv);

    const rightGroup = document.createElement('div');
    rightGroup.className = 'bb-x-header-right';

    if (postCountEl) {
      postCountEl.classList.add('bb-x-postcount');
      rightGroup.appendChild(postCountEl);
    }

    if (rightGroup.childElementCount > 0) {
      xHeader.appendChild(rightGroup);
    }

    return xHeader;
  }

  function buildCommentsHeaderForFooter(postFooter) {
    if (!postFooter) return null;
    const visibleCount = postFooter.querySelectorAll('.c-reply__item').length;
    const moreText = postFooter.querySelector('.c-reply__head .more-reply')?.textContent || '';
    const hiddenMatch = moreText.match(/(\d+)/);
    const hiddenCount = hiddenMatch ? parseInt(hiddenMatch[1], 10) : 0;
    const totalCount = visibleCount + hiddenCount;

    const commentsHeader = document.createElement('div');
    commentsHeader.className = 'bb-x-comments-header';
    const commentsTitle = document.createElement('span');
    commentsTitle.className = 'bb-x-comments-title';
    commentsTitle.textContent = `留言 (${totalCount})`;
    commentsHeader.appendChild(commentsTitle);

    const sortReplyEl = postFooter.querySelector('.c-reply__head .sort-reply');
    if (sortReplyEl) {
      commentsHeader.appendChild(sortReplyEl);
    }

    const replyHead = postFooter.querySelector('.c-reply__head');
    if (replyHead && !replyHead.querySelector('.more-reply, .hide-reply, .old-reply')) {
      replyHead.style.display = 'none';
    }

    return { commentsHeader, totalCount, hasSort: Boolean(sortReplyEl) };
  }

  // Unified post component shared by both main-page cards ('card') and quick-preview/wall dialogs ('split')
  function renderTwitterPost(postEl, options = {}) {
    const layout = options.layout || 'card';
    if (!postEl || postEl.dataset.bbPostLayout === layout) return;

    const mainPost = postEl.querySelector('.c-section__main.c-post');
    const postBody = mainPost?.querySelector('.c-post__body');
    const postFooter = mainPost?.querySelector('.c-post__footer.c-reply');
    if (!mainPost || !postBody) return;

    postEl.dataset.bbPostLayout = layout;
    const isSpecialPost = SPECIAL_POST_CLASSES.some((cls) => mainPost.classList.contains(cls));
    const xHeader = buildTwitterHeader(postEl, options);

    if (layout === 'split') {
      const leftPane = document.createElement('div');
      leftPane.className = 'bb-x-left';
      if (isSpecialPost) {
        const specialBanner = document.createElement('div');
        specialBanner.className = 'bb-x-special-banner';
        specialBanner.appendChild(xHeader);
        leftPane.appendChild(specialBanner);
      } else {
        leftPane.appendChild(xHeader);
      }
      leftPane.appendChild(postBody);

      const rightPane = document.createElement('div');
      rightPane.className = 'bb-x-right';

      const info = buildCommentsHeaderForFooter(postFooter);
      if (info) {
        rightPane.appendChild(info.commentsHeader);
      } else {
        const commentsHeader = document.createElement('div');
        commentsHeader.className = 'bb-x-comments-header';
        commentsHeader.innerHTML = `<span class="bb-x-comments-title">留言 (0)</span>`;
        rightPane.appendChild(commentsHeader);
      }

      if (postFooter) {
        rightPane.appendChild(postFooter);
      }

      mainPost.appendChild(leftPane);
      mainPost.appendChild(rightPane);
      return;
    }

    // Default 'card' layout for main page (C.php / Co.php)
    postEl.classList.add('bb-x-card');

    const titleEl = postEl.querySelector('.c-post__header__title');
    const catLink = postEl.querySelector('.tag-category a');
    let titleBar = null;
    if (titleEl) {
      titleBar = document.createElement('div');
      titleBar.className = 'bb-x-thread-title';
      if (catLink) {
        const catOut = document.createElement('a');
        catOut.className = 'bb-x-thread-cat';
        catOut.href = catLink.getAttribute('href') || 'javascript:;';
        catOut.textContent = catLink.textContent.trim();
        titleBar.appendChild(catOut);
      }
      const h1 = document.createElement('h1');
      h1.className = 'bb-x-thread-h1';
      h1.textContent = titleEl.textContent.trim();
      titleBar.appendChild(h1);

      const thumbUrl = getThreadThumbnailUrl();
      if (thumbUrl) {
        const thumbBtn = document.createElement('button');
        thumbBtn.type = 'button';
        thumbBtn.className = 'bb-x-thread-thumb-btn';
        thumbBtn.title = '查看文章列表縮圖';
        thumbBtn.setAttribute('aria-label', '查看文章列表縮圖');
        thumbBtn.innerHTML = `
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M21 19V5c0-1.1-.9-2-2-2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2zM8.5 13.5l2.5 3.01L14.5 12l4.5 6H5l3.5-4.5z"/>
          </svg>
          <span>縮圖</span>
        `;
        thumbBtn.addEventListener('click', () => {
          window.dispatchEvent(new CustomEvent('bb:open-photoswipe', { detail: { src: thumbUrl } }));
        });
        titleBar.appendChild(thumbBtn);
      }
    }

    if (isSpecialPost) {
      const specialBanner = document.createElement('div');
      specialBanner.className = 'bb-x-special-banner';
      if (titleBar) {
        specialBanner.appendChild(titleBar);
      }
      specialBanner.appendChild(xHeader);
      mainPost.insertBefore(specialBanner, postBody);

      const wrap = document.createElement('div');
      wrap.className = 'bb-x-card-body-wrap bb-x-card-body-after-banner';
      mainPost.insertBefore(wrap, postBody);
      wrap.appendChild(postBody);
    } else {
      if (titleBar) {
        mainPost.insertBefore(titleBar, postBody);
      }
      const wrap = document.createElement('div');
      wrap.className = 'bb-x-card-body-wrap';
      wrap.appendChild(xHeader);
      mainPost.insertBefore(wrap, postBody);
      wrap.appendChild(postBody);
    }

    if (postFooter) {
      const info = buildCommentsHeaderForFooter(postFooter);
      if (info && (info.totalCount > 0 || info.hasSort)) {
        postFooter.insertBefore(info.commentsHeader, postFooter.firstChild);
      }
    }
  }

  // Block background page wheel scrolling while keeping the browser scrollbar intact (zero layout shift)
  function attachModalWheelLock(modalRoot) {
    if (typeof globalThis.BetterBahaModal?.attachWheelLock === 'function') {
      globalThis.BetterBahaModal.attachWheelLock(modalRoot);
      return;
    }
    if (!modalRoot || modalRoot._bbWheelLockAttached) return;
    modalRoot._bbWheelLockAttached = true;

    modalRoot.addEventListener(
      'wheel',
      (e) => {
        let el = e.target;
        while (el && el !== modalRoot) {
          const cs = getComputedStyle(el);
          const isScrollable =
            (cs.overflowY === 'auto' || cs.overflowY === 'scroll') &&
            el.scrollHeight > el.clientHeight + 1;
          if (isScrollable) {
            const atTop = el.scrollTop <= 0 && e.deltaY < 0;
            const atBottom = el.scrollTop + el.clientHeight >= el.scrollHeight - 1 && e.deltaY > 0;
            if (atTop || atBottom) {
              e.preventDefault();
            }
            return;
          }
          el = el.parentElement;
        }
        e.preventDefault();
      },
      { passive: false }
    );
  }

  function readCachedBooleanSetting(storageKey, defaultValue = true) {
    try {
      const saved = localStorage.getItem(storageKey);
      return saved === null ? defaultValue : saved === 'true';
    } catch (_) {
      return defaultValue;
    }
  }

  function writeCachedBooleanSetting(storageKey, value) {
    try {
      localStorage.setItem(storageKey, value ? 'true' : 'false');
    } catch (_) {}
  }

  function readBooleanSetting(storageKey, callback) {
    if (typeof chrome !== 'undefined' && chrome.storage?.sync) {
      chrome.storage.sync.get({ [storageKey]: true }, (res) => {
        callback(res[storageKey] !== false);
      });
    } else {
      callback(readCachedBooleanSetting(storageKey, true));
    }
  }

  function buildSplitSkeletonHTML() {
    return `
      <div class="bb-notice-dialog-skeleton" aria-busy="true">
        <div class="bb-x-left">
          <div class="bb-x-header">
            <div class="bb-sk-block bb-sk-circle" style="width:42px;height:42px;"></div>
            <div class="bb-x-author-meta" style="gap:7px;">
              <div class="bb-sk-block" style="width:160px;height:14px;"></div>
              <div class="bb-sk-block" style="width:105px;height:12px;"></div>
            </div>
            <div class="bb-sk-block bb-sk-pill" style="width:52px;height:20px;margin-left:auto;"></div>
          </div>
          <div class="bb-sk-lines">
            <div class="bb-sk-block" style="width:94%;height:15px;"></div>
            <div class="bb-sk-block" style="width:86%;height:15px;"></div>
            <div class="bb-sk-block" style="width:72%;height:15px;"></div>
            <div class="bb-sk-block" style="width:100%;height:180px;margin-top:6px;border-radius:12px;"></div>
            <div class="bb-sk-block" style="width:62%;height:15px;"></div>
          </div>
        </div>
        <div class="bb-x-right">
          <div class="bb-x-comments-header">留言</div>
          <div class="bb-sk-comments-list">
            <div class="bb-sk-comment-item">
              <div class="bb-sk-block bb-sk-circle" style="width:32px;height:32px;"></div>
              <div class="bb-sk-comment-body">
                <div class="bb-sk-block" style="width:45%;height:12px;"></div>
                <div class="bb-sk-block" style="width:90%;height:13px;"></div>
              </div>
            </div>
            <div class="bb-sk-comment-item">
              <div class="bb-sk-block bb-sk-circle" style="width:32px;height:32px;"></div>
              <div class="bb-sk-comment-body">
                <div class="bb-sk-block" style="width:38%;height:12px;"></div>
                <div class="bb-sk-block" style="width:82%;height:13px;"></div>
              </div>
            </div>
            <div class="bb-sk-comment-item">
              <div class="bb-sk-block bb-sk-circle" style="width:32px;height:32px;"></div>
              <div class="bb-sk-comment-body">
                <div class="bb-sk-block" style="width:52%;height:12px;"></div>
                <div class="bb-sk-block" style="width:76%;height:13px;"></div>
              </div>
            </div>
          </div>
          <div class="bb-sk-editor-bar">
            <div class="bb-sk-block bb-sk-circle" style="width:32px;height:32px;"></div>
            <div class="bb-sk-block" style="flex:1;height:34px;border-radius:8px;"></div>
          </div>
        </div>
      </div>
    `;
  }

  function makeStashedId(id, prefix = '__bb_bg_') {
    const idx = id.indexOf('_');
    if (idx !== -1) {
      return `${id.slice(0, idx + 1)}${prefix}${id.slice(idx + 1)}`;
    }
    return `${prefix}${id}`;
  }

  function escapeSelectorId(id) {
    return typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(id) : id.replace(/([^\w-])/g, '\\$1');
  }

  function ensureCoTemplatesFromDoc(doc) {
    if (!doc || !document.body) return;
    for (const id of CO_TEMPLATE_IDS) {
      if (document.getElementById(id)) continue;
      const srcEl = doc.getElementById(id);
      if (!srcEl) continue;
      const imported = document.importNode(srcEl, true);
      if (imported.tagName !== 'TEMPLATE') {
        imported.style.display = 'none';
      }
      imported.dataset.bbImportedTemplate = '1';
      document.body.appendChild(imported);
    }
  }

  function resolveBahamutAssetUrl(rawUrl, fallbackUrl) {
    if (typeof rawUrl === 'string' && rawUrl.trim()) {
      try {
        const parsed = new URL(rawUrl.trim(), 'https://forum.gamer.com.tw/');
        if (parsed.origin === 'https://i2.bahamut.com.tw') {
          return parsed.toString();
        }
      } catch (_) {}
    }
    return fallbackUrl;
  }

  function extractCoAssetUrls(doc) {
    let forumC = FALLBACK_CO_ASSETS.forumC;
    let sticker = FALLBACK_CO_ASSETS.sticker;
    let bahaGifCss = FALLBACK_CO_ASSETS.bahaGifCss;

    if (doc) {
      for (const s of doc.querySelectorAll('script[src]')) {
        const src = s.getAttribute('src') || '';
        if (/\/js\/forum_c\.js(?:\?|$)/i.test(src)) {
          forumC = resolveBahamutAssetUrl(src, forumC);
        } else if (/\/js\/plugins\/sticker\.js(?:\?|$)/i.test(src)) {
          sticker = resolveBahamutAssetUrl(src, sticker);
        }
      }
      for (const link of doc.querySelectorAll('link[href]')) {
        const href = link.getAttribute('href') || '';
        if (/\/css\/plugins\/baha_gif\.css(?:\?|$)/i.test(href)) {
          bahaGifCss = resolveBahamutAssetUrl(href, bahaGifCss);
        }
      }
    }

    return { forumC, sticker, bahaGifCss };
  }

  function extractPdelConfigFromDoc(doc) {
    if (!doc) return null;
    for (const s of doc.querySelectorAll('script:not([src])')) {
      const txt = s.textContent || '';
      if (!txt.includes('function pdel')) continue;
      const fnMatch = txt.match(/function\s+pdel\s*\([^)]*\)\s*\{([\s\S]*?)\}/);
      if (!fnMatch) continue;
      const body = fnMatch[1];
      const argsMatch = body.match(
        /var\s+args\s*=\s*(['"])([\s\S]*?)\1(?:\s*\+\s*sn\s*\+\s*(['"])([\s\S]*?)\3)?\s*;/
      );
      const delMatch = body.match(/delPost\s*\(\s*sn\s*,\s*args\s*,\s*(['"])([^'"]*)\1\s*\)/);
      if (argsMatch && delMatch) {
        return {
          argsPrefix: argsMatch[2] || '',
          argsSuffix: argsMatch[4] || '',
          hasSnSlot: Boolean(argsMatch[3]),
          cookieVal: delMatch[2] || ''
        };
      }
    }
    return null;
  }

  // Shared circular UTF-8 byte-limit counter for all .reply-input textarea.content-edit
  // (works on B.php quick-preview/wall dialogs as well as C.php / Co.php)
  let commentCharCounterBound = false;

  function initCommentCharCounter() {
    if (commentCharCounterBound || window.__bbCommentCharCounterInit) return;
    commentCharCounterBound = true;
    window.__bbCommentCharCounterInit = true;

    const MAX_BYTES = 255;
    const WARN_BYTES = 210;
    const RADIUS = 10;
    const CIRCUMFERENCE = 2 * Math.PI * RADIUS;
    const SVG_NS = 'http://www.w3.org/2000/svg';
    const encoder = new TextEncoder();

    function getUtf8ByteLength(str) {
      if (!str) return 0;
      return encoder.encode(str).length;
    }

    function ensureRing(replyInput) {
      let ring = replyInput.querySelector('.bb-comment-ring');
      if (ring) return ring;

      ring = document.createElement('span');
      ring.className = 'bb-comment-ring';
      ring.dataset.state = 'normal';
      ring.setAttribute('aria-live', 'polite');

      const svg = document.createElementNS(SVG_NS, 'svg');
      svg.setAttribute('class', 'bb-comment-ring__svg');
      svg.setAttribute('viewBox', '0 0 24 24');
      svg.setAttribute('aria-hidden', 'true');

      const track = document.createElementNS(SVG_NS, 'circle');
      track.setAttribute('class', 'bb-comment-ring__track');
      track.setAttribute('cx', '12');
      track.setAttribute('cy', '12');
      track.setAttribute('r', String(RADIUS));

      const bar = document.createElementNS(SVG_NS, 'circle');
      bar.setAttribute('class', 'bb-comment-ring__bar');
      bar.setAttribute('cx', '12');
      bar.setAttribute('cy', '12');
      bar.setAttribute('r', String(RADIUS));
      bar.setAttribute('stroke-dasharray', CIRCUMFERENCE.toFixed(3));
      bar.setAttribute('stroke-dashoffset', CIRCUMFERENCE.toFixed(3));

      svg.appendChild(track);
      svg.appendChild(bar);

      const num = document.createElement('span');
      num.className = 'bb-comment-ring__num';

      ring.appendChild(svg);
      ring.appendChild(num);

      const commentIcon = replyInput.querySelector('.comment_icon');
      if (commentIcon) {
        commentIcon.prepend(ring);
      } else {
        ring.classList.add('bb-comment-ring--standalone');
        replyInput.appendChild(ring);
      }
      return ring;
    }

    function updateCounter(textarea) {
      if (!(textarea instanceof HTMLTextAreaElement)) return;
      const replyInput = textarea.closest('.reply-input');
      if (!replyInput) return;

      const bytes = getUtf8ByteLength(textarea.value || '');
      if (bytes === 0) {
        const existing = replyInput.querySelector('.bb-comment-ring');
        if (existing) {
          existing.classList.remove('is-visible');
          existing.dataset.state = 'normal';
          existing.dataset.compact = '0';
          existing.removeAttribute('title');
          const numEl = existing.querySelector('.bb-comment-ring__num');
          if (numEl) numEl.textContent = '';
          const barEl = existing.querySelector('.bb-comment-ring__bar');
          if (barEl) barEl.style.strokeDashoffset = CIRCUMFERENCE.toFixed(3);
        }
        return;
      }

      const ring = ensureRing(replyInput);
      const barEl = ring.querySelector('.bb-comment-ring__bar');
      const numEl = ring.querySelector('.bb-comment-ring__num');

      const progress = Math.min(bytes / MAX_BYTES, 1);
      const offset = CIRCUMFERENCE * (1 - progress);
      let state = 'normal';
      let label = '';
      let tooltip = '';

      if (bytes <= MAX_BYTES) {
        const remaining = Math.floor((MAX_BYTES - bytes) / 3);
        state = bytes >= WARN_BYTES ? 'warn' : 'normal';
        label = String(remaining);
        tooltip = `剩餘約 ${remaining} 字（${bytes} / ${MAX_BYTES} bytes）`;
      } else {
        const over = Math.ceil((bytes - MAX_BYTES) / 3);
        state = 'over';
        label = `-${over}`;
        tooltip = `已超出約 ${over} 字（${bytes} / ${MAX_BYTES} bytes，超過上限無法送出）`;
      }

      ring.dataset.state = state;
      ring.dataset.compact = label.length >= 3 ? '1' : '0';
      ring.title = tooltip;
      if (barEl) barEl.style.strokeDashoffset = offset.toFixed(3);
      if (numEl) numEl.textContent = label;
      ring.classList.add('is-visible');
    }

    function onTargetTextarea(e) {
      const target = e.target;
      if (target instanceof HTMLTextAreaElement && target.classList.contains('content-edit')) {
        updateCounter(target);
      }
    }

    document.addEventListener('input', onTargetTextarea, true);
    document.addEventListener('change', onTargetTextarea, true);
    document.addEventListener('focusin', onTargetTextarea, true);
    document.addEventListener('focusout', onTargetTextarea, true);
    document.addEventListener(
      'keydown',
      (e) => {
        const target = e.target;
        if (!(target instanceof HTMLTextAreaElement) || !target.classList.contains('content-edit')) return;
        if (e.key === 'Enter' || e.key === 'Escape') {
          setTimeout(() => updateCounter(target), 80);
          setTimeout(() => updateCounter(target), 350);
        }
      },
      true
    );

    // Sync any pre-filled textareas (e.g. restored by browser bfcache)
    document.querySelectorAll('.reply-input textarea.content-edit').forEach((ta) => {
      if (ta.value) updateCounter(ta);
    });
  }

  // Imported preview posts lose their source document when attached to the host.
  const previewThreads = new WeakMap();
  function readThreadSource(doc, href) {
    const { threadUrl } = globalThis.BahaBlacklistCore;
    const url = threadUrl(href) || threadUrl(
      doc.querySelector('a[href*="switch.php?"][href*="snA="]')?.getAttribute('href')
    );
    const raw = doc.querySelector('meta[property="og:title"]')?.content || doc.title || '';
    const board = raw.match(/@([^@]+?)\s+哈啦板/)?.[1]?.trim() || '';
    const title = raw.replace(/\s*@[^@]+?\s+哈啦板.*$/, '').trim();
    return { url, title, board };
  }

  // =========================================================
  // Shared Right Sidebar: Compact Non-Wrapping Moderator Bar
  // =========================================================
  const MOD_MAX_INLINE = 6;
  let modDialogController = null;

  function ensureModeratorDialog() {
    if (modDialogController) return modDialogController;
    if (!document.body) return null;

    const modal = globalThis.BetterBahaModal;
    const backdrop = document.createElement('div');
    backdrop.className = 'bb-modal-backdrop bb-mod-dialog-backdrop';
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.setAttribute('aria-labelledby', 'bbModDialogTitle');
    backdrop.innerHTML = `
      <div class="bb-modal-surface bb-mod-dialog">
        <div class="bb-mod-dialog-head">
          <div class="bb-mod-dialog-title" id="bbModDialogTitle"></div>
          <button type="button" class="bb-mod-dialog-close" title="關閉 (Esc)" aria-label="關閉">✕</button>
        </div>
        <div class="bb-mod-dialog-body"></div>
      </div>
    `;
    document.body.appendChild(backdrop);

    const titleEl = backdrop.querySelector('#bbModDialogTitle');
    const bodyEl = backdrop.querySelector('.bb-mod-dialog-body');
    const closeBtn = backdrop.querySelector('.bb-mod-dialog-close');

    function close() {
      if (modal) {
        modal.closeBackdrop(backdrop);
      } else {
        backdrop.classList.remove('bb-open');
      }
    }

    function open(mods) {
      titleEl.textContent = `板務人員 (${mods.length})`;
      bodyEl.replaceChildren();
      const frag = document.createDocumentFragment();
      for (const m of mods) {
        const item = document.createElement('a');
        item.className = 'bb-mod-dialog-item';
        item.href = m.href;
        item.target = '_blank';
        item.rel = 'noopener noreferrer';

        const img = document.createElement('img');
        img.className = 'gamercard';
        if (m.uid) img.setAttribute('data-gamercard-userid', m.uid);
        img.src = m.avatarSrc;
        img.alt = m.uid || '板務人員';

        const uidSpan = document.createElement('span');
        uidSpan.className = 'bb-mod-dialog-uid';
        uidSpan.textContent = m.uid || '板務人員';

        const extSpan = document.createElement('span');
        extSpan.className = 'bb-mod-dialog-ext';
        extSpan.textContent = '↗';

        item.append(img, uidSpan, extSpan);
        frag.appendChild(item);
      }
      bodyEl.appendChild(frag);
      if (modal) {
        modal.openBackdrop(backdrop);
      } else {
        void backdrop.offsetWidth;
        backdrop.classList.add('bb-open');
      }
    }

    closeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      close();
    });

    if (modal) {
      modal.bindBackdropDismiss(backdrop, close);
      modal.attachWheelLock(backdrop);
      modal.registerEscape({
        el: backdrop,
        priority: 960,
        isOpen: () => modal.isBackdropOpen(backdrop),
        onEscape: () => {
          close();
          return true;
        }
      });
    } else {
      attachModalWheelLock(backdrop);
    }

    modDialogController = { open, close };
    return modDialogController;
  }

  function initModeratorBar() {
    const master = document.querySelector('#BH-slave .FM-rbox14 > .FM-rbox14-master');
    if (!master || master.dataset.bbModEnhanced === '1') return;

    const anchors = Array.from(master.querySelectorAll('a')).filter((a) => a.querySelector('img'));
    if (!anchors.length) return;

    const mods = anchors.map((anchor) => {
      const img = anchor.querySelector('img');
      const rawHref = anchor.getAttribute('href') || '';
      const uid =
        img?.getAttribute('data-gamercard-userid')?.trim() ||
        rawHref.match(/home\.gamer\.com\.tw\/([^/?#]+)/i)?.[1]?.trim() ||
        '';
      const avatarSrc = img?.getAttribute('src') || img?.getAttribute('data-src') || '';
      const href = rawHref.startsWith('//') ? `https:${rawHref}` : rawHref || '#';
      return { anchor, img, uid, href, avatarSrc };
    });

    master.dataset.bbModEnhanced = '1';
    master.classList.add('bb-mod-bar');

    const titleEl = document.createElement('div');
    titleEl.className = 'bb-mod-bar-title';
    const labelSpan = document.createElement('span');
    labelSpan.textContent = '板務人員';
    const countBtn = document.createElement('button');
    countBtn.type = 'button';
    countBtn.className = 'bb-mod-count';
    countBtn.textContent = `(${mods.length})`;
    countBtn.title = `檢視全部 ${mods.length} 位板務人員`;
    countBtn.setAttribute('aria-label', countBtn.title);
    countBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      ensureModeratorDialog()?.open(mods);
    });
    titleEl.append(labelSpan, countBtn);

    const avatarsEl = document.createElement('div');
    avatarsEl.className = 'bb-mod-avatars';

    const visibleMods = mods.slice(0, MOD_MAX_INLINE);
    for (const m of visibleMods) {
      m.anchor.classList.add('bb-mod-avatar');
      m.anchor.removeAttribute('title');
      m.img?.removeAttribute('title');
      if (m.uid && !m.anchor.getAttribute('aria-label')) {
        m.anchor.setAttribute('aria-label', m.uid);
      }
      avatarsEl.appendChild(m.anchor);
    }

    if (mods.length > MOD_MAX_INLINE) {
      const hiddenCount = mods.length - MOD_MAX_INLINE;
      const moreBtn = document.createElement('button');
      moreBtn.type = 'button';
      moreBtn.className = 'bb-mod-more-btn';
      moreBtn.textContent = `+${hiddenCount}`;
      moreBtn.title = `檢視全部 ${mods.length} 位板務人員`;
      moreBtn.setAttribute('aria-label', moreBtn.title);
      moreBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        ensureModeratorDialog()?.open(mods);
      });
      avatarsEl.appendChild(moreBtn);
    }

    master.replaceChildren(titleEl, avatarsEl);
  }

  /**
   * Blur any focused input/textarea outside an opening modal (especially Bahamut's
   * top search bar `.gsc-input` / `#old_search_input` / `.main-nav input`) and
   * collapse visible Google CSE autocomplete popups (`table.gssb_c`, e.g. `.gstl_50` /
   * `.gstl_51`, which float above our modals).
   */
  function blurExternalInputOnModalOpen(modalRoot) {
    if (typeof globalThis.BetterBahaModal?.blurExternalInput === 'function') {
      globalThis.BetterBahaModal.blurExternalInput(modalRoot);
      return;
    }
    const activeEl = document.activeElement;
    if (
      activeEl &&
      activeEl !== document.body &&
      activeEl !== document.documentElement &&
      (!modalRoot || !modalRoot.contains(activeEl))
    ) {
      const tag = activeEl.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || activeEl.isContentEditable) {
        try {
          activeEl.blur();
        } catch (_) {}
      }
    }

    const csePopups = document.querySelectorAll('table.gssb_c');
    for (const popup of csePopups) {
      if (getComputedStyle(popup).display !== 'none') {
        popup.style.display = 'none';
      }
    }
  }

  globalThis.BetterBahaShared = {
    previewThreads,
    readThreadSource,
    SPECIAL_POST_CLASSES,
    resolveMyUserId,
    buildSmallAvatarUrl,
    resolveFloorHref,
    getThreadThumbnailUrl,
    buildTwitterHeader,
    buildCommentsHeaderForFooter,
    renderTwitterPost,
    attachModalWheelLock,
    blurExternalInputOnModalOpen,
    readCachedBooleanSetting,
    writeCachedBooleanSetting,
    readBooleanSetting,
    buildSplitSkeletonHTML,
    makeStashedId,
    escapeSelectorId,
    ensureCoTemplatesFromDoc,
    extractCoAssetUrls,
    extractPdelConfigFromDoc,
    initCommentCharCounter,
    initModeratorBar
  };

  function bootSharedEnhancements() {
    initCommentCharCounter();
    initModeratorBar();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootSharedEnhancements, { once: true });
  } else {
    bootSharedEnhancements();
  }
})();
