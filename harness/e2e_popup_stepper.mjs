/**
 * E2E lifecycle & visual verification for popup custom numeric steppers
 * (#adRecentLimitInput and #noticeSoundThresholdInput) in dark and light modes.
 */
export async function run(ctx) {
  const { cdp, evalJs, realClick, screenshot, sleep } = ctx;
  const assert = (cond, msg, detail) => {
    if (!cond) {
      throw new Error(`ASSERT FAIL: ${msg}${detail ? ' | ' + JSON.stringify(detail) : ''}`);
    }
  };

  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: 356,
    height: 760,
    deviceScaleFactor: 2,
    mobile: false
  });
  await cdp.send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-color-scheme', value: 'dark' }]
  });
  await sleep(150);

  // 1. Switch to 圖片管理 tab and verify #adRecentLimitInput stepper
  await realClick('#tabBtnUploader');
  await sleep(180);
  await evalJs(`document.getElementById('adRecentLimitInput')?.closest('.bb-row')?.scrollIntoView({ behavior: 'instant', block: 'end' })`);
  await sleep(80);

  const initialAd = await evalJs(`(() => {
    const inp = document.getElementById('adRecentLimitInput');
    const stepper = inp?.closest('.bb-stepper');
    const dec = stepper?.querySelector('[data-step="-1"]');
    const inc = stepper?.querySelector('[data-step="1"]');
    const sr = stepper?.getBoundingClientRect();
    const ir = inp?.getBoundingClientRect();
    return {
      val: inp?.value,
      decDisabled: dec?.disabled,
      incDisabled: inc?.disabled,
      stepperW: sr ? Math.round(sr.width) : 0,
      stepperH: sr ? Math.round(sr.height) : 0,
      inputW: ir ? Math.round(ir.width) : 0,
      overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth
    };
  })()`);
  assert(initialAd.val === '32', 'Initial adRecentLimitInput should be 32', initialAd);
  assert(initialAd.decDisabled === false && initialAd.incDisabled === false, 'Both buttons enabled at 32', initialAd);
  assert(initialAd.stepperH === 28, 'Stepper height should be 28px', initialAd);
  assert(initialAd.overflowX === false, 'No horizontal overflow in popup', initialAd);

  // Capture dark mode screenshot at default 32
  await screenshot('harness/.artifacts/verify-stepper-dark.png');

  // Click + -> 33, then - -> 32
  await realClick('[data-stepper-for="adRecentLimitInput"] [data-step="1"]');
  await sleep(120);
  const afterInc = await evalJs(`document.getElementById('adRecentLimitInput').value`);
  assert(afterInc === '33', `Expected 33 after + click, got ${afterInc}`);

  await realClick('[data-stepper-for="adRecentLimitInput"] [data-step="-1"]');
  await sleep(120);
  const afterDec = await evalJs(`document.getElementById('adRecentLimitInput').value`);
  assert(afterDec === '32', `Expected 32 after - click, got ${afterDec}`);

  // Boundary clamp checks (min=16 disables -, max=72 disables +)
  const boundaryAd = await evalJs(`(() => {
    const inp = document.getElementById('adRecentLimitInput');
    const stepper = inp.closest('.bb-stepper');
    const dec = stepper.querySelector('[data-step="-1"]');
    const inc = stepper.querySelector('[data-step="1"]');

    inp.value = '10';
    inp.dispatchEvent(new Event('change', { bubbles: true }));
    const atMin = { val: inp.value, decDisabled: dec.disabled, incDisabled: inc.disabled };

    inp.value = '99';
    inp.dispatchEvent(new Event('change', { bubbles: true }));
    const atMax = { val: inp.value, decDisabled: dec.disabled, incDisabled: inc.disabled };

    inp.value = '32';
    inp.dispatchEvent(new Event('change', { bubbles: true }));
    return { atMin, atMax };
  })()`);
  assert(boundaryAd.atMin.val === '16' && boundaryAd.atMin.decDisabled === true && boundaryAd.atMin.incDisabled === false, 'Min clamp disables -', boundaryAd);
  assert(boundaryAd.atMax.val === '72' && boundaryAd.atMax.decDisabled === false && boundaryAd.atMax.incDisabled === true, 'Max clamp disables +', boundaryAd);

  // 2. Switch to 一般設定 tab, enable sound, verify #noticeSoundThresholdInput stepper
  await realClick('#tabBtnGeneral');
  await sleep(150);
  await realClick('label[for="noticeSoundEnabledToggle"]');
  await sleep(180);

  const soundInit = await evalJs(`(() => {
    const inp = document.getElementById('noticeSoundThresholdInput');
    const stepper = inp.closest('.bb-stepper');
    return {
      val: inp.value,
      decDisabled: stepper.querySelector('[data-step="-1"]').disabled,
      incDisabled: stepper.querySelector('[data-step="1"]').disabled
    };
  })()`);
  assert(soundInit.val === '1' && soundInit.decDisabled === true && soundInit.incDisabled === false, 'Sound threshold 1 disables -', soundInit);

  await realClick('[data-stepper-for="noticeSoundThresholdInput"] [data-step="1"]');
  await sleep(120);
  const soundAfterInc = await evalJs(`(() => {
    const inp = document.getElementById('noticeSoundThresholdInput');
    const stepper = inp.closest('.bb-stepper');
    return {
      val: inp.value,
      decDisabled: stepper.querySelector('[data-step="-1"]').disabled
    };
  })()`);
  assert(soundAfterInc.val === '2' && soundAfterInc.decDisabled === false, 'Sound threshold 2 enables -', soundAfterInc);
  await screenshot('harness/.artifacts/verify-stepper-sound-dark.png');

  // 3. Light mode visual check on 圖片管理 tab
  await cdp.send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-color-scheme', value: 'light' }]
  });
  await realClick('#tabBtnUploader');
  await sleep(180);
  await evalJs(`document.getElementById('adRecentLimitInput')?.closest('.bb-row')?.scrollIntoView({ behavior: 'instant', block: 'end' })`);
  await sleep(80);
  await screenshot('harness/.artifacts/verify-stepper-light.png');

  return { ok: true, initialAd, boundaryAd, soundInit, soundAfterInc };
}
