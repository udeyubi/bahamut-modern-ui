'use strict';

const BLK_CORE = globalThis.BahaBlacklistCore;
const IMG_CORE = globalThis.BahaImageUploaderCore;
const BG_CORE = globalThis.BahaBgPatternCore;
const AMBIENT_CORE = globalThis.BahaAmbientEffectCore;
const AMBIENT_RENDERER_FACTORY = globalThis.BahaAmbientRendererFactory;

const KEYS = {
  enabled: 'bb_enabled',
  autoPager: 'bb_auto_pager',
  noticePreview: 'bb_notice_preview',
  myPostsLastFloor: 'bb_my_posts_last_floor',
  slideToSend: 'bb_slide_to_send',
  pillEnabled: 'bb_pill_enabled',
  pillCompact: 'bb_pill_compact'
};

const ACTIVE_TAB_STORAGE_KEY = 'bb_popup_active_tab';
const TAB_IDS = ['general', 'personalize', 'blacklist', 'uploader'];

const AD_SETTINGS_KEY = 'bb_asset_drawer_settings';
const AD_DEFAULT_SETTINGS = Object.freeze({
  enabled: true,
  hideNativeCommentBtns: false,
  recentStickerLimit: 32,
  stickerWheelEnabled: true
});

const SOUND_SETTINGS_KEY = 'bb_notice_sound_settings';
const SOUND_CUSTOM_KEY = 'bb_notice_sound_custom_v1';
const SOUND_MAX_FILE_BYTES = 2 * 1024 * 1024; // 2 MB raw file limit (~2.7 MB base64 in chrome.storage.local)
const SOUND_ALLOWED_EXT_RE = /\.(?:mp3|wav|ogg|oga|m4a|aac|flac|webm|opus|mp4)$/i;
const SOUND_DEFAULT_SETTINGS = Object.freeze({
  enabled: false,
  threshold: 1,
  volume: 70
});

function normalizeSoundSettings(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const thresholdNum = Number(src.threshold);
  const threshold = Number.isFinite(thresholdNum)
    ? Math.min(99, Math.max(1, Math.round(thresholdNum)))
    : SOUND_DEFAULT_SETTINGS.threshold;
  const volumeNum = Number(src.volume);
  const volume = Number.isFinite(volumeNum)
    ? Math.min(100, Math.max(0, Math.round(volumeNum)))
    : SOUND_DEFAULT_SETTINGS.volume;
  return {
    enabled: Boolean(src.enabled),
    threshold,
    volume
  };
}

function normalizeCustomSoundRecord(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const dataUrl = typeof raw.dataUrl === 'string' ? raw.dataUrl.trim() : '';
  if (!/^data:audio\/[a-z0-9.+-]+(?:;[a-z0-9=._+-]+)*;base64,[a-z0-9+/=\s]+$/i.test(dataUrl)) {
    return null;
  }
  const name = typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim().slice(0, 120) : '自訂音效';
  const size = Number.isFinite(Number(raw.size)) && Number(raw.size) > 0 ? Math.round(Number(raw.size)) : 0;
  return {
    name,
    size,
    type: typeof raw.type === 'string' ? raw.type : '',
    dataUrl,
    updatedAt: Number.isFinite(Number(raw.updatedAt)) ? Number(raw.updatedAt) : Date.now()
  };
}

