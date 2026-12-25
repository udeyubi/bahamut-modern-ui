'use strict';

(function initBahaUpdateChecker(root) {
  const REPO_OWNER = 'udeyubi';
  const REPO_NAME = 'bahamut-modern-ui';
  const REPO_URL = `https://github.com/${REPO_OWNER}/${REPO_NAME}`;
  const RELEASES_PAGE_URL = `${REPO_URL}/releases`;
  const API_BASE = `https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}`;
  const API_LATEST_RELEASE_URL = `${API_BASE}/releases/latest`;
  const API_RELEASES_URL = `${API_BASE}/releases?per_page=10`;
  const API_TAGS_URL = `${API_BASE}/tags?per_page=20`;

  const STORAGE_KEY = 'bb_update_state_v1';
  const ALARM_NAME = 'bb_update_check_alarm';
  const CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
  const ALARM_PERIOD_MINUTES = 360;
  const MANUAL_COOLDOWN_MS = 5000;
  const FETCH_TIMEOUT_MS = 10000;
  const DEFAULT_RATE_LIMIT_BACKOFF_MS = 15 * 60 * 1000;
  const MAX_RATE_LIMIT_BACKOFF_MS = 65 * 60 * 1000;

  const SEMVER_RE =
    /^[vV]?(\d+)\.(\d+)(?:\.(\d+))?(?:\.(\d+))?(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/;

  function parseSemver(raw) {
    if (typeof raw !== 'string') return null;
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const m = SEMVER_RE.exec(trimmed);
    if (!m) return null;

    const major = Number(m[1]);
    const minor = Number(m[2]);
    const patch = m[3] !== undefined ? Number(m[3]) : 0;
    const rev = m[4] !== undefined ? Number(m[4]) : 0;
    if (![major, minor, patch, rev].every((n) => Number.isSafeInteger(n) && n >= 0)) {
      return null;
    }

    const prerelease = [];
    if (m[5] !== undefined) {
      const parts = m[5].split('.');
      for (const p of parts) {
        if (!p) return null;
        prerelease.push(/^\d+$/.test(p) ? Number(p) : p);
      }
    }

    const base =
      m[4] !== undefined
        ? `${major}.${minor}.${patch}.${rev}`
        : `${major}.${minor}.${patch}`;
    const normalized = prerelease.length > 0 ? `${base}-${m[5]}` : base;

    return {
      raw: trimmed,
      normalized,
      core: [major, minor, patch, rev],
      prerelease,
      isPrerelease: prerelease.length > 0
    };
  }

  function normalizeVersionTag(raw) {
    const parsed = parseSemver(raw);
    return parsed ? parsed.normalized : null;
  }

  function compareSemver(a, b) {
    const pa = typeof a === 'string' ? parseSemver(a) : a;
    const pb = typeof b === 'string' ? parseSemver(b) : b;
    if (!pa || !pb) return null;

    for (let i = 0; i < 4; i++) {
      if (pa.core[i] !== pb.core[i]) {
        return pa.core[i] > pb.core[i] ? 1 : -1;
      }
    }

    const aPre = pa.prerelease;
    const bPre = pb.prerelease;
    if (aPre.length === 0 && bPre.length === 0) return 0;
    if (aPre.length === 0) return 1;
    if (bPre.length === 0) return -1;

    const len = Math.max(aPre.length, bPre.length);
    for (let i = 0; i < len; i++) {
      if (i >= aPre.length) return -1;
      if (i >= bPre.length) return 1;
      const ai = aPre[i];
      const bi = bPre[i];
      if (ai === bi) continue;
      const aNum = typeof ai === 'number';
      const bNum = typeof bi === 'number';
      if (aNum && bNum) return ai > bi ? 1 : -1;
      if (aNum) return -1;
      if (bNum) return 1;
      return ai > bi ? 1 : -1;
    }
    return 0;
  }

  function isNewerVersion(localVersion, remoteVersion) {
    const localParsed = parseSemver(localVersion);
    const remoteParsed = parseSemver(remoteVersion);
    if (!localParsed || !remoteParsed) return false;
    if (remoteParsed.isPrerelease) return false;
    return compareSemver(remoteParsed, localParsed) === 1;
  }

  function sanitizeReleaseUrl(rawUrl) {
    if (typeof rawUrl !== 'string') return RELEASES_PAGE_URL;
    try {
      const u = new URL(rawUrl);
      const expectedPrefix = `/${REPO_OWNER}/${REPO_NAME}`.toLowerCase();
      if (
        u.protocol === 'https:' &&
        u.hostname.toLowerCase() === 'github.com' &&
        u.pathname.toLowerCase().startsWith(expectedPrefix)
      ) {
        return u.href;
      }
    } catch (_) {}
    return RELEASES_PAGE_URL;
  }

  function extractReleaseSummary(body, maxLen = 110) {
    if (typeof body !== 'string' || !body.trim()) return '';
    const lines = body.replace(/\r\n/g, '\n').split('\n');
    const snippets = [];

    for (const rawLine of lines) {
      let line = rawLine.trim();
      if (!line) continue;
      if (/^#{1,6}\s+/.test(line)) continue;
      if (/^[-*_]{3,}$/.test(line)) continue;
      if (/^```/.test(line)) continue;
      if (/^<!--/.test(line)) continue;

      line = line
        .replace(/^[-*+]\s+/, '')
        .replace(/^\d+\.\s+/, '')
        .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
        .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
        .replace(/`([^`]+)`/g, '$1')
        .replace(/\*\*([^*]+)\*\*/g, '$1')
        .replace(/__([^_]+)__/g, '$1')
        .replace(/\*([^*]+)\*/g, '$1')
        .replace(/\s+/g, ' ')
        .trim();

      if (!line) continue;
      snippets.push(line);
      if (snippets.join(' ').length >= maxLen) break;
    }

    const joined = snippets.join(' ').trim();
    if (!joined) return '';
    if (joined.length <= maxLen) return joined;
    return `${joined.slice(0, maxLen - 1).trimEnd()}…`;
  }

  function extractReleaseInfo(payload) {
    if (!payload || typeof payload !== 'object') return null;
    if (payload.draft === true || payload.prerelease === true) return null;
    const tagRaw = typeof payload.tag_name === 'string' ? payload.tag_name.trim() : '';
    const parsed = parseSemver(tagRaw);
    if (!parsed || parsed.isPrerelease) return null;

    return {
      latestVersion: parsed.normalized,
      tagName: tagRaw,
      releaseName:
        typeof payload.name === 'string' && payload.name.trim()
          ? payload.name.trim().slice(0, 80)
          : tagRaw,
      publishedAt:
        typeof payload.published_at === 'string' && !Number.isNaN(Date.parse(payload.published_at))
          ? payload.published_at
          : null,
      htmlUrl: sanitizeReleaseUrl(payload.html_url),
      summary: extractReleaseSummary(payload.body),
      source: 'release'
    };
  }

  function extractHighestReleaseFromList(list) {
    if (!Array.isArray(list)) return null;
    let best = null;
    for (const item of list) {
      const info = extractReleaseInfo(item);
      if (!info) continue;
      if (!best || compareSemver(info.latestVersion, best.latestVersion) === 1) {
        best = info;
      }
    }
    return best;
  }

  function extractTagInfo(tags) {
    if (!Array.isArray(tags)) return null;
    let best = null;
    for (const tag of tags) {
      const name = typeof tag?.name === 'string' ? tag.name.trim() : '';
      const parsed = parseSemver(name);
      if (!parsed || parsed.isPrerelease) continue;
      if (!best || compareSemver(parsed, best.parsed) === 1) {
        best = { parsed, name };
      }
    }
    if (!best) return null;
    return {
      latestVersion: best.parsed.normalized,
      tagName: best.name,
      releaseName: best.name,
      publishedAt: null,
      htmlUrl: sanitizeReleaseUrl(`${REPO_URL}/releases/tag/${encodeURIComponent(best.name)}`),
      summary: '',
      source: 'tags'
    };
  }

  function createEmptyState() {
    return {
      latestVersion: null,
      tagName: null,
      releaseName: null,
      publishedAt: null,
      htmlUrl: RELEASES_PAGE_URL,
      summary: '',
      source: null,
      etag: null,
      checkedAt: 0,
      rateLimitedUntil: 0,
      lastError: null,
      dismissedVersion: null
    };
  }

  function normalizeState(raw) {
    const base = createEmptyState();
    if (!raw || typeof raw !== 'object') return base;
    const latestNorm = normalizeVersionTag(raw.latestVersion);
    const dismissedNorm = normalizeVersionTag(raw.dismissedVersion);
    const checkedAt =
      typeof raw.checkedAt === 'number' && Number.isFinite(raw.checkedAt) && raw.checkedAt > 0
        ? raw.checkedAt
        : 0;
    const rateLimitedUntil =
      typeof raw.rateLimitedUntil === 'number' &&
      Number.isFinite(raw.rateLimitedUntil) &&
      raw.rateLimitedUntil > 0
        ? raw.rateLimitedUntil
        : 0;

    let lastError = null;
    if (raw.lastError && typeof raw.lastError === 'object' && typeof raw.lastError.message === 'string') {
      lastError = {
        code: typeof raw.lastError.code === 'string' ? raw.lastError.code : 'unknown',
        message: raw.lastError.message.slice(0, 140),
        at: typeof raw.lastError.at === 'number' && Number.isFinite(raw.lastError.at) ? raw.lastError.at : 0
      };
    }

    return {
      latestVersion: latestNorm,
      tagName: latestNorm && typeof raw.tagName === 'string' ? raw.tagName.trim() : latestNorm ? `v${latestNorm}` : null,
      releaseName: typeof raw.releaseName === 'string' ? raw.releaseName.slice(0, 80) : null,
      publishedAt:
        typeof raw.publishedAt === 'string' && !Number.isNaN(Date.parse(raw.publishedAt))
          ? raw.publishedAt
          : null,
      htmlUrl: sanitizeReleaseUrl(raw.htmlUrl),
      summary: typeof raw.summary === 'string' ? raw.summary.slice(0, 160) : '',
      source: ['release', 'tags', 'none'].includes(raw.source) ? raw.source : null,
      etag: typeof raw.etag === 'string' && raw.etag.trim() ? raw.etag.trim() : null,
      checkedAt,
      rateLimitedUntil,
      lastError,
      dismissedVersion: dismissedNorm
    };
  }

  function isCacheFresh(state, now = Date.now(), ttlMs = CACHE_TTL_MS) {
    const norm = normalizeState(state);
    if (!norm.checkedAt) return false;
    if (norm.lastError) return false;
    return now - norm.checkedAt >= 0 && now - norm.checkedAt < ttlMs;
  }

  function isRateLimited(state, now = Date.now()) {
    const norm = normalizeState(state);
    return norm.rateLimitedUntil > now;
  }

  function isUpdateAvailable(localVersion, state) {
    const norm = normalizeState(state);
    if (!norm.latestVersion) return false;
    return isNewerVersion(localVersion, norm.latestVersion);
  }

  function isUpdateReminderActive(localVersion, state) {
    const norm = normalizeState(state);
    if (!isUpdateAvailable(localVersion, norm)) return false;
    return norm.dismissedVersion !== norm.latestVersion;
  }

  function parseRateLimitUntil(headers, now = Date.now()) {
    const getHeader = (name) => {
      if (!headers) return null;
      if (typeof headers.get === 'function') return headers.get(name);
      const lower = name.toLowerCase();
      for (const [k, v] of Object.entries(headers)) {
        if (k.toLowerCase() === lower) return v;
      }
      return null;
    };

    const retryAfter = getHeader('retry-after');
    if (retryAfter) {
      const sec = Number(retryAfter);
      if (Number.isFinite(sec) && sec > 0) {
        return now + Math.min(sec * 1000, MAX_RATE_LIMIT_BACKOFF_MS);
      }
    }

    const resetEpochSec = getHeader('x-ratelimit-reset');
    if (resetEpochSec) {
      const sec = Number(resetEpochSec);
      if (Number.isFinite(sec) && sec * 1000 > now) {
        const delta = Math.min(sec * 1000 - now + 5000, MAX_RATE_LIMIT_BACKOFF_MS);
        return now + Math.max(delta, 60 * 1000);
      }
    }

    return now + DEFAULT_RATE_LIMIT_BACKOFF_MS;
  }

  function formatTimeHM(epochMs) {
    if (!epochMs || !Number.isFinite(epochMs)) return '';
    const d = new Date(epochMs);
    if (Number.isNaN(d.getTime())) return '';
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `${hh}:${mm}`;
  }

  function formatReleaseDate(isoStr) {
    if (!isoStr || typeof isoStr !== 'string') return '';
    const d = new Date(isoStr);
    if (Number.isNaN(d.getTime())) return '';
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}/${m}/${day}`;
  }

  function formatRelativeCheckTime(checkedAt, now = Date.now()) {
    if (!checkedAt || !Number.isFinite(checkedAt)) return '尚未檢查';
    const diffSec = Math.max(0, Math.floor((now - checkedAt) / 1000));
    if (diffSec < 60) return '剛剛';
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `${diffMin} 分鐘前`;
    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24) return `${diffHr} 小時前`;
    const diffDay = Math.floor(diffHr / 24);
    return `${diffDay} 天前`;
  }

  async function fetchJsonWithTimeout(fetchImpl, url, headers, timeoutMs) {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
    try {
      return await fetchImpl(url, {
        method: 'GET',
        headers,
        cache: 'no-cache',
        ...(controller ? { signal: controller.signal } : {})
      });
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  async function fetchLatestRelease({
    fetchImpl = globalThis.fetch,
    etag = null,
    now = Date.now(),
    timeoutMs = FETCH_TIMEOUT_MS
  } = {}) {
    if (typeof fetchImpl !== 'function') {
      return {
        status: 'error',
        code: 'no_fetch',
        message: '瀏覽器環境不支援網路請求',
        checkedAt: now
      };
    }

    const baseHeaders = { Accept: 'application/vnd.github+json' };
    const latestHeaders = etag ? { ...baseHeaders, 'If-None-Match': etag } : baseHeaders;

    try {
      const res = await fetchJsonWithTimeout(fetchImpl, API_LATEST_RELEASE_URL, latestHeaders, timeoutMs);

      if (res.status === 304) {
        return { status: 'not_modified', checkedAt: now };
      }

      if (res.status === 403 || res.status === 429) {
        const until = parseRateLimitUntil(res.headers, now);
        return {
          status: 'rate_limited',
          httpStatus: res.status,
          rateLimitedUntil: until,
          message: `GitHub 請求達上限，${formatTimeHM(until) || '稍後'}後重試`,
          checkedAt: now
        };
      }

      if (res.status === 200) {
        const data = await res.json();
        const info = extractReleaseInfo(data);
        if (info) {
          const nextEtag = res.headers?.get?.('etag') || null;
          return { status: 'ok', release: info, etag: nextEtag, checkedAt: now };
        }
        // Fallback: /releases/latest returned unexpected draft/prerelease/non-semver
        const relListRes = await fetchJsonWithTimeout(fetchImpl, API_RELEASES_URL, baseHeaders, timeoutMs);
        if (relListRes.status === 403 || relListRes.status === 429) {
          const until = parseRateLimitUntil(relListRes.headers, now);
          return {
            status: 'rate_limited',
            httpStatus: relListRes.status,
            rateLimitedUntil: until,
            message: `GitHub 請求達上限，${formatTimeHM(until) || '稍後'}後重試`,
            checkedAt: now
          };
        }
        if (relListRes.status === 200) {
          const bestRel = extractHighestReleaseFromList(await relListRes.json());
          if (bestRel) {
            return { status: 'ok', release: bestRel, etag: null, checkedAt: now };
          }
        }
      } else if (res.status !== 404) {
        return {
          status: 'error',
          code: `http_${res.status}`,
          message: `GitHub 回應異常（HTTP ${res.status}）`,
          checkedAt: now
        };
      }

      // 404 (no published GitHub Releases yet) or no valid release -> fall back to /tags
      const tagsRes = await fetchJsonWithTimeout(fetchImpl, API_TAGS_URL, baseHeaders, timeoutMs);
      if (tagsRes.status === 403 || tagsRes.status === 429) {
        const until = parseRateLimitUntil(tagsRes.headers, now);
        return {
          status: 'rate_limited',
          httpStatus: tagsRes.status,
          rateLimitedUntil: until,
          message: `GitHub 請求達上限，${formatTimeHM(until) || '稍後'}後重試`,
          checkedAt: now
        };
      }
      if (tagsRes.status === 200) {
        const tagInfo = extractTagInfo(await tagsRes.json());
        if (tagInfo) {
          return { status: 'ok', release: tagInfo, etag: null, checkedAt: now };
        }
        return { status: 'no_release', checkedAt: now };
      }
      if (tagsRes.status === 404) {
        return { status: 'no_release', checkedAt: now };
      }
      return {
        status: 'error',
        code: `http_${tagsRes.status}`,
        message: `GitHub 標籤查詢異常（HTTP ${tagsRes.status}）`,
        checkedAt: now
      };
    } catch (err) {
      const isAbort = err && (err.name === 'AbortError' || /abort/i.test(String(err.message || '')));
      return {
        status: 'error',
        code: isAbort ? 'timeout' : 'network',
        message: isAbort ? '連線逾時，請稍後再試' : '無法連線至 GitHub，請稍後再試',
        checkedAt: now
      };
    }
  }

  function mergeCheckResult(prevRaw, result, now = Date.now()) {
    const prev = normalizeState(prevRaw);
    if (!result || typeof result !== 'object') return prev;

    if (result.status === 'ok' && result.release) {
      return normalizeState({
        ...prev,
        ...result.release,
        etag: result.etag || null,
        checkedAt: now,
        rateLimitedUntil: 0,
        lastError: null
      });
    }

    if (result.status === 'not_modified') {
      return normalizeState({
        ...prev,
        checkedAt: now,
        rateLimitedUntil: 0,
        lastError: null
      });
    }

    if (result.status === 'no_release') {
      return normalizeState({
        ...prev,
        latestVersion: null,
        tagName: null,
        releaseName: null,
        publishedAt: null,
        htmlUrl: RELEASES_PAGE_URL,
        summary: '',
        source: 'none',
        etag: null,
        checkedAt: now,
        rateLimitedUntil: 0,
        lastError: null
      });
    }

    if (result.status === 'rate_limited') {
      const until = result.rateLimitedUntil || now + DEFAULT_RATE_LIMIT_BACKOFF_MS;
      return normalizeState({
        ...prev,
        rateLimitedUntil: until,
        lastError: {
          code: 'rate_limited',
          message: result.message || `GitHub 請求達上限，${formatTimeHM(until) || '稍後'}後重試`,
          at: now
        }
      });
    }

    return normalizeState({
      ...prev,
      lastError: {
        code: result.code || 'error',
        message: result.message || '檢查更新失敗，請稍後再試',
        at: now
      }
    });
  }

  const API = Object.freeze({
    REPO_OWNER,
    REPO_NAME,
    REPO_URL,
    RELEASES_PAGE_URL,
    API_LATEST_RELEASE_URL,
    API_RELEASES_URL,
    API_TAGS_URL,
    STORAGE_KEY,
    ALARM_NAME,
    CACHE_TTL_MS,
    ALARM_PERIOD_MINUTES,
    MANUAL_COOLDOWN_MS,
    FETCH_TIMEOUT_MS,
    parseSemver,
    normalizeVersionTag,
    compareSemver,
    isNewerVersion,
    sanitizeReleaseUrl,
    extractReleaseSummary,
    extractReleaseInfo,
    extractHighestReleaseFromList,
    extractTagInfo,
    createEmptyState,
    normalizeState,
    isCacheFresh,
    isRateLimited,
    isUpdateAvailable,
    isUpdateReminderActive,
    parseRateLimitUntil,
    formatTimeHM,
    formatReleaseDate,
    formatRelativeCheckTime,
    fetchLatestRelease,
    mergeCheckResult
  });

  root.BahaUpdateChecker = API;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = API;
  }

  // ---------- Popup UI Controller (browser popup context only) ----------
  function mountPopupUpdateUI() {
    if (typeof document === 'undefined' || typeof chrome === 'undefined' || !chrome.runtime) {
      return;
    }
    const slot = document.getElementById('bmui-update-slot');
    if (!slot) return;

    let localVersion = '';
    try {
      localVersion = chrome.runtime.getManifest()?.version || '';
    } catch (_) {}

    let currentState = createEmptyState();
    let isChecking = false;

    function createRefreshIconSvg() {
      const svgNS = 'http://www.w3.org/2000/svg';
      const svg = document.createElementNS(svgNS, 'svg');
      svg.setAttribute('viewBox', '0 0 16 16');
      svg.setAttribute('fill', 'none');
      svg.setAttribute('stroke', 'currentColor');
      svg.setAttribute('stroke-width', '1.7');
      svg.setAttribute('stroke-linecap', 'round');
      svg.setAttribute('stroke-linejoin', 'round');
      svg.setAttribute('aria-hidden', 'true');
      svg.classList.add('bb-upd-icon');

      const p1 = document.createElementNS(svgNS, 'path');
      p1.setAttribute('d', 'M13.5 8a5.5 5.5 0 1 1-1.4-3.65');
      const p2 = document.createElementNS(svgNS, 'path');
      p2.setAttribute('d', 'M13.5 2.75v2.75h-2.75');
      svg.append(p1, p2);
      return svg;
    }

    async function requestStateFromStorage() {
      try {
        const res = await chrome.storage.local.get(STORAGE_KEY);
        currentState = normalizeState(res?.[STORAGE_KEY]);
      } catch (_) {
        currentState = createEmptyState();
      }
      render();
    }

    async function triggerCheck({ force = false } = {}) {
      if (isChecking) return;
      isChecking = true;
      render();

      try {
        const res = await new Promise((resolve) => {
          chrome.runtime.sendMessage({ type: 'bb:update-check', force }, (reply) => {
            if (chrome.runtime.lastError) {
              resolve(null);
            } else {
              resolve(reply || null);
            }
          });
        });

        if (res?.state) {
          currentState = normalizeState(res.state);
        } else {
          // Direct fallback if service worker didn't reply
          const now = Date.now();
          if (force || (!isCacheFresh(currentState, now) && !isRateLimited(currentState, now))) {
            const condEtag =
              currentState.source === 'release' && currentState.latestVersion ? currentState.etag : null;
            const fetched = await fetchLatestRelease({ etag: condEtag, now });
            currentState = mergeCheckResult(currentState, fetched, now);
            await chrome.storage.local.set({ [STORAGE_KEY]: currentState }).catch(() => {});
          }
        }
      } catch (_) {
        // Keep currentState intact
      } finally {
        isChecking = false;
        render();
      }
    }

    async function setDismissedVersion(versionOrNull) {
      const normalized = versionOrNull ? normalizeVersionTag(versionOrNull) : null;
      currentState = normalizeState({ ...currentState, dismissedVersion: normalized });
      render();

      try {
        const res = await new Promise((resolve) => {
          chrome.runtime.sendMessage(
            { type: 'bb:update-dismiss', version: normalized },
            (reply) => {
              if (chrome.runtime.lastError) resolve(null);
              else resolve(reply || null);
            }
          );
        });
        if (res?.state) {
          currentState = normalizeState(res.state);
          render();
          return;
        }
      } catch (_) {}

      try {
        await chrome.storage.local.set({ [STORAGE_KEY]: currentState });
      } catch (_) {}
    }

    function render() {
      const state = normalizeState(currentState);
      const now = Date.now();
      const hasUpdate = isUpdateAvailable(localVersion, state);
      const showBanner = isUpdateReminderActive(localVersion, state);
      const isDismissedUpdate = hasUpdate && !showBanner;
      const rateLimited = isRateLimited(state, now);

      slot.textContent = '';

      if (showBanner) {
        const banner = document.createElement('section');
        banner.className = 'bb-upd-banner';
        banner.id = 'bbUpdateBanner';
        banner.setAttribute('role', 'status');
        banner.setAttribute('aria-live', 'polite');

        const head = document.createElement('div');
        head.className = 'bb-upd-banner-head';

        const titleGroup = document.createElement('div');
        titleGroup.className = 'bb-upd-banner-title-group';

        const badge = document.createElement('span');
        badge.className = 'bb-upd-badge';
        badge.textContent = '有新版本';

        const verDiff = document.createElement('span');
        verDiff.className = 'bb-upd-ver-diff';
        verDiff.textContent = `v${localVersion} → v${state.latestVersion}`;

        titleGroup.append(badge, verDiff);

        const headRight = document.createElement('div');
        headRight.className = 'bb-upd-banner-right';

        const dateStr = formatReleaseDate(state.publishedAt);
        if (dateStr) {
          const dateEl = document.createElement('span');
          dateEl.className = 'bb-upd-date';
          dateEl.textContent = dateStr;
          headRight.appendChild(dateEl);
        }

        const recheckBtn = document.createElement('button');
        recheckBtn.type = 'button';
        recheckBtn.className = 'bb-upd-icon-btn';
        recheckBtn.id = 'bbUpdateCheckBtn';
        recheckBtn.title = isChecking ? '正在檢查更新…' : '重新檢查更新';
        recheckBtn.setAttribute('aria-label', '重新檢查更新');
        recheckBtn.disabled = isChecking;
        if (isChecking) recheckBtn.classList.add('is-spinning');
        recheckBtn.appendChild(createRefreshIconSvg());
        recheckBtn.addEventListener('click', () => triggerCheck({ force: true }));

        const dismissX = document.createElement('button');
        dismissX.type = 'button';
        dismissX.className = 'bb-upd-icon-btn';
        dismissX.id = 'bbUpdateDismissXBtn';
        dismissX.title = `略過 v${state.latestVersion} 提醒`;
        dismissX.setAttribute('aria-label', `略過 v${state.latestVersion} 更新提醒`);
        dismissX.textContent = '✕';
        dismissX.addEventListener('click', () => setDismissedVersion(state.latestVersion));

        headRight.append(recheckBtn, dismissX);
        head.append(titleGroup, headRight);
        banner.appendChild(head);

        if (state.summary) {
          const summaryEl = document.createElement('p');
          summaryEl.className = 'bb-upd-summary';
          summaryEl.textContent = state.summary;
          summaryEl.title = state.summary;
          banner.appendChild(summaryEl);
        }

        if (state.lastError && !isChecking) {
          const errNote = document.createElement('div');
          errNote.className = 'bb-upd-banner-note';
          errNote.textContent = `最新檢查：${state.lastError.message}`;
          banner.appendChild(errNote);
        }

        const actions = document.createElement('div');
        actions.className = 'bb-upd-actions';

        const cta = document.createElement('a');
        cta.className = 'bb-upd-cta';
        cta.id = 'bbUpdateOpenLink';
        cta.href = sanitizeReleaseUrl(state.htmlUrl);
        cta.target = '_blank';
        cta.rel = 'noopener noreferrer';
        cta.textContent = '前往 GitHub 更新 ↗';

        const dismissBtn = document.createElement('button');
        dismissBtn.type = 'button';
        dismissBtn.className = 'bb-upd-ghost-btn';
        dismissBtn.id = 'bbUpdateDismissBtn';
        dismissBtn.textContent = '略過此版本';
        dismissBtn.addEventListener('click', () => setDismissedVersion(state.latestVersion));

        actions.append(cta, dismissBtn);
        banner.appendChild(actions);

        slot.appendChild(banner);
        return;
      }

      // Compact single-row status strip
      const bar = document.createElement('div');
      bar.className = 'bb-upd-bar';
      bar.id = 'bbUpdateBar';

      const statusWrap = document.createElement('div');
      statusWrap.className = 'bb-upd-status';
      statusWrap.setAttribute('role', 'status');
      statusWrap.setAttribute('aria-live', 'polite');

      const dot = document.createElement('span');
      dot.className = 'bb-upd-dot';
      dot.setAttribute('aria-hidden', 'true');

      const textEl = document.createElement('span');
      textEl.className = 'bb-upd-text';

      const checkedHint = state.checkedAt
        ? `上次檢查：${formatRelativeCheckTime(state.checkedAt, now)}`
        : '尚未檢查更新';

      if (isChecking) {
        dot.classList.add('is-checking');
        textEl.textContent = '檢查最新版本中…';
        statusWrap.title = '正在查詢 GitHub Releases';
      } else if (isDismissedUpdate) {
        dot.classList.add('is-update');
        textEl.textContent = `有新版 v${state.latestVersion}`;
        statusWrap.title = `已略過 v${state.latestVersion} 提醒・${checkedHint}`;
      } else if (rateLimited) {
        dot.classList.add('is-error');
        const resetStr = formatTimeHM(state.rateLimitedUntil);
        textEl.textContent = resetStr
          ? `請求達上限，${resetStr} 後重試`
          : 'GitHub 請求達上限，請稍後再試';
        statusWrap.title = `${textEl.textContent}・${checkedHint}`;
      } else if (state.lastError) {
        dot.classList.add('is-error');
        textEl.textContent = state.lastError.message;
        statusWrap.title = state.latestVersion
          ? `${state.lastError.message}（上次已知最新 v${state.latestVersion}）`
          : state.lastError.message;
      } else if (state.source === 'none') {
        dot.classList.add('is-muted');
        textEl.textContent = '尚無正式釋出版本';
        statusWrap.title = checkedHint;
      } else if (state.latestVersion) {
        dot.classList.add('is-ok');
        const cmp = compareSemver(localVersion, state.latestVersion);
        if (cmp === 1) {
          textEl.textContent = `已是最新版（最新釋出 v${state.latestVersion}）`;
        } else {
          textEl.textContent = '已是最新版本';
        }
        statusWrap.title = `目前 v${localVersion}・GitHub 最新 v${state.latestVersion}・${checkedHint}`;
      } else {
        dot.classList.add('is-muted');
        textEl.textContent = '尚未檢查更新';
        statusWrap.title = '點擊右側按鈕檢查 GitHub 最新版本';
      }

      statusWrap.append(dot, textEl);

      const rightControls = document.createElement('div');
      rightControls.className = 'bb-upd-bar-actions';

      if (isDismissedUpdate && !isChecking) {
        const restoreBtn = document.createElement('button');
        restoreBtn.type = 'button';
        restoreBtn.className = 'bb-upd-link-btn';
        restoreBtn.id = 'bbUpdateShowBannerBtn';
        restoreBtn.textContent = '查看';
        restoreBtn.title = `重新顯示 v${state.latestVersion} 更新提醒`;
        restoreBtn.addEventListener('click', () => setDismissedVersion(null));
        rightControls.appendChild(restoreBtn);
      }

      const checkBtn = document.createElement('button');
      checkBtn.type = 'button';
      checkBtn.className = 'bb-upd-check-btn';
      checkBtn.id = 'bbUpdateCheckBtn';
      checkBtn.disabled = isChecking;
      if (isChecking) checkBtn.classList.add('is-spinning');

      const labelSpan = document.createElement('span');
      labelSpan.textContent = isChecking ? '檢查中' : state.lastError ? '重試' : '檢查更新';
      checkBtn.append(createRefreshIconSvg(), labelSpan);
      checkBtn.addEventListener('click', () => triggerCheck({ force: true }));

      rightControls.appendChild(checkBtn);
      bar.append(statusWrap, rightControls);
      slot.appendChild(bar);
    }

    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (areaName === 'local' && changes[STORAGE_KEY]) {
        currentState = normalizeState(changes[STORAGE_KEY].newValue);
        render();
      }
    });

    // Render initial status bar synchronously to prevent any layout shift while storage loads
    render();

    requestStateFromStorage().then(() => {
      const now = Date.now();
      if (!isCacheFresh(currentState, now) && !isRateLimited(currentState, now)) {
        void triggerCheck({ force: false });
      }
    });
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', mountPopupUpdateUI, { once: true });
    } else {
      mountPopupUpdateUI();
    }
  }
})(typeof globalThis !== 'undefined' ? globalThis : self);
