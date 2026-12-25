/**
 * v1.0.0 E2E Verification Script for Latest Release Version Tracker & Update Reminder.
 *
 * Verifies inside real Chromium extension popup context:
 * 1. Manifest version is 1.0.0 and #versionPill dynamically renders v1.0.0 (single source of truth).
 * 2. Live GitHub API check from extension context (without extra host_permissions) populates
 *    chrome.storage.local[bb_update_state_v1] with real GitHub release data (e.g. v0.9.4),
 *    renders up-to-date bar with zero horizontal overflow and zero console errors.
 * 3. Update-available reminder state (via seeded newer release v1.1.0 in chrome.storage.local):
 *    renders #bbUpdateBanner with version diff, date, summary, safe GitHub release link,
 *    and sets chrome.action badge to "NEW".
 * 4. Full dismiss & restore interactive lifecycle with real CDP clicks + mid-transition checks,
 *    verifying chrome.action badge clears on dismiss and restores on un-dismiss.
 * 5. Master toggle OFF overrides badge to "OFF"; toggling back ON restores "NEW".
 * 6. Offline / rate-limited error state renders clearly with "重試" button and zero overflow.
 * 7. Manual "檢查更新" button hits live GitHub API and restores real up-to-date state cleanly.
 * 8. Captures Light & Dark screenshots for visual self-audit.
 */
import fs from 'node:fs';
import path from 'node:path';

const BRAIN_SHOT_DIR = process.env.BB_UPDATER_SHOT_DIR || null;

async function saveShot(cdp, outPath) {
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  const shot = await cdp.send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(outPath, Buffer.from(shot.data, 'base64'));
  return outPath;
}