function formatAudioFileSize(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function normalizeAdSettings(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const limitNum = Number(src.recentStickerLimit);
  const clamped = Number.isFinite(limitNum) ? Math.min(72, Math.max(16, Math.round(limitNum))) : 32;
  return {
    enabled: src.enabled !== false,
    hideNativeCommentBtns: Boolean(src.hideNativeCommentBtns),
    recentStickerLimit: clamped,
    stickerWheelEnabled: src.stickerWheelEnabled !== false
  };
}

const versionPill = document.getElementById('versionPill');
const masterToggle = document.getElementById('masterToggle');
const autoPagerToggle = document.getElementById('autoPagerToggle');
const noticePreviewToggle = document.getElementById('noticePreviewToggle');
const myPostsLastFloorToggle = document.getElementById('myPostsLastFloorToggle');
const slideToSendToggle = document.getElementById('slideToSendToggle');
const pillEnabledToggle = document.getElementById('pillEnabledToggle');
const pillSubSettings = document.getElementById('pillSubSettings');
const pillCompactToggle = document.getElementById('pillCompactToggle');
const subSettingsSection = document.getElementById('subSettingsSection');
const bgPatternSection = document.getElementById('bgPatternSection');
const bgPatternCurrentLabel = document.getElementById('bgPatternCurrentLabel');
const bgEnabledToggle = document.getElementById('bgEnabledToggle');
const bgPatternSubSettings = document.getElementById('bgPatternSubSettings');
const bgPreviewBox = document.getElementById('bgPreviewBox');
const bgPreviewImg = document.getElementById('bgPreviewImg');
const bgPrevBtn = document.getElementById('bgPrevBtn');
const bgNextBtn = document.getElementById('bgNextBtn');
const bgPreviewCounter = document.getElementById('bgPreviewCounter');
const bgGalleryGrid = document.getElementById('bgGalleryGrid');
const bgGalleryMeta = document.getElementById('bgGalleryMeta');
const bgCustomFileLabel = document.getElementById('bgCustomFileLabel');
const bgCustomFileInput = document.getElementById('bgCustomFileInput');
const bgCustomChooseBtn = document.getElementById('bgCustomChooseBtn');
const bgCustomClearBtn = document.getElementById('bgCustomClearBtn');
const bgRotateModeSelect = document.getElementById('bgRotateModeSelect');
const bgIntervalSettings = document.getElementById('bgIntervalSettings');
const bgRotateIntervalRange = document.getElementById('bgRotateIntervalRange');
const bgRotateIntervalVal = document.getElementById('bgRotateIntervalVal');
const bgRotateIntervalFill = document.getElementById('bgRotateIntervalFill');
const bgRotateIntervalDots = document.getElementById('bgRotateIntervalDots');
const bgRotateShuffleToggle = document.getElementById('bgRotateShuffleToggle');
const bgCustomFitSelect = document.getElementById('bgCustomFitSelect');
const bgRightFillCredit = document.getElementById('bgRightFillCredit');
const bgOverlaySelect = document.getElementById('bgOverlaySelect');
const bgMotionToggle = document.getElementById('bgMotionToggle');
const bgOpacityInput = document.getElementById('bgOpacityInput');
const bgOpacityVal = document.getElementById('bgOpacityVal');
const bgCardOpacityInput = document.getElementById('bgCardOpacityInput');
const bgCardOpacityVal = document.getElementById('bgCardOpacityVal');
const bgCardBlurToggle = document.getElementById('bgCardBlurToggle');
const bgCustomStatus = document.getElementById('bgCustomStatus');
const ambientEffectSection = document.getElementById('ambientEffectSection');
const ambientCurrentLabel = document.getElementById('ambientCurrentLabel');
const ambientEnabledToggle = document.getElementById('ambientEnabledToggle');
const ambientSubSettings = document.getElementById('ambientSubSettings');
const ambientPreviewStage = document.getElementById('ambientPreviewStage');
const ambientPreviewCanvas = document.getElementById('ambientPreviewCanvas');
const ambientPreviewTag = document.getElementById('ambientPreviewTag');
const ambientEffectGrid = document.getElementById('ambientEffectGrid');
const ambientQualitySwitch = document.getElementById('ambientQualitySwitch');
const ambientLayerSelect = document.getElementById('ambientLayerSelect');
const ambientDensityInput = document.getElementById('ambientDensityInput');
const ambientDensityVal = document.getElementById('ambientDensityVal');
const ambientSpeedInput = document.getElementById('ambientSpeedInput');
const ambientSpeedVal = document.getElementById('ambientSpeedVal');
const ambientOpacityInput = document.getElementById('ambientOpacityInput');
const ambientOpacityVal = document.getElementById('ambientOpacityVal');
const noticeSoundSection = document.getElementById('noticeSoundSection');
const noticeSoundEnabledToggle = document.getElementById('noticeSoundEnabledToggle');
const noticeSoundSubSettings = document.getElementById('noticeSoundSubSettings');
const noticeSoundFileLabel = document.getElementById('noticeSoundFileLabel');
const noticeSoundFileInput = document.getElementById('noticeSoundFileInput');
const noticeSoundChooseBtn = document.getElementById('noticeSoundChooseBtn');
const noticeSoundResetBtn = document.getElementById('noticeSoundResetBtn');
const noticeSoundTestBtn = document.getElementById('noticeSoundTestBtn');
const noticeSoundStatus = document.getElementById('noticeSoundStatus');
const noticeSoundThresholdInput = document.getElementById('noticeSoundThresholdInput');
const noticeSoundVolumeInput = document.getElementById('noticeSoundVolumeInput');
const noticeSoundVolumeVal = document.getElementById('noticeSoundVolumeVal');
const blacklistSection = document.getElementById('blacklistSection');
const uploaderSection = document.getElementById('uploaderSection');
const assetDrawerSection = document.getElementById('assetDrawerSection');
const adEnabledToggle = document.getElementById('adEnabledToggle');
const adSubSettings = document.getElementById('adSubSettings');
const adStickerWheelToggle = document.getElementById('adStickerWheelToggle');
const adHideNativeCommentToggle = document.getElementById('adHideNativeCommentToggle');
const adRecentLimitInput = document.getElementById('adRecentLimitInput');
const reloadBanner = document.getElementById('reloadBanner');
const reloadBtn = document.getElementById('reloadBtn');

// Tabs
const tabButtons = Array.from(document.querySelectorAll('.bb-tab[role="tab"]'));
const tabPanels = Array.from(document.querySelectorAll('.bb-tab-panel[role="tabpanel"]'));

// Blacklist controls
const blkEnabledToggle = document.getElementById('blkEnabledToggle');
const blkLoginWarning = document.getElementById('blkLoginWarning');
const blkSubSettings = document.getElementById('blkSubSettings');
const blkHideToggle = document.getElementById('blkHideToggle');
const blkAutoBlockToggle = document.getElementById('blkAutoBlockToggle');
const blkCacheHoursSelect = document.getElementById('blkCacheHoursSelect');
const blkIntervalSelect = document.getElementById('blkIntervalSelect');
const blkDebugToggle = document.getElementById('blkDebugToggle');
const blkTotalCount = document.getElementById('blkTotalCount');
const blkDetectedLink = document.getElementById('blkDetectedLink');
const blkCacheStatus = document.getElementById('blkCacheStatus');
const blkClearCacheBtn = document.getElementById('blkClearCacheBtn');

// Blacklist list dialog controls
const blkListDialog = document.getElementById('blkListDialog');
const blkDialogCount = document.getElementById('blkDialogCount');
const blkDialogSearchWrap = document.getElementById('blkDialogSearchWrap');
const blkDialogSearch = document.getElementById('blkDialogSearch');
const blkDialogBody = document.getElementById('blkDialogBody');
const blkDialogCloseBtn = document.getElementById('blkDialogCloseBtn');
const blkDialogDoneBtn = document.getElementById('blkDialogDoneBtn');

// Image Uploader controls
const imgUploaderToggle = document.getElementById('imgUploaderToggle');
const imgHistoryCount = document.getElementById('imgHistoryCount');
const imgHistoryStatus = document.getElementById('imgHistoryStatus');
const openImgHistoryBtn = document.getElementById('openImgHistoryBtn');
const imgHistoryDialog = document.getElementById('imgHistoryDialog');
const imgDialogCount = document.getElementById('imgDialogCount');
const imgDialogBody = document.getElementById('imgDialogBody');
const imgDialogCloseBtn = document.getElementById('imgDialogCloseBtn');
const imgDialogDoneBtn = document.getElementById('imgDialogDoneBtn');
const imgDialogExportBtn = document.getElementById('imgDialogExportBtn');
const imgDialogClearBtn = document.getElementById('imgDialogClearBtn');

const imgHistoryStore = IMG_CORE?.createHistoryStore();

let initialEnabled = true;
let blkSettings = { ...BLK_CORE.DEFAULT_SETTINGS };
let blkCacheSnapshot = {};
let imgSettings = { ...(IMG_CORE?.DEFAULT_SETTINGS || { enabled: true }) };
let adSettings = { ...AD_DEFAULT_SETTINGS };
let bgSettings = BG_CORE
  ? { ...BG_CORE.DEFAULT_SETTINGS }
  : {
      enabled: false,
      fitMode: 'cover',
      overlay: 'left-fade',
      bgOpacity: 100,
      cardOpacity: 78,
      cardBlur: true,
      motionEffect: false,
      rotateMode: 'fixed',
      rotateIntervalSec: 30,
      rotateShuffle: true,
      activeImageId: ''
    };
let bgGallerySnapshot = [];
let bgStatusTimer = null;
let ambientSettings = AMBIENT_CORE
  ? { ...AMBIENT_CORE.DEFAULT_SETTINGS }
  : { enabled: false, effect: 'snow', quality: 'high', layer: 'front', density: 60, speed: 100, opacity: 75 };
let ambientPreviewRenderer = null;
let ambientPreviewCtx = null;
let ambientPreviewRaf = 0;
let ambientPreviewLastMs = 0;
let ambientPreviewSimT = 12;
let soundSettings = { ...SOUND_DEFAULT_SETTINGS };
let customSoundSnapshot = null;
let soundStatusTimer = null;
let activePreviewCleanup = null;
let imgHistorySnapshot = [];
let cacheStatusTimer = null;

try {
  const manifest = chrome.runtime.getManifest();
  if (manifest?.version && versionPill) {
    versionPill.textContent = `v${manifest.version}`;
  }
} catch (_) {}

// ---------- Accessible Tab Bar ----------
function activateTab(tabId, { focus = false, persist = true } = {}) {
  const nextId = TAB_IDS.includes(tabId) ? tabId : 'general';
  for (const btn of tabButtons) {
    const selected = btn.dataset.tab === nextId;
    btn.setAttribute('aria-selected', selected ? 'true' : 'false');
    btn.setAttribute('tabindex', selected ? '0' : '-1');
    if (selected && focus) btn.focus();
  }
  for (const panel of tabPanels) {
    panel.hidden = panel.dataset.panel !== nextId;
  }
  syncAmbientPreviewPlayback?.();
  if (persist) {
    try {
      localStorage.setItem(ACTIVE_TAB_STORAGE_KEY, nextId);
    } catch (_) {}
  }
}

try {
  const savedTab = localStorage.getItem(ACTIVE_TAB_STORAGE_KEY);
  if (savedTab && TAB_IDS.includes(savedTab)) {
    activateTab(savedTab, { focus: false, persist: false });
  }
} catch (_) {}

tabButtons.forEach((btn, idx) => {
  btn.addEventListener('click', () => {
    activateTab(btn.dataset.tab, { focus: false, persist: true });
  });
  btn.addEventListener('keydown', (e) => {
    let targetIdx = null;
    if (e.key === 'ArrowRight') targetIdx = (idx + 1) % tabButtons.length;
    else if (e.key === 'ArrowLeft') targetIdx = (idx - 1 + tabButtons.length) % tabButtons.length;
    else if (e.key === 'Home') targetIdx = 0;
    else if (e.key === 'End') targetIdx = tabButtons.length - 1;
    if (targetIdx !== null) {
      e.preventDefault();
      activateTab(tabButtons[targetIdx].dataset.tab, { focus: true, persist: true });
    }
  });
});

function syncSubSettingsDisabled(enabled) {
  subSettingsSection?.classList.toggle('is-disabled', !enabled);
  bgPatternSection?.classList.toggle('is-disabled', !enabled);
  ambientEffectSection?.classList.toggle('is-disabled', !enabled);
  noticeSoundSection?.classList.toggle('is-disabled', !enabled);
  blacklistSection?.classList.toggle('is-disabled', !enabled);
  uploaderSection?.classList.toggle('is-disabled', !enabled);
  assetDrawerSection?.classList.toggle('is-disabled', !enabled);
}

// ---------- Ambient Overlay Effect Settings & Live Mini Preview ----------
function isPopupDarkMode() {
  try {
    return window.matchMedia?.('(prefers-color-scheme: dark)')?.matches !== false;
  } catch (_) {
    return true;
  }
}

function stopAmbientPreview() {
  if (ambientPreviewRaf) {
    cancelAnimationFrame(ambientPreviewRaf);
    ambientPreviewRaf = 0;
  }
  ambientPreviewLastMs = 0;
}

function configureAmbientPreview() {
  if (!AMBIENT_CORE || !AMBIENT_RENDERER_FACTORY || !ambientPreviewCanvas || !ambientPreviewStage) return false;
  const rect = ambientPreviewStage.getBoundingClientRect();
  const w = Math.max(180, Math.round(rect.width || 292));
  const h = Math.max(60, Math.round(rect.height || 76));
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const bw = Math.round(w * dpr);
  const bh = Math.round(h * dpr);

  if (ambientPreviewCanvas.width !== bw || ambientPreviewCanvas.height !== bh) {
    ambientPreviewCanvas.width = bw;
    ambientPreviewCanvas.height = bh;
  }
  if (!ambientPreviewCtx) {
    ambientPreviewCtx = ambientPreviewCanvas.getContext('2d', { alpha: true });
  }
  if (!ambientPreviewCtx) return false;
  ambientPreviewCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

  if (!ambientPreviewRenderer) {
    ambientPreviewRenderer = AMBIENT_RENDERER_FACTORY(
      (sw, sh) => {
        const c = document.createElement('canvas');
        c.width = sw;
        c.height = sh;
        return c;
      },
      { miniPreview: true }
    );
  }

  const meta = AMBIENT_CORE.getEffectMeta(ambientSettings.effect);
  const qualityText = ambientSettings.quality === 'standard' ? '普通' : '高精細';
  ambientPreviewStage.style.background = meta.backdropDark;
  if (ambientPreviewTag) {
    ambientPreviewTag.textContent = `${meta.label} · ${qualityText}`;
  }

  ambientPreviewRenderer.configure({
    viewW: w,
    viewH: h,
    isDark: true,
    quality: ambientSettings.quality,
    seed: 20261230,
    effect: ambientSettings.effect,
    density: ambientSettings.density
  });
  return true;
}

function tickAmbientPreview(nowMs) {
  ambientPreviewRaf = 0;
  if (!ambientSettings.enabled || !ambientPreviewRenderer || !ambientPreviewCtx) return;
  const panel = document.getElementById('tabPanelPersonalize');
  if (panel?.hidden) return;

  const dt = ambientPreviewLastMs ? Math.min(0.05, Math.max(0.001, (nowMs - ambientPreviewLastMs) / 1000)) : 0.016;
  ambientPreviewLastMs = nowMs;
  const speedMul = ambientSettings.speed / 100;
  ambientPreviewSimT += dt * speedMul;
  ambientPreviewRenderer.render(ambientPreviewCtx, ambientPreviewSimT, dt, speedMul, ambientSettings.opacity);
  ambientPreviewRaf = requestAnimationFrame(tickAmbientPreview);
}

function syncAmbientPreviewPlayback() {
  const panel = document.getElementById('tabPanelPersonalize');
  const visible = Boolean(ambientSettings.enabled && panel && !panel.hidden);
  if (!visible) {
    stopAmbientPreview();
    return;
  }
  if (!configureAmbientPreview()) return;
  if (!ambientPreviewRaf) {
    ambientPreviewLastMs = 0;
    ambientPreviewRenderer.render(ambientPreviewCtx, ambientPreviewSimT, 0, ambientSettings.speed / 100, ambientSettings.opacity);
    ambientPreviewRaf = requestAnimationFrame(tickAmbientPreview);
  }
}

function renderAmbientSettings(nextSettings) {
  if (!AMBIENT_CORE) return;
  ambientSettings = AMBIENT_CORE.normalizeSettings(nextSettings);

  if (ambientEnabledToggle) ambientEnabledToggle.checked = ambientSettings.enabled;
  if (ambientSubSettings) ambientSubSettings.hidden = !ambientSettings.enabled;
  if (ambientLayerSelect) ambientLayerSelect.value = ambientSettings.layer;
  if (ambientDensityInput) ambientDensityInput.value = String(ambientSettings.density);
  if (ambientDensityVal) ambientDensityVal.textContent = `${ambientSettings.density}%`;
  if (ambientSpeedInput) ambientSpeedInput.value = String(ambientSettings.speed);
  if (ambientSpeedVal) ambientSpeedVal.textContent = AMBIENT_CORE.formatSpeed(ambientSettings.speed);
  if (ambientOpacityInput) ambientOpacityInput.value = String(ambientSettings.opacity);
  if (ambientOpacityVal) ambientOpacityVal.textContent = `${ambientSettings.opacity}%`;

  if (ambientEffectGrid) {
    for (const pill of ambientEffectGrid.querySelectorAll('[data-ambient-effect]')) {
      const isSelected = pill.dataset.ambientEffect === ambientSettings.effect;
      pill.classList.toggle('is-active', isSelected);
      pill.setAttribute('aria-checked', isSelected ? 'true' : 'false');
    }
  }

  if (ambientQualitySwitch) {
    for (const btn of ambientQualitySwitch.querySelectorAll('[data-ambient-quality]')) {
      const isSelected = btn.dataset.ambientQuality === ambientSettings.quality;
      btn.classList.toggle('is-active', isSelected);
      btn.setAttribute('aria-checked', isSelected ? 'true' : 'false');
    }
  }

  if (ambientCurrentLabel) {
    if (ambientSettings.enabled) {
      const meta = AMBIENT_CORE.getEffectMeta(ambientSettings.effect);
      ambientCurrentLabel.textContent = meta.label;
      ambientCurrentLabel.classList.add('is-active');
    } else {
      ambientCurrentLabel.textContent = '未啟用';
      ambientCurrentLabel.classList.remove('is-active');
    }
  }

  syncAmbientPreviewPlayback();
}

function saveAmbientSettings(patch) {
  if (!AMBIENT_CORE) return;
  const next = AMBIENT_CORE.normalizeSettings({ ...ambientSettings, ...patch });
  renderAmbientSettings(next);
  chrome.storage.sync.set({ [AMBIENT_CORE.SETTINGS_KEY]: next });
}

// ---------- Custom Background Image Settings ----------
function showBgCustomStatus(message, { isError = false, duration = 3200 } = {}) {
  if (!bgCustomStatus) return;
  bgCustomStatus.textContent = message;
  bgCustomStatus.classList.toggle('is-error', Boolean(isError));
  if (bgStatusTimer) clearTimeout(bgStatusTimer);
  if (message && duration > 0) {
    bgStatusTimer = setTimeout(() => {
      bgCustomStatus.textContent = '';
      bgCustomStatus.classList.remove('is-error');
      bgStatusTimer = null;
    }, duration);
  }
}

function getActiveBgImage() {
  if (!bgGallerySnapshot.length) return null;
  if (bgSettings.activeImageId) {
    const found = bgGallerySnapshot.find((img) => img.id === bgSettings.activeImageId);
    if (found) return found;
  }
  return bgGallerySnapshot[0];
}

function updateBgPreviewBox() {
  if (!bgPreviewBox || !bgPreviewImg) return;
  const activeImg = getActiveBgImage();
  const total = bgGallerySnapshot.length;
  const activeIdx = activeImg ? bgGallerySnapshot.findIndex((i) => i.id === activeImg.id) : -1;

  if (bgPrevBtn) bgPrevBtn.hidden = total < 2;
  if (bgNextBtn) bgNextBtn.hidden = total < 2;
  if (bgPreviewCounter) {
    bgPreviewCounter.hidden = total < 2;
    if (total >= 2) bgPreviewCounter.textContent = `${activeIdx + 1} / ${total}`;
  }

  if (activeImg?.dataUrl) {
    bgPreviewBox.classList.remove('is-empty');
    if (bgSettings.fitMode === 'right-fill') {
      const ar = (activeImg.width > 0 && activeImg.height > 0)
        ? (activeImg.width / activeImg.height)
        : 1.7778;
      const fillRgb = activeImg.leftEdgeColor || 'rgb(17, 17, 17)';
      const rgbInner = fillRgb.replace(/^rgb\(|\)$/g, '').trim();
      const imgW = Math.round(92 * ar);
      const feather = Math.min(48, Math.round(imgW * 0.3));
      const featherGrad = `linear-gradient(to left, rgba(${rgbInner}, 0) 0, rgba(${rgbInner}, 0) ${Math.max(0, imgW - feather)}px, rgba(${rgbInner}, 0.35) ${Math.max(0, imgW - Math.round(feather * 0.55))}px, rgba(${rgbInner}, 0.8) ${Math.max(0, imgW - Math.round(feather * 0.2))}px, rgba(${rgbInner}, 1) ${imgW + 1}px, rgba(${rgbInner}, 1) 100%)`;
      bgPreviewImg.style.backgroundImage = `${featherGrad}, url("${activeImg.dataUrl}")`;
      bgPreviewImg.style.backgroundSize = '100% 100%, auto 100%';
      bgPreviewImg.style.backgroundRepeat = 'no-repeat, no-repeat';
      bgPreviewImg.style.backgroundPosition = '0 0, right center';
      bgPreviewImg.style.backgroundColor = fillRgb;
    } else if (bgSettings.fitMode === 'contain-fill') {
      bgPreviewImg.style.backgroundImage = `url("${activeImg.dataUrl}")`;
      bgPreviewImg.style.backgroundSize = 'contain';
      bgPreviewImg.style.backgroundRepeat = 'no-repeat';
      bgPreviewImg.style.backgroundPosition = 'center center';
      bgPreviewImg.style.backgroundColor = activeImg.edgeColor || 'transparent';
    } else if (bgSettings.fitMode === 'tile') {
      bgPreviewImg.style.backgroundImage = `url("${activeImg.dataUrl}")`;
      bgPreviewImg.style.backgroundSize = '48px auto';
      bgPreviewImg.style.backgroundRepeat = 'repeat';
      bgPreviewImg.style.backgroundPosition = '0 0';
      bgPreviewImg.style.backgroundColor = 'transparent';
    } else {
      bgPreviewImg.style.backgroundImage = `url("${activeImg.dataUrl}")`;
      bgPreviewImg.style.backgroundSize = 'cover';
      bgPreviewImg.style.backgroundRepeat = 'no-repeat';
      bgPreviewImg.style.backgroundPosition = 'center center';
      bgPreviewImg.style.backgroundColor = 'transparent';
    }
    bgPreviewImg.style.opacity = String(bgSettings.bgOpacity / 100);
  } else {
    bgPreviewBox.classList.add('is-empty');
    bgPreviewImg.style.backgroundImage = 'none';
    bgPreviewImg.style.backgroundColor = 'transparent';
    bgPreviewImg.style.opacity = '1';
  }
}

function updateBgStatusBadge() {
  if (!bgPatternCurrentLabel) return;
  if (!bgSettings.enabled) {
    bgPatternCurrentLabel.textContent = '未啟用';
  } else if (bgGallerySnapshot.length > 1 && bgSettings.rotateMode !== 'fixed') {
    bgPatternCurrentLabel.textContent = `輪播中 (${bgGallerySnapshot.length})`;
  } else if (bgGallerySnapshot.length) {
    bgPatternCurrentLabel.textContent = '已套用';
  } else {
    bgPatternCurrentLabel.textContent = '待選擇圖片';
  }
}

function renderBgGalleryGrid() {
  if (!BG_CORE || !bgGalleryGrid) return;
  const total = bgGallerySnapshot.length;
  bgGalleryGrid.hidden = total === 0;
  bgGalleryGrid.replaceChildren();

  const activeImg = getActiveBgImage();
  for (const item of bgGallerySnapshot) {
    const tile = document.createElement('div');
    tile.className = 'bb-bg-thumb';
    if (activeImg && activeImg.id === item.id) tile.classList.add('is-active');
    tile.dataset.imageId = item.id;
    tile.setAttribute('role', 'button');
    tile.tabIndex = 0;
    tile.title = item.name;

    const imgEl = document.createElement('img');
    imgEl.className = 'bb-bg-thumb-img';
    imgEl.src = item.dataUrl;
    imgEl.alt = item.name;

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'bb-bg-thumb-del';
    delBtn.title = `移除 ${item.name}`;
    delBtn.setAttribute('aria-label', `移除 ${item.name}`);
    delBtn.textContent = '✕';
    delBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      removeBgImageById(item.id);
    });

    tile.addEventListener('click', () => {
      saveBgSettings({ activeImageId: item.id });
    });
    tile.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        saveBgSettings({ activeImageId: item.id });
      }
    });

    tile.append(imgEl, delBtn);
    bgGalleryGrid.appendChild(tile);
  }

  if (total > 0 && total < BG_CORE.MAX_IMAGES) {
    const addBtn = document.createElement('button');
    addBtn.type = 'button';
    addBtn.className = 'bb-bg-thumb bb-bg-thumb-add';
    addBtn.title = '新增背景圖片';
    addBtn.setAttribute('aria-label', '新增背景圖片');
    addBtn.textContent = '+';
    addBtn.addEventListener('click', () => bgCustomFileInput?.click());
    bgGalleryGrid.appendChild(addBtn);
  }
}

