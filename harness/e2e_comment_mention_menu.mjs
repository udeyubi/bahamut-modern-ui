/**
 * E2E Verification Script for Comment @Mention Autocomplete Menu (.tag-list)
 * Verifies real Bahamut forum_c.js @mention Tippy popover on:
 *  1. Normal C.php post card with frosted glass active (card :focus-within z-index: 5)
 *     - Real CDP typing "@" opens native Tippy .tag-list
 *     - Computed z-index overrides native inline z-index: 2 -> 970
 *     - document.elementsFromPoint() hit-test confirms .tag-list is topmost (not behind card)
 *     - Real click on .tag-user inserts [userid:nickname] and closes cleanly
 *     - Re-triggering " @" works and Escape dismisses across transition samples
 *  2. Quick Preview / Reply Wall dialog (.bb-notice-dialog-backdrop, z-index: 955)
 *     - Works even when background page is scrolled
 *     - Hit-test confirms .tag-list sits above backdrop & dialog card
 *     - First Escape closes only .tag-list (dialog stays open) and resets forum_c.js state
 *     - First backdrop click closes only .tag-list (dialog stays open)
 *     - Clicking .tag-user inserts [userid:nickname] into preview textarea
 *     - Closing dialog while .tag-list is open cleanly hides .tag-list (no orphan)
 */
