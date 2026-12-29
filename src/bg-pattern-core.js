(function (root) {
  'use strict';

  const SETTINGS_KEY = 'bb_bg_pattern_settings';
  const CUSTOM_IMAGE_KEY = 'bb_bg_pattern_custom_v1';
  const LOCAL_CACHE_KEY = 'bb_bg_pattern_cache_v1';
  const MAX_CUSTOM_BYTES = 3 * 1024 * 1024; // 3 MB raw file limit

  const DEFAULT_SETTINGS = Object.freeze({
    pattern: 'none',
    opacity: 60,
    customFit: 'cover' // 'cover' | 'tile'
  });

  function svgDataUrl(svg) {
    return `url("data:image/svg+xml,${encodeURIComponent(svg.replace(/\s+/g, ' ').trim())}")`;
  }

  /**
   * Built-in pattern definitions.
   * Each pattern defines crisp, DPI-independent SVG data URIs tuned separately
   * for light mode and dark mode (html[data-theme="dark"]).
   */
  const PATTERNS = Object.freeze([
    {
      id: 'none',
      label: '預設純色',
      size: 'auto',
      light: 'none',
      dark: 'none'
    },
    {
      id: 'dots',
      label: '極簡點陣',
      size: '20px 20px',
      light: svgDataUrl(
        '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"><circle cx="2" cy="2" r="1.4" fill="#117e96" fill-opacity="0.32"/></svg>'
      ),
      dark: svgDataUrl(
        '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"><circle cx="2" cy="2" r="1.4" fill="#32b8c6" fill-opacity="0.30"/></svg>'
      )
    },
    {
      id: 'grid',
      label: '方格筆記',
      size: '28px 28px',
      light: svgDataUrl(
        '<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28"><path d="M28 0H0v28" fill="none" stroke="#117e96" stroke-width="1" stroke-opacity="0.22"/></svg>'
      ),
      dark: svgDataUrl(
        '<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28"><path d="M28 0H0v28" fill="none" stroke="#32b8c6" stroke-width="1" stroke-opacity="0.20"/></svg>'
      )
    },
    {
      id: 'diagonal',
      label: '斜紋織布',
      size: '16px 16px',
      light: svgDataUrl(
        '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><path d="M-4 4l8-8M0 16L16 0M12 20l8-8" fill="none" stroke="#117e96" stroke-width="1.2" stroke-opacity="0.22"/></svg>'
      ),
      dark: svgDataUrl(
        '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><path d="M-4 4l8-8M0 16L16 0M12 20l8-8" fill="none" stroke="#32b8c6" stroke-width="1.2" stroke-opacity="0.20"/></svg>'
      )
    },
    {
      id: 'plus',
      label: '十字星芒',
      size: '26px 26px',
      light: svgDataUrl(
        '<svg xmlns="http://www.w3.org/2000/svg" width="26" height="26"><path d="M13 9v8M9 13h8" fill="none" stroke="#117e96" stroke-width="1.25" stroke-linecap="round" stroke-opacity="0.30"/></svg>'
      ),
      dark: svgDataUrl(
        '<svg xmlns="http://www.w3.org/2000/svg" width="26" height="26"><path d="M13 9v8M9 13h8" fill="none" stroke="#32b8c6" stroke-width="1.25" stroke-linecap="round" stroke-opacity="0.28"/></svg>'
      )
    },
    {
      id: 'hex',
      label: '蜂巢幾何',
      size: '48px 42px',
      light: svgDataUrl(
        '<svg xmlns="http://www.w3.org/2000/svg" width="48" height="42"><path d="M12 0h24l12 21-12 21H12L0 21zM0 0h12M36 0h12M0 42h12M36 42h12" fill="none" stroke="#117e96" stroke-width="1" stroke-opacity="0.22"/></svg>'
      ),
      dark: svgDataUrl(
        '<svg xmlns="http://www.w3.org/2000/svg" width="48" height="42"><path d="M12 0h24l12 21-12 21H12L0 21zM0 0h12M36 0h12M0 42h12M36 42h12" fill="none" stroke="#32b8c6" stroke-width="1" stroke-opacity="0.20"/></svg>'
      )
    },
    {
      id: 'waves',
      label: '青海波紋',
      size: '40px 20px',
      light: svgDataUrl(
        '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20"><path d="M0 20a20 20 0 0 1 40 0M-20 10a20 20 0 0 1 40 0M20 10a20 20 0 0 1 40 0M6 20a14 14 0 0 1 28 0M-14 10a14 14 0 0 1 28 0M26 10a14 14 0 0 1 28 0" fill="none" stroke="#117e96" stroke-width="1" stroke-opacity="0.24"/></svg>'
      ),
      dark: svgDataUrl(
        '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20"><path d="M0 20a20 20 0 0 1 40 0M-20 10a20 20 0 0 1 40 0M20 10a20 20 0 0 1 40 0M6 20a14 14 0 0 1 28 0M-14 10a14 14 0 0 1 28 0M26 10a14 14 0 0 1 28 0" fill="none" stroke="#32b8c6" stroke-width="1" stroke-opacity="0.22"/></svg>'
      )
    },
    {
      id: 'diamonds',
      label: '菱格紋理',
      size: '32px 32px',
      light: svgDataUrl(
        '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><path d="M16 0L32 16L16 32L0 16Z" fill="none" stroke="#117e96" stroke-width="1" stroke-opacity="0.22"/></svg>'
      ),
      dark: svgDataUrl(
        '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><path d="M16 0L32 16L16 32L0 16Z" fill="none" stroke="#32b8c6" stroke-width="1" stroke-opacity="0.20"/></svg>'
      )
    },
    {
      id: 'custom',
      label: '自訂圖片',
      size: 'cover',
      light: 'none',
      dark: 'none'
    }
  ]);

  const PATTERN_MAP = new Map(PATTERNS.map((p) => [p.id, p]));

  function getPatternById(id) {
    return PATTERN_MAP.get(id) || PATTERN_MAP.get('none');
  }

  function normalizeSettings(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const pattern = typeof src.pattern === 'string' && PATTERN_MAP.has(src.pattern)
      ? src.pattern
      : DEFAULT_SETTINGS.pattern;
    const opacityNum = Number(src.opacity);
    const opacity = Number.isFinite(opacityNum)
      ? Math.min(100, Math.max(10, Math.round(opacityNum)))
      : DEFAULT_SETTINGS.opacity;
    const customFit = src.customFit === 'tile' ? 'tile' : 'cover';
    return { pattern, opacity, customFit };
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
    return {
      name,
      size,
      type: typeof raw.type === 'string' ? raw.type : '',
      dataUrl,
      updatedAt: Number.isFinite(Number(raw.updatedAt)) ? Number(raw.updatedAt) : Date.now()
    };
  }

  function formatFileSize(bytes) {
    if (!Number.isFinite(bytes) || bytes <= 0) return '';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  root.BahaBgPatternCore = Object.freeze({
    SETTINGS_KEY,
    CUSTOM_IMAGE_KEY,
    LOCAL_CACHE_KEY,
    MAX_CUSTOM_BYTES,
    DEFAULT_SETTINGS,
    PATTERNS,
    getPatternById,
    normalizeSettings,
    normalizeCustomImage,
    formatFileSize
  });
})(typeof globalThis !== 'undefined' ? globalThis : window);