function renderBgFileSummary() {
  if (!BG_CORE) return;
  const activeImg = getActiveBgImage();
  const total = bgGallerySnapshot.length;
  const totalBytes = BG_CORE.getGalleryTotalBytes(bgGallerySnapshot);

  if (bgCustomFileLabel) {
    if (activeImg) {
      const sizeStr = BG_CORE.formatFileSize(activeImg.size);
      const dimStr = activeImg.width && activeImg.height ? `${activeImg.width}×${activeImg.height}` : '';
      const meta = [dimStr, sizeStr].filter(Boolean).join(' · ');
      const label = meta ? `${activeImg.name} (${meta})` : activeImg.name;
      bgCustomFileLabel.textContent = label;
      bgCustomFileLabel.title = label;
    } else {
      bgCustomFileLabel.textContent = '尚未選擇圖片';
      bgCustomFileLabel.title = '尚未選擇圖片';
    }
  }
  if (bgGalleryMeta) {
    const totalSizeStr = totalBytes ? ` · ${BG_CORE.formatFileSize(totalBytes)}` : '';
    bgGalleryMeta.textContent = `${total} / ${BG_CORE.MAX_IMAGES} 張${totalSizeStr}`;
  }
  if (bgCustomChooseBtn) {
    bgCustomChooseBtn.disabled = total >= BG_CORE.MAX_IMAGES;
    bgCustomChooseBtn.textContent = total >= BG_CORE.MAX_IMAGES ? '已達上限' : '新增圖片';
  }
  if (bgCustomClearBtn) {
    bgCustomClearBtn.disabled = total === 0;
  }
}

function buildBgIntervalDots() {
  if (!BG_CORE || !bgRotateIntervalDots) return;
  bgRotateIntervalDots.replaceChildren();
  const steps = BG_CORE.ROTATE_INTERVAL_STEPS;
  if (bgRotateIntervalRange) {
    bgRotateIntervalRange.min = '0';
    bgRotateIntervalRange.max = String(steps.length - 1);
  }
  for (let i = 0; i < steps.length; i++) {
    const dot = document.createElement('span');
    dot.className = 'bb-bg-step-dot';
    dot.dataset.stepIndex = String(i);
    bgRotateIntervalDots.appendChild(dot);
  }
}

function renderBgIntervalSlider(sec) {
  if (!BG_CORE) return;
  const steps = BG_CORE.ROTATE_INTERVAL_STEPS;
  const snapped = BG_CORE.snapIntervalSec(sec);
  const idx = Math.max(0, steps.indexOf(snapped));
  const pct = steps.length > 1 ? (idx / (steps.length - 1)) * 100 : 0;

  if (bgRotateIntervalRange) bgRotateIntervalRange.value = String(idx);
  if (bgRotateIntervalVal) bgRotateIntervalVal.textContent = BG_CORE.formatIntervalSec(snapped);
  if (bgRotateIntervalFill) bgRotateIntervalFill.style.width = `${pct}%`;
  if (bgRotateIntervalDots) {
    for (const dot of bgRotateIntervalDots.querySelectorAll('.bb-bg-step-dot')) {
      dot.classList.toggle('is-filled', Number(dot.dataset.stepIndex) <= idx);
    }
  }
}

buildBgIntervalDots();

