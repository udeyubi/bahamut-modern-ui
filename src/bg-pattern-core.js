(function (root) {
  'use strict';

  const SETTINGS_KEY = 'bb_bg_pattern_settings';
  const CUSTOM_IMAGE_KEY = 'bb_bg_pattern_custom_v1';
  const LOCAL_CACHE_KEY = 'bb_bg_pattern_cache_v1';
  const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // Accept up to 10 MB source files; static raster auto-compresses to WebP
  const MAX_STORED_BYTES = 3 * 1024 * 1024;  // Final stored data URL budget (~3 MB in chrome.storage.local)
  const MAX_WIDTH = 2560;
  const MAX_HEIGHT = 1440;

  const FIT_MODES = Object.freeze(['cover', 'right-fill', 'contain-fill', 'tile']);
  const OVERLAY_MODES = Object.freeze(['left-fade', 'uniform', 'none']);

  const DEFAULT_SETTINGS = Object.freeze({
    enabled: false,
    fitMode: 'cover',       // 'cover' | 'right-fill' | 'contain-fill' | 'tile'
    overlay: 'left-fade',   // 'left-fade' | 'uniform' | 'none'
    bgOpacity: 100,         // 20..100
    cardOpacity: 78,        // 35..100
    cardBlur: true          // Frosted glass backdrop-filter on content cards
  });

  function clampInt(val, min, max, fallback) {
    const num = Number(val);
    if (!Number.isFinite(num)) return fallback;
    return Math.min(max, Math.max(min, Math.round(num)));
  }

  function normalizeSettings(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    // Backwards compatibility if older shape had pattern === 'custom'
    const enabled = typeof src.enabled === 'boolean'
      ? src.enabled
      : src.pattern === 'custom';
    const rawFit = typeof src.fitMode === 'string'
      ? src.fitMode
      : (src.customFit === 'tile' ? 'tile' : DEFAULT_SETTINGS.fitMode);
    const fitMode = FIT_MODES.includes(rawFit) ? rawFit : DEFAULT_SETTINGS.fitMode;
    const overlay = OVERLAY_MODES.includes(src.overlay) ? src.overlay : DEFAULT_SETTINGS.overlay;
    const bgOpacity = clampInt(src.bgOpacity ?? src.opacity, 20, 100, DEFAULT_SETTINGS.bgOpacity);
    const cardOpacity = clampInt(src.cardOpacity, 35, 100, DEFAULT_SETTINGS.cardOpacity);
    const cardBlur = typeof src.cardBlur === 'boolean' ? src.cardBlur : DEFAULT_SETTINGS.cardBlur;
    return {
      enabled,
      fitMode,
      overlay,
      bgOpacity,
      cardOpacity,
      cardBlur
    };
  }

  function sanitizeRgb(val) {
    if (typeof val !== 'string') return '';
    const m = val.trim().match(/^rgb\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)$/i);
    if (!m) return '';
    const r = Math.min(255, Number(m[1]));
    const g = Math.min(255, Number(m[2]));
    const b = Math.min(255, Number(m[3]));
    return `rgb(${r}, ${g}, ${b})`;
  }

  function normalizeCustomImage(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const dataUrl = typeof raw.dataUrl === 'string' ? raw.dataUrl.trim() : '';
    if (!/^data:image\/(?:png|jpeg|jpg|webp|gif|svg\+xml|avif|bmp);base64,[a-z0-9+/=\s]+$/i.test(dataUrl)) {
      return null;
    }
    const name = typeof raw.name === 'string' && raw.name.trim()
      ? raw.name.trim().slice(0, 120)
      : '自訂背景圖片';
    const size = Number.isFinite(Number(raw.size)) && Number(raw.size) > 0
      ? Math.round(Number(raw.size))
      : 0;
    const width = Number.isFinite(Number(raw.width)) && Number(raw.width) > 0
      ? Math.round(Number(raw.width))
      : 0;
    const height = Number.isFinite(Number(raw.height)) && Number(raw.height) > 0
      ? Math.round(Number(raw.height))
      : 0;
    return {
      name,
      size,
      type: typeof raw.type === 'string' ? raw.type : '',
      dataUrl,
      width,
      height,
      leftEdgeColor: sanitizeRgb(raw.leftEdgeColor),
      edgeColor: sanitizeRgb(raw.edgeColor),
      updatedAt: Number.isFinite(Number(raw.updatedAt)) ? Number(raw.updatedAt) : Date.now()
    };
  }

  function formatFileSize(bytes) {
    if (!Number.isFinite(bytes) || bytes <= 0) return '';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  function estimateDataUrlBytes(dataUrl) {
    const idx = dataUrl.indexOf(',');
    if (idx < 0) return dataUrl.length;
    return Math.ceil((dataUrl.length - idx - 1) * 0.75);
  }

  function extractEdgeColors(img) {
    try {
      const sampleW = Math.min(128, Math.max(1, img.naturalWidth || img.width || 1));
      const sampleH = Math.min(128, Math.max(1, img.naturalHeight || img.height || 1));
      const canvas = document.createElement('canvas');
      canvas.width = sampleW;
      canvas.height = sampleH;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return { leftEdgeColor: '', edgeColor: '' };
      ctx.drawImage(img, 0, 0, sampleW, sampleH);
      const { data } = ctx.getImageData(0, 0, sampleW, sampleH);

      let lr = 0, lg = 0, lb = 0, ln = 0;
      let er = 0, eg = 0, eb = 0, en = 0;

      for (let y = 0; y < sampleH; y++) {
        for (let x = 0; x < sampleW; x++) {
          const isLeft = x === 0;
          const isBorder = x === 0 || x === sampleW - 1 || y === 0 || y === sampleH - 1;
          if (!isBorder) continue;
          const off = (y * sampleW + x) * 4;
          const a = data[off + 3];
          if (a < 16) continue;
          const r = data[off];
          const g = data[off + 1];
          const b = data[off + 2];
          er += r; eg += g; eb += b; en++;
          if (isLeft) {
            lr += r; lg += g; lb += b; ln++;
          }
        }
      }

      const leftEdgeColor = ln > 0
        ? `rgb(${Math.round(lr / ln)}, ${Math.round(lg / ln)}, ${Math.round(lb / ln)})`
        : '';
      const edgeColor = en > 0
        ? `rgb(${Math.round(er / en)}, ${Math.round(eg / en)}, ${Math.round(eb / en)})`
        : leftEdgeColor;
      return { leftEdgeColor, edgeColor };
    } catch (_) {
      return { leftEdgeColor: '', edgeColor: '' };
    }
  }

  function readFileAsDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
      reader.onerror = () => reject(new Error('讀取圖片檔案失敗'));
      reader.readAsDataURL(file);
    });
  }

  function loadImageElement(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('無法解析圖片內容'));
      img.src = src;
    });
  }

  /**
   * Process an uploaded image file:
   * - Validates format & raw size
   * - Extracts left-edge & perimeter average colors for seamless right-fill / contain-fill
   * - Compresses large static raster images to WebP (<= 2560x1440) while preserving GIF/SVG
   */
  async function processImageFile(file) {
    if (!file) throw new Error('未選擇檔案');
    if (file.size > MAX_UPLOAD_BYTES) {
      throw new Error('圖片檔案超過 10 MB 上限，請改選較小檔案');
    }

    const rawDataUrl = await readFileAsDataUrl(file);
    if (!/^data:image\/(?:png|jpeg|jpg|webp|gif|svg\+xml|avif|bmp);base64,/i.test(rawDataUrl)) {
      throw new Error('不支援此圖片格式，請選擇 PNG / JPG / WebP / GIF / SVG');
    }

    const isPreservedFormat = /^data:image\/(?:gif|svg\+xml);base64,/i.test(rawDataUrl);
    let img = null;
    try {
      img = await loadImageElement(rawDataUrl);
    } catch (err) {
      if (!isPreservedFormat) throw err;
    }

    const natW = img ? (img.naturalWidth || img.width || 0) : 0;
    const natH = img ? (img.naturalHeight || img.height || 0) : 0;
    const { leftEdgeColor, edgeColor } = img
      ? extractEdgeColors(img)
      : { leftEdgeColor: '', edgeColor: '' };

    let finalDataUrl = rawDataUrl;
    let finalW = natW;
    let finalH = natH;
    let finalType = file.type || '';

    if (!isPreservedFormat && img && natW > 0 && natH > 0) {
      const scale = Math.min(1, MAX_WIDTH / natW, MAX_HEIGHT / natH);
      const targetW = Math.max(1, Math.round(natW * scale));
      const targetH = Math.max(1, Math.round(natH * scale));
      const needsResize = scale < 1;
      const needsShrink = estimateDataUrlBytes(rawDataUrl) > 900 * 1024;

      if (needsResize || needsShrink) {
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(img, 0, 0, targetW, targetH);

          const qualities = [0.88, 0.80, 0.72, 0.62];
          for (const q of qualities) {
            const candidate = canvas.toDataURL('image/webp', q);
            if (candidate.startsWith('data:image/webp;base64,')) {
              finalDataUrl = candidate;
              finalW = targetW;
              finalH = targetH;
              finalType = 'image/webp';
              if (estimateDataUrlBytes(candidate) <= MAX_STORED_BYTES) break;
            }
          }
        }
      }
    }

    const finalBytes = estimateDataUrlBytes(finalDataUrl);
    if (finalBytes > MAX_STORED_BYTES) {
      throw new Error('壓縮後圖片仍超過 3 MB 儲存上限，請改選較小或解析度較低的圖片');
    }

    const record = normalizeCustomImage({
      name: file.name,
      size: finalBytes,
      type: finalType,
      dataUrl: finalDataUrl,
      width: finalW,
      height: finalH,
      leftEdgeColor,
      edgeColor,
      updatedAt: Date.now()
    });
    if (!record) {
      throw new Error('圖片格式驗證失敗');
    }
    return record;
  }

  root.BahaBgPatternCore = Object.freeze({
    SETTINGS_KEY,
    CUSTOM_IMAGE_KEY,
    LOCAL_CACHE_KEY,
    MAX_UPLOAD_BYTES,
    MAX_STORED_BYTES,
    FIT_MODES,
    OVERLAY_MODES,
    DEFAULT_SETTINGS,
    normalizeSettings,
    normalizeCustomImage,
    formatFileSize,
    processImageFile
  });
})(typeof globalThis !== 'undefined' ? globalThis : window);
