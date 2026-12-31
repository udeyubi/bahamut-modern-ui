(() => {
  'use strict';

  if (globalThis.BetterBahaModal) return;

  const backdropStates = new WeakMap();
  const escapeLayers = new Set();
  let globalOpenSeq = 0;

  function getBackdropState(el) {
    let state = backdropStates.get(el);
    if (!state) {
      state = {
        isOpenIntent: false,
        openOrder: 0,
        openRafId: 0,
        focusTimerId: 0,
        removeTimerId: 0,
        escEntry: null
      };
      backdropStates.set(el, state);
    }
    return state;
  }

  /**
   * Blur any focused input/textarea outside an opening modal (especially Bahamut's
   * top search bar `.gsc-input` / `#old_search_input` / `.main-nav input`) and
   * collapse visible Google CSE autocomplete popups (`table.gssb_c`, e.g. `.gstl_50` /
   * `.gstl_51`, which float above our modals).
   */
  function blurExternalInput(modalRoot) {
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
      try {
        if (getComputedStyle(popup).display !== 'none') {
          popup.style.display = 'none';
        }
      } catch (_) {}
    }
  }

  /**
   * Block background page wheel scrolling while keeping internal scrollable
   * containers responsive and preserving the browser scrollbar (zero CLS).
   */
  function attachWheelLock(modalRoot) {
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

  /**
   * Bind backdrop click-to-dismiss while guarding against drag-selection release
   * (mousedown inside modal card -> mouseup on backdrop must NOT close).
   */
  function bindBackdropDismiss(el, onClose, options = {}) {
    if (!el || typeof onClose !== 'function' || el._bbBackdropDismissBound) return;
    el._bbBackdropDismissBound = true;

    const { stopPropagation = true, shouldIgnore = null } = options;
    let mousedownOnBackdrop = false;

    el.addEventListener('mousedown', (e) => {
      if (stopPropagation) e.stopPropagation();
      if (typeof shouldIgnore === 'function' && shouldIgnore(e)) {
        mousedownOnBackdrop = false;
        return;
      }
      mousedownOnBackdrop = e.target === el;
    });

    el.addEventListener('click', (e) => {
      if (stopPropagation) e.stopPropagation();
      const startedOnBackdrop = mousedownOnBackdrop;
      mousedownOnBackdrop = false;
      if (typeof shouldIgnore === 'function' && shouldIgnore(e)) {
        return;
      }
      if (startedOnBackdrop && e.target === el) {
        onClose(e);
      }
    });
  }

  function isBackdropOpen(el) {
    if (!el || !el.isConnected) return false;
    return el.classList.contains('bb-open');
  }

  /**
   * Open a modal backdrop with guaranteed initial-style reflow so freshly
   * appended lazy modals always animate smoothly from opacity 0 -> 1 on first open.
   */
  function openBackdrop(el, options = {}) {
    if (!el) return;
    const {
      blurExternal = true,
      focusEl = null,
      selectText = false,
      ensureFocusRetryMs = 0,
      onOpened = null
    } = options;

    const state = getBackdropState(el);

    if (state.removeTimerId) {
      clearTimeout(state.removeTimerId);
      state.removeTimerId = 0;
    }
    if (state.focusTimerId) {
      clearTimeout(state.focusTimerId);
      state.focusTimerId = 0;
    }
    if (state.openRafId) {
      cancelAnimationFrame(state.openRafId);
      state.openRafId = 0;
    }

    state.isOpenIntent = true;
    state.openOrder = ++globalOpenSeq;

    if (blurExternal) {
      blurExternalInput(el);
    }

    // Commit initial hidden styles (opacity: 0, surface enter transform) before adding
    // .bb-open so CSS transitions never skip on first-ever insertion into the DOM.
    if (!el.classList.contains('bb-open')) {
      void el.offsetWidth;
      const surface = el.querySelector('.bb-modal-surface');
      if (surface) void surface.offsetWidth;
    }

    el.classList.add('bb-open');

    if (state.escEntry) {
      state.escEntry.openOrder = state.openOrder;
    }

    if (typeof onOpened === 'function') {
      onOpened(el);
    }

    if (focusEl) {
      const resolveTarget = () => (typeof focusEl === 'function' ? focusEl() : focusEl);
      const applyFocus = () => {
        if (!state.isOpenIntent || !el.isConnected || !el.classList.contains('bb-open')) return;
        const target = resolveTarget();
        if (!target || target.hidden || target.disabled) return;
        try {
          target.focus();
          if (selectText && typeof target.select === 'function') {
            target.select();
          }
        } catch (_) {}
      };

      if (ensureFocusRetryMs > 0) {
        // Flush visibility: visible synchronously so immediate focus works inside user gesture
        void el.offsetWidth;
        applyFocus();
        state.focusTimerId = setTimeout(() => {
          state.focusTimerId = 0;
          const target = resolveTarget();
          if (target && document.activeElement !== target) {
            applyFocus();
          }
        }, ensureFocusRetryMs);
      } else {
        state.openRafId = requestAnimationFrame(() => {
          state.openRafId = 0;
          applyFocus();
        });
      }
    }
  }

  /**
   * Close a modal backdrop cleanly, cancelling any pending open/focus timers and
   * optionally removing ephemeral modal nodes after the fade-out finishes.
   */
  function closeBackdrop(el, options = {}) {
    if (!el) return;
    const { removeOnClose = false, removeDelayMs = 180 } = options;
    const state = getBackdropState(el);

    state.isOpenIntent = false;
    if (state.openRafId) {
      cancelAnimationFrame(state.openRafId);
      state.openRafId = 0;
    }
    if (state.focusTimerId) {
      clearTimeout(state.focusTimerId);
      state.focusTimerId = 0;
    }
    if (state.removeTimerId) {
      clearTimeout(state.removeTimerId);
      state.removeTimerId = 0;
    }

    el.classList.remove('bb-open');

    if (removeOnClose) {
      state.removeTimerId = setTimeout(() => {
        state.removeTimerId = 0;
        if (!state.isOpenIntent && el.isConnected) {
          el.remove();
        }
      }, removeDelayMs);
    }
  }

  function resolveLayerElement(entry) {
    if (typeof entry.getEl === 'function') return entry.getEl();
    return entry.el || null;
  }

  function resolveLayerPriority(entry) {
    const el = resolveLayerElement(entry);
    if (el && el.isConnected) {
      try {
        const z = parseInt(getComputedStyle(el).zIndex, 10);
        if (Number.isFinite(z)) return z;
      } catch (_) {}
    }
    return Number.isFinite(entry.priority) ? entry.priority : 0;
  }

  function hasNativeBlockingOverlay() {
    return Boolean(document.querySelector('dialog.dialogify[open], .pswp--open'));
  }

  /**
   * Register a layer in the unified Escape stack so pressing Escape closes ONLY
   * the highest z-index (and most recently opened) layer.
   */
  function registerEscape(config) {
    if (!config || typeof config.onEscape !== 'function') {
      return { unregister() {}, markOpened() {} };
    }

    const entry = {
      el: config.el || null,
      getEl: typeof config.getEl === 'function' ? config.getEl : null,
      priority: Number.isFinite(config.priority) ? config.priority : 0,
      isOpen:
        typeof config.isOpen === 'function'
          ? config.isOpen
          : () => isBackdropOpen(resolveLayerElement(entry)),
      onEscape: config.onEscape,
      openOrder: 0
    };

    escapeLayers.add(entry);
    if (entry.el) {
      const state = getBackdropState(entry.el);
      state.escEntry = entry;
      entry.openOrder = state.openOrder;
    }

    const handle = {
      markOpened() {
        entry.openOrder = ++globalOpenSeq;
        if (entry.el) {
          getBackdropState(entry.el).openOrder = entry.openOrder;
        }
      },
      unregister() {
        escapeLayers.delete(entry);
        if (entry.el) {
          const state = backdropStates.get(entry.el);
          if (state && state.escEntry === entry) {
            state.escEntry = null;
          }
        }
      }
    };

    return handle;
  }

  function markLayerOpened(handle) {
    handle?.markOpened?.();
  }

  function handleEscape(event) {
    if (!event || event.key !== 'Escape' || event.defaultPrevented) return false;
    if (hasNativeBlockingOverlay()) return false;

    const candidates = [];
    for (const entry of escapeLayers) {
      let open = false;
      try {
        open = Boolean(entry.isOpen());
      } catch (_) {
        open = false;
      }
      if (!open) continue;
      candidates.push({
        entry,
        priority: resolveLayerPriority(entry),
        openOrder: entry.openOrder || 0
      });
    }

    if (candidates.length === 0) return false;

    candidates.sort((a, b) => b.priority - a.priority || b.openOrder - a.openOrder);

    for (const { entry } of candidates) {
      const res = entry.onEscape(event);
      if (res === false) continue;
      event.preventDefault();
      event.stopImmediatePropagation();
      return true;
    }

    return false;
  }

  window.addEventListener('keydown', handleEscape, true);

  globalThis.BetterBahaModal = {
    openBackdrop,
    closeBackdrop,
    isBackdropOpen,
    bindBackdropDismiss,
    attachWheelLock,
    blurExternalInput,
    registerEscape,
    markLayerOpened,
    handleEscape
  };
})();
