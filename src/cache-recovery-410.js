(() => {
  'use strict';

  const ERROR_MESSAGE = '此文章/討論串不存在或已被刪除';
  const COOLDOWN_MS = 20_000;
  const FETCH_TIMEOUT_MS = 10_000;
  const STORAGE_KEY_PREFIX = 'bb_410_recover_ts:';
  const STATE_DATASET_KEY = 'bb410Recovery';

  const POSITIVE_INT_RE = /^[1-9]\d*$/;
  const C_PAGE_PATH_RE = /^\/C\.php$/i;
  const CO_PAGE_PATH_RE = /^\/Co\.php$/i;

  function normalizeRecoveryUrl(urlStr) {
    if (typeof urlStr !== 'string' || !urlStr) return '';
    try {
      const u = new URL(urlStr);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
      u.hash = '';
      return u.toString();
    } catch (_) {
      return '';
    }
  }

  function isPositiveId(val) {
    return typeof val === 'string' && POSITIVE_INT_RE.test(val.trim());
  }

  function isEligibleThreadUrl(urlStr) {
    const normalized = normalizeRecoveryUrl(urlStr);
    if (!normalized) return false;
    try {
      const u = new URL(normalized);
      const bsn = u.searchParams.get('bsn');
      if (!isPositiveId(bsn)) return false;

      if (C_PAGE_PATH_RE.test(u.pathname)) {
        return isPositiveId(u.searchParams.get('snA'));
      }
      if (CO_PAGE_PATH_RE.test(u.pathname)) {
        return isPositiveId(u.searchParams.get('sn')) || isPositiveId(u.searchParams.get('snA'));
      }
      return false;
    } catch (_) {
      return false;
    }
  }

  function isBaha410ErrorDocument(doc) {
    if (!doc || typeof doc.querySelector !== 'function') return false;
    if (doc.querySelector('#BH-master')) return false;
    if (doc.querySelector('section.c-section[id^="post_"]')) return false;

    const frames = typeof doc.querySelectorAll === 'function'
      ? Array.from(doc.querySelectorAll('.frame'))
      : [doc.querySelector('.frame')].filter(Boolean);
    if (frames.length === 0) return false;

    return frames.some((frame) => (frame.textContent || '').includes(ERROR_MESSAGE));
  }

  function isRecoveredResponseHtml(html, ParserCtor = globalThis.DOMParser) {
    if (typeof html !== 'string' || html.trim().length === 0) return false;
    if (typeof ParserCtor !== 'function') {
      return !html.includes(ERROR_MESSAGE);
    }

    const doc = new ParserCtor().parseFromString(html, 'text/html');
    if (isBaha410ErrorDocument(doc)) return false;

    if (doc.querySelector('section.c-section[id^="post_"], #BH-master, .main-container, #BH-pagebtn')) {
      return true;
    }

    if (doc.querySelector('.frame') && (doc.title || '').includes('系統訊息')) {
      return false;
    }

    return Boolean(doc.body && doc.body.innerHTML.trim().length > 0);
  }

  function buildStorageKey(fetchUrl) {
    return `${STORAGE_KEY_PREFIX}${fetchUrl}`;
  }

  function canAttemptRecovery(fetchUrl, storage, now = Date.now(), cooldownMs = COOLDOWN_MS) {
    if (!fetchUrl || !storage) return false;
    try {
      const raw = storage.getItem(buildStorageKey(fetchUrl));
      if (!raw) return true;
      const lastTs = Number(raw);
      if (!Number.isFinite(lastTs) || lastTs <= 0) return true;
      if (now < lastTs) return true;
      return now - lastTs >= cooldownMs;
    } catch (_) {
      return false;
    }
  }

  function recordRecoveryAttempt(fetchUrl, storage, now = Date.now()) {
    if (!fetchUrl || !storage) return false;
    try {
      storage.setItem(buildStorageKey(fetchUrl), String(now));
      return true;
    } catch (_) {
      return false;
    }
  }

  function setRecoveryState(doc, state) {
    try {
      if (doc?.documentElement?.dataset) {
        doc.documentElement.dataset[STATE_DATASET_KEY] = state;
      }
    } catch (_) {}
  }

  async function probeAndRecover410Cache(fetchUrl, options = {}) {
    const doc = options.document || globalThis.document;
    const fetchImpl = options.fetchImpl || globalThis.fetch;
    const reloadFn = options.reload || (() => globalThis.location.reload());
    const ParserCtor = options.DOMParser || globalThis.DOMParser;
    const storage = options.storage;
    const nowFn = options.nowFn || (() => Date.now());
    const timeoutMs = options.timeoutMs ?? FETCH_TIMEOUT_MS;

    if (typeof fetchImpl !== 'function') {
      setRecoveryState(doc, 'error');
      return { recovered: false, reason: 'no-fetch' };
    }

    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = controller && timeoutMs > 0
      ? setTimeout(() => controller.abort(), timeoutMs)
      : null;

    try {
      const fetchOpts = {
        credentials: 'include',
        cache: 'reload'
      };
      if (controller) {
        fetchOpts.signal = controller.signal;
      }

      const res = await fetchImpl(fetchUrl, fetchOpts);
      if (!res || !res.ok) {
        setRecoveryState(doc, 'confirmed-410');
        return { recovered: false, reason: 'http-error', status: res?.status ?? 0 };
      }

      const html = await res.text();
      if (!isRecoveredResponseHtml(html, ParserCtor)) {
        setRecoveryState(doc, 'confirmed-410');
        return { recovered: false, reason: 'still-error-page', status: res.status };
      }

      if (!recordRecoveryAttempt(fetchUrl, storage, nowFn())) {
        setRecoveryState(doc, 'storage-unavailable');
        return { recovered: false, reason: 'storage-unavailable', status: res.status };
      }

      setRecoveryState(doc, 'reloading');
      reloadFn();
      return { recovered: true, status: res.status };
    } catch (_) {
      setRecoveryState(doc, 'error');
      return { recovered: false, reason: 'network-error' };
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  function maybeRecoverFrom410Cache(options = {}) {
    const doc = options.document || globalThis.document;
    const href = options.href ?? globalThis.location?.href ?? '';
    const storage = options.storage !== undefined
      ? options.storage
      : (() => {
          try {
            return globalThis.sessionStorage;
          } catch (_) {
            return null;
          }
        })();
    const now = options.now ?? Date.now();
    const cooldownMs = options.cooldownMs ?? COOLDOWN_MS;

    if (!isEligibleThreadUrl(href)) return false;
    if (!isBaha410ErrorDocument(doc)) return false;

    const currentState = doc?.documentElement?.dataset?.[STATE_DATASET_KEY];
    if (currentState === 'checking' || currentState === 'reloading') {
      return true;
    }

    const fetchUrl = normalizeRecoveryUrl(href);
    if (!fetchUrl) return true;

    if (!canAttemptRecovery(fetchUrl, storage, now, cooldownMs)) {
      setRecoveryState(doc, 'cooldown');
      return true;
    }

    setRecoveryState(doc, 'checking');
    void probeAndRecover410Cache(fetchUrl, {
      document: doc,
      fetchImpl: options.fetchImpl,
      reload: options.reload,
      DOMParser: options.DOMParser,
      storage,
      nowFn: options.now !== undefined ? () => options.now : () => Date.now(),
      timeoutMs: options.timeoutMs
    });
    return true;
  }

  const api = {
    ERROR_MESSAGE,
    COOLDOWN_MS,
    FETCH_TIMEOUT_MS,
    STORAGE_KEY_PREFIX,
    STATE_DATASET_KEY,
    normalizeRecoveryUrl,
    isEligibleThreadUrl,
    isBaha410ErrorDocument,
    isRecoveredResponseHtml,
    buildStorageKey,
    canAttemptRecovery,
    recordRecoveryAttempt,
    probeAndRecover410Cache,
    maybeRecoverFrom410Cache
  };

  globalThis.BetterBahaCacheRecovery410 = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})();