function renderBgSettings(nextSettings) {
  if (!BG_CORE) return;
  bgSettings = BG_CORE.normalizeSettings(nextSettings);

  if (bgEnabledToggle) bgEnabledToggle.checked = bgSettings.enabled;
  if (bgPatternSubSettings) bgPatternSubSettings.hidden = !bgSettings.enabled;
  if (bgRotateModeSelect) bgRotateModeSelect.value = bgSettings.rotateMode;
  if (bgIntervalSettings) bgIntervalSettings.hidden = bgSettings.rotateMode !== 'interval';
  renderBgIntervalSlider(bgSettings.rotateIntervalSec);
  if (bgRotateShuffleToggle) bgRotateShuffleToggle.checked = bgSettings.rotateShuffle;
  if (bgCustomFitSelect) bgCustomFitSelect.value = bgSettings.fitMode;
  if (bgRightFillCredit) bgRightFillCredit.hidden = bgSettings.fitMode !== 'right-fill';
  if (bgOverlaySelect) bgOverlaySelect.value = bgSettings.overlay;
  if (bgMotionToggle) bgMotionToggle.checked = bgSettings.motionEffect;
  if (bgOpacityInput) bgOpacityInput.value = String(bgSettings.bgOpacity);
  if (bgOpacityVal) bgOpacityVal.textContent = `${bgSettings.bgOpacity}%`;
  if (bgCardOpacityInput) bgCardOpacityInput.value = String(bgSettings.cardOpacity);
  if (bgCardOpacityVal) bgCardOpacityVal.textContent = `${bgSettings.cardOpacity}%`;
  if (bgCardBlurToggle) bgCardBlurToggle.checked = bgSettings.cardBlur;

  updateBgStatusBadge();
  updateBgPreviewBox();
  renderBgGalleryGrid();
  renderBgFileSummary();
}

function renderBgGallery(rawGallery, legacySingle) {
  if (!BG_CORE) return;
  bgGallerySnapshot = BG_CORE.normalizeGallery(rawGallery, legacySingle);
  updateBgStatusBadge();
  updateBgPreviewBox();
  renderBgGalleryGrid();
  renderBgFileSummary();
}

function saveBgSettings(patch) {
  if (!BG_CORE) return;
  const next = BG_CORE.normalizeSettings({ ...bgSettings, ...patch });
  renderBgSettings(next);
  chrome.storage.sync.set({ [BG_CORE.SETTINGS_KEY]: next });
}

function persistBgGallery(nextGallery, nextSettingsPatch, statusMsg) {
  if (!BG_CORE) return;
  chrome.storage.local.set({ [BG_CORE.GALLERY_KEY]: nextGallery }, () => {
    if (chrome.runtime.lastError) {
      showBgCustomStatus('儲存圖庫失敗（可能超過本機儲存空間）', { isError: true });
      return;
    }
    chrome.storage.local.remove(BG_CORE.CUSTOM_IMAGE_KEY);
    renderBgGallery(nextGallery, null);
    if (nextSettingsPatch) saveBgSettings(nextSettingsPatch);
    if (statusMsg) showBgCustomStatus(statusMsg);
  });
}

function removeBgImageById(id) {
  const next = bgGallerySnapshot.filter((item) => item.id !== id);
  const patch = {};
  if (!next.length) {
    patch.enabled = false;
    patch.activeImageId = '';
  } else if (bgSettings.activeImageId === id) {
    patch.activeImageId = next[0].id;
  }
  persistBgGallery(next, patch, next.length ? '已移除圖片' : '已清除全部圖片');
}

function stepBgPreview(delta) {
  if (bgGallerySnapshot.length < 2) return;
  const activeImg = getActiveBgImage();
  const idx = activeImg ? bgGallerySnapshot.findIndex((i) => i.id === activeImg.id) : 0;
  const nextIdx = (idx + delta + bgGallerySnapshot.length) % bgGallerySnapshot.length;
  saveBgSettings({ activeImageId: bgGallerySnapshot[nextIdx].id });
}

async function handleBgCustomFilesSelected(files) {
  if (!BG_CORE || !files?.length) return;
  const slotsLeft = BG_CORE.MAX_IMAGES - bgGallerySnapshot.length;
  if (slotsLeft <= 0) {
    showBgCustomStatus(`最多可儲存 ${BG_CORE.MAX_IMAGES} 張背景圖片，請先移除舊圖`, { isError: true });
    return;
  }

  const queue = Array.from(files).slice(0, slotsLeft);
  const nextGallery = [...bgGallerySnapshot];
  let totalBytes = BG_CORE.getGalleryTotalBytes(nextGallery);
  let addedCount = 0;
  let lastAddedId = '';
  let lastErr = '';

  showBgCustomStatus(`處理圖片中 (0/${queue.length})…`, { duration: 0 });
  for (let i = 0; i < queue.length; i++) {
    try {
      const record = await BG_CORE.processImageFile(queue[i]);
      if (totalBytes + record.size > BG_CORE.MAX_GALLERY_BYTES) {
        lastErr = '圖庫總容量已接近上限，部分圖片未加入';
        break;
      }
      nextGallery.push(record);
      totalBytes += record.size;
      addedCount++;
      lastAddedId = record.id;
      showBgCustomStatus(`處理圖片中 (${i + 1}/${queue.length})…`, { duration: 0 });
    } catch (err) {
      lastErr = err?.message || '部分圖片處理失敗';
    }
  }

  if (!addedCount) {
    showBgCustomStatus(lastErr || '無法加入圖片', { isError: true });
    return;
  }

  const msg = lastErr
    ? `已加入 ${addedCount} 張（${lastErr}）`
    : `已加入 ${addedCount} 張背景圖片`;
  persistBgGallery(nextGallery, { enabled: true, activeImageId: lastAddedId }, msg);
}

function showSoundStatus(message, { isError = false, duration = 3200 } = {}) {
  if (!noticeSoundStatus) return;
  noticeSoundStatus.textContent = message;
  noticeSoundStatus.classList.toggle('is-error', Boolean(isError));
  if (soundStatusTimer) clearTimeout(soundStatusTimer);
  if (message && duration > 0) {
    soundStatusTimer = setTimeout(() => {
      noticeSoundStatus.textContent = '';
      noticeSoundStatus.classList.remove('is-error');
      soundStatusTimer = null;
    }, duration);
  }
}

function syncNumberStepper(input) {
  if (!input) return;
  const stepper = input.closest('.bb-stepper');
  if (!stepper) return;
  const min = Number(input.min);
  const max = Number(input.max);
  const val = Number(input.value);
  const decBtn = stepper.querySelector('.bb-stepper-btn[data-step="-1"]');
  const incBtn = stepper.querySelector('.bb-stepper-btn[data-step="1"]');
  if (decBtn && Number.isFinite(min)) {
    decBtn.disabled = Number.isFinite(val) && val <= min;
  }
  if (incBtn && Number.isFinite(max)) {
    incBtn.disabled = Number.isFinite(val) && val >= max;
  }
}

function bindNumberStepper(input, onCommit) {
  if (!input) return;
  const stepper = input.closest('.bb-stepper');
  if (!stepper) return;

  const min = Number.isFinite(Number(input.min)) ? Number(input.min) : -Infinity;
  const max = Number.isFinite(Number(input.max)) ? Number(input.max) : Infinity;
  const step = Number.isFinite(Number(input.step)) && Number(input.step) > 0 ? Number(input.step) : 1;

  const stepValue = (dir) => {
    const raw = Number(input.value);
    const base = Number.isFinite(raw) ? raw : (Number.isFinite(min) ? min : 0);
    const next = Math.min(max, Math.max(min, Math.round(base + dir * step)));
    if (String(next) !== input.value) {
      input.value = String(next);
    }
    syncNumberStepper(input);
    return next;
  };

  stepper.querySelectorAll('.bb-stepper-btn').forEach((btn) => {
    const dir = Number(btn.dataset.step) < 0 ? -1 : 1;
    let holdDelayTimer = null;
    let holdRepeatTimer = null;
    let activeHold = false;
    let suppressNextClick = false;

    const finishHold = () => {
      if (holdDelayTimer) {
        clearTimeout(holdDelayTimer);
        holdDelayTimer = null;
      }
      if (holdRepeatTimer) {
        clearInterval(holdRepeatTimer);
        holdRepeatTimer = null;
      }
      if (activeHold) {
        activeHold = false;
        onCommit();
      }
    };

    btn.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || btn.disabled) return;
      e.preventDefault();
      activeHold = true;
      suppressNextClick = true;
      stepValue(dir);
      holdDelayTimer = setTimeout(() => {
        holdDelayTimer = null;
        holdRepeatTimer = setInterval(() => {
          if (btn.disabled) {
            finishHold();
            return;
          }
          stepValue(dir);
        }, 65);
      }, 360);
    });

    btn.addEventListener('pointerup', finishHold);
    btn.addEventListener('pointercancel', finishHold);
    btn.addEventListener('pointerleave', finishHold);
    btn.addEventListener('blur', finishHold);

    btn.addEventListener('click', (e) => {
      if (suppressNextClick) {
        suppressNextClick = false;
        e.preventDefault();
        return;
      }
      if (btn.disabled) return;
      stepValue(dir);
      onCommit();
    });
  });

  input.addEventListener('input', () => syncNumberStepper(input));
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      onCommit();
      input.blur();
    }
  });

  syncNumberStepper(input);
}

function renderSoundSettings(nextSettings) {
  soundSettings = normalizeSoundSettings(nextSettings);
  if (noticeSoundEnabledToggle) noticeSoundEnabledToggle.checked = soundSettings.enabled;
  if (noticeSoundSubSettings) noticeSoundSubSettings.hidden = !soundSettings.enabled;
  if (noticeSoundThresholdInput) {
    noticeSoundThresholdInput.value = String(soundSettings.threshold);
    syncNumberStepper(noticeSoundThresholdInput);
  }
  if (noticeSoundVolumeInput) noticeSoundVolumeInput.value = String(soundSettings.volume);
  if (noticeSoundVolumeVal) noticeSoundVolumeVal.textContent = `${soundSettings.volume}%`;
}

function saveSoundSettings(patch) {
  const next = normalizeSoundSettings({ ...soundSettings, ...patch });
  renderSoundSettings(next);
  chrome.storage.sync.set({ [SOUND_SETTINGS_KEY]: next });
}

function renderCustomSoundMeta(record) {
  customSoundSnapshot = normalizeCustomSoundRecord(record);
  if (noticeSoundFileLabel) {
    if (customSoundSnapshot) {
      const sizeStr = formatAudioFileSize(customSoundSnapshot.size);
      const label = sizeStr ? `${customSoundSnapshot.name} (${sizeStr})` : customSoundSnapshot.name;
      noticeSoundFileLabel.textContent = label;
      noticeSoundFileLabel.title = label;
    } else {
      noticeSoundFileLabel.textContent = '內建預設提示音';
      noticeSoundFileLabel.title = '內建預設提示音';
    }
  }
  if (noticeSoundResetBtn) {
    noticeSoundResetBtn.disabled = !customSoundSnapshot;
  }
}

function stopActiveSoundPreview() {
  if (typeof activePreviewCleanup === 'function') {
    const fn = activePreviewCleanup;
    activePreviewCleanup = null;
    fn();
  }
  if (noticeSoundTestBtn) {
    noticeSoundTestBtn.textContent = '試聽';
    noticeSoundTestBtn.classList.remove('is-playing');
  }
}