export default async function run({ cdp, evalJs, realClick, realKey, screenshot, sleep }) {
  const checks = [];
  const assert = (cond, msg, detail = null) => {
    if (!cond) {
      throw new Error(`ASSERT FAIL: ${msg}${detail ? ' | ' + JSON.stringify(detail) : ''}`);
    }
    checks.push({ pass: true, msg });
  };

  // Intercept ONLY /ajax/tag_list_friend.php (returns empty friend list so real forum_c.js
  // F(e) still scrapes real floor author & real commenters from the live DOM).
  await cdp.send('Fetch.enable', {
    patterns: [{ urlPattern: '*tag_list_friend.php*', requestStage: 'Request' }]
  });
  cdp.on('Fetch.requestPaused', async (params) => {
    try {
      await cdp.send('Fetch.fulfillRequest', {
        requestId: params.requestId,
        responseCode: 200,
        responseHeaders: [{ name: 'Content-Type', value: 'application/json; charset=utf-8' }],
        body: Buffer.from('[]', 'utf8').toString('base64')
      });
    } catch (_) {}
  });

  const typeAtSymbol = async () => {
    await cdp.send('Input.dispatchKeyEvent', {
      type: 'keyDown',
      key: '@',
      code: 'Digit2',
      windowsVirtualKeyCode: 50,
      nativeVirtualKeyCode: 50,
      modifiers: 8,
      text: '@',
      unmodifiedText: '2'
    });
    await cdp.send('Input.dispatchKeyEvent', {
      type: 'keyUp',
      key: '@',
      code: 'Digit2',
      windowsVirtualKeyCode: 50,
      nativeVirtualKeyCode: 50,
      modifiers: 8
    });
  };

  const typeSpace = async () => {
    await cdp.send('Input.dispatchKeyEvent', {
      type: 'keyDown',
      key: ' ',
      code: 'Space',
      windowsVirtualKeyCode: 32,
      nativeVirtualKeyCode: 32,
      text: ' ',
      unmodifiedText: ' '
    });
    await cdp.send('Input.dispatchKeyEvent', {
      type: 'keyUp',
      key: ' ',
      code: 'Space',
      windowsVirtualKeyCode: 32,
      nativeVirtualKeyCode: 32
    });
  };

  const pressEscape = async () => {
    await cdp.send('Input.dispatchKeyEvent', {
      type: 'keyDown',
      key: 'Escape',
      code: 'Escape',
      windowsVirtualKeyCode: 27,
      nativeVirtualKeyCode: 27
    });
    await cdp.send('Input.dispatchKeyEvent', {
      type: 'keyUp',
      key: 'Escape',
      code: 'Escape',
      windowsVirtualKeyCode: 27,
      nativeVirtualKeyCode: 27
    });
  };

  const inspectTagList = () =>
    evalJs(`(() => {
      const roots = Array.from(document.querySelectorAll('[data-tippy-root]'));
      const root = roots.find((r) => r.querySelector('.tag-list'));
      if (!root) return { exists: false, rootCount: roots.length };
      const box = root.querySelector('.tippy-box');
      const list = root.querySelector('.tag-list');
      const state = box?.getAttribute('data-state') || '';
      const rootCs = getComputedStyle(root);
      const boxCs = box ? getComputedStyle(box) : null;
      const rect = list.getBoundingClientRect();
      const cx = Math.round(rect.left + rect.width / 2);
      const cy = Math.round(rect.top + Math.min(rect.height / 2, 40));
      const inViewport = cx >= 0 && cy >= 0 && cx < window.innerWidth && cy < window.innerHeight;
      const stack = inViewport ? document.elementsFromPoint(cx, cy) : [];
      const topEl = stack[0] || null;
      const hitInsideTagList = Boolean(topEl && (topEl.closest('.tag-list') || topEl.closest('[data-tippy-root]') === root));
      const users = Array.from(list.querySelectorAll('.tag-user')).map((a) => ({
        text: a.textContent.trim(),
        onclick: a.getAttribute('onclick') || ''
      }));
      return {
        exists: true,
        state,
        inlineZ: root.style.zIndex,
        computedZ: Number(rootCs.zIndex),
        visibility: boxCs?.visibility || '',
        boxOpacity: boxCs ? Number(boxCs.opacity) : 0,
        rect: {
          left: Math.round(rect.left),
          top: Math.round(rect.top),
          width: Math.round(rect.width),
          height: Math.round(rect.height)
        },
        hitPoint: { cx, cy, inViewport },
        topHitTag: topEl ? topEl.tagName + '.' + (topEl.className || '') : null,
        hitInsideTagList,
        userCount: users.length,
        firstUser: users[0] || null
      };
    })()`);

  const waitForTagListOpen = async (timeoutMs = 3000) => {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      const info = await inspectTagList();
      if (info.exists && info.state === 'visible' && info.boxOpacity >= 0.99 && info.userCount > 0 && info.rect.height > 20) {
        return info;
      }
      await sleep(80);
    }
    return inspectTagList();
  };

  await sleep(400);

  // Simulate logged-in cookie so Bahamut's real forum_c.js enables comment @mention handling
  // without redirecting to login.php, and skip one-time Shepherd tour popup.
  await evalJs(`(() => {
    document.cookie = 'BAHAID=bbtestuser; path=/;';
    localStorage.setItem('FOURM_TOUR_comment', 'shown');
    // Activate custom background glass attributes so section.c-section.bb-x-card:focus-within has z-index: 5
    document.documentElement.setAttribute('data-bb-bg-active', '1');
    document.documentElement.setAttribute('data-bb-bg-glass', '1');
    document.documentElement.style.setProperty('--bb-card-alpha', '0.78');
    document.documentElement.style.setProperty('--bb-card-blur', 'blur(8px)');
  })()`);
  await sleep(200);

  // Find a real post card that has at least 1 comment + a .reply-input textarea.content-edit
  const targetSelector = await evalJs(`(() => {
    const sections = Array.from(document.querySelectorAll('section.c-section.bb-x-card[id^="post_"]'));
    for (const sec of sections) {
      const ta = sec.querySelector('.c-reply__editor .reply-input > textarea.content-edit');
      const items = sec.querySelectorAll('.c-reply__item');
      if (ta && items.length > 0) {
        return '#' + sec.id + ' .c-reply__editor .reply-input > textarea.content-edit';
      }
    }
    const fallback = document.querySelector('section.c-section.bb-x-card[id^="post_"] .c-reply__editor .reply-input > textarea.content-edit');
    return fallback ? '#' + fallback.closest('section.c-section').id + ' .c-reply__editor .reply-input > textarea.content-edit' : null;
  })()`);
  assert(Boolean(targetSelector), 'Found real C.php comment textarea', { targetSelector });

  // Scroll textarea to upper-middle of viewport so dropdown below has clear space
  await evalJs(`(() => {
    const ta = document.querySelector(${JSON.stringify(targetSelector)});
    const rect = ta.getBoundingClientRect();
    window.scrollBy(0, rect.top - Math.round(window.innerHeight * 0.42));
  })()`);
  await sleep(250);

  // === Case 1: Normal C.php with frosted glass card (:focus-within z-index: 5) ===
  await realClick(targetSelector, { scrollIntoView: false });
  await sleep(150);

  const cardZ = await evalJs(`(() => {
    const sec = document.querySelector(${JSON.stringify(targetSelector)})?.closest('section.c-section.bb-x-card');
    return sec ? Number(getComputedStyle(sec).zIndex) : null;
  })()`);
  assert(cardZ === 5, 'Focused frosted post card has active z-index: 5', { cardZ });

  await typeAtSymbol();
  const cpageLight = await waitForTagListOpen();
  assert(cpageLight.exists && cpageLight.state === 'visible', 'Native @mention .tag-list opens on C.php', cpageLight);
  assert(cpageLight.computedZ >= 970, 'Computed z-index overrides inline z-index: 2 to >= 970', cpageLight);
  assert(cpageLight.computedZ > cardZ, 'Mention menu z-index sits above focused frosted card', { menuZ: cpageLight.computedZ, cardZ });
  assert(cpageLight.hitInsideTagList === true, 'Hit-test confirms .tag-list is topmost (not behind focused card)', cpageLight);
  assert(cpageLight.boxOpacity >= 0.99, 'Mention menu settles at full opacity on C.php', cpageLight);

  await screenshot('harness/.artifacts/mention_cpage_glass_light.png');

  // Switch to dark theme and verify visual + hit-test
  await evalJs(`document.documentElement.setAttribute('data-theme', 'dark')`);
  await sleep(150);
  const cpageDark = await inspectTagList();
  assert(cpageDark.hitInsideTagList === true, 'Hit-test confirms .tag-list stays topmost in dark mode', cpageDark);
  await screenshot('harness/.artifacts/mention_cpage_glass_dark.png');

  // Click first .tag-user via realClick -> inserts [userid:nickname] and closes cleanly
  await realClick('[data-tippy-root] .tag-list .tag-user', { scrollIntoView: false });
  for (const ms of [50, 150, 400]) {
    await sleep(ms);
  }
  const afterPick = await evalJs(`(() => {
    const ta = document.querySelector(${JSON.stringify(targetSelector)});
    const root = Array.from(document.querySelectorAll('[data-tippy-root]')).find((r) => r.querySelector('.tag-list'));
    const box = root?.querySelector('.tippy-box');
    return {
      value: ta?.value || '',
      tagListVisible: Boolean(box && box.getAttribute('data-state') !== 'hidden' && getComputedStyle(box).visibility !== 'hidden')
    };
  })()`);
  assert(/\[[^:\]]+:[^\]]+\]/.test(afterPick.value), 'Clicking .tag-user inserts [userid:nickname] into C.php textarea', afterPick);
  assert(afterPick.tagListVisible === false, 'Mention menu hides cleanly after selecting a user', afterPick);

  // Re-trigger " @" and test Escape dismissal
  await typeSpace();
  await typeAtSymbol();
  const reopenCpage = await waitForTagListOpen();
  assert(reopenCpage.exists && reopenCpage.state === 'visible', 'Re-triggering @ after selection opens .tag-list cleanly', reopenCpage);

  await pressEscape();
  for (const ms of [50, 150, 400]) {
    await sleep(ms);
  }
  const afterEscCpage = await inspectTagList();
  assert(!afterEscCpage.exists || afterEscCpage.state === 'hidden', 'Escape hides .tag-list on C.php', afterEscCpage);

  // === Case 2: Quick Preview / Reply Wall (.bb-notice-dialog-backdrop, z-index: 955) ===
  await evalJs(`window.dispatchEvent(new CustomEvent('bb:open-reply-wall', {
    detail: {
      fetchUrl: location.href,
      openUrl: location.href,
      title: '快速預覽 @提及測試'
    }
  }))`);

  const waitStart = Date.now();
  while (Date.now() - waitStart < 8000) {
    const ready = await evalJs(`Boolean(document.querySelector('.bb-notice-dialog-backdrop.bb-open .bb-wall-card--active .bb-x-right .reply-input > textarea.content-edit'))`);
    if (ready) break;
    await sleep(200);
  }
  await sleep(450);

  const previewSelector = '.bb-notice-dialog-backdrop.bb-open .bb-wall-card--active .bb-x-right .reply-input > textarea.content-edit';
  const previewMeta = await evalJs(`(() => {
    const backdrop = document.querySelector('.bb-notice-dialog-backdrop.bb-open');
    const ta = backdrop?.querySelector('.bb-wall-card--active .bb-x-right .reply-input > textarea.content-edit');
    return {
      backdropOpen: Boolean(backdrop),
      backdropZ: backdrop ? Number(getComputedStyle(backdrop).zIndex) : null,
      hasTextarea: Boolean(ta),
      snb: ta?.getAttribute('data-snb') || null
    };
  })()`);
  assert(previewMeta.backdropOpen && previewMeta.hasTextarea, 'Quick preview dialog opened with comment textarea', previewMeta);

  await realClick(previewSelector, { scrollIntoView: false });
  await sleep(150);
  await typeAtSymbol();

  const previewTag = await waitForTagListOpen();
  assert(previewTag.exists && previewTag.state === 'visible', 'Native @mention .tag-list opens inside Quick Preview', previewTag);
  assert(previewTag.computedZ > previewMeta.backdropZ, 'Mention menu z-index sits above Quick Preview backdrop (955)', {
    menuZ: previewTag.computedZ,
    backdropZ: previewMeta.backdropZ
  });
  assert(previewTag.hitInsideTagList === true, 'Hit-test confirms .tag-list is topmost inside Quick Preview (not behind backdrop/card)', previewTag);
  assert(previewTag.boxOpacity >= 0.99, 'Mention menu settles at full opacity inside Quick Preview', previewTag);

  await screenshot('harness/.artifacts/mention_quick_preview_dark.png');

  // First Escape must close ONLY .tag-list and keep Quick Preview open
  await pressEscape();
  for (const ms of [50, 150, 400]) {
    await sleep(ms);
  }
  const afterFirstEsc = await evalJs(`(() => {
    const backdropOpen = Boolean(document.querySelector('.bb-notice-dialog-backdrop.bb-open'));
    const root = Array.from(document.querySelectorAll('[data-tippy-root]')).find((r) => r.querySelector('.tag-list'));
    const box = root?.querySelector('.tippy-box');
    const tagVisible = Boolean(box && box.getAttribute('data-state') !== 'hidden' && getComputedStyle(box).visibility !== 'hidden');
    return { backdropOpen, tagVisible };
  })()`);
  assert(afterFirstEsc.backdropOpen === true, 'First Escape keeps Quick Preview dialog open', afterFirstEsc);
  assert(afterFirstEsc.tagVisible === false, 'First Escape cleanly hides .tag-list', afterFirstEsc);

  // Re-trigger " @" inside Quick Preview to verify forum_c.js internal `b` flag was reset cleanly
  await realClick(previewSelector, { scrollIntoView: false });
  await sleep(100);
  await typeSpace();
  await typeAtSymbol();
  const previewReopen = await waitForTagListOpen();
  assert(previewReopen.exists && previewReopen.state === 'visible' && previewReopen.hitInsideTagList, 'Re-triggering @ in Quick Preview works after Escape', previewReopen);

  // Clicking backdrop outside card must close ONLY .tag-list first (dialog stays open)
  await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 24, y: 200, button: 'left', clickCount: 1 });
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 24, y: 200, button: 'left', clickCount: 1 });
  for (const ms of [50, 150, 400]) {
    await sleep(ms);
  }
  const afterBackdropClick = await evalJs(`(() => {
    const backdropOpen = Boolean(document.querySelector('.bb-notice-dialog-backdrop.bb-open'));
    const root = Array.from(document.querySelectorAll('[data-tippy-root]')).find((r) => r.querySelector('.tag-list'));
    const box = root?.querySelector('.tippy-box');
    const tagVisible = Boolean(box && box.getAttribute('data-state') !== 'hidden' && getComputedStyle(box).visibility !== 'hidden');
    return { backdropOpen, tagVisible };
  })()`);
  assert(afterBackdropClick.backdropOpen === true, 'Backdrop click closes .tag-list without closing Quick Preview', afterBackdropClick);
  assert(afterBackdropClick.tagVisible === false, 'Backdrop click cleanly hides .tag-list', afterBackdropClick);

  // Re-trigger " @" and click .tag-user -> must insert into Quick Preview textarea
  await realClick(previewSelector, { scrollIntoView: false });
  await sleep(100);
  await typeSpace();
  await typeAtSymbol();
  const previewBeforePick = await waitForTagListOpen();
  assert(previewBeforePick.exists && previewBeforePick.hitInsideTagList, 'Re-triggering @ works before picking user in Quick Preview', previewBeforePick);

  await realClick('[data-tippy-root] .tag-list .tag-user', { scrollIntoView: false });
  await sleep(300);
  const previewAfterPick = await evalJs(`(() => {
    const ta = document.querySelector(${JSON.stringify(previewSelector)});
    return { value: ta?.value || '' };
  })()`);
  assert(/\[[^:\]]+:[^\]]+\]/.test(previewAfterPick.value), 'Clicking .tag-user inserts [userid:nickname] into Quick Preview textarea', previewAfterPick);

  // Re-trigger " @" and close Quick Preview via close button -> must leave zero open .tag-list
  await typeSpace();
  await typeAtSymbol();
  const previewBeforeClose = await waitForTagListOpen();
  assert(previewBeforeClose.exists && previewBeforeClose.state === 'visible', 'Mention menu open right before closing Quick Preview', previewBeforeClose);

  await realClick('.bb-notice-dialog-backdrop.bb-open .bb-wall-card--active button[aria-label="關閉"]', { scrollIntoView: false });
  for (const ms of [50, 150, 400]) {
    await sleep(ms);
  }
  const afterDialogClose = await evalJs(`(() => {
    const backdropOpen = Boolean(document.querySelector('.bb-notice-dialog-backdrop.bb-open'));
    const root = Array.from(document.querySelectorAll('[data-tippy-root]')).find((r) => r.querySelector('.tag-list'));
    const box = root?.querySelector('.tippy-box');
    const tagVisible = Boolean(box && box.getAttribute('data-state') !== 'hidden' && getComputedStyle(box).visibility !== 'hidden');
    return { backdropOpen, tagVisible };
  })()`);
  assert(afterDialogClose.backdropOpen === false, 'Quick Preview dialog closed cleanly', afterDialogClose);
  assert(afterDialogClose.tagVisible === false, 'Closing Quick Preview hides any open .tag-list (no orphan)', afterDialogClose);

  await cdp.send('Fetch.disable').catch(() => {});

  return { passed: checks.length, checks };
}
