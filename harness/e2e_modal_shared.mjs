/**
 * E2E Verification Script for Shared Modal Backdrop Base & First-Open Fade-In Fix
 *
 * Run via:
 *   node harness/gate.mjs --url "https://forum.gamer.com.tw/B.php?bsn=60030" --strict --e2e-script harness/e2e_modal_shared.mjs --screenshot harness/.artifacts/verify_modal_bpage.png
 *   node harness/gate.mjs --url "https://forum.gamer.com.tw/C.php?bsn=60030&snA=659138" --strict --e2e-script harness/e2e_modal_shared.mjs --screenshot harness/.artifacts/verify_modal_cpage.png
 */
class SessionClient {
  constructor(cdp, sessionId) {
    this.cdp = cdp;
    this.sessionId = sessionId;
    this.nextId = 1;
    this.pending = new Map();
    cdp.on('Target.receivedMessageFromTarget', (params) => {
      if (params.sessionId !== this.sessionId) return;
      const msg = JSON.parse(params.message);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(`${msg.error.message} (${msg.error.code})`));
        else resolve(msg.result);
      }
    });
  }
  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.cdp
        .send('Target.sendMessageToTarget', {
          sessionId: this.sessionId,
          message: JSON.stringify({ id, method, params })
        })
        .catch(reject);
    });
  }
  async evalJs(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression: `(async () => { return (${expression}); })()`,
      awaitPromise: true,
      returnByValue: true
    });
    if (res.exceptionDetails) {
      throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text);
    }
    return res.result?.value;
  }
}