function playDefaultChimePreview(volumePercent, onEnded) {
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) {
    onEnded?.(new Error('AudioContext unavailable'));
    return () => {};
  }
  const gainScale = Math.min(1, Math.max(0, Number(volumePercent) / 100));
  let ctx = null;
  let endTimer = null;
  let stopped = false;

  const cleanup = () => {
    if (stopped) return;
    stopped = true;
    if (endTimer) {
      clearTimeout(endTimer);
      endTimer = null;
    }
    if (ctx) {
      const c = ctx;
      ctx = null;
      c.close().catch(() => {});
    }
  };

  try {
    ctx = new AudioCtx();
    const now = ctx.currentTime + 0.015;
    const master = ctx.createGain();
    master.gain.setValueAtTime(0.32 * gainScale, now);
    master.connect(ctx.destination);

    const scheduleNote = (freq, startOffset, duration, type, peak) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now + startOffset);
      gain.gain.setValueAtTime(0.0001, now + startOffset);
      gain.gain.linearRampToValueAtTime(peak, now + startOffset + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + duration);
      osc.connect(gain);
      gain.connect(master);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + duration + 0.02);
    };

    scheduleNote(880, 0, 0.22, 'sine', 0.9);
    scheduleNote(1760, 0, 0.14, 'triangle', 0.18);
    scheduleNote(1318.51, 0.095, 0.36, 'sine', 1.0);
    scheduleNote(2637.02, 0.095, 0.2, 'triangle', 0.14);

    const resumePromise = ctx.state === 'suspended' ? ctx.resume() : Promise.resolve();
    Promise.resolve(resumePromise).catch(() => {});

    endTimer = setTimeout(() => {
      cleanup();
      onEnded?.(null);
    }, 520);
  } catch (err) {
    cleanup();
    onEnded?.(err);
  }

  return cleanup;
}

function playSoundPreview() {
  if (activePreviewCleanup) {
    stopActiveSoundPreview();
    return;
  }
  if (soundSettings.volume <= 0) {
    showSoundStatus('目前音量為 0%，請先調高音量再試聽', { isError: true });
    return;
  }

  if (noticeSoundTestBtn) {
    noticeSoundTestBtn.textContent = '停止';
    noticeSoundTestBtn.classList.add('is-playing');
  }

  const finish = (err) => {
    stopActiveSoundPreview();
    if (err) {
      showSoundStatus('音效播放失敗，請確認檔案格式或重新選擇', { isError: true });
    }
  };

  if (customSoundSnapshot?.dataUrl) {
    const audio = new Audio(customSoundSnapshot.dataUrl);
    audio.volume = Math.min(1, Math.max(0, soundSettings.volume / 100));
    let done = false;
    const cleanup = () => {
      if (done) return;
      done = true;
      audio.onended = null;
      audio.onerror = null;
      try {
        audio.pause();
        audio.currentTime = 0;
      } catch (_) {}
    };
    activePreviewCleanup = cleanup;
    audio.onended = () => finish(null);
    audio.onerror = () => finish(new Error('Audio element error'));
    const p = audio.play();
    if (p && typeof p.catch === 'function') {
      p.catch((err) => {
        if (!done) finish(err);
      });
    }
    return;
  }

  activePreviewCleanup = playDefaultChimePreview(soundSettings.volume, finish);
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error('FileReader error'));
    reader.readAsDataURL(file);
  });
}

function verifyAudioPlayable(dataUrl) {
  return new Promise((resolve) => {
    const audio = new Audio();
    let settled = false;
    const done = (ok) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      audio.onloadedmetadata = null;
      audio.oncanplay = null;
      audio.onerror = null;
      audio.src = '';
      resolve(ok);
    };
    const timer = setTimeout(() => done(false), 4000);
    audio.preload = 'metadata';
    audio.onloadedmetadata = () => done(true);
    audio.oncanplay = () => done(true);
    audio.onerror = () => done(false);
    audio.src = dataUrl;
  });
}

async function handleCustomSoundFileSelected(file) {
  if (!file) return;
  stopActiveSoundPreview();

  if (!file.size || file.size <= 0) {
    showSoundStatus('檔案為空，請選擇有效的音效檔', { isError: true });
    return;
  }
  if (file.size > SOUND_MAX_FILE_BYTES) {
    showSoundStatus(`檔案過大（${formatAudioFileSize(file.size)}，上限 2 MB）`, { isError: true });
    return;
  }
  const hasAudioMime = typeof file.type === 'string' && file.type.toLowerCase().startsWith('audio/');
  const hasAudioExt = SOUND_ALLOWED_EXT_RE.test(file.name || '');
  if (!hasAudioMime && !hasAudioExt) {
    showSoundStatus('不支援的檔案格式，請選擇音訊檔（MP3 / WAV / OGG / M4A）', { isError: true });
    return;
  }

  showSoundStatus('正在驗證音效檔案…', { duration: 0 });

  let dataUrl = '';
  try {
    dataUrl = await readFileAsDataUrl(file);
  } catch (_) {
    showSoundStatus('讀取檔案失敗，請重試', { isError: true });
    return;
  }

  // Ensure data URL MIME starts with audio/ even when OS omitted file.type
  if (!/^data:audio\//i.test(dataUrl)) {
    const ext = (file.name || '').split('.').pop()?.toLowerCase() || '';
    const mimeMap = {
      mp3: 'audio/mpeg',
      wav: 'audio/wav',
      ogg: 'audio/ogg',
      oga: 'audio/ogg',
      m4a: 'audio/mp4',
      aac: 'audio/aac',
      flac: 'audio/flac',
      webm: 'audio/webm',
      opus: 'audio/opus',
      mp4: 'audio/mp4'
    };
    const inferredMime = mimeMap[ext];
    if (inferredMime && /^data:[^;]*;base64,/i.test(dataUrl)) {
      dataUrl = dataUrl.replace(/^data:[^;]*;base64,/i, `data:${inferredMime};base64,`);
    }
  }

  const normalized = normalizeCustomSoundRecord({
    name: file.name,
    size: file.size,
    type: file.type || '',
    dataUrl,
    updatedAt: Date.now()
  });
  if (!normalized) {
    showSoundStatus('無法解析此音訊檔案，請確認格式正確', { isError: true });
    return;
  }

  const playable = await verifyAudioPlayable(normalized.dataUrl);
  if (!playable) {
    showSoundStatus('無法播放此音訊檔案，請選擇其他有效的音效檔', { isError: true });
    return;
  }

  try {
    await new Promise((resolve, reject) => {
      chrome.storage.local.set({ [SOUND_CUSTOM_KEY]: normalized }, () => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
        } else {
          resolve();
        }
      });
    });
    renderCustomSoundMeta(normalized);
    showSoundStatus(`已套用自訂音效（${formatAudioFileSize(normalized.size)}）`);
  } catch (_) {
    showSoundStatus('本機儲存空間不足，無法儲存此音效檔', { isError: true });
  }
}

function renderAdSettings(nextSettings) {
  adSettings = normalizeAdSettings(nextSettings);
  if (adEnabledToggle) adEnabledToggle.checked = adSettings.enabled;
  if (adStickerWheelToggle) adStickerWheelToggle.checked = adSettings.stickerWheelEnabled;
  if (adHideNativeCommentToggle) adHideNativeCommentToggle.checked = adSettings.hideNativeCommentBtns;
  if (adRecentLimitInput) {
    adRecentLimitInput.value = String(adSettings.recentStickerLimit);
    syncNumberStepper(adRecentLimitInput);
  }
  if (adSubSettings) adSubSettings.hidden = !adSettings.enabled;
}

function saveAdSettings(patch) {
  const next = normalizeAdSettings({ ...adSettings, ...patch });
  renderAdSettings(next);
  chrome.storage.sync.set({ [AD_SETTINGS_KEY]: next });
}

function renderBlacklistSettings(nextSettings) {
  blkSettings = BLK_CORE.normalizeSettings(nextSettings);
  if (blkEnabledToggle) blkEnabledToggle.checked = blkSettings.enabled;
  if (blkHideToggle) blkHideToggle.checked = blkSettings.hideBlockedContent;
  if (blkAutoBlockToggle) blkAutoBlockToggle.checked = blkSettings.autoBlockBack;
  if (blkCacheHoursSelect) blkCacheHoursSelect.value = String(blkSettings.cacheHours);
  if (blkIntervalSelect) blkIntervalSelect.value = String(blkSettings.requestInterval);
  if (blkDebugToggle) blkDebugToggle.checked = blkSettings.debug;
  if (blkSubSettings) blkSubSettings.hidden = !blkSettings.enabled;
}

function saveBlacklistSettings(patch) {
  const next = BLK_CORE.normalizeSettings({ ...blkSettings, ...patch });
  renderBlacklistSettings(next);
  chrome.storage.sync.set({ [BLK_CORE.SETTINGS_KEY]: next });
}

function renderImageUploaderSettings(nextSettings) {
  if (!IMG_CORE) return;
  imgSettings = IMG_CORE.normalizeSettings(nextSettings);
  if (imgUploaderToggle) imgUploaderToggle.checked = imgSettings.enabled;
}

function saveImageUploaderSettings(patch) {
  if (!IMG_CORE) return;
  const next = IMG_CORE.normalizeSettings({ ...imgSettings, ...patch });
  renderImageUploaderSettings(next);
  chrome.storage.sync.set({ [IMG_CORE.SETTINGS_KEY]: next });
}

function renderImageHistoryCount(list) {
  imgHistorySnapshot = IMG_CORE ? IMG_CORE.sanitizeHistoryList(list) : [];
  if (imgHistoryCount) {
    imgHistoryCount.textContent = String(imgHistorySnapshot.length);
  }
  if (imgHistoryDialog?.open) {
    renderImageHistoryDialog();
  }
}

