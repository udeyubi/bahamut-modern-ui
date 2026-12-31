(() => {
  'use strict';

  if (window.__bbAssetDrawerInit) return;
  window.__bbAssetDrawerInit = true;

  const CORE = globalThis.BahaImageUploaderCore;
  const AD_SETTINGS_KEY = 'bb_asset_drawer_settings';
  const AD_DEFAULT_SETTINGS = Object.freeze({
    enabled: true,
    hideNativeCommentBtns: false,
    recentStickerLimit: 32,
    stickerWheelEnabled: true
  });
  const TEMPLATES_KEY = 'bb_user_templates_v1';
  const TEMPLATES_META_KEY = 'bb_user_templates_meta_v1';
  const TEMPLATES_MIRROR_KEY = 'bb_user_templates_mirror_v1';
  const RECENT_STICKERS_KEY = 'hahamut_stickered';
  const EXTENDED_RECENT_KEY = 'bb_recent_stickers_v1';
  const EXTENDED_RECENT_META_KEY = 'bb_recent_stickers_meta_v1';
  const EXTENDED_RECENT_MIRROR_KEY = 'bb_recent_stickers_mirror_v1';
  const FAVORITE_STICKERS_KEY = 'bb_favorite_stickers_v1';
  const FAVORITE_STICKERS_META_KEY = 'bb_favorite_stickers_meta_v1';
  const FAVORITE_STICKERS_MIRROR_KEY = 'bb_favorite_stickers_mirror_v1';
  const STICKER_NAMES_KEY = 'bb_sticker_names_v1';
  const STICKER_NAMES_META_KEY = 'bb_sticker_names_meta_v1';
  const STICKER_NAMES_MIRROR_KEY = 'bb_sticker_names_mirror_v1';
  const TAB_STATE_KEY = 'bb_asset_drawer_tab_state_v1';
  const VALID_TABS = new Set(['symbols', 'home', 'cache', 'templates']);
  const VALID_SYMBOL_SUBS = new Set(['emoticon', 'gif', 'sticker']);
  const MAX_RECENT_STICKERS = 72;
  const MAX_FAVORITE_STICKERS = 500;
  const WHEEL_INITIAL_LOAD = 12;
  const WHEEL_LOAD_BATCH = 12;
  const WHEEL_PREFETCH_MARGIN = 5;
  const EMOTION_COUNT = 43;
  const CACHE_PAGE_SIZE = 30;
  const MAX_TEMPLATES = 200;

  const KLIPY_BASE = 'https://api.klipy.com/v2';
  const KLIPY_KEY = 'QRiqwlquheuKNmYOlsJ3NMcc8iOIvopLzcK8qyoy1gYUdIUwSOH17cglwdX7hr6e';

  const DRAWER_ICON =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M15 3v18"/><path d="M8 9h3"/><path d="M8 13h3"/><path d="M8 17h2"/></svg>';

  const STORE_ICON =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 9l1.5-5h15L21 9"/><path d="M3 9a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0"/><path d="M5 12v8h14v-8"/><path d="M10 20v-5h4v5"/></svg>';

  const SETTINGS_ICON =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>';

  const RECENT_CLOCK_ICON =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15.5 14"/></svg>';

  const FAVORITE_TAB_ICON =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="12 2.6 14.95 8.58 21.55 9.54 16.77 14.2 17.9 20.77 12 17.67 6.1 20.77 7.23 14.2 2.45 9.54 9.05 8.58 12 2.6"/></svg>';

  const STICKER_STAR_ICON =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="12 2.5 15.09 8.76 22 9.77 17 14.64 18.18 21.52 12 18.27 5.82 21.52 7 14.64 2 9.77 8.91 8.76 12 2.5"/></svg>';

  // Matches native Bahamut 36x36 toolbar SVGs (comment_image.svg / comment_image_active.svg):
  //   Rendered as <img> data-URI so it inherits 100% of native button img baseline & hover white glow.
  const TOOLBAR_SVG_DEFAULT_URI =
    'data:image/svg+xml;charset=utf-8,' +
    encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 36 36">' +
        '<path fill="#91969D" d="M31.9,4.4H4.1C2.9,4.4,2,5.3,2,6.5v23c0,1.1,1,2.1,2.1,2.1h27.8c1.2,0,2.1-0.9,2.1-2V6.5C34,5.4,33,4.4,31.9,4.4z M21.4,30.4H4.1c-0.5,0-0.9-0.4-0.9-0.9v-23c0-0.5,0.4-0.9,0.9-0.9h17.3V30.4z M32.8,29.5c0,0.5-0.4,0.9-0.9,0.9h-9.3V5.6h9.3c0.5,0,0.9,0.4,0.9,0.9V29.5z"/>' +
        '<path fill="#91969D" d="M8.4,12.2h8.2c0.3,0,0.6-0.3,0.6-0.6s-0.3-0.6-0.6-0.6H8.4c-0.3,0-0.6,0.3-0.6,0.6S8.1,12.2,8.4,12.2z"/>' +
        '<path fill="#91969D" d="M8.4,18.6h8.2c0.3,0,0.6-0.3,0.6-0.6s-0.3-0.6-0.6-0.6H8.4c-0.3,0-0.6,0.3-0.6,0.6S8.1,18.6,8.4,18.6z"/>' +
        '<path fill="#91969D" d="M8.4,25h5.8c0.3,0,0.6-0.3,0.6-0.6s-0.3-0.6-0.6-0.6H8.4c-0.3,0-0.6,0.3-0.6,0.6S8.1,25,8.4,25z"/>' +
      '</svg>'
    );

  const TOOLBAR_SVG_ACTIVE_URI =
    'data:image/svg+xml;charset=utf-8,' +
    encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 36 36">' +
        '<path fill="#11AAC1" fill-rule="evenodd" d="M31.9,4.4H4.1C2.9,4.4,2,5.3,2,6.5v23c0,1.2,0.9,2.1,2.1,2.1h27.8c1.2,0,2.1-0.9,2.1-2V6.5C34,5.3,33.1,4.4,31.9,4.4z M14.2,25H8.4c-0.4,0-0.7-0.3-0.7-0.7s0.3-0.7,0.7-0.7h5.8c0.4,0,0.7,0.3,0.7,0.7S14.6,25,14.2,25z M16.6,18.7H8.4c-0.4,0-0.7-0.3-0.7-0.7s0.3-0.7,0.7-0.7h8.2c0.4,0,0.7,0.3,0.7,0.7S17,18.7,16.6,18.7z M16.6,12.3H8.4c-0.4,0-0.7-0.3-0.7-0.7s0.3-0.7,0.7-0.7h8.2c0.4,0,0.7,0.3,0.7,0.7S17,12.3,16.6,12.3z M23.2,29.8h-1.4V6.2h1.4V29.8z"/>' +
      '</svg>'
    );

  const TOOLBAR_ICON_DEFAULT = `<img class="bb-drawer-qr-icon--default" src="${TOOLBAR_SVG_DEFAULT_URI}" alt="">`;
  const TOOLBAR_ICON_ACTIVE = `<img class="bb-drawer-qr-icon--active" src="${TOOLBAR_SVG_ACTIVE_URI}" alt="">`;

  const historyStore = CORE?.createHistoryStore ? CORE.createHistoryStore() : null;

  function normalizeTabState(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    return {
      tab: VALID_TABS.has(src.tab) ? src.tab : 'symbols',
      symbolSub: VALID_SYMBOL_SUBS.has(src.symbolSub) ? src.symbolSub : 'emoticon'
    };
  }

  function readCachedTabState() {
    try {
      const raw = localStorage.getItem(TAB_STATE_KEY);
      if (!raw) return normalizeTabState(null);
      return normalizeTabState(JSON.parse(raw));
    } catch (_) {
      return normalizeTabState(null);
    }
  }

  function writeCachedTabState(state) {
    try {
      localStorage.setItem(TAB_STATE_KEY, JSON.stringify(state));
    } catch (_) {}
  }

  const initialTabState = readCachedTabState();
  let drawerSettings = { ...AD_DEFAULT_SETTINGS };
  let drawerEl = null;
  let isOpen = false;
  let activeTab = initialTabState.tab; // symbols | home | cache | templates
  let activeSymbolSub = initialTabState.symbolSub; // emoticon | gif | sticker
  let userSelectedTab = false;
  let userSelectedSymbolSub = false;
  let lastTarget = null;
  let bridgeSeq = 0;
  let feedbackTimer = null;

  // Lazy-load state per tab
  let emoticonsBuilt = false;

  let gifQuery = '';
  let gifNext = '';
  let gifLoading = false;
  let gifLoadedOnce = false;
  let gifSearchTimer = null;

  let stickerPacks = null;
  let stickerAllPacks = null;
  let stickerLoading = false;
  let selectedPackId = 'recent';
  let recentStickersCache = [];
  let recentGridDirty = false;
  let favoriteStickersCache = [];
  let favoriteStickerKeys = new Set();
  let stickerLocalLoaded = false;
  let stickerLocalPromise = null;
  let stickerNamesMap = {};
  let stickerSearchQuery = '';
  let renamingSticker = null; // { packId, sid, url }

  function normalizeDrawerSettings(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const limitNum = Number(src.recentStickerLimit);
    const clamped = Number.isFinite(limitNum)
      ? Math.min(MAX_RECENT_STICKERS, Math.max(16, Math.round(limitNum)))
      : 32;
    return {
      enabled: src.enabled !== false,
      hideNativeCommentBtns: Boolean(src.hideNativeCommentBtns),
      recentStickerLimit: clamped,
      stickerWheelEnabled: src.stickerWheelEnabled !== false
    };
  }

  function applyDrawerSettings(raw) {
    drawerSettings = normalizeDrawerSettings(raw);
    document.documentElement.classList.toggle('bb-ad-disabled', !drawerSettings.enabled);
    document.documentElement.classList.toggle(
      'bb-ad-hide-native-comment-btns',
      Boolean(drawerSettings.enabled && drawerSettings.hideNativeCommentBtns)
    );
    if (!drawerSettings.enabled && isOpen) {
      closeDrawer();
    }
    if (!drawerSettings.stickerWheelEnabled && wheelOpen) {
      closeStickerWheel();
    }
    if (isOpen && activeTab === 'symbols' && activeSymbolSub === 'sticker' && stickerPacks) {
      renderSelectedStickerPack();
    }
  }

  let homePage = 1;
  let homeHasMore = true;
  let homeLoading = false;
  let homeLoadedOnce = false;

  let cacheList = [];
  let cacheShown = 0;

  let templatesList = [];
  let templatesLoaded = false;

  // ---------- Storage Helpers (Dual-Write with forum.gamer.com.tw localStorage Mirror) ----------
  function storageLocalGet(defaults) {
    const fallback = Array.isArray(defaults) ? {} : defaults;
    return new Promise((resolve) => {
      try {
        if (!chrome?.storage?.local) {
          resolve(fallback);
          return;
        }
        chrome.storage.local.get(defaults, (res) => {
          resolve(chrome.runtime?.lastError ? fallback : res || fallback);
        });
      } catch (_) {
        resolve(fallback);
      }
    });
  }

  function storageLocalSet(payload) {
    return new Promise((resolve, reject) => {
      try {
        if (!chrome?.storage?.local) {
          resolve();
          return;
        }
        chrome.storage.local.set(payload, () => {
          if (chrome.runtime?.lastError) {
            reject(new Error(chrome.runtime.lastError.message || 'Storage error'));
          } else {
            resolve();
          }
        });
      } catch (err) {
        reject(err);
      }
    });
  }

  function readLocalMirror(mirrorKey) {
    try {
      const raw = localStorage.getItem(mirrorKey);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return null;
      const updatedAt = Number(parsed.updatedAt) || 0;
      return { updatedAt, data: parsed.data };
    } catch (_) {
      return null;
    }
  }

  function writeLocalMirror(mirrorKey, data, updatedAt = Date.now()) {
    try {
      localStorage.setItem(mirrorKey, JSON.stringify({ updatedAt, data }));
      return true;
    } catch (_) {
      return false;
    }
  }

  function syncLocalMirrorFromChange(mirrorKey, value, metaChange) {
    const existingMirror = readLocalMirror(mirrorKey);
    const metaTs = Number(metaChange?.newValue?.updatedAt) || 0;
    if (metaTs > 0) {
      if (!existingMirror || metaTs >= existingMirror.updatedAt) {
        writeLocalMirror(mirrorKey, value, metaTs);
      }
      return;
    }
    if (!existingMirror) {
      writeLocalMirror(mirrorKey, value, 0);
    }
  }

  function reconcileMirroredValue(storageRes, primaryKey, metaKey, mirrorKey, sanitize) {
    const hasPrimary =
      storageRes &&
      Object.prototype.hasOwnProperty.call(storageRes, primaryKey) &&
      storageRes[primaryKey] !== undefined;
    const primaryUpdatedAt = Number(storageRes?.[metaKey]?.updatedAt) || 0;
    const mirror = readLocalMirror(mirrorKey);

    // 1. Extension storage wiped / reinstalled -> recover from forum localStorage mirror
    if (!hasPrimary && mirror) {
      const recovered = sanitize(mirror.data);
      const ts = mirror.updatedAt || Date.now();
      void storageLocalSet({ [primaryKey]: recovered, [metaKey]: { updatedAt: ts } }).catch(() => {});
      return recovered;
    }

    // 2. Old un-refreshed tab wrote to localStorage mirror after extension reload -> recover newer mirror
    if (hasPrimary && mirror && mirror.updatedAt > primaryUpdatedAt) {
      const recovered = sanitize(mirror.data);
      void storageLocalSet({ [primaryKey]: recovered, [metaKey]: { updatedAt: mirror.updatedAt } }).catch(() => {});
      return recovered;
    }

    // 3. Normal path: chrome.storage.local is authoritative; keep localStorage mirror synced
    if (hasPrimary) {
      const value = sanitize(storageRes[primaryKey]);
      if (!mirror || primaryUpdatedAt > mirror.updatedAt) {
        writeLocalMirror(mirrorKey, value, primaryUpdatedAt);
      }
      return value;
    }

    return sanitize(null);
  }

  function persistMirroredValue(primaryKey, metaKey, mirrorKey, value) {
    const updatedAt = Date.now();
    const mirrored = writeLocalMirror(mirrorKey, value, updatedAt);
    return storageLocalSet({ [primaryKey]: value, [metaKey]: { updatedAt } })
      .then(() => ({ ok: true, mirrored }))
      .catch((err) => ({ ok: false, mirrored, error: err }));
  }

  // ---------- Clipboard Fallback ----------
  async function copyToClipboard(text) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch (_) {}
    }
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return Boolean(ok);
    } catch (_) {
      return false;
    }
  }

  // ---------- MAIN-world Bridge ----------
  function callPageBridge(eventName, detail) {
    const requestId = `bb_ad_${++bridgeSeq}_${Date.now()}`;
    let response = null;
    const onResponse = (ev) => {
      if (ev?.detail?.requestId === requestId) {
        response = ev.detail;
      }
    };
    window.addEventListener('bb:img-rte-response', onResponse);
    try {
      window.dispatchEvent(new CustomEvent(eventName, { detail: { ...detail, requestId } }));
    } finally {
      window.removeEventListener('bb:img-rte-response', onResponse);
    }
    return response;
  }

  function queryRte({ requireVisible = true } = {}) {
    if (!document.getElementById('editor')) return null;
    const res = callPageBridge('bb:img-rte-query', {});
    if (!res?.available) return null;
    if (requireVisible && !res.visible) return null;
    return res;
  }

  function targetFromElement(element) {
    if (!(element instanceof HTMLTextAreaElement) || element.readOnly || element.disabled) return null;
    if (element.closest('.bb-asset-drawer')) return null;
    if (element.id === 'source' && queryRte({ requireVisible: false })) return { kind: 'rte' };
    return { kind: 'textarea', el: element };
  }

  function resolveTarget() {
    if (lastTarget?.kind === 'rte' && queryRte({ requireVisible: true })) {
      return { kind: 'rte' };
    }
    if (
      lastTarget?.kind === 'textarea' &&
      lastTarget.el.isConnected &&
      !lastTarget.el.readOnly &&
      !lastTarget.el.disabled
    ) {
      return lastTarget;
    }
    if (queryRte({ requireVisible: true })) return { kind: 'rte' };
    const comment = document.querySelector('.reply-input textarea.content-edit:not([readonly]):not([disabled])');
    return comment ? { kind: 'textarea', el: comment } : null;
  }

  function getTargetLabel(target) {
    if (!target) return '未聚焦（將複製）';
    if (target.kind === 'rte') return '快速回文';
    return target.el.closest('.reply-input') ? '留言框' : '輸入框';
  }

  function updateTargetPill() {
    if (!drawerEl) return;
    const pill = drawerEl.querySelector('.bb-ad-target-pill');
    if (pill) {
      pill.textContent = `目標：${getTargetLabel(resolveTarget())}`;
    }
  }

  function setFeedback(msg) {
    if (!drawerEl) return;
    const el = drawerEl.querySelector('.bb-ad-feedback');
    if (!el) return;
    el.textContent = msg;
    clearTimeout(feedbackTimer);
    feedbackTimer = setTimeout(() => {
      if (el) el.textContent = '點擊素材即可插入';
    }, 2400);
  }

  function insertTextareaValue(textarea, text) {
    textarea.focus();
    const start = typeof textarea.selectionStart === 'number' ? textarea.selectionStart : textarea.value.length;
    const end = typeof textarea.selectionEnd === 'number' ? textarea.selectionEnd : textarea.value.length;
    textarea.setRangeText(text, start, end, 'end');
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
  }

  async function insertMediaUrl(url, { inline = false, emotionId = null, label = '圖片' } = {}) {
    const target = resolveTarget();
    let ok = false;
    try {
      if (target?.kind === 'rte') {
        const res = callPageBridge('bb:img-rte-insert', { url, inline, emotionId });
        ok = Boolean(res?.ok);
      } else if (target?.kind === 'textarea' && target.el.isConnected && !target.el.readOnly && !target.el.disabled) {
        const suffix = target.el.closest('.reply-input') ? ' ' : '\n';
        insertTextareaValue(target.el, `${url}${suffix}`);
        ok = true;
      }
    } catch (_) {
      ok = false;
    }

    if (ok) {
      setFeedback(`已插入${label}`);
    } else {
      const copied = await copyToClipboard(url);
      setFeedback(copied ? `未聚焦編輯框，已複製${label}網址` : '找不到可插入的編輯框');
    }
    updateTargetPill();
  }

  async function insertPlainText(text, label = '範本') {
    const target = resolveTarget();
    let ok = false;
    try {
      if (target?.kind === 'rte') {
        const res = callPageBridge('bb:img-rte-insert-text', { text });
        ok = Boolean(res?.ok);
      } else if (target?.kind === 'textarea' && target.el.isConnected && !target.el.readOnly && !target.el.disabled) {
        insertTextareaValue(target.el, text);
        ok = true;
      }
    } catch (_) {
      ok = false;
    }

    if (ok) {
      setFeedback(`已插入${label}`);
    } else {
      const copied = await copyToClipboard(text);
      setFeedback(copied ? `未聚焦編輯框，已複製${label}內容` : '找不到可插入的編輯框');
    }
    updateTargetPill();
  }

  // ---------- Wheel Lock ----------
  const modal = globalThis.BetterBahaModal;

  function attachWheelLock(root) {
    if (typeof modal?.attachWheelLock === 'function') {
      modal.attachWheelLock(root);
      return;
    }
    if (typeof globalThis.BetterBahaShared?.attachModalWheelLock === 'function') {
      globalThis.BetterBahaShared.attachModalWheelLock(root);
    }
  }

  // ---------- Build Drawer DOM ----------
  function ensureDrawer() {
    if (drawerEl && drawerEl.isConnected) return drawerEl;
    if (!document.body) return null;

    const el = document.createElement('aside');
    el.className = 'bb-asset-drawer';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', '素材抽屜');
    el.innerHTML = `
      <div class="bb-ad-header">
        <div class="bb-ad-title-group">
          <span class="bb-ad-title-icon">${DRAWER_ICON}</span>
          <h2 class="bb-ad-title">素材抽屜</h2>
          <span class="bb-ad-target-pill">目標：快速回文</span>
        </div>
        <button type="button" class="bb-ad-close" title="關閉 (Esc)" aria-label="關閉">✕</button>
      </div>

      <div class="bb-ad-tabs" role="tablist">
        <button type="button" class="bb-ad-tab is-active" role="tab" data-tab="symbols" aria-selected="true">符號</button>
        <button type="button" class="bb-ad-tab" role="tab" data-tab="home" aria-selected="false">小屋圖片</button>
        <button type="button" class="bb-ad-tab" role="tab" data-tab="cache" aria-selected="false">快取圖片</button>
        <button type="button" class="bb-ad-tab" role="tab" data-tab="templates" aria-selected="false">範本</button>
      </div>

      <div class="bb-ad-body">
        <!-- Tab 1: 符號 (表情 / GIF / 貼圖) -->
        <div class="bb-ad-panel" data-panel="symbols">
          <div class="bb-ad-subtabs">
            <button type="button" class="bb-ad-subtab is-active" data-sub="emoticon">表情符號</button>
            <button type="button" class="bb-ad-subtab" data-sub="gif">GIF</button>
            <button type="button" class="bb-ad-subtab" data-sub="sticker">貼圖</button>
          </div>

          <!-- Sub 1: Emoticons -->
          <div class="bb-ad-panel" data-subpanel="emoticon">
            <div class="bb-ad-scroll">
              <div class="bb-ad-emotion-grid" data-emotion-grid></div>
            </div>
          </div>

          <!-- Sub 2: GIF -->
          <div class="bb-ad-panel" data-subpanel="gif" hidden>
            <div class="bb-ad-search-bar">
              <input type="search" class="bb-ad-input" data-gif-search placeholder="搜尋 GIF（例如：貓咪、加油、笑死）" />
            </div>
            <div class="bb-ad-scroll">
              <div class="bb-ad-gif-grid" data-gif-grid></div>
              <div class="bb-ad-state" data-gif-state hidden></div>
              <button type="button" class="bb-ad-btn bb-ad-more-btn" data-gif-more hidden>載入更多 GIF</button>
            </div>
          </div>

          <!-- Sub 3: Stickers -->
          <div class="bb-ad-panel" data-subpanel="sticker" hidden>
            <div class="bb-ad-search-bar">
              <input type="search" class="bb-ad-input" data-sticker-search placeholder="搜尋貼圖名稱或貼圖包…" />
            </div>
            <div class="bb-ad-pack-bar" data-sticker-pack-bar hidden>
              <button type="button" class="bb-ad-pack-nav" data-pack-prev title="上一頁貼圖包" aria-label="上一頁">‹</button>
              <div class="bb-ad-pack-strip" data-sticker-packs></div>
              <button type="button" class="bb-ad-pack-nav" data-pack-next title="下一頁貼圖包" aria-label="下一頁">›</button>
            </div>
            <div class="bb-ad-scroll">
              <div class="bb-ad-sticker-head" data-sticker-head hidden>
                <p class="bb-ad-pack-title" data-sticker-title></p>
                <span class="bb-ad-sticker-hint">★ 最愛・右鍵命名</span>
              </div>
              <div class="bb-ad-sticker-grid" data-sticker-grid></div>
              <div class="bb-ad-state" data-sticker-state hidden></div>
            </div>
          </div>
        </div>

        <!-- Tab 2: 小屋圖片 -->
        <div class="bb-ad-panel" data-panel="home" hidden>
          <div class="bb-ad-scroll">
            <div class="bb-ad-img-grid" data-home-grid></div>
            <div class="bb-ad-state" data-home-state hidden></div>
            <button type="button" class="bb-ad-btn bb-ad-more-btn" data-home-more hidden>載入更多小屋圖片</button>
          </div>
        </div>

        <!-- Tab 3: 快取圖片 (Insert-only) -->
        <div class="bb-ad-panel" data-panel="cache" hidden>
          <div class="bb-ad-scroll">
            <div class="bb-ad-img-grid" data-cache-grid></div>
            <div class="bb-ad-state" data-cache-state hidden></div>
            <button type="button" class="bb-ad-btn bb-ad-more-btn" data-cache-more hidden>載入更多快取圖片</button>
          </div>
        </div>

        <!-- Tab 4: 範本 -->
        <div class="bb-ad-panel" data-panel="templates" hidden>
          <div class="bb-ad-tpl-toolbar">
            <span class="bb-ad-tpl-count" data-tpl-count>共 0 個範本</span>
            <button type="button" class="bb-ad-btn bb-ad-btn--primary" data-tpl-toggle-form>+ 新增範本</button>
          </div>
          <form class="bb-ad-tpl-form" data-tpl-form hidden>
            <input type="text" class="bb-ad-input" data-tpl-title maxlength="60" placeholder="範本標題（選填，留空將自動擷取首行）" />
            <textarea class="bb-ad-textarea" data-tpl-content placeholder="輸入要儲存的預設文本內容（支援多行）…"></textarea>
            <div class="bb-ad-tpl-form-actions">
              <button type="button" class="bb-ad-btn" data-tpl-cancel>取消</button>
              <button type="submit" class="bb-ad-btn bb-ad-btn--primary" data-tpl-save>儲存範本</button>
            </div>
          </form>
          <div class="bb-ad-scroll">
            <div class="bb-ad-tpl-list" data-tpl-list></div>
            <div class="bb-ad-state" data-tpl-empty hidden>尚未建立任何範本。點上方「+ 新增範本」即可儲存常用文字，點選即可自動插入。</div>
          </div>
        </div>
      </div>

      <div class="bb-ad-footer">
        <span class="bb-ad-feedback">點擊素材即可插入</span>
        <span>Esc 關閉</span>
      </div>
    `;

    attachWheelLock(el);

    // Close button
    el.querySelector('.bb-ad-close').addEventListener('click', (e) => {
      e.stopPropagation();
      closeDrawer();
    });

    // Main tab switching
    el.querySelectorAll('.bb-ad-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        switchTab(btn.dataset.tab);
      });
    });

    // Symbol sub-tab switching
    el.querySelectorAll('.bb-ad-subtab').forEach((btn) => {
      btn.addEventListener('click', () => {
        switchSymbolSub(btn.dataset.sub);
      });
    });

    // GIF search & Load More
    const gifSearchInput = el.querySelector('[data-gif-search]');
    gifSearchInput.addEventListener('input', () => {
      clearTimeout(gifSearchTimer);
      const val = gifSearchInput.value.trim();
      gifSearchTimer = setTimeout(() => {
        void loadGifs({ query: val, reset: true });
      }, 320);
    });
    el.querySelector('[data-gif-more]').addEventListener('click', () => {
      if (gifNext && !gifLoading) {
        void loadGifs({ query: gifQuery, reset: false });
      }
    });

    // Sticker search & pack < > nav arrows
    const stickerSearchInput = el.querySelector('[data-sticker-search]');
    stickerSearchInput.addEventListener('input', () => {
      stickerSearchQuery = stickerSearchInput.value.trim();
      if (stickerPacks) renderSelectedStickerPack();
    });

    const packStrip = el.querySelector('[data-sticker-packs]');
    const packPrevBtn = el.querySelector('[data-pack-prev]');
    const packNextBtn = el.querySelector('[data-pack-next]');
    packPrevBtn.addEventListener('click', () => {
      packStrip.scrollBy({ left: -210, behavior: 'smooth' });
    });
    packNextBtn.addEventListener('click', () => {
      packStrip.scrollBy({ left: 210, behavior: 'smooth' });
    });
    packStrip.addEventListener('scroll', updatePackNavButtons, { passive: true });

    // Home images Load More
    el.querySelector('[data-home-more]').addEventListener('click', () => {
      if (homeHasMore && !homeLoading) {
        void loadHomeImages();
      }
    });

    // Cache images Load More
    el.querySelector('[data-cache-more]').addEventListener('click', () => {
      renderCacheMore();
    });

    // Template form events
    const tplForm = el.querySelector('[data-tpl-form]');
    const tplToggleBtn = el.querySelector('[data-tpl-toggle-form]');
    const tplTitleInput = el.querySelector('[data-tpl-title]');
    const tplContentInput = el.querySelector('[data-tpl-content]');
    const tplCancelBtn = el.querySelector('[data-tpl-cancel]');

    const closeTplForm = () => {
      tplForm.hidden = true;
      tplTitleInput.value = '';
      tplContentInput.value = '';
    };

    tplToggleBtn.addEventListener('click', () => {
      tplForm.hidden = !tplForm.hidden;
      if (!tplForm.hidden) {
        tplTitleInput.focus();
      }
    });
    tplCancelBtn.addEventListener('click', closeTplForm);
    tplForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const content = tplContentInput.value.replace(/\r\n/g, '\n');
      if (!content.trim()) {
        tplContentInput.focus();
        return;
      }
      const rawTitle = tplTitleInput.value.trim();
      const fallbackTitle = content.trim().split('\n')[0].slice(0, 28);
      const entry = {
        id: `tpl_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        title: rawTitle || fallbackTitle || '未命名範本',
        content,
        createdAt: Date.now()
      };
      templatesList = [entry, ...templatesList].slice(0, MAX_TEMPLATES);
      await saveTemplates();
      renderTemplates();
      closeTplForm();
      setFeedback('已儲存範本');
    });

    document.body.appendChild(el);
    drawerEl = el;
    return el;
  }

  // ---------- Tab 1a: Emoticons ----------
  function ensureEmoticons() {
    if (emoticonsBuilt || !drawerEl) return;
    emoticonsBuilt = true;
    const grid = drawerEl.querySelector('[data-emotion-grid]');
    const frag = document.createDocumentFragment();
    for (let i = 1; i <= EMOTION_COUNT; i++) {
      const url = `https://i2.bahamut.com.tw/editor/emotion/${i}.gif`;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'bb-ad-emotion-btn';
      btn.title = `表情 #${i}`;
      const img = document.createElement('img');
      img.loading = 'lazy';
      img.src = url;
      img.alt = '';
      btn.appendChild(img);
      btn.addEventListener('click', () => {
        void insertMediaUrl(url, { inline: true, emotionId: i, label: '表情符號' });
      });
      frag.appendChild(btn);
    }
    grid.appendChild(frag);
  }

  // ---------- Tab 1b: GIF (Klipy) ----------
  async function loadGifs({ query = '', reset = false } = {}) {
    if (!drawerEl || gifLoading) return;
    gifLoading = true;
    const grid = drawerEl.querySelector('[data-gif-grid]');
    const stateEl = drawerEl.querySelector('[data-gif-state]');
    const moreBtn = drawerEl.querySelector('[data-gif-more]');

    if (reset) {
      gifQuery = query;
      gifNext = '';
      grid.innerHTML = '';
      moreBtn.hidden = true;
      stateEl.hidden = false;
      stateEl.textContent = query ? `搜尋「${query}」GIF 中…` : '載入熱門 GIF 中…';
    }

    try {
      const params = new URLSearchParams({
        key: KLIPY_KEY,
        locale: 'zh_TW',
        country: 'TW',
        contentfilter: 'off',
        media_filter: 'tinygif,gif'
      });
      if (gifQuery) params.set('q', gifQuery);
      if (!reset && gifNext) params.set('pos', gifNext);

      const endpoint = gifQuery ? `${KLIPY_BASE}/search` : `${KLIPY_BASE}/featured`;
      const res = await fetch(`${endpoint}?${params.toString()}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const results = Array.isArray(data?.results) ? data.results : [];
      gifNext = typeof data?.next === 'string' ? data.next : '';
      gifLoadedOnce = true;

      if (reset && results.length === 0) {
        stateEl.hidden = false;
        stateEl.textContent = gifQuery ? `找不到「${gifQuery}」相關的 GIF` : '目前沒有可顯示的 GIF';
        moreBtn.hidden = true;
        return;
      }

      stateEl.hidden = true;
      const frag = document.createDocumentFragment();
      for (const item of results) {
        const previewUrl = item?.media_formats?.tinygif?.url || item?.media_formats?.gif?.url;
        const fullUrl = item?.media_formats?.gif?.url || previewUrl;
        if (!previewUrl || !fullUrl) continue;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'bb-ad-gif-tile';
        btn.title = '點擊插入 GIF';
        const img = document.createElement('img');
        img.loading = 'lazy';
        img.src = previewUrl;
        img.alt = '';
        btn.appendChild(img);
        btn.addEventListener('click', () => {
          void insertMediaUrl(fullUrl, { label: 'GIF' });
        });
        frag.appendChild(btn);
      }
      grid.appendChild(frag);
      moreBtn.hidden = !gifNext;
    } catch (_) {
      if (reset) {
        stateEl.hidden = false;
        stateEl.textContent = '載入 GIF 失敗，請稍後再試';
      }
    } finally {
      gifLoading = false;
    }
  }

  // ---------- Tab 1c: Stickers (Extended Recent + Favorites + < > Nav + Naming + Search) ----------
  function stickerKey(packId, sid) {
    return `${Number(packId)}:${String(sid).trim()}`;
  }

  function isStickerPackExpired(pack, now = Date.now()) {
    if (!pack) return true;
    const period = Number(pack.period);
    if (!Number.isFinite(period) || period <= 0) return false;
    const start = Number(pack.startTime);
    if (!Number.isFinite(start) || start <= 0) return false;
    return start + period < now;
  }

  function updatePackNavButtons() {
    if (!drawerEl) return;
    const strip = drawerEl.querySelector('[data-sticker-packs]');
    const prevBtn = drawerEl.querySelector('[data-pack-prev]');
    const nextBtn = drawerEl.querySelector('[data-pack-next]');
    if (!strip || !prevBtn || !nextBtn) return;
    const maxScroll = Math.max(0, strip.scrollWidth - strip.clientWidth);
    prevBtn.disabled = strip.scrollLeft <= 1;
    nextBtn.disabled = maxScroll <= 1 || strip.scrollLeft >= maxScroll - 1;
  }

  let renameBackdropEl = null;

  function openStickerRename(packId, sid, url) {
    closeStickerRename();
    if (!document.body) return;
    renamingSticker = { packId, sid, url };
    const currentName = stickerNamesMap[stickerKey(packId, sid)] || '';

    const backdrop = document.createElement('div');
    backdrop.className = 'bb-modal-backdrop bb-ad-rename-backdrop';
    backdrop.innerHTML = `
      <form class="bb-modal-surface bb-ad-rename-modal" role="dialog" aria-modal="true" aria-label="命名貼圖">
        <div class="bb-ad-rename-header">
          <h3>自訂貼圖名稱</h3>
          <button type="button" class="bb-ad-close" data-rename-cancel title="關閉 (Esc)" aria-label="關閉">✕</button>
        </div>
        <div class="bb-ad-rename-body">
          <div class="bb-ad-rename-preview">
            <img data-rename-thumb alt="" />
          </div>
          <input type="text" class="bb-ad-input" data-rename-input maxlength="30" placeholder="輸入方便搜尋的貼圖名稱（最多 30 字）" />
        </div>
        <div class="bb-ad-rename-footer">
          <button type="button" class="bb-ad-btn" data-rename-clear${currentName ? '' : ' hidden'}>清除名稱</button>
          <div class="bb-ad-rename-footer__right">
            <button type="button" class="bb-ad-btn" data-rename-cancel>取消</button>
            <button type="submit" class="bb-ad-btn bb-ad-btn--primary">儲存</button>
          </div>
        </div>
      </form>
    `;

    const form = backdrop.querySelector('.bb-ad-rename-modal');
    const thumb = backdrop.querySelector('[data-rename-thumb]');
    const input = backdrop.querySelector('[data-rename-input]');
    const clearBtn = backdrop.querySelector('[data-rename-clear]');
    thumb.src = url;
    input.value = currentName;

    const saveName = async (nextRaw) => {
      const key = stickerKey(packId, sid);
      const nextName = String(nextRaw || '').trim().slice(0, 30);
      if (nextName) {
        stickerNamesMap[key] = nextName;
      } else {
        delete stickerNamesMap[key];
      }
      const saveRes = await persistMirroredValue(
        STICKER_NAMES_KEY,
        STICKER_NAMES_META_KEY,
        STICKER_NAMES_MIRROR_KEY,
        stickerNamesMap
      );
      closeStickerRename();
      renderSelectedStickerPack();
      if (!saveRes.ok && saveRes.mirrored) {
        setFeedback('已暫存名稱（套件已重載，重整後將同步）');
      } else {
        setFeedback(nextName ? `已命名貼圖為「${nextName}」` : '已清除貼圖名稱');
      }
    };

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      void saveName(input.value);
    });
    clearBtn.addEventListener('click', () => {
      void saveName('');
    });
    backdrop.querySelectorAll('[data-rename-cancel]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        closeStickerRename();
      });
    });

    if (modal) {
      modal.bindBackdropDismiss(backdrop, closeStickerRename);
    } else {
      let mousedownOnBg = false;
      backdrop.addEventListener('mousedown', (e) => {
        e.stopPropagation();
        mousedownOnBg = e.target === backdrop;
      });
      backdrop.addEventListener('click', (e) => {
        e.stopPropagation();
        if (mousedownOnBg && e.target === backdrop) closeStickerRename();
        mousedownOnBg = false;
      });
    }
    attachWheelLock(backdrop);

    document.body.appendChild(backdrop);
    renameBackdropEl = backdrop;
    if (modal) {
      modal.openBackdrop(backdrop, {
        focusEl: input,
        selectText: true,
        ensureFocusRetryMs: 50
      });
      renameEscHandle?.markOpened();
    } else {
      // Force layout flush so visibility: visible is computed before calling focus()
      void backdrop.offsetWidth;
      backdrop.classList.add('bb-open');
      void backdrop.offsetWidth;
      input.focus();
      input.select();
      setTimeout(() => {
        if (renameBackdropEl === backdrop && document.activeElement !== input) {
          input.focus();
          input.select();
        }
      }, 50);
    }
  }

  function closeStickerRename() {
    renamingSticker = null;
    if (!renameBackdropEl) return;
    const target = renameBackdropEl;
    renameBackdropEl = null;
    if (modal) {
      modal.closeBackdrop(target, { removeOnClose: true, removeDelayMs: 180 });
    } else {
      target.classList.remove('bb-open');
      setTimeout(() => {
        if (target.isConnected) target.remove();
      }, 180);
    }
  }

  function readNativeRecentStickers() {
    try {
      const raw = JSON.parse(localStorage.getItem(RECENT_STICKERS_KEY) || '[]');
      return Array.isArray(raw) ? raw : [];
    } catch (_) {
      return [];
    }
  }

  function sanitizeStickerList(list, maxLen) {
    if (!Array.isArray(list)) return [];
    const seen = new Set();
    const out = [];
    for (const item of list) {
      if (!item || item.sticker_group == null || item.sticker_img == null) continue;
      const g = Number(item.sticker_group);
      const s = String(item.sticker_img).trim();
      const k = `${g}:${s}`;
      if (!Number.isFinite(g) || g <= 0 || !s || seen.has(k)) continue;
      seen.add(k);
      out.push({ sticker_group: g, sticker_img: s });
      if (out.length >= maxLen) break;
    }
    return out;
  }

  function sanitizeRecentList(list) {
    return sanitizeStickerList(list, MAX_RECENT_STICKERS);
  }

  function sanitizeFavoriteList(list) {
    return sanitizeStickerList(list, MAX_FAVORITE_STICKERS);
  }

  function areStickerListsEqual(a, b) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (a[i].sticker_group !== b[i].sticker_group || a[i].sticker_img !== b[i].sticker_img) {
        return false;
      }
    }
    return true;
  }

  function setFavoriteStickersCache(list) {
    const next = sanitizeFavoriteList(list);
    const changed = !areStickerListsEqual(next, favoriteStickersCache);
    favoriteStickersCache = next;
    favoriteStickerKeys = new Set(
      favoriteStickersCache.map((item) => stickerKey(item.sticker_group, item.sticker_img))
    );
    return changed;
  }

  function isStickerFavorited(packId, sid) {
    return favoriteStickerKeys.has(stickerKey(packId, sid));
  }

  function sanitizeStickerNames(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
    const out = {};
    for (const [k, v] of Object.entries(raw)) {
      if (typeof v === 'string' && v.trim()) {
        out[k] = v.trim().slice(0, 30);
      }
    }
    return out;
  }

  function toggleFavoriteSticker(packId, sid) {
    const g = Number(packId);
    const s = String(sid).trim();
    if (!Number.isFinite(g) || g <= 0 || !s) return { ok: false, favorited: false };
    const key = stickerKey(g, s);
    let favorited = false;
    if (favoriteStickerKeys.has(key)) {
      setFavoriteStickersCache(
        favoriteStickersCache.filter(
          (item) => stickerKey(item.sticker_group, item.sticker_img) !== key
        )
      );
      favorited = false;
    } else {
      if (favoriteStickersCache.length >= MAX_FAVORITE_STICKERS) {
        return { ok: false, favorited: false, reason: 'limit' };
      }
      setFavoriteStickersCache([{ sticker_group: g, sticker_img: s }, ...favoriteStickersCache]);
      favorited = true;
    }
    const persistPromise = persistMirroredValue(
      FAVORITE_STICKERS_KEY,
      FAVORITE_STICKERS_META_KEY,
      FAVORITE_STICKERS_MIRROR_KEY,
      favoriteStickersCache
    );
    return { ok: true, favorited, persistPromise };
  }

  async function loadStickerLocalData({ force = false } = {}) {
    if (stickerLocalLoaded && !force) return;
    if (stickerLocalPromise && !force) return stickerLocalPromise;
    stickerLocalPromise = (async () => {
      const res = await storageLocalGet([
        EXTENDED_RECENT_KEY,
        EXTENDED_RECENT_META_KEY,
        FAVORITE_STICKERS_KEY,
        FAVORITE_STICKERS_META_KEY,
        STICKER_NAMES_KEY,
        STICKER_NAMES_META_KEY
      ]);
      const nativeList = readNativeRecentStickers();
      const extList = reconcileMirroredValue(
        res,
        EXTENDED_RECENT_KEY,
        EXTENDED_RECENT_META_KEY,
        EXTENDED_RECENT_MIRROR_KEY,
        sanitizeRecentList
      );
      // Merge native top entries first so stickers clicked in native Bahamut UI appear in Recent
      recentStickersCache = sanitizeRecentList([...nativeList, ...extList]);
      const favList = reconcileMirroredValue(
        res,
        FAVORITE_STICKERS_KEY,
        FAVORITE_STICKERS_META_KEY,
        FAVORITE_STICKERS_MIRROR_KEY,
        sanitizeFavoriteList
      );
      setFavoriteStickersCache(favList);
      stickerNamesMap = reconcileMirroredValue(
        res,
        STICKER_NAMES_KEY,
        STICKER_NAMES_META_KEY,
        STICKER_NAMES_MIRROR_KEY,
        sanitizeStickerNames
      );
      stickerLocalLoaded = true;
    })().finally(() => {
      stickerLocalPromise = null;
    });
    return stickerLocalPromise;
  }

  function syncNativeRecentIntoCache() {
    const nativeList = readNativeRecentStickers();
    if (!nativeList.length) return false;
    const merged = sanitizeRecentList([...nativeList, ...recentStickersCache]);
    const changed =
      merged.length !== recentStickersCache.length ||
      merged.some(
        (item, idx) =>
          item.sticker_group !== recentStickersCache[idx]?.sticker_group ||
          item.sticker_img !== recentStickersCache[idx]?.sticker_img
      );
    if (changed) {
      recentStickersCache = merged;
      recentGridDirty = true;
    }
    return changed;
  }

  function recordRecentSticker(packId, stickerId) {
    const entry = { sticker_group: Number(packId), sticker_img: String(stickerId) };
    recentStickersCache = sanitizeRecentList([entry, ...recentStickersCache]);
    recentGridDirty = true;
    // Dual-write: extended list (up to 72) in chrome.storage.local + mirror + top 16 back to native localStorage
    void persistMirroredValue(
      EXTENDED_RECENT_KEY,
      EXTENDED_RECENT_META_KEY,
      EXTENDED_RECENT_MIRROR_KEY,
      recentStickersCache
    );
    try {
      localStorage.setItem(RECENT_STICKERS_KEY, JSON.stringify(recentStickersCache.slice(0, 16)));
    } catch (_) {}
  }

  function renderSelectedStickerPack({ preserveScroll = false } = {}) {
    if (!drawerEl || !stickerPacks) return;
    const strip = drawerEl.querySelector('[data-sticker-packs]');
    const headEl = drawerEl.querySelector('[data-sticker-head]');
    const titleEl = drawerEl.querySelector('[data-sticker-title]');
    const grid = drawerEl.querySelector('[data-sticker-grid]');
    const stateEl = drawerEl.querySelector('[data-sticker-state]');
    const scrollEl = drawerEl.querySelector('[data-subpanel="sticker"] .bb-ad-scroll');
    const prevScrollTop = preserveScroll && scrollEl ? scrollEl.scrollTop : 0;

    const q = stickerSearchQuery.toLowerCase();

    strip.querySelectorAll('.bb-ad-pack-btn').forEach((btn) => {
      btn.classList.toggle('is-active', !q && btn.dataset.packId === String(selectedPackId));
    });

    grid.innerHTML = '';
    stateEl.hidden = true;

    const ownedPacks = stickerAllPacks || stickerPacks;
    const validOwnedIds = new Set(ownedPacks.map((p) => String(p.id)));

    let items = [];
    if (q) {
      // Search across visible packs (plus favorited stickers from hidden packs by custom name)
      const namedMatches = [];
      const packMatches = [];
      const seen = new Set();
      for (const pack of stickerPacks) {
        const packNameMatch = (pack.name || '').toLowerCase().includes(q);
        for (const sid of pack.stickers || []) {
          const k = stickerKey(pack.id, sid);
          const customName = stickerNamesMap[k] || '';
          if (customName.toLowerCase().includes(q)) {
            if (!seen.has(k)) {
              seen.add(k);
              namedMatches.push({ packId: pack.id, sid, customName });
            }
          } else if (packNameMatch) {
            if (!seen.has(k)) {
              seen.add(k);
              packMatches.push({ packId: pack.id, sid, customName });
            }
          }
        }
      }
      for (const fav of favoriteStickersCache) {
        if (!validOwnedIds.has(String(fav.sticker_group))) continue;
        const k = stickerKey(fav.sticker_group, fav.sticker_img);
        if (seen.has(k)) continue;
        const customName = stickerNamesMap[k] || '';
        if (customName.toLowerCase().includes(q)) {
          seen.add(k);
          namedMatches.push({ packId: fav.sticker_group, sid: fav.sticker_img, customName });
        }
      }
      items = [...namedMatches, ...packMatches];
      headEl.hidden = false;
      titleEl.textContent = `搜尋「${stickerSearchQuery}」・${items.length} 張`;
      if (!items.length) {
        stateEl.hidden = false;
        stateEl.textContent = `找不到符合「${stickerSearchQuery}」的貼圖。對任一貼圖按右鍵或點 ✎ 即可自訂名稱！`;
        return;
      }
    } else if (selectedPackId === 'recent') {
      recentGridDirty = false;
      const limit = drawerSettings.recentStickerLimit;
      items = recentStickersCache
        .filter((r) => validOwnedIds.has(String(r.sticker_group)))
        .slice(0, limit)
        .map((r) => ({
          packId: r.sticker_group,
          sid: r.sticker_img,
          customName: stickerNamesMap[stickerKey(r.sticker_group, r.sticker_img)] || ''
        }));
      headEl.hidden = false;
      titleEl.textContent = `最近使用（${items.length} / ${limit}）`;
      if (!items.length) {
        stateEl.hidden = false;
        stateEl.textContent = '尚無最近使用的貼圖，請從上方切換貼圖包。';
        return;
      }
    } else if (selectedPackId === 'favorites') {
      items = favoriteStickersCache
        .filter((r) => validOwnedIds.has(String(r.sticker_group)))
        .map((r) => ({
          packId: r.sticker_group,
          sid: r.sticker_img,
          customName: stickerNamesMap[stickerKey(r.sticker_group, r.sticker_img)] || ''
        }));
      headEl.hidden = false;
      titleEl.textContent = `最愛貼圖（${items.length} / ${MAX_FAVORITE_STICKERS}）`;
      if (!items.length) {
        stateEl.hidden = false;
        stateEl.textContent = '尚未收藏任何貼圖，點擊貼圖右上角 ★ 即可加入最愛。';
        return;
      }
    } else {
      const pack = stickerPacks.find((p) => String(p.id) === String(selectedPackId));
      if (!pack) return;
      headEl.hidden = false;
      titleEl.textContent = pack.name || `貼圖包 #${pack.id}`;
      items = (pack.stickers || []).map((sid) => ({
        packId: pack.id,
        sid,
        customName: stickerNamesMap[stickerKey(pack.id, sid)] || ''
      }));
    }

    const frag = document.createDocumentFragment();
    for (const { packId, sid, customName } of items) {
      const url = `https://im.bahamut.com.tw/sticker/${packId}/${sid}.png`;
      const favorited = isStickerFavorited(packId, sid);
      const tile = document.createElement('div');
      tile.className = customName ? 'bb-ad-sticker-btn is-named' : 'bb-ad-sticker-btn';
      tile.dataset.stickerKey = stickerKey(packId, sid);
      tile.setAttribute('role', 'button');
      tile.setAttribute('tabindex', '0');
      tile.title = customName
        ? `${customName}（點擊插入・★ 最愛・右鍵改名）`
        : '點擊插入貼圖（★ 最愛・右鍵命名）';

      const img = document.createElement('img');
      img.loading = 'lazy';
      img.src = url;
      img.alt = customName || '';
      tile.appendChild(img);

      if (customName) {
        const nameEl = document.createElement('span');
        nameEl.className = 'bb-ad-sticker-name';
        nameEl.textContent = customName;
        tile.appendChild(nameEl);
      }

      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'bb-ad-sticker-edit';
      editBtn.title = customName ? `重新命名「${customName}」` : '幫貼圖命名';
      editBtn.setAttribute('aria-label', '命名貼圖');
      editBtn.textContent = '✎';
      editBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        openStickerRename(packId, sid, url);
      });
      tile.appendChild(editBtn);

      const favBtn = document.createElement('button');
      favBtn.type = 'button';
      favBtn.className = favorited ? 'bb-ad-sticker-fav is-favorited' : 'bb-ad-sticker-fav';
      favBtn.title = favorited ? '從最愛移除' : '加入最愛';
      favBtn.setAttribute('aria-label', favorited ? '從最愛移除' : '加入最愛');
      favBtn.setAttribute('aria-pressed', String(favorited));
      favBtn.innerHTML = STICKER_STAR_ICON;
      favBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const res = toggleFavoriteSticker(packId, sid);
        if (!res.ok) {
          if (res.reason === 'limit') {
            setFeedback(`最愛貼圖已達上限（${MAX_FAVORITE_STICKERS} 張）`);
          }
          return;
        }
        setFeedback(res.favorited ? '已加入最愛' : '已從最愛移除');
        void res.persistPromise?.then((persistRes) => {
          if (persistRes && !persistRes.ok && persistRes.mirrored) {
            setFeedback('已暫存本機（套件已重載，重整後將同步）');
          }
        });
        if (!q && selectedPackId === 'favorites') {
          renderSelectedStickerPack({ preserveScroll: true });
        } else {
          favBtn.classList.toggle('is-favorited', res.favorited);
          favBtn.title = res.favorited ? '從最愛移除' : '加入最愛';
          favBtn.setAttribute('aria-label', res.favorited ? '從最愛移除' : '加入最愛');
          favBtn.setAttribute('aria-pressed', String(res.favorited));
        }
      });
      tile.appendChild(favBtn);

      const triggerInsert = () => {
        recordRecentSticker(packId, sid);
        void insertMediaUrl(url, { label: customName ? `貼圖「${customName}」` : '貼圖' });
      };

      tile.addEventListener('click', triggerInsert);
      tile.addEventListener('keydown', (e) => {
        if (e.target !== tile) return;
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          triggerInsert();
        }
      });
      tile.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        openStickerRename(packId, sid, url);
      });

      frag.appendChild(tile);
    }
    grid.appendChild(frag);
    if (preserveScroll && scrollEl) {
      scrollEl.scrollTop = prevScrollTop;
    }
  }

  async function loadStickers() {
    if (!drawerEl || stickerLoading || stickerPacks !== null) return;
    stickerLoading = true;
    const packBar = drawerEl.querySelector('[data-sticker-pack-bar]');
    const strip = drawerEl.querySelector('[data-sticker-packs]');
    const stateEl = drawerEl.querySelector('[data-sticker-state]');
    stateEl.hidden = false;
    stateEl.textContent = '載入我的貼圖中…';

    try {
      const [res] = await Promise.all([
        fetch('https://api.gamer.com.tw/sticker/v1/my_stickers.php', { credentials: 'include' }),
        loadStickerLocalData()
      ]);
      const json = await res.json();
      if (json?.error) {
        stateEl.textContent = json.error.message || '請先登入巴哈姆特以載入貼圖';
        return;
      }
      const rawList = Array.isArray(json?.data?.list) ? json.data.list : [];
      const activeOwned = rawList.filter((p) => p && !isStickerPackExpired(p));
      const list = activeOwned.filter((p) => p.visible !== false);
      stickerAllPacks = activeOwned;
      stickerPacks = list;
      if (!activeOwned.length) {
        stateEl.textContent = '尚未擁有任何貼圖包';
        return;
      }

      strip.innerHTML = '';

      // Leading actions: 商店, 設定, 最近使用 (clock), 最愛貼圖 (star)
      const storeLink = document.createElement('a');
      storeLink.className = 'bb-ad-pack-link';
      storeLink.href = 'https://home.gamer.com.tw/sticker_store.php';
      storeLink.target = '_blank';
      storeLink.rel = 'noopener noreferrer';
      storeLink.title = '貼圖商店';
      storeLink.setAttribute('aria-label', '貼圖商店');
      storeLink.innerHTML = STORE_ICON;
      strip.appendChild(storeLink);

      const settingsLink = document.createElement('a');
      settingsLink.className = 'bb-ad-pack-link';
      settingsLink.href = 'https://home.gamer.com.tw/setting/sticker_reorder.php';
      settingsLink.target = '_blank';
      settingsLink.rel = 'noopener noreferrer';
      settingsLink.title = '貼圖設定與排序';
      settingsLink.setAttribute('aria-label', '貼圖設定與排序');
      settingsLink.innerHTML = SETTINGS_ICON;
      strip.appendChild(settingsLink);

      const recentBtn = document.createElement('button');
      recentBtn.type = 'button';
      recentBtn.className = 'bb-ad-pack-btn';
      recentBtn.dataset.packId = 'recent';
      recentBtn.title = '最近使用';
      recentBtn.setAttribute('aria-label', '最近使用');
      recentBtn.innerHTML = RECENT_CLOCK_ICON;
      recentBtn.addEventListener('click', () => {
        selectedPackId = 'recent';
        stickerSearchQuery = '';
        const searchEl = drawerEl.querySelector('[data-sticker-search]');
        if (searchEl) searchEl.value = '';
        renderSelectedStickerPack();
      });
      strip.appendChild(recentBtn);

      const favTabBtn = document.createElement('button');
      favTabBtn.type = 'button';
      favTabBtn.className = 'bb-ad-pack-btn bb-ad-pack-btn--favorites';
      favTabBtn.dataset.packId = 'favorites';
      favTabBtn.title = '最愛貼圖';
      favTabBtn.setAttribute('aria-label', '最愛貼圖');
      favTabBtn.innerHTML = FAVORITE_TAB_ICON;
      favTabBtn.addEventListener('click', () => {
        selectedPackId = 'favorites';
        stickerSearchQuery = '';
        const searchEl = drawerEl.querySelector('[data-sticker-search]');
        if (searchEl) searchEl.value = '';
        renderSelectedStickerPack();
      });
      strip.appendChild(favTabBtn);

      for (const pack of list) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'bb-ad-pack-btn';
        btn.dataset.packId = String(pack.id);
        btn.title = pack.name || `貼圖包 #${pack.id}`;
        const img = document.createElement('img');
        img.loading = 'lazy';
        img.src = `https://im.bahamut.com.tw/sticker/${pack.id}/sticker_${pack.id}.png`;
        img.alt = '';
        btn.appendChild(img);
        btn.addEventListener('click', () => {
          selectedPackId = String(pack.id);
          stickerSearchQuery = '';
          const searchEl = drawerEl.querySelector('[data-sticker-search]');
          if (searchEl) searchEl.value = '';
          renderSelectedStickerPack();
        });
        strip.appendChild(btn);
      }
      packBar.hidden = false;
      requestAnimationFrame(updatePackNavButtons);

      const hasRecent = recentStickersCache.length > 0;
      selectedPackId = hasRecent ? 'recent' : (list.length ? String(list[0].id) : 'favorites');
      renderSelectedStickerPack();
    } catch (_) {
      stateEl.textContent = '載入貼圖失敗，請確認已登入巴哈姆特';
    } finally {
      stickerLoading = false;
    }
  }

  // ---------- Tab 2: 小屋圖片 (truth_image_list.php) ----------
  async function loadHomeImages() {
    if (!drawerEl || homeLoading || !homeHasMore) return;
    homeLoading = true;
    const grid = drawerEl.querySelector('[data-home-grid]');
    const stateEl = drawerEl.querySelector('[data-home-state]');
    const moreBtn = drawerEl.querySelector('[data-home-more]');

    if (!homeLoadedOnce) {
      stateEl.hidden = false;
      stateEl.textContent = '載入小屋圖片中…';
    }
    moreBtn.disabled = true;

    try {
      const res = await fetch(`https://api.gamer.com.tw/ajax/common/truth_image_list.php?p=${homePage}`, {
        credentials: 'include'
      });
      const data = await res.json();
      if (data && !Array.isArray(data) && data.code === 0) {
        if (data.message === 'ERR_NOLOGIN') {
          stateEl.hidden = false;
          stateEl.textContent = '請先登入巴哈姆特以檢視小屋圖片';
          homeHasMore = false;
          moreBtn.hidden = true;
          return;
        }
        if (data.message === 'ERR_EMPTY') {
          homeHasMore = false;
          moreBtn.hidden = true;
          if (!homeLoadedOnce) {
            stateEl.hidden = false;
            stateEl.textContent = '小屋目前沒有已上傳的圖片';
          }
          return;
        }
      }

      const list = Array.isArray(data) ? data : [];
      homeLoadedOnce = true;
      homePage += 1;
      homeHasMore = list.length >= 16;

      if (!list.length && grid.children.length === 0) {
        stateEl.hidden = false;
        stateEl.textContent = '小屋目前沒有已上傳的圖片';
        moreBtn.hidden = true;
        return;
      }

      stateEl.hidden = true;
      const frag = document.createDocumentFragment();
      for (const item of list) {
        if (!item?.url) continue;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'bb-ad-img-tile';
        btn.title = '點擊插入小屋圖片';
        const img = document.createElement('img');
        img.loading = 'lazy';
        img.src = item.thumb_url || item.url;
        img.alt = '';
        const overlay = document.createElement('span');
        overlay.className = 'bb-ad-img-tile__overlay';
        overlay.textContent = '插入';
        btn.append(img, overlay);
        btn.addEventListener('click', () => {
          void insertMediaUrl(item.url, { label: '小屋圖片' });
        });
        frag.appendChild(btn);
      }
      grid.appendChild(frag);
      moreBtn.hidden = !homeHasMore;
    } catch (_) {
      if (!homeLoadedOnce) {
        stateEl.hidden = false;
        stateEl.textContent = '載入小屋圖片失敗，請稍後再試';
      }
    } finally {
      homeLoading = false;
      moreBtn.disabled = false;
    }
  }

  // ---------- Tab 3: 快取圖片 (Insert-Only) ----------
  function renderCacheMore() {
    if (!drawerEl) return;
    const grid = drawerEl.querySelector('[data-cache-grid]');
    const stateEl = drawerEl.querySelector('[data-cache-state]');
    const moreBtn = drawerEl.querySelector('[data-cache-more]');

    if (!cacheList.length) {
      grid.innerHTML = '';
      stateEl.hidden = false;
      stateEl.textContent = '還沒有快取圖片。在編輯框貼上或拖曳圖片上傳後，會自動儲存在這裡供快速插入。';
      moreBtn.hidden = true;
      return;
    }

    stateEl.hidden = true;
    const slice = cacheList.slice(cacheShown, cacheShown + CACHE_PAGE_SIZE);
    const frag = document.createDocumentFragment();
    for (const item of slice) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'bb-ad-img-tile';
      btn.title = '點擊插入快取圖片';
      const img = document.createElement('img');
      img.loading = 'lazy';
      img.src = item.url;
      img.alt = '';
      const overlay = document.createElement('span');
      overlay.className = 'bb-ad-img-tile__overlay';
      overlay.textContent = '插入';
      btn.append(img, overlay);
      btn.addEventListener('click', () => {
        void insertMediaUrl(item.url, { label: '快取圖片' });
      });
      frag.appendChild(btn);
    }
    grid.appendChild(frag);
    cacheShown = Math.min(cacheShown + CACHE_PAGE_SIZE, cacheList.length);
    moreBtn.hidden = cacheShown >= cacheList.length;
  }

  async function refreshCacheImages() {
    if (!drawerEl) return;
    const grid = drawerEl.querySelector('[data-cache-grid]');
    grid.innerHTML = '';
    cacheShown = 0;
    try {
      cacheList = historyStore ? await historyStore.load() : [];
    } catch (_) {
      cacheList = [];
    }
    renderCacheMore();
  }

  // ---------- Tab 4: 範本 (Custom User Text Templates) ----------
  function sanitizeTemplates(raw) {
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((item) => item && typeof item.content === 'string' && item.content.trim())
      .slice(0, MAX_TEMPLATES)
      .map((item) => ({
        id: typeof item.id === 'string' && item.id ? item.id : `tpl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        title: typeof item.title === 'string' && item.title.trim() ? item.title.trim().slice(0, 60) : item.content.trim().split('\n')[0].slice(0, 28),
        content: item.content,
        createdAt: Number(item.createdAt) || Date.now()
      }));
  }

  async function loadTemplates() {
    const res = await storageLocalGet([TEMPLATES_KEY, TEMPLATES_META_KEY]);
    templatesList = reconcileMirroredValue(
      res,
      TEMPLATES_KEY,
      TEMPLATES_META_KEY,
      TEMPLATES_MIRROR_KEY,
      sanitizeTemplates
    );
    templatesLoaded = true;
    renderTemplates();
  }

  async function saveTemplates() {
    const res = await persistMirroredValue(
      TEMPLATES_KEY,
      TEMPLATES_META_KEY,
      TEMPLATES_MIRROR_KEY,
      templatesList
    );
    if (!res.ok && res.mirrored) {
      setFeedback('已暫存範本（套件已重載，重整後將同步）');
    }
  }

  function renderTemplates() {
    if (!drawerEl) return;
    const listEl = drawerEl.querySelector('[data-tpl-list]');
    const emptyEl = drawerEl.querySelector('[data-tpl-empty]');
    const countEl = drawerEl.querySelector('[data-tpl-count]');

    countEl.textContent = `共 ${templatesList.length} 個範本`;
    listEl.innerHTML = '';
    emptyEl.hidden = templatesList.length > 0;

    const frag = document.createDocumentFragment();
    for (const tpl of templatesList) {
      const card = document.createElement('div');
      card.className = 'bb-ad-tpl-card';
      card.setAttribute('role', 'button');
      card.setAttribute('tabindex', '0');
      card.title = '點擊插入此範本';

      const main = document.createElement('div');
      main.className = 'bb-ad-tpl-card__main';

      const title = document.createElement('div');
      title.className = 'bb-ad-tpl-card__title';
      title.textContent = tpl.title;

      const preview = document.createElement('div');
      preview.className = 'bb-ad-tpl-card__preview';
      preview.textContent = tpl.content;

      main.append(title, preview);

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'bb-ad-tpl-card__del';
      delBtn.title = '刪除此範本';
      delBtn.setAttribute('aria-label', '刪除範本');
      delBtn.textContent = '✕';
      delBtn.addEventListener('click', async (e) => {
        e.stopPropagation();
        templatesList = templatesList.filter((item) => item.id !== tpl.id);
        await saveTemplates();
        renderTemplates();
        setFeedback('已刪除範本');
      });

      card.addEventListener('click', () => {
        void insertPlainText(tpl.content, `範本「${tpl.title}」`);
      });
      card.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          void insertPlainText(tpl.content, `範本「${tpl.title}」`);
        }
      });

      card.append(main, delBtn);
      frag.appendChild(card);
    }
    listEl.appendChild(frag);
  }

  // ---------- Tab & Drawer Controls ----------
  function persistTabState() {
    const state = normalizeTabState({ tab: activeTab, symbolSub: activeSymbolSub });
    writeCachedTabState(state);
    void storageLocalSet({ [TAB_STATE_KEY]: state }).catch(() => {});
  }

  function switchSymbolSub(sub, { persist = true } = {}) {
    const nextSub = VALID_SYMBOL_SUBS.has(sub) ? sub : 'emoticon';
    activeSymbolSub = nextSub;
    if (persist) {
      userSelectedSymbolSub = true;
      persistTabState();
    }
    if (!drawerEl) return;
    drawerEl.querySelectorAll('.bb-ad-subtab').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.sub === nextSub);
    });
    drawerEl.querySelectorAll('[data-subpanel]').forEach((panel) => {
      panel.hidden = panel.dataset.subpanel !== nextSub;
    });
    if (nextSub === 'emoticon') ensureEmoticons();
    else if (nextSub === 'gif' && !gifLoadedOnce) void loadGifs({ query: gifQuery, reset: true });
    else if (nextSub === 'sticker') {
      if (stickerPacks !== null) {
        syncNativeRecentIntoCache();
        if (recentGridDirty && selectedPackId === 'recent' && !stickerSearchQuery) {
          renderSelectedStickerPack();
        }
      } else {
        void loadStickers();
      }
    }
  }

  function switchTab(tab, { persist = true } = {}) {
    const nextTab = VALID_TABS.has(tab) ? tab : 'symbols';
    activeTab = nextTab;
    if (persist) {
      userSelectedTab = true;
      persistTabState();
    }
    if (!drawerEl) return;
    drawerEl.querySelectorAll('.bb-ad-tab').forEach((btn) => {
      const active = btn.dataset.tab === nextTab;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', String(active));
    });
    drawerEl.querySelectorAll('[data-panel]').forEach((panel) => {
      panel.hidden = panel.dataset.panel !== nextTab;
    });

    if (nextTab === 'symbols') switchSymbolSub(activeSymbolSub, { persist: false });
    else if (nextTab === 'home' && !homeLoadedOnce) void loadHomeImages();
    else if (nextTab === 'cache') void refreshCacheImages();
    else if (nextTab === 'templates') {
      if (!templatesLoaded) void loadTemplates();
      else renderTemplates();
    }
  }

  let activeTriggerEl = null;

  function syncTriggerActiveState() {
    document.querySelectorAll('.bb-drawer-qr-btn, .bb-drawer-comment-btn').forEach((btn) => {
      btn.classList.toggle('is-active', Boolean(isOpen && btn === activeTriggerEl));
    });
  }

  function openDrawer({ tab = null, triggerEl = null } = {}) {
    if (!drawerSettings.enabled) return;
    closeStickerWheel();
    const el = ensureDrawer();
    if (!el) return;
    isOpen = true;
    drawerEscHandle?.markOpened();
    activeTriggerEl = triggerEl || activeTriggerEl;
    updateTargetPill();
    switchTab(tab || activeTab, { persist: false });
    requestAnimationFrame(() => {
      if (isOpen && drawerEl) {
        drawerEl.classList.add('bb-open');
      }
    });
    syncTriggerActiveState();
  }

  function closeDrawer() {
    closeStickerRename();
    isOpen = false;
    activeTriggerEl = null;
    if (drawerEl) {
      drawerEl.classList.remove('bb-open');
    }
    syncTriggerActiveState();
  }

  function toggleDrawer(opts = {}) {
    if (isOpen && (!opts.triggerEl || opts.triggerEl === activeTriggerEl)) {
      closeDrawer();
    } else {
      openDrawer(opts);
    }
  }

  // ---------- Favorite Sticker Arc Wheel (Comment Input Floating Carousel) ----------
  const WHEEL_PROFILES = Object.freeze({
    wide: Object.freeze({
      mode: 'wide',
      halfSlots: 3, // 7 visible: center + 3 left + 3 right
      renderHalf: 4,
      bubbleSize: 64,
      radius: 700,
      stepDeg: 6.9,
      stageW: 580,
      stageH: 132,
      peakY: 36,
      stepClick: 3
    }),
    compact: Object.freeze({
      mode: 'compact',
      halfSlots: 2, // 5 visible: center + 2 left + 2 right
      renderHalf: 3,
      bubbleSize: 58,
      radius: 420,
      stepDeg: 10.2,
      stageW: 364,
      stageH: 114,
      peakY: 32,
      stepClick: 2
    })
  });

  let wheelEl = null;
  let wheelOpen = false;
  let wheelTextarea = null;
  let wheelAnchorEl = null;
  let wheelResizeObserver = null;
  let wheelItems = [];
  let wheelLoadedCount = 0;
  let wheelCurrentPos = 0;
  let wheelTargetPos = 0;
  let wheelProfile = WHEEL_PROFILES.wide;
  let wheelRafId = 0;
  let wheelPosRafId = 0;
  let wheelHoveredName = '';
  const wheelNodeMap = new Map(); // index -> HTMLButtonElement

  function getCommentTextareaFrom(el) {
    if (!(el instanceof HTMLTextAreaElement) || el.readOnly || el.disabled) return null;
    if (el.closest('.bb-asset-drawer')) return null;
    if (!el.matches('.reply-input textarea.content-edit')) return null;
    return el;
  }

  function getFavoriteWheelItems() {
    let list = favoriteStickersCache;
    if (Array.isArray(stickerAllPacks)) {
      const validIds = new Set(stickerAllPacks.map((p) => String(p.id)));
      list = list.filter((r) => validIds.has(String(r.sticker_group)));
    }
    return list.map((r) => ({
      packId: r.sticker_group,
      sid: r.sticker_img,
      key: stickerKey(r.sticker_group, r.sticker_img),
      url: `https://im.bahamut.com.tw/sticker/${r.sticker_group}/${r.sticker_img}.png`,
      customName: stickerNamesMap[stickerKey(r.sticker_group, r.sticker_img)] || ''
    }));
  }

  function resolveWheelProfile(anchorWidth) {
    const usable = Math.min(anchorWidth || 0, window.innerWidth - 24);
    return usable >= 540 ? WHEEL_PROFILES.wide : WHEEL_PROFILES.compact;
  }

  function clearWheelNodes() {
    for (const node of wheelNodeMap.values()) {
      node.remove();
    }
    wheelNodeMap.clear();
  }

  function ensureWheelLoadedForTarget() {
    if (!wheelItems.length) return false;
    const needed = Math.ceil(wheelTargetPos) + WHEEL_PREFETCH_MARGIN + 1;
    if (needed > wheelLoadedCount && wheelLoadedCount < wheelItems.length) {
      const batches = Math.ceil((needed - wheelLoadedCount) / WHEEL_LOAD_BATCH);
      wheelLoadedCount = Math.min(wheelItems.length, wheelLoadedCount + batches * WHEEL_LOAD_BATCH);
      if (wheelEl) wheelEl.dataset.swLoaded = String(wheelLoadedCount);
      return true;
    }
    return false;
  }

  function updateWheelMetaBar() {
    if (!wheelEl) return;
    const metaEl = wheelEl.querySelector('[data-sw-meta]');
    const prevBtn = wheelEl.querySelector('[data-sw-prev]');
    const nextBtn = wheelEl.querySelector('[data-sw-next]');
    const total = wheelItems.length;
    const centerIdx = total > 0 ? Math.min(total - 1, Math.max(0, Math.round(wheelTargetPos))) : 0;

    if (metaEl) {
      if (wheelHoveredName) {
        metaEl.textContent = `★ ${wheelHoveredName}`;
      } else {
        metaEl.textContent = `★ 最愛 ${centerIdx + 1} / ${total}`;
      }
    }
    if (prevBtn) prevBtn.disabled = wheelTargetPos <= 0.01;
    if (nextBtn) nextBtn.disabled = total <= 1 || wheelTargetPos >= total - 1 - 0.01;
    wheelEl.dataset.swTotal = String(total);
    wheelEl.dataset.swLoaded = String(wheelLoadedCount);
    wheelEl.dataset.swCenter = String(centerIdx);
  }

  function createWheelBubble(idx, item) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'bb-sw-item';
    btn.dataset.swIdx = String(idx);
    btn.dataset.stickerKey = item.key;
    btn.title = item.customName ? `${item.customName}（點擊插入）` : '點擊插入最愛貼圖';
    btn.setAttribute('aria-label', item.customName ? `插入貼圖 ${item.customName}` : '插入最愛貼圖');

    const inner = document.createElement('span');
    inner.className = 'bb-sw-item-inner';

    const img = document.createElement('img');
    img.src = item.url;
    img.alt = item.customName || '';
    img.draggable = false;
    inner.appendChild(img);
    btn.appendChild(inner);

    btn.addEventListener('mousedown', (e) => {
      e.preventDefault();
    });
    btn.addEventListener('mouseenter', () => {
      wheelHoveredName = item.customName || '';
      if (wheelHoveredName) updateWheelMetaBar();
    });
    btn.addEventListener('mouseleave', () => {
      if (wheelHoveredName) {
        wheelHoveredName = '';
        updateWheelMetaBar();
      }
    });
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (wheelDragMoved) return;
      if (!wheelTextarea || !wheelTextarea.isConnected) {
        closeStickerWheel();
        return;
      }
      insertTextareaValue(wheelTextarea, `${item.url} `);
      recordRecentSticker(item.packId, item.sid);
      inner.classList.remove('is-picked');
      void inner.offsetWidth;
      inner.classList.add('is-picked');
    });

    return btn;
  }

  function renderWheelFrame() {
    if (!wheelEl || !wheelOpen) return;
    const stage = wheelEl.querySelector('[data-sw-stage]');
    if (!stage) return;

    const p = wheelProfile;
    const total = wheelItems.length;
    if (!total) {
      clearWheelNodes();
      return;
    }

    const minIdx = Math.max(0, Math.floor(wheelCurrentPos) - p.renderHalf);
    const maxIdx = Math.min(wheelLoadedCount - 1, Math.ceil(wheelCurrentPos) + p.renderHalf);

    // Prune bubbles outside the active sliding window
    for (const [idx, node] of wheelNodeMap.entries()) {
      if (idx < minIdx || idx > maxIdx) {
        node.remove();
        wheelNodeMap.delete(idx);
      }
    }

    const centerX = p.stageW / 2;
    const halfB = p.bubbleSize / 2;
    const stepRad = (p.stepDeg * Math.PI) / 180;

    for (let idx = minIdx; idx <= maxIdx; idx++) {
      const item = wheelItems[idx];
      if (!item) continue;
      let node = wheelNodeMap.get(idx);
      if (!node) {
        node = createWheelBubble(idx, item);
        wheelNodeMap.set(idx, node);
        stage.appendChild(node);
      }

      const rel = idx - wheelCurrentPos;
      const absRel = Math.abs(rel);
      const theta = rel * stepRad;
      const x = p.radius * Math.sin(theta);
      const dropY = p.radius * (1 - Math.cos(theta));

      // Smooth scale: peak 1.08~1.10 at center, gently tapering along outer arc
      const scale = Math.max(0.7, 1.08 - absRel * 0.075);

      // Smooth opacity: crisp across visible halfSlots, smooth fade out in buffer slot
      let opacity = 1;
      if (absRel > p.halfSlots) {
        opacity = Math.max(0, 1 - (absRel - p.halfSlots) / 0.85);
      } else if (absRel > p.halfSlots - 1) {
        opacity = 1 - (absRel - (p.halfSlots - 1)) * 0.12;
      }

      const px = (centerX + x - halfB).toFixed(2);
      const py = (p.peakY + dropY - halfB).toFixed(2);
      node.style.transform = `translate3d(${px}px, ${py}px, 0) scale(${scale.toFixed(3)})`;
      node.style.opacity = opacity.toFixed(3);
      node.style.zIndex = String(20 - Math.min(18, Math.round(absRel * 4)));
      node.style.pointerEvents = opacity > 0.15 ? 'auto' : 'none';
      node.classList.toggle('is-center', absRel < 0.48);
    }
  }

  function scheduleWheelAnimation() {
    if (wheelRafId) return;
    const step = () => {
      wheelRafId = 0;
      if (!wheelOpen) return;
      const diff = wheelTargetPos - wheelCurrentPos;
      if (Math.abs(diff) < 0.004) {
        wheelCurrentPos = wheelTargetPos;
        renderWheelFrame();
        return;
      }
      wheelCurrentPos += diff * 0.24;
      renderWheelFrame();
      wheelRafId = requestAnimationFrame(step);
    };
    wheelRafId = requestAnimationFrame(step);
  }

  function scrollWheelBy(deltaSlots) {
    if (!wheelOpen || !wheelItems.length) return;
    const maxPos = Math.max(0, wheelItems.length - 1);
    const next = Math.min(maxPos, Math.max(0, wheelTargetPos + deltaSlots));
    if (Math.abs(next - wheelTargetPos) < 0.0001) return;
    wheelTargetPos = next;
    ensureWheelLoadedForTarget();
    updateWheelMetaBar();
    scheduleWheelAnimation();
  }

  let wheelDragActive = false;
  let wheelDragStartX = 0;
  let wheelDragStartPos = 0;
  let wheelDragMoved = false;
  let wheelWindowListenersBound = false;

  function ensureStickerWheel() {
    if (wheelEl && wheelEl.isConnected) return wheelEl;
    if (!document.body) return null;

    const el = document.createElement('div');
    el.className = 'bb-sticker-wheel';
    el.setAttribute('role', 'region');
    el.setAttribute('aria-label', '最愛貼圖輪盤');
    el.hidden = true;
    el.innerHTML = `
      <div class="bb-sw-stage" data-sw-stage></div>
      <div class="bb-sw-bar" data-sw-bar>
        <button type="button" class="bb-sw-nav" data-sw-prev title="往前捲動" aria-label="往前捲動">‹</button>
        <span class="bb-sw-meta" data-sw-meta>★ 最愛</span>
        <button type="button" class="bb-sw-nav" data-sw-next title="往後捲動" aria-label="往後捲動">›</button>
        <button type="button" class="bb-sw-close" data-sw-close title="暫時隱藏輪盤 (Esc)" aria-label="隱藏輪盤">✕</button>
      </div>
    `;

    const stage = el.querySelector('[data-sw-stage]');
    const bar = el.querySelector('[data-sw-bar]');
    stage.addEventListener('mousedown', (e) => {
      e.preventDefault();
    });
    bar.addEventListener('mousedown', (e) => {
      e.preventDefault();
    });

    el.querySelector('[data-sw-prev]').addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      scrollWheelBy(-wheelProfile.stepClick);
    });
    el.querySelector('[data-sw-next]').addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      scrollWheelBy(wheelProfile.stepClick);
    });
    el.querySelector('[data-sw-close]').addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      closeStickerWheel();
    });

    // Wheel scrolling anywhere on bubbles or control bar rotates the arc without scrolling background page
    el.addEventListener(
      'wheel',
      (e) => {
        if (!wheelOpen) return;
        e.preventDefault();
        e.stopPropagation();
        const primary = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
        if (!primary) return;
        // Normalize mouse wheel notches (~100px) to ~1.1 slots and fine trackpad deltas smoothly
        const step = Math.sign(primary) * Math.min(2.6, Math.max(0.35, Math.abs(primary) / 88));
        scrollWheelBy(step);
      },
      { passive: false }
    );

    // Horizontal pointer drag on bubbles to spin the wheel smoothly
    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || !(e.target instanceof Element)) return;
      if (!e.target.closest('.bb-sw-item')) return;
      wheelDragActive = true;
      wheelDragMoved = false;
      wheelDragStartX = e.clientX;
      wheelDragStartPos = wheelTargetPos;
    });
    if (!wheelWindowListenersBound) {
      wheelWindowListenersBound = true;
      window.addEventListener('pointermove', (e) => {
        if (!wheelDragActive || !wheelOpen) return;
        const dx = e.clientX - wheelDragStartX;
        if (!wheelDragMoved && Math.abs(dx) >= 8) {
          wheelDragMoved = true;
          wheelEl?.classList.add('is-dragging');
        }
        if (wheelDragMoved) {
          const pxPerSlot = wheelProfile.mode === 'wide' ? 84 : 74;
          const maxPos = Math.max(0, wheelItems.length - 1);
          wheelTargetPos = Math.min(maxPos, Math.max(0, wheelDragStartPos - dx / pxPerSlot));
          ensureWheelLoadedForTarget();
          updateWheelMetaBar();
          scheduleWheelAnimation();
        }
      });
      const endDrag = () => {
        if (!wheelDragActive) return;
        wheelDragActive = false;
        wheelEl?.classList.remove('is-dragging');
        if (wheelDragMoved) {
          wheelTargetPos = Math.round(wheelTargetPos);
          ensureWheelLoadedForTarget();
          updateWheelMetaBar();
          scheduleWheelAnimation();
          setTimeout(() => {
            wheelDragMoved = false;
          }, 40);
        }
      };
      window.addEventListener('pointerup', endDrag);
      window.addEventListener('pointercancel', endDrag);
    }

    document.body.appendChild(el);
    wheelEl = el;
    return el;
  }

  function updateWheelPosition() {
    if (!wheelOpen || !wheelEl || !wheelTextarea || !wheelAnchorEl) return;
    if (!wheelTextarea.isConnected || !wheelAnchorEl.isConnected) {
      closeStickerWheel();
      return;
    }

    // Close if preview dialog / wall card is closed or inactive
    const dialogBackdrop = wheelTextarea.closest('.bb-notice-dialog-backdrop');
    if (dialogBackdrop && !dialogBackdrop.classList.contains('bb-open')) {
      closeStickerWheel();
      return;
    }
    const wallCard = wheelTextarea.closest('.bb-wall-card');
    if (wallCard && !wallCard.classList.contains('bb-wall-card--active')) {
      closeStickerWheel();
      return;
    }

    const rect = wheelAnchorEl.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0 || rect.bottom < 0 || rect.top > window.innerHeight) {
      closeStickerWheel();
      return;
    }

    const nextProfile = resolveWheelProfile(rect.width);
    if (nextProfile !== wheelProfile) {
      wheelProfile = nextProfile;
      wheelEl.dataset.swMode = wheelProfile.mode;
      wheelEl.style.setProperty('--bb-sw-w', `${wheelProfile.stageW}px`);
      wheelEl.style.setProperty('--bb-sw-h', `${wheelProfile.stageH}px`);
      wheelEl.style.setProperty('--bb-sw-bubble', `${wheelProfile.bubbleSize}px`);
      renderWheelFrame();
    }

    const stageW = wheelProfile.stageW;
    const stageH = wheelProfile.stageH;
    const centerX = rect.left + rect.width / 2;
    const marginX = 8;
    const clampedLeft = Math.round(
      Math.min(
        Math.max(marginX, window.innerWidth - stageW - marginX),
        Math.max(marginX, centerX - stageW / 2)
      )
    );
    const marginY = 8;
    let minTop = marginY;
    if (!dialogBackdrop) {
      const mainNav = document.querySelector('.main-nav');
      if (mainNav) {
        const cs = getComputedStyle(mainNav);
        if (cs.display !== 'none' && cs.visibility !== 'hidden') {
          const navRect = mainNav.getBoundingClientRect();
          if (navRect.height > 0 && navRect.bottom > 0 && navRect.top < window.innerHeight && navRect.bottom <= 120) {
            minTop = Math.max(marginY, Math.ceil(navRect.bottom) + 4);
          }
        }
      }
    }

    const gapAbove = wheelProfile.mode === 'wide' ? 6 : 4;
    const gapBelow = wheelProfile.mode === 'wide' ? 8 : 6;
    const idealAboveTop = rect.top - stageH - gapAbove;
    const idealBelowTop = rect.bottom + gapBelow;
    const maxBottomTop = window.innerHeight - stageH - marginY;
    const spaceAbove = rect.top - minTop;
    const spaceBelow = window.innerHeight - rect.bottom;

    let placedBelow = false;
    let clampedTop;
    if (idealAboveTop >= minTop) {
      clampedTop = Math.round(idealAboveTop);
    } else if (idealBelowTop + stageH <= window.innerHeight - marginY || spaceBelow > spaceAbove) {
      placedBelow = true;
      clampedTop = Math.round(Math.max(minTop, Math.min(maxBottomTop, idealBelowTop)));
    } else {
      clampedTop = Math.round(minTop);
    }

    wheelEl.classList.toggle('is-below', placedBelow);
    wheelEl.dataset.swPlacement = placedBelow ? 'below' : 'above';
    wheelEl.style.left = `${clampedLeft}px`;
    wheelEl.style.top = `${clampedTop}px`;
  }

  function scheduleWheelPositionSync() {
    if (!wheelOpen || wheelPosRafId) return;
    wheelPosRafId = requestAnimationFrame(() => {
      wheelPosRafId = 0;
      updateWheelPosition();
    });
  }

  async function openStickerWheelFor(textarea) {
    if (!drawerSettings.enabled || !drawerSettings.stickerWheelEnabled || isOpen) return;
    if (!textarea || !textarea.isConnected) return;

    await loadStickerLocalData();
    // Re-check after async local storage read in case focus changed or drawer opened
    if (!drawerSettings.enabled || !drawerSettings.stickerWheelEnabled || isOpen) return;
    if (document.activeElement !== textarea) return;

    const items = getFavoriteWheelItems();
    if (!items.length) {
      closeStickerWheel();
      return;
    }

    const el = ensureStickerWheel();
    if (!el) return;

    const sameTextarea = wheelOpen && wheelTextarea === textarea;
    const anchor = textarea.closest('.reply-input') || textarea;
    const anchorRect = anchor.getBoundingClientRect();
    if (anchorRect.width <= 0 || anchorRect.height <= 0) return;

    wheelTextarea = textarea;
    wheelAnchorEl = anchor;
    wheelProfile = resolveWheelProfile(anchorRect.width);
    wheelItems = items;
    wheelHoveredName = '';

    if (!sameTextarea) {
      clearWheelNodes();
      wheelLoadedCount = Math.min(items.length, WHEEL_INITIAL_LOAD);
      const initialCenter = Math.min(wheelProfile.halfSlots, Math.max(0, (items.length - 1) / 2));
      wheelCurrentPos = initialCenter;
      wheelTargetPos = initialCenter;
    } else {
      wheelLoadedCount = Math.min(items.length, Math.max(wheelLoadedCount, WHEEL_INITIAL_LOAD));
      const maxPos = Math.max(0, items.length - 1);
      wheelTargetPos = Math.min(maxPos, wheelTargetPos);
      wheelCurrentPos = Math.min(maxPos, wheelCurrentPos);
    }

    el.dataset.swMode = wheelProfile.mode;
    el.style.setProperty('--bb-sw-w', `${wheelProfile.stageW}px`);
    el.style.setProperty('--bb-sw-h', `${wheelProfile.stageH}px`);
    el.style.setProperty('--bb-sw-bubble', `${wheelProfile.bubbleSize}px`);

    wheelOpen = true;
    wheelEscHandle?.markOpened();
    el.hidden = false;
    updateWheelMetaBar();
    updateWheelPosition();
    renderWheelFrame();

    if (typeof ResizeObserver === 'function') {
      wheelResizeObserver?.disconnect();
      wheelResizeObserver = new ResizeObserver(scheduleWheelPositionSync);
      wheelResizeObserver.observe(anchor);
    }

    requestAnimationFrame(() => {
      if (wheelOpen && wheelEl) {
        wheelEl.classList.add('bb-open');
      }
    });
  }

  function closeStickerWheel() {
    if (wheelRafId) {
      cancelAnimationFrame(wheelRafId);
      wheelRafId = 0;
    }
    if (wheelPosRafId) {
      cancelAnimationFrame(wheelPosRafId);
      wheelPosRafId = 0;
    }
    wheelResizeObserver?.disconnect();
    wheelResizeObserver = null;
    wheelOpen = false;
    wheelTextarea = null;
    wheelAnchorEl = null;
    wheelHoveredName = '';
    if (wheelEl) {
      wheelEl.classList.remove('bb-open', 'is-dragging', 'is-below');
      delete wheelEl.dataset.swPlacement;
      wheelEl.hidden = true;
    }
  }

  function refreshOpenStickerWheelItems() {
    if (!wheelOpen || !wheelEl) return;
    const nextItems = getFavoriteWheelItems();
    if (!nextItems.length) {
      closeStickerWheel();
      return;
    }
    wheelItems = nextItems;
    wheelLoadedCount = Math.min(nextItems.length, Math.max(wheelLoadedCount, WHEEL_INITIAL_LOAD));
    const maxPos = Math.max(0, nextItems.length - 1);
    wheelTargetPos = Math.min(maxPos, wheelTargetPos);
    wheelCurrentPos = Math.min(maxPos, wheelCurrentPos);
    clearWheelNodes();
    updateWheelMetaBar();
    renderWheelFrame();
  }

  window.addEventListener('scroll', scheduleWheelPositionSync, true);
  window.addEventListener('resize', scheduleWheelPositionSync, { passive: true });

  // ---------- Inject Trigger inside Quick Reply .option .toolbar ----------
  function injectQuickReplyTrigger() {
    const toolbar = document.querySelector('.c-quick-reply .c-editor__input .option .toolbar');
    if (!toolbar || toolbar.querySelector('.bb-drawer-qr-btn')) return;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'toolbarBtn bb-drawer-qr-btn';
    btn.dataset.bbAdRev = '7';
    btn.title = '素材抽屜（符號／小屋圖片／快取圖片／範本）';
    btn.setAttribute('aria-label', '開啟素材抽屜');
    btn.innerHTML = TOOLBAR_ICON_DEFAULT + TOOLBAR_ICON_ACTIVE;
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      lastTarget = { kind: 'rte' };
      toggleDrawer({ triggerEl: btn });
    });
    toolbar.appendChild(btn);
  }

  // ---------- Inject Trigger inside Comment Box .comment_icon ----------
  function injectCommentTriggerIn(commentIcon) {
    if (!commentIcon || commentIcon.querySelector('.bb-drawer-comment-btn')) return;
    const replyInput = commentIcon.closest('.reply-input');
    const textarea = replyInput?.querySelector('textarea.content-edit');
    if (!textarea) return;

    const btn = document.createElement('a');
    btn.href = 'javascript:;';
    btn.className = 'bb-drawer-comment-btn';
    btn.dataset.bbAdRev = '7';
    btn.title = '素材抽屜（符號／小屋圖片／快取圖片／範本）';
    btn.setAttribute('aria-label', '開啟素材抽屜');
    btn.innerHTML = TOOLBAR_ICON_DEFAULT + TOOLBAR_ICON_ACTIVE;
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      lastTarget = { kind: 'textarea', el: textarea };
      toggleDrawer({ triggerEl: btn });
    });

    // Place directly to the left of the native emoji icon (keeping .bb-comment-ring to our left)
    const nativeEmoji = commentIcon.querySelector('a.gif_box, a');
    if (nativeEmoji) {
      commentIcon.insertBefore(btn, nativeEmoji);
    } else {
      commentIcon.appendChild(btn);
    }
  }

  function injectAllCommentTriggers(root = document) {
    root.querySelectorAll('.reply-input .comment_icon').forEach(injectCommentTriggerIn);
  }

  function initTriggers() {
    injectQuickReplyTrigger();
    injectAllCommentTriggers(document);
  }

  // ---------- Auto-Close Lifecycle Observers ----------
  function observeModalClosures() {
    const replyModal = document.querySelector('section.c-section.bb-reply-modal, section.c-section:has(> .c-quick-reply)');
    if (replyModal && !replyModal._bbDrawerCloseObserved) {
      replyModal._bbDrawerCloseObserved = true;
      const mo = new MutationObserver(() => {
        if (replyModal.classList.contains('bb-open')) {
          if (wheelOpen) closeStickerWheel();
        } else if (isOpen && lastTarget?.kind === 'rte') {
          closeDrawer();
        }
      });
      mo.observe(replyModal, { attributes: true, attributeFilter: ['class'] });
    }
  }

  function observeDynamicDom() {
    if (!document.body || document.body._bbDrawerDomObserved) return;
    document.body._bbDrawerDomObserved = true;

    const bodyMo = new MutationObserver((mutations) => {
      let needScanComments = false;
      for (const m of mutations) {
        if (m.type === 'childList') {
          for (const node of m.addedNodes) {
            if (node instanceof Element) {
              if (node.matches('.comment_icon') || node.querySelector?.('.comment_icon')) {
                needScanComments = true;
              }
              if (node.matches('.bb-notice-dialog-backdrop') && !node._bbDrawerBackdropObserved) {
                node._bbDrawerBackdropObserved = true;
                const bdMo = new MutationObserver(() => {
                  if (!node.classList.contains('bb-open')) {
                    if (isOpen) {
                      const targetInDialog =
                        lastTarget?.kind === 'textarea' &&
                        (!lastTarget.el.isConnected || lastTarget.el.closest('.bb-notice-dialog-backdrop') === node);
                      if (targetInDialog) closeDrawer();
                    }
                    if (
                      wheelOpen &&
                      (!wheelTextarea?.isConnected || wheelTextarea.closest('.bb-notice-dialog-backdrop') === node)
                    ) {
                      closeStickerWheel();
                    }
                  }
                });
                bdMo.observe(node, { attributes: true, attributeFilter: ['class'] });
              }
            }
          }
          for (const node of m.removedNodes) {
            if (node instanceof Element) {
              if (
                isOpen &&
                (node.matches('.bb-notice-dialog-backdrop') ||
                  (lastTarget?.kind === 'textarea' && !lastTarget.el.isConnected))
              ) {
                closeDrawer();
              }
              if (
                wheelOpen &&
                (node.matches('.bb-notice-dialog-backdrop') || !wheelTextarea?.isConnected)
              ) {
                closeStickerWheel();
              }
            }
          }
        }
      }
      if (needScanComments) {
        injectAllCommentTriggers(document);
      }
    });
    bodyMo.observe(document.body, { childList: true, subtree: true });
  }

  // Click outside drawer / wheel & outside editors -> auto-close cleanly
  document.addEventListener(
    'mousedown',
    (e) => {
      const t = e.target;
      if (!(t instanceof Element)) return;

      if (wheelOpen) {
        const insideWheel = Boolean(t.closest('.bb-sticker-wheel'));
        const clickedActiveTextarea = Boolean(wheelTextarea && t === wheelTextarea);
        const clickedOtherComment = Boolean(t.closest('.reply-input textarea.content-edit'));
        if (!insideWheel && !clickedActiveTextarea && !clickedOtherComment) {
          closeStickerWheel();
        }
      }

      if (!isOpen) return;
      if (
        t.closest('.bb-asset-drawer') ||
        t.closest('.bb-ad-rename-backdrop') ||
        t.closest('.c-quick-reply') ||
        t.closest('.c-reply__editor') ||
        t.closest('.reply-input') ||
        t.closest('.bb-drawer-qr-btn') ||
        t.closest('.bb-drawer-comment-btn')
      ) {
        // If user clicked the Quick Reply modal close button (✕), close drawer too!
        if (t.closest('.bb-modal-close')) {
          closeDrawer();
        }
        return;
      }
      closeDrawer();
    },
    true
  );

  // ---------- Global Listeners ----------
  document.addEventListener(
    'focusin',
    (e) => {
      const target = targetFromElement(e.target);
      if (target) {
        lastTarget = target;
        if (isOpen) updateTargetPill();
      }
      const commentTa = getCommentTextareaFrom(e.target);
      if (commentTa) {
        void openStickerWheelFor(commentTa);
      } else if (wheelOpen && !(e.target instanceof Element && e.target.closest('.bb-sticker-wheel'))) {
        closeStickerWheel();
      }
    },
    true
  );

  // Track iframe#editor focus too
  function bindEditorFocus() {
    document.querySelectorAll('iframe#editor').forEach((frame) => {
      const bind = () => {
        try {
          const win = frame.contentWindow;
          if (!win || win._bbDrawerFocusBound) return;
          win._bbDrawerFocusBound = true;
          win.addEventListener('focus', () => {
            lastTarget = { kind: 'rte' };
            if (isOpen) updateTargetPill();
            if (wheelOpen) closeStickerWheel();
          });
        } catch (_) {}
      };
      bind();
      if (!frame.dataset.bbDrawerLoadBound) {
        frame.dataset.bbDrawerLoadBound = '1';
        frame.addEventListener('load', bind);
      }
    });
  }

  const renameEscHandle = modal?.registerEscape({
    getEl: () => renameBackdropEl,
    priority: 990,
    isOpen: () => Boolean(renamingSticker && renameBackdropEl),
    onEscape: () => {
      closeStickerRename();
      return true;
    }
  });
  const drawerEscHandle = modal?.registerEscape({
    getEl: () => drawerEl,
    priority: 980,
    isOpen: () => isOpen,
    onEscape: () => {
      closeDrawer();
      return true;
    }
  });
  const wheelEscHandle = modal?.registerEscape({
    getEl: () => wheelEl,
    priority: 975,
    isOpen: () => wheelOpen,
    onEscape: () => {
      closeStickerWheel();
      return true;
    }
  });

  if (!modal) {
    window.addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'Escape') {
          if (isOpen) {
            e.preventDefault();
            e.stopImmediatePropagation();
            if (renamingSticker) closeStickerRename();
            else closeDrawer();
            return;
          }
          if (wheelOpen) {
            e.preventDefault();
            e.stopImmediatePropagation();
            closeStickerWheel();
          }
        }
      },
      true
    );
  }

  window.addEventListener('bb:open-asset-drawer', (e) => {
    openDrawer({ tab: e?.detail?.tab || null });
  });

  void storageLocalGet({ [TAB_STATE_KEY]: null }).then((res) => {
    const raw = res?.[TAB_STATE_KEY];
    if (!raw || typeof raw !== 'object') return;
    const saved = normalizeTabState(raw);
    if (!userSelectedTab && !isOpen) {
      activeTab = saved.tab;
    }
    if (!userSelectedSymbolSub && !isOpen) {
      activeSymbolSub = saved.symbolSub;
    }
    writeCachedTabState({ tab: activeTab, symbolSub: activeSymbolSub });
  });

  if (typeof chrome !== 'undefined' && chrome.storage?.sync) {
    try {
      chrome.storage.sync.get({ [AD_SETTINGS_KEY]: AD_DEFAULT_SETTINGS }, (res) => {
        if (!chrome.runtime?.lastError) {
          applyDrawerSettings(res?.[AD_SETTINGS_KEY]);
        }
      });
    } catch (_) {}
  }

  if (typeof chrome !== 'undefined' && chrome.storage?.onChanged) {
    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (areaName === 'sync' && changes[AD_SETTINGS_KEY]) {
        applyDrawerSettings(changes[AD_SETTINGS_KEY].newValue);
        return;
      }
      if (areaName !== 'local') return;
      if (CORE?.HISTORY_KEY && changes[CORE.HISTORY_KEY] && changes[CORE.HISTORY_KEY].newValue !== undefined) {
        if (isOpen && activeTab === 'cache') {
          void refreshCacheImages();
        } else {
          void historyStore?.load?.().catch(() => {});
        }
      }
      if (changes[TEMPLATES_KEY] && changes[TEMPLATES_KEY].newValue !== undefined) {
        const nextTemplates = sanitizeTemplates(changes[TEMPLATES_KEY].newValue);
        syncLocalMirrorFromChange(TEMPLATES_MIRROR_KEY, nextTemplates, changes[TEMPLATES_META_KEY]);
        if (templatesLoaded) {
          templatesList = nextTemplates;
          if (isOpen && activeTab === 'templates') renderTemplates();
        }
      }
      if (changes[EXTENDED_RECENT_KEY] && changes[EXTENDED_RECENT_KEY].newValue !== undefined) {
        recentStickersCache = sanitizeRecentList(changes[EXTENDED_RECENT_KEY].newValue);
        syncLocalMirrorFromChange(
          EXTENDED_RECENT_MIRROR_KEY,
          recentStickersCache,
          changes[EXTENDED_RECENT_META_KEY]
        );
        // Defer re-rendering the open "最近使用" grid so stickers do not jump under the user's cursor while clicking
        recentGridDirty = true;
      }
      if (changes[FAVORITE_STICKERS_KEY] && changes[FAVORITE_STICKERS_KEY].newValue !== undefined) {
        const changed = setFavoriteStickersCache(changes[FAVORITE_STICKERS_KEY].newValue);
        syncLocalMirrorFromChange(
          FAVORITE_STICKERS_MIRROR_KEY,
          favoriteStickersCache,
          changes[FAVORITE_STICKERS_META_KEY]
        );
        if (changed) {
          if (isOpen && activeTab === 'symbols' && activeSymbolSub === 'sticker' && stickerPacks) {
            renderSelectedStickerPack({ preserveScroll: true });
          }
          if (wheelOpen) {
            refreshOpenStickerWheelItems();
          }
        }
      }
      if (changes[STICKER_NAMES_KEY] && changes[STICKER_NAMES_KEY].newValue !== undefined) {
        stickerNamesMap = sanitizeStickerNames(changes[STICKER_NAMES_KEY].newValue);
        syncLocalMirrorFromChange(
          STICKER_NAMES_MIRROR_KEY,
          stickerNamesMap,
          changes[STICKER_NAMES_META_KEY]
        );
        if (isOpen && activeTab === 'symbols' && activeSymbolSub === 'sticker' && stickerPacks) {
          renderSelectedStickerPack();
        }
        if (wheelOpen) {
          refreshOpenStickerWheelItems();
        }
      }
      if (changes[TAB_STATE_KEY]) {
        const saved = normalizeTabState(changes[TAB_STATE_KEY].newValue);
        writeCachedTabState(saved);
        if (!isOpen) {
          activeTab = saved.tab;
          activeSymbolSub = saved.symbolSub;
        }
      }
    });
  }

  function boot() {
    initTriggers();
    bindEditorFocus();
    observeModalClosures();
    observeDynamicDom();
    void loadStickerLocalData();
    void historyStore?.load?.().catch(() => {});
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
  // Re-check hidden quick-reply toolbar & iframe focus without touching visible .baha_quicktool after first paint
  setTimeout(() => {
    injectQuickReplyTrigger();
    bindEditorFocus();
    observeModalClosures();
  }, 500);
})();