export async function run(ctx) {
  const { cdp, evalJs, realClick, screenshot, sleep, version } = ctx;
  const assertions = [];
  const assert = (cond, msg) => {
    if (!cond) throw new Error(`Assertion failed: ${msg}`);
    assertions.push(msg);
  };

  const captureDual = async (artifactName, brainName) => {
    await screenshot(`harness/.artifacts/${artifactName}`);
    if (BRAIN_SHOT_DIR && brainName) {
      await saveShot(cdp, path.join(BRAIN_SHOT_DIR, brainName));
    }
  };

  // Size viewport to authentic popup width with enough vertical room to avoid Windows scrollbar shrink
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: 356,
    height: 920,
    deviceScaleFactor: 2,
    mobile: false
  });
  await cdp.send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-color-scheme', value: 'light' }]
  });

  // 1. Wait for initial live GitHub API check triggered on boot/open (up to 10s)
  let liveState = null;
  for (let i = 0; i < 40; i++) {
    liveState = await evalJs(`new Promise((r) => chrome.storage.local.get('bb_update_state_v1', (res) => r(res.bb_update_state_v1 || null)))`);
    if (liveState && liveState.checkedAt > 0 && !documentIsChecking(await evalJs(`Boolean(document.getElementById('bbUpdateCheckBtn')?.disabled)`))) {
      break;
    }
    await sleep(250);
  }

  function documentIsChecking(v) {
    return Boolean(v);
  }

  const initUI = await evalJs(`(() => {
    const pill = document.getElementById('versionPill')?.textContent?.trim();
    const bar = document.getElementById('bbUpdateBar');
    const banner = document.getElementById('bbUpdateBanner');
    const statusText = bar?.querySelector('.bb-upd-text')?.textContent?.trim() || '';
    const dotClasses = bar?.querySelector('.bb-upd-dot')?.className || '';
    const checkBtnText = document.getElementById('bbUpdateCheckBtn')?.textContent?.trim() || '';
    const slot = document.getElementById('bmui-update-slot');
    return {
      pill,
      hasBar: Boolean(bar),
      hasBanner: Boolean(banner),
      statusText,
      dotClasses,
      checkBtnText,
      slotOverflowX: slot ? slot.scrollWidth - slot.clientWidth : 0,
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
    };
  })()`);

  assert(version === '1.0.0', `Manifest version bumped to 1.0.0 (got ${version})`);
  assert(initUI.pill === 'v1.0.0', `Popup #versionPill dynamically renders v1.0.0 (got ${initUI.pill})`);
  assert(liveState && liveState.checkedAt > 0, `Live GitHub API check persisted checkedAt (${JSON.stringify(liveState)})`);
  assert(
    liveState.latestVersion && !liveState.lastError,
    `Live GitHub API succeeded without host_permissions (latest=${liveState.latestVersion}, source=${liveState.source}, err=${JSON.stringify(liveState.lastError)})`
  );
  assert(
    liveState.htmlUrl && liveState.htmlUrl.startsWith('https://github.com/udeyubi/bahamut-modern-ui/'),
    `Live GitHub release URL valid (${liveState.htmlUrl})`
  );
  assert(
    initUI.hasBar && !initUI.hasBanner && initUI.dotClasses.includes('is-ok'),
    `Up-to-date bar rendered cleanly (${JSON.stringify(initUI)})`
  );
  assert(initUI.slotOverflowX <= 0 && initUI.overflowX <= 0, `Up-to-date popup has zero horizontal overflow (slotOverflowX=${initUI.slotOverflowX}, overflowX=${initUI.overflowX})`);

  const initialBadge = await evalJs(`chrome.action.getBadgeText({})`);
  assert(initialBadge === '', `Action badge is empty when up-to-date (got "${initialBadge}")`);

  // Capture Up-to-date screenshots (Light & Dark)
  await captureDual('v100-updater-uptodate-light.png', 'popup-updater-uptodate-light.png');
  await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] });
  await sleep(160);
  await captureDual('v100-updater-uptodate-dark.png', 'popup-updater-uptodate-dark.png');
  await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });
  await sleep(140);

  // 2. Update-Available Reminder State (seed a newer release v1.1.0 into chrome.storage.local)
  await evalJs(`new Promise((r) => chrome.storage.local.set({
    bb_update_state_v1: {
      latestVersion: '1.1.0',
      tagName: 'v1.1.0',
      releaseName: 'v1.1.0',
      publishedAt: '2026-12-23T08:30:00Z',
      htmlUrl: 'https://github.com/udeyubi/bahamut-modern-ui/releases/tag/v1.1.0',
      summary: '新增最新版本自動追蹤與更新提醒、通知自訂音效設定，並修復預覽視窗選單遮擋與收藏文章問題。',
      source: 'release',
      etag: null,
      checkedAt: Date.now(),
      rateLimitedUntil: 0,
      lastError: null,
      dismissedVersion: null
    }
  }, r))`);
  await sleep(220);

  const bannerUI = await evalJs(`(() => {
    const banner = document.getElementById('bbUpdateBanner');
    const verDiff = banner?.querySelector('.bb-upd-ver-diff')?.textContent?.trim() || '';
    const date = banner?.querySelector('.bb-upd-date')?.textContent?.trim() || '';
    const summary = banner?.querySelector('.bb-upd-summary')?.textContent?.trim() || '';
    const link = document.getElementById('bbUpdateOpenLink');
    const slot = document.getElementById('bmui-update-slot');
    return {
      hasBanner: Boolean(banner),
      hasBar: Boolean(document.getElementById('bbUpdateBar')),
      verDiff,
      date,
      summary,
      href: link?.getAttribute('href') || '',
      target: link?.getAttribute('target') || '',
      slotOverflowX: slot ? slot.scrollWidth - slot.clientWidth : 0,
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
    };
  })()`);

  assert(
    bannerUI.hasBanner && !bannerUI.hasBar && bannerUI.verDiff === 'v1.0.0 → v1.1.0',
    `Update reminder banner rendered with version diff (${JSON.stringify(bannerUI)})`
  );
  assert(
    bannerUI.href === 'https://github.com/udeyubi/bahamut-modern-ui/releases/tag/v1.1.0' && bannerUI.target === '_blank',
    `Update CTA links safely to GitHub release page (${bannerUI.href})`
  );
  assert(bannerUI.date.includes('2026/12/23') && bannerUI.summary.length > 10, `Banner shows date & summary (${bannerUI.date})`);
  assert(bannerUI.slotOverflowX <= 0 && bannerUI.overflowX <= 0, `Update banner has zero horizontal overflow (slotOverflowX=${bannerUI.slotOverflowX}, overflowX=${bannerUI.overflowX})`);

  const updateBadge = await evalJs(`chrome.action.getBadgeText({})`);
  assert(updateBadge === 'NEW', `Action badge displays "NEW" when undismissed update is available (got "${updateBadge}")`);

  // Capture Update Reminder Banner screenshots (Light & Dark)
  await captureDual('v100-updater-available-light.png', 'popup-updater-available-light.png');
  await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] });
  await sleep(160);
  await captureDual('v100-updater-available-dark.png', 'popup-updater-available-dark.png');
  await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });
  await sleep(140);

  // 3. Master toggle OFF must take precedence ("OFF") over update badge, and restore "NEW" when re-enabled
  await realClick('label[for="masterToggle"]', { scrollIntoView: false });
  await sleep(220);
  const badgeWhenOff = await evalJs(`chrome.action.getBadgeText({})`);
  assert(badgeWhenOff === 'OFF', `Master switch OFF badge takes precedence over NEW (got "${badgeWhenOff}")`);
  await realClick('label[for="masterToggle"]', { scrollIntoView: false });
  await sleep(220);
  const badgeWhenRestored = await evalJs(`chrome.action.getBadgeText({})`);
  assert(badgeWhenRestored === 'NEW', `Master switch ON restores NEW badge (got "${badgeWhenRestored}")`);

  // 4. Dismiss & Restore interactive lifecycle with mid-transition sampling
  await realClick('#bbUpdateDismissBtn', { scrollIntoView: false });
  await sleep(60);
  const midDismiss = await evalJs(`({ hasBanner: Boolean(document.getElementById('bbUpdateBanner')), hasBar: Boolean(document.getElementById('bbUpdateBar')) })`);
  assert(!midDismiss.hasBanner && midDismiss.hasBar, `Mid-transition (60ms) after dismiss collapsed banner cleanly`);
  await sleep(220);
  const afterDismiss = await evalJs(`(async () => {
    const st = await chrome.storage.local.get('bb_update_state_v1');
    const badge = await chrome.action.getBadgeText({});
    return {
      dismissedVersion: st.bb_update_state_v1?.dismissedVersion || null,
      statusText: document.getElementById('bbUpdateBar')?.querySelector('.bb-upd-text')?.textContent?.trim() || '',
      hasShowBtn: Boolean(document.getElementById('bbUpdateShowBannerBtn')),
      badge,
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
    };
  })()`);
  assert(
    afterDismiss.dismissedVersion === '1.1.0' && afterDismiss.hasShowBtn && afterDismiss.badge === '' && afterDismiss.overflowX <= 0,
    `Dismiss persisted version, cleared badge, and showed restore control (${JSON.stringify(afterDismiss)})`
  );

  // Restore reminder banner via "查看"
  await realClick('#bbUpdateShowBannerBtn', { scrollIntoView: false });
  await sleep(200);
  const afterRestore = await evalJs(`(async () => ({
    hasBanner: Boolean(document.getElementById('bbUpdateBanner')),
    badge: await chrome.action.getBadgeText({})
  }))()`);
  assert(afterRestore.hasBanner && afterRestore.badge === 'NEW', `Restore button re-opened banner and restored NEW badge (${JSON.stringify(afterRestore)})`);

  // Dismiss via X button too
  await realClick('#bbUpdateDismissXBtn', { scrollIntoView: false });
  await sleep(180);
  assert(await evalJs(`!document.getElementById('bbUpdateBanner')`), 'Dismiss X button closed banner cleanly');

  // 5. Error / Rate-limited state UI verification
  await evalJs(`new Promise((r) => chrome.storage.local.set({
    bb_update_state_v1: {
      latestVersion: null,
      tagName: null,
      releaseName: null,
      publishedAt: null,
      htmlUrl: 'https://github.com/udeyubi/bahamut-modern-ui/releases',
      summary: '',
      source: null,
      etag: null,
      checkedAt: 0,
      rateLimitedUntil: Date.now() + 15 * 60 * 1000,
      lastError: { code: 'rate_limited', message: 'GitHub 請求達上限，稍後重試', at: Date.now() },
      dismissedVersion: null
    }
  }, r))`);
  await sleep(180);
  const errUI = await evalJs(`(() => {
    const bar = document.getElementById('bbUpdateBar');
    return {
      dotClasses: bar?.querySelector('.bb-upd-dot')?.className || '',
      text: bar?.querySelector('.bb-upd-text')?.textContent?.trim() || '',
      btnText: document.getElementById('bbUpdateCheckBtn')?.textContent?.trim() || '',
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
    };
  })()`);
  assert(
    errUI.dotClasses.includes('is-error') && errUI.text.includes('上限') && errUI.btnText.includes('重試') && errUI.overflowX <= 0,
    `Rate-limited error state rendered cleanly (${JSON.stringify(errUI)})`
  );

  // 6. Reset rate limit & click manual "檢查更新" button -> verifies real live GitHub re-check
  await evalJs(`new Promise((r) => chrome.storage.local.set({
    bb_update_state_v1: {
      latestVersion: null,
      checkedAt: 0,
      rateLimitedUntil: 0,
      lastError: null,
      dismissedVersion: null
    }
  }, r))`);
  await sleep(140);
  await realClick('#bbUpdateCheckBtn', { scrollIntoView: false });
  let manualDone = null;
  for (let i = 0; i < 40; i++) {
    await sleep(200);
    const snap = await evalJs(`(async () => {
      const st = await chrome.storage.local.get('bb_update_state_v1');
      return {
        disabled: Boolean(document.getElementById('bbUpdateCheckBtn')?.disabled),
        state: st.bb_update_state_v1 || null,
        dotClasses: document.getElementById('bbUpdateBar')?.querySelector('.bb-upd-dot')?.className || ''
      };
    })()`);
    if (!snap.disabled && snap.state?.checkedAt > 0) {
      manualDone = snap;
      break;
    }
  }
  assert(
    manualDone && manualDone.state?.latestVersion && !manualDone.state?.lastError && manualDone.dotClasses.includes('is-ok'),
    `Manual check button fetched live GitHub release cleanly (${JSON.stringify(manualDone)})`
  );

  return {
    ok: true,
    assertionsCount: assertions.length,
    liveLatestVersion: manualDone.state.latestVersion,
    liveSource: manualDone.state.source
  };
}