async function copyTextInPopup(text) {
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

function renderImageHistoryDialog() {
  if (!imgDialogBody || !IMG_CORE) return;
  const list = imgHistorySnapshot;
  if (imgDialogCount) imgDialogCount.textContent = String(list.length);
  if (imgDialogExportBtn) imgDialogExportBtn.disabled = list.length === 0;
  if (imgDialogClearBtn) imgDialogClearBtn.disabled = list.length === 0;

  imgDialogBody.textContent = '';

  if (list.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'bb-blk-empty';
    empty.textContent = '目前還沒有圖片上傳紀錄。在巴哈哈啦區貼上或拖曳圖片即可自動記錄於此。';
    imgDialogBody.appendChild(empty);
    return;
  }

  const frag = document.createDocumentFragment();
  for (const item of list.slice(0, IMG_CORE.HISTORY_PAGE_SIZE)) {
    const card = document.createElement('article');
    card.className = 'bb-img-popup-card';

    const img = document.createElement('img');
    img.className = 'bb-img-popup-thumb';
    img.loading = 'lazy';
    img.src = item.url;
    img.alt = '';

    const meta = document.createElement('div');
    meta.className = 'bb-img-popup-meta';
    meta.textContent = `${IMG_CORE.formatTime(item.time)}・${IMG_CORE.formatSize(item.size)}`;
    meta.title = meta.textContent;

    const actions = document.createElement('div');
    actions.className = 'bb-img-popup-actions';

    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.textContent = '複製';
    let copyTimer = null;
    copyBtn.addEventListener('click', async () => {
      if (await copyTextInPopup(item.url)) {
        copyBtn.textContent = '✓ 已複製';
        copyBtn.classList.add('is-done');
        clearTimeout(copyTimer);
        copyTimer = setTimeout(() => {
          copyBtn.textContent = '複製';
          copyBtn.classList.remove('is-done');
        }, IMG_CORE.COPIED_RESET_DELAY);
      }
    });

    const openLink = document.createElement('a');
    openLink.href = item.url;
    openLink.target = '_blank';
    openLink.rel = 'noopener noreferrer';
    openLink.textContent = '開啟 ↗';

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'is-danger';
    delBtn.textContent = '刪除';
    delBtn.addEventListener('click', async () => {
      if (!window.confirm('確定要從上傳紀錄中刪除這張圖片嗎？（不會刪除巴哈圖床原圖）')) return;
      const next = await imgHistoryStore.remove(item.url).catch(() => null);
      if (next) renderImageHistoryCount(next);
    });

    actions.append(copyBtn, openLink, delBtn);
    card.append(img, meta, actions);
    frag.appendChild(card);
  }
  imgDialogBody.appendChild(frag);
}

function openImageHistoryFallbackDialog() {
  if (!imgHistoryDialog) return;
  renderImageHistoryDialog();
  if (typeof imgHistoryDialog.showModal === 'function') {
    if (!imgHistoryDialog.open) imgHistoryDialog.showModal();
  } else {
    imgHistoryDialog.setAttribute('open', '');
  }
}

function closeImageHistoryFallbackDialog() {
  if (!imgHistoryDialog) return;
  if (typeof imgHistoryDialog.close === 'function' && imgHistoryDialog.open) {
    imgHistoryDialog.close();
  } else {
    imgHistoryDialog.removeAttribute('open');
  }
}

function renderCacheCount(cacheObj) {
  blkCacheSnapshot = cacheObj && typeof cacheObj === 'object' ? cacheObj : {};
  const entries = Object.values(blkCacheSnapshot);
  const total = entries.length;
  const blocked = entries.filter((entry) => entry?.s === 'blocked').length;
  if (blkTotalCount) {
    blkTotalCount.textContent = String(total);
  }
  if (blkDetectedLink) {
    blkDetectedLink.textContent = `偵測到 ${blocked} 人`;
    blkDetectedLink.classList.toggle('has-detected', blocked > 0);
  }
  if (blkListDialog?.open) {
    renderBlacklistDialog();
  }
}

function renderBlacklistDialog() {
  if (!blkDialogBody) return;
  const fullList = BLK_CORE.getBlockedList(blkCacheSnapshot);
  const query = (blkDialogSearch?.value || '').trim().toLowerCase();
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

  if (blkDialogCount) {
    blkDialogCount.textContent = String(fullList.length);
  }
  if (blkDialogSearchWrap) {
    blkDialogSearchWrap.hidden = fullList.length === 0;
  }

  blkDialogBody.textContent = '';

  if (fullList.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'bb-blk-empty';
    empty.textContent = '目前尚未偵測到任何將你加入黑名單的使用者。';
    blkDialogBody.appendChild(empty);
    return;
  }

  if (filtered.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'bb-blk-empty';
    empty.textContent = `找不到符合「${blkDialogSearch.value.trim()}」的黑名單紀錄。`;
    blkDialogBody.appendChild(empty);
    return;
  }

  const frag = document.createDocumentFragment();
  for (const item of filtered) {
    const card = document.createElement('article');
    card.className = 'bb-blk-item';

    const head = document.createElement('div');
    head.className = 'bb-blk-item-head';

    const who = document.createElement('div');
    who.className = 'bb-blk-item-who';

    if (item.nick) {
      const nickEl = document.createElement('span');
      nickEl.className = 'bb-blk-item-nick';
      nickEl.textContent = item.nick;
      nickEl.title = item.nick;
      who.appendChild(nickEl);
    }

    const uidLink = document.createElement('a');
    uidLink.className = 'bb-blk-item-uid';
    uidLink.href = `https://home.gamer.com.tw/${encodeURIComponent(item.uid)}`;
    uidLink.target = '_blank';
    uidLink.rel = 'noopener noreferrer';
    uidLink.textContent = item.uid;
    uidLink.title = `開啟 ${item.uid} 的巴哈小屋`;
    who.appendChild(uidLink);

    const tag = document.createElement('span');
    tag.className = 'bb-blk-item-tag';
    tag.textContent = '黑單你';

    head.appendChild(who);
    head.appendChild(tag);
    card.appendChild(head);

    const timeEl = document.createElement('div');
    timeEl.className = 'bb-blk-item-time';
    const firstStr = BLK_CORE.formatTime(item.detectedAt);
    const lastStr = BLK_CORE.formatTime(item.lastCheckedAt);
    const firstLine = document.createElement('span');
    firstLine.textContent = firstStr === lastStr ? `偵測時間：${firstStr}` : `首次偵測：${firstStr}`;
    timeEl.appendChild(firstLine);
    if (firstStr !== lastStr) {
      const lastLine = document.createElement('span');
      lastLine.textContent = `最後確認：${lastStr}`;
      timeEl.appendChild(lastLine);
    }
    card.appendChild(timeEl);

    const whereWrap = document.createElement('div');
    whereWrap.className = 'bb-blk-item-where';

    if (item.where && (item.where.title || item.where.url)) {
      if (item.where.board) {
        const metaRow = document.createElement('div');
        metaRow.className = 'bb-blk-item-where-meta';
        const boardEl = document.createElement('span');
        boardEl.className = 'bb-blk-item-board';
        boardEl.textContent = item.where.board;
        metaRow.appendChild(boardEl);
        whereWrap.appendChild(metaRow);
      }

      const linkText = item.where.title || item.where.url;
      if (item.where.url) {
        const linkEl = document.createElement('a');
        linkEl.className = 'bb-blk-item-link';
        linkEl.href = item.where.url;
        linkEl.target = '_blank';
        linkEl.rel = 'noopener noreferrer';
        linkEl.textContent = `${linkText} ↗`;
        linkEl.title = linkText;
        whereWrap.appendChild(linkEl);
      } else if (linkText) {
        const titleEl = document.createElement('div');
        titleEl.className = 'bb-blk-item-link';
        titleEl.textContent = linkText;
        whereWrap.appendChild(titleEl);
      }
    } else {
      const legacyEl = document.createElement('div');
      legacyEl.className = 'bb-blk-item-legacy';
      legacyEl.textContent = '舊版快取紀錄（尚未記錄偵測文章，下次遇見將自動補齊）';
      whereWrap.appendChild(legacyEl);
    }

    card.appendChild(whereWrap);
    frag.appendChild(card);
  }

  blkDialogBody.appendChild(frag);
}

function openBlacklistDialog() {
  if (!blkListDialog) return;
  if (blkDialogSearch) blkDialogSearch.value = '';
  renderBlacklistDialog();
  if (typeof blkListDialog.showModal === 'function') {
    if (!blkListDialog.open) blkListDialog.showModal();
  } else {
    blkListDialog.setAttribute('open', '');
  }
}

function closeBlacklistDialog() {
  if (!blkListDialog) return;
  if (typeof blkListDialog.close === 'function' && blkListDialog.open) {
    blkListDialog.close();
  } else {
    blkListDialog.removeAttribute('open');
  }
}

function showInlineCacheStatus(message) {
  if (!blkCacheStatus) return;
  blkCacheStatus.textContent = message;
  if (cacheStatusTimer) clearTimeout(cacheStatusTimer);
  cacheStatusTimer = setTimeout(() => {
    blkCacheStatus.textContent = '';
    cacheStatusTimer = null;
  }, 2400);
}

async function getActiveBahamutTab({ forumOnly = false } = {}) {
  try {
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    const tab = tabs?.[0];
    const pattern = forumOnly ? /^https:\/\/forum\.gamer\.com\.tw\//i : /^https:\/\/[^/]*\.gamer\.com\.tw\//i;
    if (tab?.id && typeof tab.url === 'string' && pattern.test(tab.url)) {
      return tab;
    }
  } catch (_) {}
  return null;
}

async function updateReloadBannerVisibility(currentEnabled) {
  if (!reloadBanner) return;
  if (currentEnabled === initialEnabled) {
    reloadBanner.hidden = true;
    return;
  }
  const tab = await getActiveBahamutTab();
  reloadBanner.hidden = !tab;
}

async function checkActiveTabLoginState() {
  if (!blkLoginWarning) return;
  const tab = await getActiveBahamutTab({ forumOnly: true });
  if (!tab?.id || !/^https:\/\/forum\.gamer\.com\.tw\/(?:C|Co)\.php/i.test(tab.url || '')) {
    blkLoginWarning.hidden = true;
    return;
  }
  try {
    const res = await chrome.tabs.sendMessage(tab.id, { type: 'bb:blk-get-login-state' });
    blkLoginWarning.hidden = res?.isLoggedIn !== false;
  } catch (_) {
    blkLoginWarning.hidden = true;
  }
}

chrome.storage.sync.get(
  {
    [KEYS.enabled]: true,
    [KEYS.autoPager]: true,
    [KEYS.noticePreview]: true,
    [KEYS.myPostsLastFloor]: true,
    [KEYS.slideToSend]: false,
    [KEYS.pillEnabled]: true,
    [KEYS.pillCompact]: false,
    [BLK_CORE.SETTINGS_KEY]: BLK_CORE.DEFAULT_SETTINGS,
    [AD_SETTINGS_KEY]: AD_DEFAULT_SETTINGS,
    [SOUND_SETTINGS_KEY]: SOUND_DEFAULT_SETTINGS,
    ...(BG_CORE ? { [BG_CORE.SETTINGS_KEY]: BG_CORE.DEFAULT_SETTINGS } : {}),
    ...(AMBIENT_CORE ? { [AMBIENT_CORE.SETTINGS_KEY]: AMBIENT_CORE.DEFAULT_SETTINGS } : {}),
    ...(IMG_CORE ? { [IMG_CORE.SETTINGS_KEY]: IMG_CORE.DEFAULT_SETTINGS } : {})
  },
  (res) => {
    initialEnabled = res[KEYS.enabled] !== false;
    masterToggle.checked = initialEnabled;
    autoPagerToggle.checked = res[KEYS.autoPager] !== false;
    noticePreviewToggle.checked = res[KEYS.noticePreview] !== false;
    myPostsLastFloorToggle.checked = res[KEYS.myPostsLastFloor] !== false;
    if (slideToSendToggle) slideToSendToggle.checked = Boolean(res[KEYS.slideToSend]);
    const pillEnabled = res[KEYS.pillEnabled] !== false;
    if (pillEnabledToggle) pillEnabledToggle.checked = pillEnabled;
    if (pillSubSettings) pillSubSettings.hidden = !pillEnabled;
    if (pillCompactToggle) pillCompactToggle.checked = Boolean(res[KEYS.pillCompact]);
    syncSubSettingsDisabled(initialEnabled);
    if (BG_CORE) {
      renderBgSettings(res[BG_CORE.SETTINGS_KEY]);
    }
    if (AMBIENT_CORE) {
      renderAmbientSettings(res[AMBIENT_CORE.SETTINGS_KEY]);
    }
    renderSoundSettings(res[SOUND_SETTINGS_KEY]);
    renderBlacklistSettings(res[BLK_CORE.SETTINGS_KEY]);
    renderAdSettings(res[AD_SETTINGS_KEY]);
    if (IMG_CORE) {
      renderImageUploaderSettings(res[IMG_CORE.SETTINGS_KEY]);
    }
  }
);

chrome.storage.local.get(
  BG_CORE ? [SOUND_CUSTOM_KEY, BG_CORE.GALLERY_KEY, BG_CORE.CUSTOM_IMAGE_KEY] : [SOUND_CUSTOM_KEY],
  (res) => {
    if (chrome.runtime.lastError) return;
    renderCustomSoundMeta(res?.[SOUND_CUSTOM_KEY]);
    if (BG_CORE) {
      renderBgGallery(res?.[BG_CORE.GALLERY_KEY], res?.[BG_CORE.CUSTOM_IMAGE_KEY]);
    }
  }
);

if (imgHistoryStore) {
  imgHistoryStore
    .load()
    .then(renderImageHistoryCount)
    .catch(() => renderImageHistoryCount([]));
}

const recovery = document.getElementById('blkRecovery');
const summary = document.getElementById('blkRecoverySummary');
const info = document.getElementById('blkRecoveryInfo');
const actions = document.getElementById('blkRecoveryActions');
const review = document.getElementById('blkReview');
const cancel = document.getElementById('blkCancel');
const confirmImport = document.getElementById('blkImport');
const { SHARED_CACHE_KEY, SHARED_IMPORT_KEY } = BLK_CORE;

function showRecovery(confirming) {
  actions.hidden = false;
  review.hidden = confirming;
  cancel.hidden = confirmImport.hidden = !confirming;
  info.textContent = confirming
    ? `舊資料沒有標記所屬帳號。請確認是 ${cacheOwner} 的紀錄，只能匯入一次。保留目前結果與來源，雙方都偵測到黑單時採用較早的首次偵測時間。原始備份會保留。`
    : `目前帳號為 ${cacheOwner}。可從本機備份補回舊紀錄，不會重新查詢或自動反黑。`;
}

review.onclick = () => showRecovery(true);
cancel.onclick = () => showRecovery(false);
confirmImport.onclick = async () => {
  const version = cacheVersion;
  actions.hidden = true;
  blkClearCacheBtn.disabled = true;
  info.textContent = '正在匯入…';
  const result = await chrome.runtime.sendMessage({ type: 'bb:blk-import-shared', owner: cacheOwner })
    .catch(() => null);
  if (version !== cacheVersion) return;
  blkClearCacheBtn.disabled = false;
  if (!result?.ok) {
    showRecovery(false);
    info.textContent = '無法匯入。請重新開啟面板，確認登入帳號與本機儲存空間。';
    return;
  }
  recovery.hidden = false;
  summary.textContent = `已匯入至 ${cacheOwner}`;
  info.textContent = `新增 ${result.added} 人，補回 ${result.earlier} 人的首次偵測時間。舊版備份已保留。`;
};

let cacheOwner = '';
let cacheVersion = 0;
async function refreshAccount() {
  const version = ++cacheVersion;
  cacheOwner = '';
  recovery.hidden = true;
  closeBlacklistDialog();
  blkDialogBody.replaceChildren();
  renderCacheCount({});
  blkClearCacheBtn.disabled = blkDetectedLink.disabled = true;
  const owner = await BLK_CORE.browserOwner();
  if (!owner || version !== cacheVersion) return;
  cacheOwner = owner;
  const key = BLK_CORE.cacheKey(owner);
  const res = await chrome.storage.local.get([key, SHARED_CACHE_KEY, SHARED_IMPORT_KEY]);
  if (version !== cacheVersion) return;
  renderCacheCount(res[key]);
  blkClearCacheBtn.disabled = blkDetectedLink.disabled = false;
  if (!res[SHARED_IMPORT_KEY] && res[SHARED_CACHE_KEY]) {
    const { total, blocked } = BLK_CORE.recoverSharedCache({}, res[SHARED_CACHE_KEY]);
    if (!total) return;
    summary.textContent = `舊版快取 ${total} 人（偵測到 ${blocked} 人）`;
    showRecovery(false);
    recovery.hidden = false;
  }
}

chrome.cookies.onChanged.addListener(({ cookie }) => {
  if (cookie.name === 'BAHAID') void refreshAccount();
});
void refreshAccount();

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === 'local' && changes[SHARED_IMPORT_KEY] && !actions.hidden) recovery.hidden = true;
  const key = BLK_CORE.cacheKey(cacheOwner);
  if (areaName === 'local' && key && changes[key]) {
    renderCacheCount(changes[key].newValue);
  }
  if (areaName === 'local' && IMG_CORE && changes[IMG_CORE.HISTORY_KEY]) {
    renderImageHistoryCount(changes[IMG_CORE.HISTORY_KEY].newValue);
  }
  if (areaName === 'local' && changes[SOUND_CUSTOM_KEY]) {
    renderCustomSoundMeta(changes[SOUND_CUSTOM_KEY].newValue);
  }
  if (areaName === 'local' && BG_CORE && (changes[BG_CORE.GALLERY_KEY] || changes[BG_CORE.CUSTOM_IMAGE_KEY])) {
    chrome.storage.local.get([BG_CORE.GALLERY_KEY, BG_CORE.CUSTOM_IMAGE_KEY], (res) => {
      if (chrome.runtime.lastError) return;
      renderBgGallery(res?.[BG_CORE.GALLERY_KEY], res?.[BG_CORE.CUSTOM_IMAGE_KEY]);
    });
  }
  if (areaName === 'sync' && BG_CORE && changes[BG_CORE.SETTINGS_KEY]) {
    renderBgSettings(changes[BG_CORE.SETTINGS_KEY].newValue);
  }
  if (areaName === 'sync' && AMBIENT_CORE && changes[AMBIENT_CORE.SETTINGS_KEY]) {
    renderAmbientSettings(changes[AMBIENT_CORE.SETTINGS_KEY].newValue);
  }
  if (areaName === 'sync' && changes[SOUND_SETTINGS_KEY]) {
    renderSoundSettings(changes[SOUND_SETTINGS_KEY].newValue);
  }
  if (areaName === 'sync' && changes[BLK_CORE.SETTINGS_KEY]) {
    renderBlacklistSettings(changes[BLK_CORE.SETTINGS_KEY].newValue);
  }
  if (areaName === 'sync' && IMG_CORE && changes[IMG_CORE.SETTINGS_KEY]) {
    renderImageUploaderSettings(changes[IMG_CORE.SETTINGS_KEY].newValue);
  }
  if (areaName === 'sync' && changes[AD_SETTINGS_KEY]) {
    renderAdSettings(changes[AD_SETTINGS_KEY].newValue);
  }
  if (areaName === 'sync' && changes[KEYS.slideToSend] && slideToSendToggle) {
    slideToSendToggle.checked = Boolean(changes[KEYS.slideToSend].newValue);
  }
  if (areaName === 'sync' && changes[KEYS.pillEnabled]) {
    const nextPillEnabled = changes[KEYS.pillEnabled].newValue !== false;
    if (pillEnabledToggle) pillEnabledToggle.checked = nextPillEnabled;
    if (pillSubSettings) pillSubSettings.hidden = !nextPillEnabled;
  }
  if (areaName === 'sync' && changes[KEYS.pillCompact] && pillCompactToggle) {
    pillCompactToggle.checked = Boolean(changes[KEYS.pillCompact].newValue);
  }
});

