(() => {
  'use strict';

  const CORE = globalThis.BahaBgPatternCore;
  if (!CORE) return;

  let currentSettings = { ...CORE.DEFAULT_SETTINGS };
  let currentCustomImage = null;

  function applyToDocument(settings, customImage) {
    const html = document.documentElement;
    if (!html) return;

    const norm = CORE.normalizeSettings(settings);
    const pattern = CORE.getPatternById(norm.pattern);

    if (pattern.id === 'none') {
      html.removeAttribute('data-bb-bg-active');
      html.removeAttribute('data-bb-bg-pattern');
      html.style.removeProperty('--bb-bg-image-light');
      html.style.removeProperty('--bb-bg-image-dark');
      html.style.removeProperty('--bb-bg-size');
      html.style.removeProperty('--bb-bg-repeat');
      html.style.removeProperty('--bb-bg-position');
      html.style.removeProperty('--bb-bg-opacity');
      return;
    }

    if (pattern.id === 'custom') {
      const img = CORE.normalizeCustomImage(customImage);
      if (!img) {
        html.removeAttribute('data-bb-bg-active');
        html.removeAttribute('data-bb-bg-pattern');
        return;
      }
      const cssUrl = `url("${img.dataUrl}")`;
      html.style.setProperty('--bb-bg-image-light', cssUrl);
      html.style.setProperty('--bb-bg-image-dark', cssUrl);
      if (norm.customFit === 'tile') {
        html.style.setProperty('--bb-bg-size', 'auto');
        html.style.setProperty('--bb-bg-repeat', 'repeat');
        html.style.setProperty('--bb-bg-position', '0 0');
      } else {
        html.style.setProperty('--bb-bg-size', 'cover');
        html.style.setProperty('--bb-bg-repeat', 'no-repeat');
        html.style.setProperty('--bb-bg-position', 'center center');
      }
      html.style.setProperty('--bb-bg-opacity', String(norm.opacity / 100));
      html.setAttribute('data-bb-bg-pattern', 'custom');
      html.setAttribute('data-bb-bg-active', '1');
      return;
    }

    html.style.setProperty('--bb-bg-image-light', pattern.light);
    html.style.setProperty('--bb-bg-image-dark', pattern.dark);
    html.style.setProperty('--bb-bg-size', pattern.size);
    html.style.setProperty('--bb-bg-repeat', 'repeat');
    html.style.setProperty('--bb-bg-position', '0 0');
    html.style.setProperty('--bb-bg-opacity', String(norm.opacity / 100));
    html.setAttribute('data-bb-bg-pattern', pattern.id);
    html.setAttribute('data-bb-bg-active', '1');
  }

  function writeLocalCache(settings) {
    try {
      // Cache lightweight settings synchronously for zero-FOUC next navigation.
      // Custom image dataUrls stay in chrome.storage.local to avoid quota issues in localStorage.
      localStorage.setItem(CORE.LOCAL_CACHE_KEY, JSON.stringify(CORE.normalizeSettings(settings)));
    } catch (_) {}
  }

  // 1. Synchronous zero-FOUC apply from localStorage at document_start
  try {
    const cachedRaw = localStorage.getItem(CORE.LOCAL_CACHE_KEY);
    if (cachedRaw) {
      const cached = CORE.normalizeSettings(JSON.parse(cachedRaw));
      currentSettings = cached;
      if (cached.pattern !== 'none' && cached.pattern !== 'custom') {
        applyToDocument(cached, null);
      }
    }
  } catch (_) {}

  // 2. Authoritative load from chrome.storage.sync + chrome.storage.local
  function loadFromStorage() {
    if (typeof chrome === 'undefined' || !chrome.storage) return;
    chrome.storage.sync.get({ [CORE.SETTINGS_KEY]: CORE.DEFAULT_SETTINGS }, (syncRes) => {
      if (chrome.runtime?.lastError) return;
      currentSettings = CORE.normalizeSettings(syncRes?.[CORE.SETTINGS_KEY]);
      writeLocalCache(currentSettings);
      if (currentSettings.pattern === 'custom') {
        chrome.storage.local.get(CORE.CUSTOM_IMAGE_KEY, (localRes) => {
          if (chrome.runtime?.lastError) return;
          currentCustomImage = CORE.normalizeCustomImage(localRes?.[CORE.CUSTOM_IMAGE_KEY]);
          applyToDocument(currentSettings, currentCustomImage);
        });
      } else {
        applyToDocument(currentSettings, currentCustomImage);
      }
    });
  }

  loadFromStorage();

  // 3. Instant live updates across all open B.php / C.php / Co.php tabs
  if (typeof chrome !== 'undefined' && chrome.storage?.onChanged) {
    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (areaName === 'sync' && changes[CORE.SETTINGS_KEY]) {
        currentSettings = CORE.normalizeSettings(changes[CORE.SETTINGS_KEY].newValue);
        writeLocalCache(currentSettings);
        if (currentSettings.pattern === 'custom' && !currentCustomImage) {
          chrome.storage.local.get(CORE.CUSTOM_IMAGE_KEY, (localRes) => {
            if (chrome.runtime?.lastError) return;
            currentCustomImage = CORE.normalizeCustomImage(localRes?.[CORE.CUSTOM_IMAGE_KEY]);
            applyToDocument(currentSettings, currentCustomImage);
          });
        } else {
          applyToDocument(currentSettings, currentCustomImage);
        }
      } else if (areaName === 'local' && changes[CORE.CUSTOM_IMAGE_KEY]) {
        currentCustomImage = CORE.normalizeCustomImage(changes[CORE.CUSTOM_IMAGE_KEY].newValue);
        if (currentSettings.pattern === 'custom') {
          applyToDocument(currentSettings, currentCustomImage);
        }
      }
    });
  }
})();