export default async function run({ cdp, extensionId, evalJs, realClick, realKey, screenshot, sleep }) {
  const checks = [];
  const assert = (cond, msg, detail = null) => {
    if (!cond) {
      throw new Error(`ASSERT FAIL: ${msg}${detail ? ' | ' + JSON.stringify(detail) : ''}`);
    }
    checks.push({ pass: true, msg });
  };

  const mouseClickPoint = async (x, y) => {
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none' });
    await sleep(25);
    await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    await sleep(30);
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
  };

  const mouseDragBetween = async (x1, y1, x2, y2) => {
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x1, y: y1, button: 'none' });
    await sleep(20);
    await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: x1, y: y1, button: 'left', clickCount: 1 });
    await sleep(30);
    await cdp.send('Input.dispatchMouseEvent', {
      type: 'mouseMoved',
      x: Math.round((x1 + x2) / 2),
      y: Math.round((y1 + y2) / 2),
      button: 'left',
      buttons: 1
    });
    await sleep(25);
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x2, y: y2, button: 'left', buttons: 1 });
    await sleep(25);
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x2, y: y2, button: 'left', clickCount: 1 });
  };

  // Helper: install an in-page transition sampler for the next open/close transition on `selector`
  const armTransitionSampler = async (selector, surfaceSelector, targetOpenState) => {
    await evalJs(`(() => {
      window.__bbModalSampler?.stop?.();
      const samples = [];
      let triggered = false;
      const timers = [];
      const readSample = (el, tLabel) => {
        const cs = getComputedStyle(el);
        const surf = ${JSON.stringify(surfaceSelector)} ? el.querySelector(${JSON.stringify(surfaceSelector)}) : null;
        const scs = surf ? getComputedStyle(surf) : null;
        samples.push({
          t: tLabel,
          isOpen: el.classList.contains('bb-open'),
          opacity: parseFloat(cs.opacity),
          visibility: cs.visibility,
          display: cs.display,
          bg: cs.backgroundColor,
          backdropFilter: cs.backdropFilter || cs.webkitBackdropFilter || '',
          zIndex: parseInt(cs.zIndex, 10),
          transform: scs ? scs.transform : null
        });
      };
      const triggerOn = (el) => {
        if (triggered) return;
        triggered = true;
        obs.disconnect();
        readSample(el, 0);
        for (const ms of [50, 150, 400]) {
          timers.push(setTimeout(() => readSample(el, ms), ms));
        }
      };
      const check = () => {
        const el = document.querySelector(${JSON.stringify(selector)});
        if (!el) return;
        const openNow = el.classList.contains('bb-open');
        if (openNow === ${JSON.stringify(targetOpenState)}) {
          triggerOn(el);
        }
      };
      const obs = new MutationObserver(check);
      obs.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
      window.__bbModalSampler = {
        getSamples: () => samples,
        stop: () => {
          obs.disconnect();
          timers.forEach(clearTimeout);
        }
      };
    })()`);
  };

  const readSampler = async () => {
    const res = await evalJs(`window.__bbModalSampler?.getSamples?.() || []`);
    await evalJs(`window.__bbModalSampler?.stop?.()`);
    return res;
  };

  const parseTranslateY = (transformStr) => {
    if (!transformStr || transformStr === 'none') return 0;
    const m = transformStr.match(/^matrix\(([^)]+)\)$/);
    if (!m) return null;
    const parts = m[1].split(',').map((n) => parseFloat(n.trim()));
    return parts.length === 6 ? parts[5] : null;
  };

  const parseScaleX = (transformStr) => {
    if (!transformStr || transformStr === 'none') return 1;
    const m = transformStr.match(/^matrix\(([^)]+)\)$/);
    if (!m) return null;
    const parts = m[1].split(',').map((n) => parseFloat(n.trim()));
    return parts.length === 6 ? parts[0] : null;
  };

  await sleep(600);
  const pageInfo = await evalJs(`({ pathname: location.pathname, href: location.href })`);
  const isCPage = pageInfo.pathname === '/C.php' || pageInfo.pathname === '/Co.php';

  // Ensure Light mode first for baseline visual check
  await evalJs(`document.documentElement.setAttribute('data-theme', 'light')`);
  await sleep(100);

  // Open extension popup target once so we can trigger real chrome.tabs.sendMessage contracts
  const popupUrl = `chrome-extension://${extensionId}/src/popup.html`;
  const { targetId: popupTargetId } = await cdp.send('Target.createTarget', { url: popupUrl });
  const { sessionId: popupSessionId } = await cdp.send('Target.attachToTarget', {
    targetId: popupTargetId,
    flatten: false
  });
  const popup = new SessionClient(cdp, popupSessionId);
  await popup.send('Page.enable');
  await sleep(300);

  const sendToForumTab = async (msg) => {
    return popup.evalJs(`new Promise((resolve) => {
      chrome.tabs.query({ url: 'https://forum.gamer.com.tw/*' }, (tabs) => {
        const target = tabs?.[0];
        if (!target?.id) return resolve({ ok: false, reason: 'no-tab' });
        chrome.tabs.sendMessage(target.id, ${JSON.stringify(msg)}, (res) => {
          resolve({ ok: Boolean(res?.ok), err: chrome.runtime.lastError?.message || null });
        });
      });
    })`);
  };

  // Bring the forum tab back to front before running real CDP input
  await cdp.send('Page.bringToFront');
  await sleep(150);

  // =========================================================================
  // 1. Moderator Dialog (.bb-mod-dialog-backdrop): First-Open Fade-In + Lifecycle
  // =========================================================================
  const modBeforeClick = await evalJs(`Boolean(document.querySelector('.bb-mod-dialog-backdrop'))`);
  assert(!modBeforeClick, 'Moderator dialog is lazily created (not in DOM before first click)');

  await armTransitionSampler('.bb-mod-dialog-backdrop', '.bb-mod-dialog', true);
  await realClick('#BH-slave .bb-mod-count');
  await sleep(480);
  const modOpenSamples = await readSampler();

  assert(modOpenSamples.length === 4, 'Captured 4 transition samples (0/50/150/400ms) on first open of Moderator Dialog', modOpenSamples);
  const modS0 = modOpenSamples[0];
  const modS400 = modOpenSamples[3];
  const modY0 = parseTranslateY(modS0.transform);
  const modY400 = parseTranslateY(modS400.transform);
  assert(
    modS0.opacity < 0.9 && modS400.opacity === 1 && modS400.visibility === 'visible',
    'Moderator Dialog first open smoothly fades in from opacity < 0.9 to 1 (does not snap to 1)',
    { s0: modS0, s50: modOpenSamples[1], s150: modOpenSamples[2], s400: modS400 }
  );
  assert(
    modY0 !== null && modY0 > 0.5 && Math.abs(modY400) < 0.1,
    'Moderator Dialog surface smoothly translates up from >0px to 0px on first open',
    { y0: modY0, y50: parseTranslateY(modOpenSamples[1].transform), y400: modY400 }
  );
  assert(
    modS400.bg === 'rgba(0, 0, 0, 0.58)' && modS400.backdropFilter.includes('blur(4px)') && modS400.zIndex === 960,
    'Moderator Dialog uses unified backdrop tokens (rgba(0,0,0,0.58), blur(4px), z-index 960)',
    modS400
  );

  if (!isCPage) {
    await screenshot('harness/.artifacts/verify_modal_mod_light.png');
  }

  // 1b. Drag-select guard: mousedown inside dialog card -> drag to backdrop corner -> release must NOT close
  const modCardCenter = await evalJs(`(() => {
    const r = document.querySelector('.bb-mod-dialog')?.getBoundingClientRect();
    return r ? { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) } : null;
  })()`);
  assert(Boolean(modCardCenter), 'Located Moderator Dialog card bounding rect');
  await mouseDragBetween(modCardCenter.x, modCardCenter.y, 12, 12);
  await sleep(150);
  const modAfterDrag = await evalJs(`Boolean(document.querySelector('.bb-mod-dialog-backdrop.bb-open'))`);
  assert(modAfterDrag, 'Dragging selection from inside Moderator Dialog to backdrop does NOT dismiss modal');

  // 1c. Wheel lock on backdrop must not scroll background page
  await evalJs(`window.scrollTo(0, 120)`);
  await sleep(80);
  const scrollBeforeWheel = await evalJs(`window.scrollY`);
  await cdp.send('Input.dispatchMouseEvent', {
    type: 'mouseWheel',
    x: 12,
    y: 12,
    deltaX: 0,
    deltaY: 240
  });
  await sleep(120);
  const scrollAfterWheel = await evalJs(`window.scrollY`);
  assert(
    Math.abs(scrollAfterWheel - scrollBeforeWheel) <= 1,
    'Wheel event on modal backdrop does not scroll underlying page',
    { scrollBeforeWheel, scrollAfterWheel }
  );

  // 1d. Real backdrop click closes smoothly
  await armTransitionSampler('.bb-mod-dialog-backdrop', '.bb-mod-dialog', false);
  await mouseClickPoint(12, 12);
  await sleep(480);
  const modCloseSamples = await readSampler();
  assert(
    modCloseSamples.length === 4 &&
      modCloseSamples[0].opacity > 0.1 &&
      modCloseSamples[3].opacity === 0 &&
      modCloseSamples[3].visibility === 'hidden',
    'Backdrop click smoothly fades out Moderator Dialog to opacity 0 & hidden',
    modCloseSamples
  );

  // 1e. Rapid toggle race: click open -> press Escape 25ms later -> re-open -> settle -> Escape close
  await realClick('#BH-slave .bb-mod-count');
  await sleep(25);
  await realKey('Escape');
  await sleep(40);
  await realClick('#BH-slave .bb-mod-count');
  await sleep(450);
  const modAfterRapid = await evalJs(`(() => {
    const el = document.querySelector('.bb-mod-dialog-backdrop');
    const cs = el ? getComputedStyle(el) : null;
    return { open: Boolean(el?.classList.contains('bb-open')), opacity: cs ? parseFloat(cs.opacity) : -1 };
  })()`);
  assert(modAfterRapid.open && modAfterRapid.opacity === 1, 'Rapid open->Esc->open settles cleanly at opacity 1', modAfterRapid);
  await realKey('Escape');
  await sleep(260);
  const modAfterRapidEsc = await evalJs(`!document.querySelector('.bb-mod-dialog-backdrop')?.classList.contains('bb-open')`);
  assert(modAfterRapidEsc, 'Escape closes Moderator Dialog after rapid toggle');

  // =========================================================================
  // 2. Blacklist List Dialog (.bb-blk-list-backdrop): First-Open Fade-In (no display:none snap)
  // =========================================================================
  const blkBeforeOpen = await evalJs(`Boolean(document.querySelector('.bb-blk-list-backdrop'))`);
  assert(!blkBeforeOpen, 'Blacklist dialog is lazily created (not in DOM before first open)');

  await armTransitionSampler('.bb-blk-list-backdrop', '.bb-blk-list-card', true);
  const blkSendRes = await sendToForumTab({ type: 'bb:open-blk-list-dialog' });
  assert(blkSendRes.ok, 'Triggered bb:open-blk-list-dialog via extension message', blkSendRes);
  await sleep(480);
  const blkOpenSamples = await readSampler();

  assert(blkOpenSamples.length === 4, 'Captured 4 transition samples (0/50/150/400ms) on first open of Blacklist Dialog', blkOpenSamples);
  const blkS0 = blkOpenSamples[0];
  const blkS400 = blkOpenSamples[3];
  const blkY0 = parseTranslateY(blkS0.transform);
  const blkY400 = parseTranslateY(blkS400.transform);
  assert(
    blkS0.display === 'flex' && blkS0.opacity < 0.9 && blkS400.opacity === 1 && blkS400.visibility === 'visible',
    'Blacklist Dialog first open smoothly fades in (display:flex, opacity < 0.9 -> 1)',
    { s0: blkS0, s50: blkOpenSamples[1], s150: blkOpenSamples[2], s400: blkS400 }
  );
  assert(
    blkY0 !== null && blkY0 > 0.5 && Math.abs(blkY400) < 0.1,
    'Blacklist Dialog card smoothly translates up from >0px to 0px on first open',
    { y0: blkY0, y50: parseTranslateY(blkOpenSamples[1].transform), y400: blkY400 }
  );
  assert(
    blkS400.bg === 'rgba(0, 0, 0, 0.58)' && blkS400.backdropFilter.includes('blur(4px)') && blkS400.zIndex === 992,
    'Blacklist Dialog uses unified backdrop tokens (rgba(0,0,0,0.58), blur(4px), z-index 992)',
    blkS400
  );

  // Switch to Dark mode and capture screenshot for visual audit
  await evalJs(`document.documentElement.setAttribute('data-theme', 'dark')`);
  await sleep(160);
  if (!isCPage) {
    await screenshot('harness/.artifacts/verify_modal_blk_dark.png');
  }

  // Close Blacklist Dialog via Escape and verify smooth fade-out (remains display:flex, opacity -> 0)
  await armTransitionSampler('.bb-blk-list-backdrop', '.bb-blk-list-card', false);
  await realKey('Escape');
  await sleep(480);
  const blkCloseSamples = await readSampler();
  assert(
    blkCloseSamples.length === 4 &&
      blkCloseSamples[0].opacity > 0.1 &&
      blkCloseSamples[3].opacity === 0 &&
      blkCloseSamples[3].visibility === 'hidden' &&
      blkCloseSamples[3].display === 'flex',
    'Escape smoothly fades out Blacklist Dialog without display:none jump',
    blkCloseSamples
  );

  // =========================================================================
  // 3. My Boards Dialog (.bb-boards-dialog-backdrop): First-Open Fade-In + Lifecycle
  // =========================================================================
  const hasBoardsBtn = await evalJs(`Boolean(document.querySelector('#bbBoardsNavBtn'))`);
  if (hasBoardsBtn) {
    await armTransitionSampler('.bb-boards-dialog-backdrop', '.bb-boards-dialog-card', true);
    await realClick('#bbBoardsNavBtn');
    await sleep(480);
    const boardsOpenSamples = await readSampler();
    assert(
      boardsOpenSamples.length === 4 &&
        boardsOpenSamples[0].opacity < 0.9 &&
        boardsOpenSamples[3].opacity === 1 &&
        boardsOpenSamples[3].bg === 'rgba(0, 0, 0, 0.58)' &&
        boardsOpenSamples[3].backdropFilter.includes('blur(4px)') &&
        boardsOpenSamples[3].zIndex === 956,
      'My Boards Dialog fades in smoothly with unified tokens (z-index 956)',
      boardsOpenSamples
    );
    await realKey('Escape');
    await sleep(260);
    const boardsClosed = await evalJs(`!document.querySelector('.bb-boards-dialog-backdrop')?.classList.contains('bb-open')`);
    assert(boardsClosed, 'Escape closes My Boards Dialog');
  }

  // =========================================================================
  // 4. Image Upload History Dialog (.bb-img-modal-backdrop): Fade-In + Cleanup
  // =========================================================================
  await armTransitionSampler('.bb-img-modal-backdrop', '.bb-img-modal', true);
  const imgSendRes = await sendToForumTab({ type: 'bb:open-img-history-dialog' });
  assert(imgSendRes.ok, 'Triggered bb:open-img-history-dialog via extension message', imgSendRes);
  await sleep(480);
  const imgOpenSamples = await readSampler();
  assert(
    imgOpenSamples.length === 4 &&
      imgOpenSamples[0].opacity < 0.9 &&
      imgOpenSamples[3].opacity === 1 &&
      imgOpenSamples[3].bg === 'rgba(0, 0, 0, 0.58)' &&
      imgOpenSamples[3].backdropFilter.includes('blur(4px)') &&
      imgOpenSamples[3].zIndex === 987,
    'Image Upload History Dialog fades in smoothly with unified tokens (z-index 987)',
    imgOpenSamples
  );
  await realKey('Escape');
  await sleep(320);
  const imgRemoved = await evalJs(`!document.querySelector('.bb-img-history-backdrop')`);
  assert(imgRemoved, 'Image Upload History Dialog removes DOM node cleanly after fade-out');

  // =========================================================================
  // 5. Multi-Layer Escape Priority Stack (987 -> 960 -> 956, and 992 -> 960)
  // =========================================================================
  if (hasBoardsBtn) {
    await realClick('#bbBoardsNavBtn');
    await sleep(200);
    // Open Mod Dialog (960) and Image Upload History (987) on top of Boards (956)
    await evalJs(`document.querySelector('#BH-slave .bb-mod-count')?.click()`);
    await sleep(200);
    await sendToForumTab({ type: 'bb:open-img-history-dialog' });
    await sleep(240);

    const stack0 = await evalJs(`({
      boards: Boolean(document.querySelector('.bb-boards-dialog-backdrop.bb-open')),
      mod: Boolean(document.querySelector('.bb-mod-dialog-backdrop.bb-open')),
      img: Boolean(document.querySelector('.bb-img-history-backdrop.bb-open'))
    })`);
    assert(stack0.boards && stack0.mod && stack0.img, 'All 3 stacked modals (956, 960, 987) are open', stack0);

    await realKey('Escape');
    await sleep(160);
    const stack1 = await evalJs(`({
      boards: Boolean(document.querySelector('.bb-boards-dialog-backdrop.bb-open')),
      mod: Boolean(document.querySelector('.bb-mod-dialog-backdrop.bb-open')),
      img: Boolean(document.querySelector('.bb-img-history-backdrop.bb-open'))
    })`);
    assert(
      !stack1.img && stack1.mod && stack1.boards,
      'Escape #1 closes ONLY topmost Image Upload History (987), leaving Mod (960) & Boards (956) open',
      stack1
    );

    await realKey('Escape');
    await sleep(160);
    const stack2 = await evalJs(`({
      boards: Boolean(document.querySelector('.bb-boards-dialog-backdrop.bb-open')),
      mod: Boolean(document.querySelector('.bb-mod-dialog-backdrop.bb-open')),
      img: Boolean(document.querySelector('.bb-img-history-backdrop.bb-open'))
    })`);
    assert(
      !stack2.img && !stack2.mod && stack2.boards,
      'Escape #2 closes ONLY Mod (960), leaving Boards (956) open',
      stack2
    );

    await realKey('Escape');
    await sleep(220);
    const stack3 = await evalJs(`({
      boards: Boolean(document.querySelector('.bb-boards-dialog-backdrop.bb-open')),
      mod: Boolean(document.querySelector('.bb-mod-dialog-backdrop.bb-open')),
      img: Boolean(document.querySelector('.bb-img-history-backdrop.bb-open'))
    })`);
    assert(!stack3.img && !stack3.mod && !stack3.boards, 'Escape #3 closes remaining Boards (956)', stack3);

    // Also verify Blacklist (992) above Mod (960) closes 992 first
    await evalJs(`document.querySelector('#BH-slave .bb-mod-count')?.click()`);
    await sleep(180);
    await sendToForumTab({ type: 'bb:open-blk-list-dialog' });
    await sleep(220);
    await realKey('Escape');
    await sleep(160);
    const blkStack1 = await evalJs(`({
      blk: Boolean(document.querySelector('.bb-blk-list-backdrop.bb-open')),
      mod: Boolean(document.querySelector('.bb-mod-dialog-backdrop.bb-open'))
    })`);
    assert(!blkStack1.blk && blkStack1.mod, 'Escape closes Blacklist (992) first while keeping Mod (960) open', blkStack1);
    await realKey('Escape');
    await sleep(220);
    const blkStack2 = await evalJs(`!document.querySelector('.bb-mod-dialog-backdrop.bb-open')`);
    assert(blkStack2, 'Second Escape closes remaining Mod (960)');
  }

  // =========================================================================
  // 6. Notice Wall Specialization Integrity (.bb-notice-wall-backdrop)
  // =========================================================================
  const wallStyle = await evalJs(`(() => {
    let el = document.querySelector('.bb-notice-wall-backdrop');
    let temp = false;
    if (!el) {
      el = document.createElement('div');
      el.className = 'bb-modal-backdrop bb-notice-dialog-backdrop bb-notice-wall-backdrop';
      document.body.appendChild(el);
      temp = true;
    }
    const cs = getComputedStyle(el);
    const out = {
      paddingTop: cs.paddingTop,
      paddingLeft: cs.paddingLeft,
      alignItems: cs.alignItems,
      justifyContent: cs.justifyContent,
      overflow: cs.overflow,
      zIndex: parseInt(cs.zIndex, 10),
      bg: cs.backgroundColor,
      backdropFilter: cs.backdropFilter || cs.webkitBackdropFilter || ''
    };
    if (temp) el.remove();
    return out;
  })()`);
  assert(
    wallStyle.paddingTop === '0px' &&
      wallStyle.paddingLeft === '0px' &&
      wallStyle.alignItems === 'stretch' &&
      wallStyle.justifyContent === 'stretch' &&
      wallStyle.overflow === 'clip' &&
      wallStyle.zIndex === 955 &&
      wallStyle.bg === 'rgba(0, 0, 0, 0.58)',
    'Notice Wall preserves fullscreen stage overrides (padding:0, stretch, overflow:clip, z-index 955) with unified backdrop tokens',
    wallStyle
  );

  // =========================================================================
  // 7. C.php Specific: Quick Reply Modal Token Alignment + Drag Guard + Stacked Escape
  // =========================================================================
  if (isCPage) {
    // Prevent Bahamut's checkIsLogin() inside #postTips.click() from redirecting logged-out headless tab
    await evalJs(`(document.cookie = 'BAHAID=bbtestuser; path=/;')`);

    const qrBefore = await evalJs(`(() => {
      const btn = document.querySelector('.baha_quicktool .bb-quick-reply-btn');
      const modal = document.querySelector('section.c-section.bb-reply-modal');
      return {
        hasBtn: Boolean(btn),
        hasModal: Boolean(modal),
        href: location.href,
        rect: btn ? btn.getBoundingClientRect().toJSON() : null
      };
    })()`);
    assert(qrBefore.hasBtn && qrBefore.hasModal, 'Quick Reply button and modal exist on C.php', qrBefore);

    await realClick('.baha_quicktool .bb-quick-reply-btn', { scrollIntoView: false });
    await sleep(450);

    const qrState = await evalJs(`(() => {
      const el = document.querySelector('section.c-section.bb-reply-modal');
      const card = el?.querySelector('.c-quick-reply');
      const cs = el ? getComputedStyle(el) : null;
      const r = card ? card.getBoundingClientRect() : null;
      return {
        href: location.href,
        hasEl: Boolean(el),
        open: Boolean(el?.classList.contains('bb-open')),
        bg: cs?.backgroundColor,
        backdropFilter: cs?.backdropFilter || cs?.webkitBackdropFilter || '',
        zIndex: cs ? parseInt(cs.zIndex, 10) : NaN,
        opacity: cs ? parseFloat(cs.opacity) : -1,
        cardCenter: r ? { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + 20) } : null
      };
    })()`);
    assert(
      qrState.open &&
        qrState.opacity === 1 &&
        qrState.bg === 'rgba(0, 0, 0, 0.58)' &&
        qrState.backdropFilter.includes('blur(4px)') &&
        qrState.zIndex === 950,
      'Quick Reply Modal aligns with unified backdrop tokens (rgba(0,0,0,0.58), blur(4px), z-index 950)',
      { qrBefore, qrState }
    );

    await screenshot('harness/.artifacts/verify_modal_reply_dark.png');

    // Drag from Quick Reply header onto backdrop -> must NOT dismiss
    await mouseDragBetween(qrState.cardCenter.x, qrState.cardCenter.y, 12, 12);
    await sleep(150);
    const qrAfterDrag = await evalJs(`Boolean(document.querySelector('section.c-section.bb-reply-modal.bb-open'))`);
    assert(qrAfterDrag, 'Dragging from inside Quick Reply to backdrop does NOT dismiss Quick Reply');

    // Open Image Upload History (987) on top of Quick Reply (950) -> Esc #1 closes only 987, Esc #2 closes 950
    await sendToForumTab({ type: 'bb:open-img-history-dialog' });
    await sleep(260);
    await realKey('Escape');
    await sleep(220);
    const afterEscImg = await evalJs(`({
      qrOpen: Boolean(document.querySelector('section.c-section.bb-reply-modal.bb-open')),
      imgOpen: Boolean(document.querySelector('.bb-img-history-backdrop.bb-open'))
    })`);
    assert(
      afterEscImg.qrOpen && !afterEscImg.imgOpen,
      'Escape #1 closes Image Upload History (987) while keeping Quick Reply (950) open',
      afterEscImg
    );

    // Direct backdrop click on Quick Reply closes it
    await mouseClickPoint(12, 12);
    await sleep(260);
    const qrClosedByBackdrop = await evalJs(`!document.querySelector('section.c-section.bb-reply-modal.bb-open')`);
    assert(qrClosedByBackdrop, 'Direct click on Quick Reply backdrop closes it cleanly');
  }

  // Close popup helper target
  await cdp.send('Target.closeTarget', { targetId: popupTargetId }).catch(() => {});

  return { page: pageInfo.pathname, checksCount: checks.length, checks };
}