void checkActiveTabLoginState();

masterToggle.addEventListener('change', () => {
  const nextEnabled = masterToggle.checked;
  syncSubSettingsDisabled(nextEnabled);
  chrome.runtime.sendMessage({ type: 'bb:set-enabled', enabled: nextEnabled }, () => {
    if (chrome.runtime.lastError) {
      chrome.storage.sync.set({ [KEYS.enabled]: nextEnabled });
    }
    updateReloadBannerVisibility(nextEnabled);
  });
});

autoPagerToggle.addEventListener('change', () => {
  chrome.storage.sync.set({ [KEYS.autoPager]: autoPagerToggle.checked });
});

noticePreviewToggle.addEventListener('change', () => {
  chrome.storage.sync.set({ [KEYS.noticePreview]: noticePreviewToggle.checked });
});

myPostsLastFloorToggle.addEventListener('change', () => {
  chrome.storage.sync.set({ [KEYS.myPostsLastFloor]: myPostsLastFloorToggle.checked });
});

slideToSendToggle?.addEventListener('change', () => {
  chrome.storage.sync.set({ [KEYS.slideToSend]: slideToSendToggle.checked });
});

pillEnabledToggle?.addEventListener('change', () => {
  const nextEnabled = pillEnabledToggle.checked;
  if (pillSubSettings) pillSubSettings.hidden = !nextEnabled;
  chrome.storage.sync.set({ [KEYS.pillEnabled]: nextEnabled });
});

pillCompactToggle?.addEventListener('change', () => {
  chrome.storage.sync.set({ [KEYS.pillCompact]: pillCompactToggle.checked });
});

bgEnabledToggle?.addEventListener('change', () => {
  saveBgSettings({ enabled: bgEnabledToggle.checked });
});

bgPreviewBox?.addEventListener('click', () => {
  bgCustomFileInput?.click();
});

bgPrevBtn?.addEventListener('click', () => stepBgPreview(-1));
bgNextBtn?.addEventListener('click', () => stepBgPreview(1));

bgCustomChooseBtn?.addEventListener('click', () => {
  bgCustomFileInput?.click();
});

bgCustomFileInput?.addEventListener('change', () => {
  const files = bgCustomFileInput.files ? Array.from(bgCustomFileInput.files) : [];
  bgCustomFileInput.value = '';
  if (files.length) {
    void handleBgCustomFilesSelected(files);
  }
});

bgCustomClearBtn?.addEventListener('click', () => {
  if (!BG_CORE) return;
  chrome.storage.local.remove([BG_CORE.GALLERY_KEY, BG_CORE.CUSTOM_IMAGE_KEY], () => {
    renderBgGallery([], null);
    saveBgSettings({ enabled: false, activeImageId: '' });
    showBgCustomStatus('已清除全部背景圖片');
  });
});

bgRotateModeSelect?.addEventListener('change', () => {
  saveBgSettings({ rotateMode: bgRotateModeSelect.value });
});

bgRotateIntervalRange?.addEventListener('input', () => {
  if (!BG_CORE) return;
  const idx = Math.min(
    BG_CORE.ROTATE_INTERVAL_STEPS.length - 1,
    Math.max(0, Math.round(Number(bgRotateIntervalRange.value) || 0))
  );
  renderBgIntervalSlider(BG_CORE.ROTATE_INTERVAL_STEPS[idx]);
});

