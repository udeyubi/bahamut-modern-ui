/**
 * E2E Verification Script for Compact Non-Wrapping Moderator Bar & Overflow Dialog
 *
 * Run via:
 *   node harness/gate.mjs --url "https://forum.gamer.com.tw/B.php?bsn=60030" --strict --e2e-script harness/e2e_mod_bar.mjs --screenshot harness/.artifacts/verify_mod_bar_gate.png
 */
export default async function run({ cdp, evalJs, realClick, realKey, screenshot, sleep }) {
  const checks = [];
  const assert = (cond, msg, detail = null) => {
    if (!cond) {
      throw new Error(`ASSERT FAIL: ${msg}${detail ? ' | ' + JSON.stringify(detail) : ''}`);
    }
    checks.push({ pass: true, msg, detail });
  };

  await sleep(600);

  // 1. Verify native B.php moderator bar enhancement (bsn=60030 has 1 mod)
  const bMod = await evalJs(`(() => {
    const box = document.querySelector('#BH-slave .FM-rbox14');
    const bar = box?.querySelector('.FM-rbox14-master.bb-mod-bar');
    const title = bar?.querySelector('.bb-mod-bar-title');
    const count = bar?.querySelector('.bb-mod-count');
    const avatars = Array.from(bar?.querySelectorAll('.bb-mod-avatar') || []);
    const firstImg = avatars[0]?.querySelector('img.gamercard');
    const moreBtn = bar?.querySelector('.bb-mod-more-btn');
    const barRect = bar ? bar.getBoundingClientRect() : null;
    const avRect = avatars[0] ? avatars[0].getBoundingClientRect() : null;
    const barCs = bar ? getComputedStyle(bar) : null;
    return {
      enhanced: bar?.dataset?.bbModEnhanced === '1',
      titleText: title?.textContent?.replace(/\\s+/g, '') || '',
      countText: count?.textContent?.trim() || '',
      avatarCount: avatars.length,
      hasMoreBtn: Boolean(moreBtn),
      preservesGamercard: Boolean(firstImg && firstImg.getAttribute('data-gamercard-userid')),
      hasRedundantTitle: Boolean(avatars[0]?.hasAttribute('title') || firstImg?.hasAttribute('title')),
      barHeight: barRect ? Math.round(barRect.height) : null,
      barOverflowX: bar ? Math.max(0, bar.scrollWidth - bar.clientWidth) : null,
      barOpacity: barCs ? parseFloat(barCs.opacity) : null,
      barVisibility: barCs?.visibility || null,
      avatarW: avRect ? Math.round(avRect.width) : null,
      avatarH: avRect ? Math.round(avRect.height) : null,
      avatarRadius: avatars[0] ? getComputedStyle(avatars[0]).borderRadius : null
    };
  })()`);

  assert(bMod.enhanced && bMod.barOpacity === 1 && bMod.barVisibility === 'visible', 'B.php enhances .FM-rbox14-master into visible .bb-mod-bar', bMod);
  assert(bMod.titleText === `板務人員(${bMod.avatarCount})`, 'Bar displays text-only title 板務人員 (N)', bMod);
  assert(bMod.preservesGamercard, 'Preserves native img.gamercard[data-gamercard-userid]', bMod);
  assert(!bMod.hasRedundantTitle, 'Removes redundant native title tooltip on avatar link/img so GamerCard is unobstructed', bMod);
  assert(bMod.barHeight === 44 && bMod.barOverflowX === 0, 'Bar locks to 44px single-row with 0px horizontal overflow', bMod);
  assert(bMod.avatarW === 24 && bMod.avatarH === 24 && bMod.avatarRadius === '50%', 'Avatars render as 24x24 circles', bMod);
  assert(!bMod.hasMoreBtn, 'No +K button when moderator count <= 6', bMod);

  // 1b. Click (N) count button via realClick and verify dialog opens even when moderator count <= 6
  await realClick('#BH-slave .bb-mod-count');
  await sleep(220);
  const countDialogOpen = await evalJs(`(() => {
    const bd = document.querySelector('.bb-mod-dialog-backdrop');
    const title = bd?.querySelector('.bb-mod-dialog-title')?.textContent?.trim() || '';
    const items = bd?.querySelectorAll('.bb-mod-dialog-item') || [];
    const cs = bd ? getComputedStyle(bd) : null;
    return {
      isOpen: bd?.classList.contains('bb-open'),
      opacity: cs ? parseFloat(cs.opacity) : 0,
      title,
      itemCount: items.length
    };
  })()`);
  assert(
    countDialogOpen.isOpen &&
      countDialogOpen.opacity > 0.9 &&
      countDialogOpen.title === `板務人員 (${bMod.avatarCount})` &&
      countDialogOpen.itemCount === bMod.avatarCount,
    'Clicking (N) count button opens moderator dialog even when count <= 6',
    countDialogOpen
  );
  await realKey('Escape');
  await sleep(260);
  const countDialogClosed = await evalJs(`!document.querySelector('.bb-mod-dialog-backdrop')?.classList.contains('bb-open')`);
  assert(countDialogClosed, 'Escape closes dialog opened from (N) count button');

  await screenshot('harness/.artifacts/verify_mod_bar_bpage.png');

  // 2. Navigate to C.php and confirm moderator bar also enhances cleanly there
  await cdp.send('Page.navigate', { url: 'https://forum.gamer.com.tw/C.php?bsn=60030&snA=659138' });
  await sleep(1600);
  const cMod = await evalJs(`(() => {
    const bar = document.querySelector('#BH-slave .FM-rbox14 > .FM-rbox14-master.bb-mod-bar');
    return {
      enhanced: bar?.dataset?.bbModEnhanced === '1',
      titleText: bar?.querySelector('.bb-mod-bar-title')?.textContent?.replace(/\\s+/g, '') || '',
      barHeight: bar ? Math.round(bar.getBoundingClientRect().height) : null,
      barOverflowX: bar ? Math.max(0, bar.scrollWidth - bar.clientWidth) : null
    };
  })()`);
  assert(cMod.enhanced && cMod.barHeight === 44 && cMod.barOverflowX === 0, 'C.php also renders 44px non-wrapping moderator bar', cMod);

  // 3. Test >6 moderator stack (+K button) & full dialog lifecycle via isolated-world initModeratorBar()
  // Append 8 native-format moderator anchors into .FM-rbox14-master before document_end fires
  await cdp.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `(() => {
      const mo = new MutationObserver(() => {
        const master = document.querySelector('#BH-slave .FM-rbox14 > .FM-rbox14-master');
        if (!master || master.dataset.__e2eSeeded) return;
        const firstImg = master.querySelector('img.gamercard');
        if (!firstImg) return;
        master.dataset.__e2eSeeded = '1';
        mo.disconnect();
        const preCs = getComputedStyle(master);
        window.__bbModPreEnhance = {
          height: Math.round(master.getBoundingClientRect().height),
          visibility: preCs.visibility,
          opacity: parseFloat(preCs.opacity)
        };
        const src = firstImg.getAttribute('src');
        const extra = ['mod_two', 'mod_three', 'mod_four', 'mod_five', 'mod_six', 'mod_seven', 'mod_eight', 'mod_nine'];
        for (const id of extra) {
          const a = document.createElement('a');
          a.href = '//home.gamer.com.tw/' + id;
          a.target = '_blank';
          const img = document.createElement('img');
          img.className = 'gamercard';
          img.setAttribute('data-gamercard-userid', id);
          img.src = src;
          a.appendChild(img);
          master.appendChild(a);
        }
      });
      mo.observe(document, { childList: true, subtree: true });
    })();`
  });

  await cdp.send('Page.navigate', { url: 'https://forum.gamer.com.tw/B.php?bsn=60030' });
  await sleep(1600);

  const overflowSetup = await evalJs(`(() => {
    const master = document.querySelector('#BH-slave .FM-rbox14 > .FM-rbox14-master.bb-mod-bar');
    if (!master) return { ok: false };
    const avatars = Array.from(master.querySelectorAll('.bb-mod-avatar'));
    const moreBtn = master.querySelector('.bb-mod-more-btn');
    const r0 = avatars[0]?.getBoundingClientRect();
    const r1 = avatars[1]?.getBoundingClientRect();
    return {
      ok: true,
      titleText: master.querySelector('.bb-mod-bar-title')?.textContent?.replace(/\\s+/g, '') || '',
      visibleAvatars: avatars.length,
      moreText: moreBtn?.textContent?.trim() || '',
      overlaps: Boolean(r0 && r1 && r1.left < r0.right),
      barHeight: Math.round(master.getBoundingClientRect().height),
      barOverflowX: Math.max(0, master.scrollWidth - master.clientWidth),
      preEnhance: window.__bbModPreEnhance || null
    };
  })()`);

  assert(
    overflowSetup.preEnhance &&
    overflowSetup.preEnhance.height === 44 &&
    overflowSetup.preEnhance.visibility === 'hidden' &&
    overflowSetup.preEnhance.opacity === 0,
    'Reserves 44px height while hiding raw native content before enhancement (zero FOUC)',
    overflowSetup.preEnhance
  );
  assert(overflowSetup.ok && overflowSetup.titleText === '板務人員(9)', '9-moderator bar renders 板務人員 (9)', overflowSetup);
  assert(overflowSetup.visibleAvatars === 6 && overflowSetup.moreText === '+3', 'Caps inline avatars at 6 and shows +3 overflow button', overflowSetup);
  assert(overflowSetup.overlaps, 'Adjacent circular avatars overlap cleanly as a stack', overflowSetup);
  assert(overflowSetup.barHeight === 44 && overflowSetup.barOverflowX === 0, '9-moderator stacked bar stays 44px single-row with 0px overflow', overflowSetup);

  await screenshot('harness/.artifacts/verify_mod_bar_stacked.png');

  // 4. Click +3 button via realClick and verify dialog opens with all 9 moderators
  await realClick('#BH-slave .bb-mod-more-btn');
  await sleep(220);

  const dialogOpen = await evalJs(`(() => {
    const bd = document.querySelector('.bb-mod-dialog-backdrop');
    const title = bd?.querySelector('.bb-mod-dialog-title')?.textContent?.trim() || '';
    const items = bd?.querySelectorAll('.bb-mod-dialog-item') || [];
    const cs = bd ? getComputedStyle(bd) : null;
    return {
      isOpen: bd?.classList.contains('bb-open'),
      opacity: cs ? parseFloat(cs.opacity) : 0,
      zIndex: cs ? parseInt(cs.zIndex, 10) : NaN,
      title,
      itemCount: items.length
    };
  })()`);
  assert(dialogOpen.isOpen && dialogOpen.opacity > 0.9 && dialogOpen.title === '板務人員 (9)' && dialogOpen.itemCount === 9, 'Clicking +3 opens full moderator dialog with all 9 moderators', dialogOpen);
  assert(
    Number.isFinite(dialogOpen.zIndex) && dialogOpen.zIndex > 100 && dialogOpen.zIndex < 9999,
    'Moderator dialog backdrop z-index is > 100 and < 9999 so Bahamut GamerCard tippies render above it',
    dialogOpen
  );

  await screenshot('harness/.artifacts/verify_mod_bar_dialog.png');

  // 5. Close via Escape and sample mid-transition + settled state
  await realKey('Escape');
  await sleep(60);
  const midClose = await evalJs(`Boolean(document.querySelector('.bb-mod-dialog-backdrop')?.classList.contains('bb-open'))`);
  await sleep(240);
  const afterClose = await evalJs(`(() => {
    const bd = document.querySelector('.bb-mod-dialog-backdrop');
    const cs = bd ? getComputedStyle(bd) : null;
    return { isOpen: bd?.classList.contains('bb-open'), visibility: cs?.visibility, opacity: cs ? parseFloat(cs.opacity) : null };
  })()`);
  assert(!midClose && !afterClose.isOpen && afterClose.visibility === 'hidden' && afterClose.opacity === 0, 'Escape cleanly closes moderator dialog without re-triggering', { midClose, afterClose });

  return { checksCount: checks.length, checks };
}