bgRotateIntervalRange?.addEventListener('change', () => {
  if (!BG_CORE) return;
  const idx = Math.min(
    BG_CORE.ROTATE_INTERVAL_STEPS.length - 1,
    Math.max(0, Math.round(Number(bgRotateIntervalRange.value) || 0))
  );
  saveBgSettings({ rotateIntervalSec: BG_CORE.ROTATE_INTERVAL_STEPS[idx] });
});

bgRotateShuffleToggle?.addEventListener('change', () => {
  saveBgSettings({ rotateShuffle: bgRotateShuffleToggle.checked });
});

ambientEnabledToggle?.addEventListener('change', () => {
  saveAmbientSettings({ enabled: ambientEnabledToggle.checked });
});

ambientEffectGrid?.addEventListener('click', (e) => {
  const chip = e.target?.closest?.('[data-ambient-effect]');
  if (!chip) return;
  saveAmbientSettings({ effect: chip.dataset.ambientEffect });
});

ambientQualitySwitch?.addEventListener('click', (e) => {
  const btn = e.target?.closest?.('[data-ambient-quality]');
  if (!btn) return;
  saveAmbientSettings({ quality: btn.dataset.ambientQuality });
});

ambientLayerSelect?.addEventListener('change', () => {
  saveAmbientSettings({ layer: ambientLayerSelect.value });
});

ambientDensityInput?.addEventListener('input', () => {
  const val = Math.min(100, Math.max(20, Math.round(Number(ambientDensityInput.value) || 60)));
  if (ambientDensityVal) ambientDensityVal.textContent = `${val}%`;
  ambientSettings = { ...ambientSettings, density: val };
  syncAmbientPreviewPlayback();
});
ambientDensityInput?.addEventListener('change', () => {
  saveAmbientSettings({ density: ambientDensityInput.value });
});

ambientSpeedInput?.addEventListener('input', () => {
  if (!AMBIENT_CORE) return;
  const val = Math.min(200, Math.max(50, Math.round(Number(ambientSpeedInput.value) || 100)));
  if (ambientSpeedVal) ambientSpeedVal.textContent = AMBIENT_CORE.formatSpeed(val);
  ambientSettings = { ...ambientSettings, speed: val };
  syncAmbientPreviewPlayback();
});
ambientSpeedInput?.addEventListener('change', () => {
  saveAmbientSettings({ speed: ambientSpeedInput.value });
});

ambientOpacityInput?.addEventListener('input', () => {
  const val = Math.min(100, Math.max(20, Math.round(Number(ambientOpacityInput.value) || 75)));
  if (ambientOpacityVal) ambientOpacityVal.textContent = `${val}%`;
  ambientSettings = { ...ambientSettings, opacity: val };
  syncAmbientPreviewPlayback();
});
ambientOpacityInput?.addEventListener('change', () => {
  saveAmbientSettings({ opacity: ambientOpacityInput.value });
});

window.addEventListener('unload', stopAmbientPreview);

bgCustomFitSelect?.addEventListener('change', () => {
  saveBgSettings({ fitMode: bgCustomFitSelect.value });
});

bgOverlaySelect?.addEventListener('change', () => {
  saveBgSettings({ overlay: bgOverlaySelect.value });
});

bgMotionToggle?.addEventListener('change', () => {
  saveBgSettings({ motionEffect: bgMotionToggle.checked });
});

bgOpacityInput?.addEventListener('input', () => {
  const val = Math.min(100, Math.max(20, Math.round(Number(bgOpacityInput.value) || 100)));
  if (bgOpacityVal) bgOpacityVal.textContent = `${val}%`;
  if (bgPreviewImg) bgPreviewImg.style.opacity = String(val / 100);
});
bgOpacityInput?.addEventListener('change', () => {
  saveBgSettings({ bgOpacity: bgOpacityInput.value });
});

bgCardOpacityInput?.addEventListener('input', () => {
  const val = Math.min(100, Math.max(35, Math.round(Number(bgCardOpacityInput.value) || 78)));
  if (bgCardOpacityVal) bgCardOpacityVal.textContent = `${val}%`;
});
bgCardOpacityInput?.addEventListener('change', () => {
  saveBgSettings({ cardOpacity: bgCardOpacityInput.value });
});

bgCardBlurToggle?.addEventListener('change', () => {
  saveBgSettings({ cardBlur: bgCardBlurToggle.checked });
});

noticeSoundEnabledToggle?.addEventListener('change', () => {
  if (!noticeSoundEnabledToggle.checked) {
    stopActiveSoundPreview();
  }
  saveSoundSettings({ enabled: noticeSoundEnabledToggle.checked });
});

noticeSoundChooseBtn?.addEventListener('click', () => {
  noticeSoundFileInput?.click();
});

noticeSoundFileInput?.addEventListener('change', () => {
  const file = noticeSoundFileInput.files?.[0] || null;
  noticeSoundFileInput.value = '';
  if (file) {
    void handleCustomSoundFileSelected(file);
  }
});

noticeSoundResetBtn?.addEventListener('click', () => {
  stopActiveSoundPreview();
  chrome.storage.local.remove(SOUND_CUSTOM_KEY, () => {
    renderCustomSoundMeta(null);
    showSoundStatus('已恢復內建預設提示音');
  });
});

noticeSoundTestBtn?.addEventListener('click', () => {
  playSoundPreview();
});

const commitSoundThreshold = () => {
  if (!noticeSoundThresholdInput) return;
  saveSoundSettings({ threshold: noticeSoundThresholdInput.value });
};
noticeSoundThresholdInput?.addEventListener('change', commitSoundThreshold);
noticeSoundThresholdInput?.addEventListener('blur', commitSoundThreshold);
bindNumberStepper(noticeSoundThresholdInput, commitSoundThreshold);

noticeSoundVolumeInput?.addEventListener('input', () => {
  const val = Math.min(100, Math.max(0, Math.round(Number(noticeSoundVolumeInput.value) || 0)));
  if (noticeSoundVolumeVal) noticeSoundVolumeVal.textContent = `${val}%`;
});
noticeSoundVolumeInput?.addEventListener('change', () => {
  saveSoundSettings({ volume: noticeSoundVolumeInput.value });
});

window.addEventListener('unload', stopActiveSoundPreview);

blkEnabledToggle?.addEventListener('change', () => {
  saveBlacklistSettings({ enabled: blkEnabledToggle.checked });
});

blkHideToggle?.addEventListener('change', () => {
  saveBlacklistSettings({ hideBlockedContent: blkHideToggle.checked });
});

blkAutoBlockToggle?.addEventListener('change', () => {
  saveBlacklistSettings({ autoBlockBack: blkAutoBlockToggle.checked });
});

blkCacheHoursSelect?.addEventListener('change', () => {
  saveBlacklistSettings({ cacheHours: Number(blkCacheHoursSelect.value) });
});

blkIntervalSelect?.addEventListener('change', () => {
  saveBlacklistSettings({ requestInterval: Number(blkIntervalSelect.value) });
});

blkDebugToggle?.addEventListener('change', () => {
  saveBlacklistSettings({ debug: blkDebugToggle.checked });
});

imgUploaderToggle?.addEventListener('change', () => {
  saveImageUploaderSettings({ enabled: imgUploaderToggle.checked });
});

adEnabledToggle?.addEventListener('change', () => {
  saveAdSettings({ enabled: adEnabledToggle.checked });
});

adStickerWheelToggle?.addEventListener('change', () => {
  saveAdSettings({ stickerWheelEnabled: adStickerWheelToggle.checked });
});

adHideNativeCommentToggle?.addEventListener('change', () => {
  saveAdSettings({ hideNativeCommentBtns: adHideNativeCommentToggle.checked });
});

const commitRecentLimit = () => {
  if (!adRecentLimitInput) return;
  saveAdSettings({ recentStickerLimit: adRecentLimitInput.value });
};
adRecentLimitInput?.addEventListener('change', commitRecentLimit);
adRecentLimitInput?.addEventListener('blur', commitRecentLimit);
bindNumberStepper(adRecentLimitInput, commitRecentLimit);

openImgHistoryBtn?.addEventListener('click', async () => {
  const tab = await getActiveBahamutTab({ forumOnly: true });
  if (tab?.id) {
    try {
      const res = await chrome.tabs.sendMessage(tab.id, { type: 'bb:open-img-history-dialog' });
      if (res?.ok) {
        window.close();
        return;
      }
    } catch (_) {}
  }
  openImageHistoryFallbackDialog();
});

imgDialogCloseBtn?.addEventListener('click', closeImageHistoryFallbackDialog);
imgDialogDoneBtn?.addEventListener('click', closeImageHistoryFallbackDialog);
imgHistoryDialog?.addEventListener('click', (e) => {
  if (e.target === imgHistoryDialog) closeImageHistoryFallbackDialog();
});

imgDialogExportBtn?.addEventListener('click', () => {
  if (!imgHistorySnapshot.length) return;
  const link = document.createElement('a');
  link.href = URL.createObjectURL(
    new Blob([JSON.stringify(imgHistorySnapshot, null, 2)], { type: 'application/json' })
  );
  link.download = `baha-upload-history-${Date.now()}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
});

imgDialogClearBtn?.addEventListener('click', async () => {
  if (!imgHistoryStore || !imgHistorySnapshot.length) return;
  if (!window.confirm('確定要清除全部上傳紀錄？圖片本身不會被刪除。')) return;
  await imgHistoryStore.clear().catch(() => null);
  renderImageHistoryCount([]);
  if (imgHistoryStatus) {
    imgHistoryStatus.textContent = '已清除';
    setTimeout(() => {
      if (imgHistoryStatus.textContent === '已清除') imgHistoryStatus.textContent = '';
    }, 2400);
  }
});

blkDetectedLink?.addEventListener('click', async () => {
  const tab = await getActiveBahamutTab();
  if (tab?.id) {
    try {
      const res = await chrome.tabs.sendMessage(tab.id, { type: 'bb:open-blk-list-dialog' });
      if (res?.ok) {
        window.close();
        return;
      }
    } catch (_) {}
  }
  openBlacklistDialog();
});

blkDialogSearch?.addEventListener('input', () => {
  renderBlacklistDialog();
});

blkDialogCloseBtn?.addEventListener('click', closeBlacklistDialog);
blkDialogDoneBtn?.addEventListener('click', closeBlacklistDialog);

blkListDialog?.addEventListener('click', (e) => {
  if (e.target === blkListDialog) {
    closeBlacklistDialog();
  }
});

blkClearCacheBtn?.addEventListener('click', () => {
  blkClearCacheBtn.disabled = true;
  const version = cacheVersion;
  chrome.runtime.sendMessage({ type: 'bb:blk-clear-cache', owner: cacheOwner }, (res) => {
    if (version !== cacheVersion) return;
    blkClearCacheBtn.disabled = false;
    if (chrome.runtime.lastError || !res?.ok) {
      showInlineCacheStatus('清除失敗');
      return;
    }
    renderCacheCount({});
    showInlineCacheStatus('已清除');
  });
});

reloadBtn.addEventListener('click', async () => {
  const tab = await getActiveBahamutTab();
  if (tab?.id) {
    await chrome.tabs.reload(tab.id);
    window.close();
  }
});
