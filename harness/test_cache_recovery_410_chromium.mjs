#!/usr/bin/env node
/**
 * Real Chromium HTTP Disk Cache E2E Verification for Bahamut HTTP 410 Cache Recovery.
 *
 * Uses:
 * - Local Node HTTPS server serving Bahamut's real 410 Gone headers (2023 Last-Modified,
 *   ETag, Vary: Accept-Encoding, NO Cache-Control) & exact 410 error HTML, plus realistic 200 HTML.
 * - Real Playwright Chromium with --host-resolver-rules + --ignore-certificate-errors-spki-list
 *   so https://forum.gamer.com.tw:<port>/C.php* & Co.php* run with REAL Chromium HTTP Disk Cache
 *   AND REAL unpacked Better Baha extension content script injection (no manifest changes, no mocks).
 */
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import https from 'node:https';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const BAHA_410_HTML = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<title>巴哈姆特電玩資訊站 - 系統訊息</title>
<style>
  body{margin:0;padding:0;background:#eee;font-family:Microsoft JhengHei,sans-serif;}
  .frame{max-width:500px;min-width:300px;min-height:200px;text-align:center;margin:60px auto 0;background:#fff;border-radius:10px;position:relative;}
  h1{background:#159dad;height:50px;width:100%;margin-top:0;display:block;font-size:1.5em;color:#fff;line-height:50px;border-top-left-radius:10px;border-top-right-radius:10px;}
  button{width:200px;height:35px;background:#e2e2e2;border:none;margin:0 auto 25px auto;border-radius:10px;font-size:1em;cursor:pointer;}
  p{width:96%;margin:35px auto;font-size:1em;line-height:1.7em;}
</style>
</head>
<body>
<div class="frame">
<h1><i></i>訊息</h1>
<p>此文章/討論串不存在或已被刪除</p>
<p></p>
<a href="javascript:history.back()"><button id="btn">確定</button></a>
</div>
</body>
</html>`;

function buildNormalThreadHtml(label) {
  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<title>【測試串】${label} @場外休憩區 哈啦板 - 巴哈姆特</title>
</head>
<body>
<div class="main-container">
  <div class="main-container__center">
    <section class="c-section" id="post_100001">
      <div class="c-section__main c-post">
        <div class="c-post__header">
          <h1 class="c-post__header__title">【測試串】${label}</h1>
        </div>
        <div class="c-post__body">
          <article class="c-article FM-P2">正常載入的討論串內容（${label}）</article>
        </div>
      </div>
    </section>
    <div id="BH-pagebtn"><p class="BH-pagebtnA"><a class="pagenow">1</a></p></div>
  </div>
</div>
<a name="down" id="down"></a>
</body>
</html>`;
}

function findChromiumExecutable() {
  if (process.env.CHROME_PATH && fs.existsSync(process.env.CHROME_PATH)) {
    return process.env.CHROME_PATH;
  }
  const candidates = [];
  const localAppData = process.env.LOCALAPPDATA || '';
  const pwDir = path.join(localAppData, 'ms-playwright');
  if (fs.existsSync(pwDir)) {
    const dirs = fs.readdirSync(pwDir).filter((d) => d.startsWith('chromium-')).sort().reverse();
    for (const d of dirs) {
      candidates.push(path.join(pwDir, d, 'chrome-win64', 'chrome.exe'));
      candidates.push(path.join(pwDir, d, 'chrome-win', 'chrome.exe'));
      candidates.push(path.join(pwDir, d, 'chrome-linux', 'chrome'));
    }
  }
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return null;
}

function generateSelfSignedCert(dir) {
  const keyPath = path.join(dir, 'key.pem');
  const certPath = path.join(dir, 'cert.pem');
  const confPath = path.join(dir, 'openssl.cnf');
  fs.writeFileSync(
    confPath,
    [
      '[req]',
      'distinguished_name = req_dn',
      'x509_extensions = v3_req',
      'prompt = no',
      '[req_dn]',
      'CN = forum.gamer.com.tw',
      '[v3_req]',
      'basicConstraints = CA:FALSE',
      'keyUsage = digitalSignature, keyEncipherment',
      'extendedKeyUsage = serverAuth',
      'subjectAltName = DNS:forum.gamer.com.tw'
    ].join('\n'),
    'utf8'
  );
  execFileSync(
    'openssl',
    [
      'req', '-x509', '-newkey', 'rsa:2048', '-nodes',
      '-config', confPath,
      '-keyout', keyPath,
      '-out', certPath,
      '-days', '2'
    ],
    { stdio: 'pipe' }
  );
  const key = fs.readFileSync(keyPath, 'utf8');
  const cert = fs.readFileSync(certPath, 'utf8');
  const spkiDer = new crypto.X509Certificate(cert).publicKey.export({
    type: 'spki',
    format: 'der'
  });
  const spkiHash = crypto.createHash('sha256').update(spkiDer).digest('base64');
  return { key, cert, spkiHash };
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
    srv.on('error', reject);
  });
}

class CDPClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Map();
    this.ready = new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve, { once: true });
      this.ws.addEventListener('error', reject, { once: true });
    });
    this.ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data.toString());
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(`${msg.error.message} (${msg.error.code})`));
        else resolve(msg.result);
      } else if (msg.method && this.listeners.has(msg.method)) {
        for (const fn of this.listeners.get(msg.method)) fn(msg.params);
      }
    });
  }
  on(method, fn) {
    if (!this.listeners.has(method)) this.listeners.set(method, []);
    this.listeners.get(method).push(fn);
  }
  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  close() {
    try { this.ws.close(); } catch {}
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitFor(fn, { timeoutMs = 8000, intervalMs = 50, label = 'condition' } = {}) {
  const deadline = Date.now() + timeoutMs;
  let lastErr = null;
  while (Date.now() < deadline) {
    try {
      const val = await fn();
      if (val) return val;
    } catch (err) {
      lastErr = err;
    }
    await sleep(intervalMs);
  }
  throw new Error(`Timed out waiting for ${label}${lastErr ? ` (${lastErr.message})` : ''}`);
}

async function main() {
  const exe = findChromiumExecutable();
  if (!exe) {
    console.error('BLOCKED: Playwright Chromium not found.');
    process.exit(2);
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bb-410-cache-test-'));
  const certDir = path.join(tmpDir, 'tls');
  const profileDir = path.join(tmpDir, 'profile');
  fs.mkdirSync(certDir, { recursive: true });
  fs.mkdirSync(profileDir, { recursive: true });

  const { key, cert, spkiHash } = generateSelfSignedCert(certDir);

  // Per-URL behavior table and request log
  const routeBehaviors = new Map();
  const serverHits = [];

  const server = https.createServer({ key, cert }, (req, res) => {
    const urlPath = req.url || '/';
    const behavior = routeBehaviors.get(urlPath);
    const hitIndex = serverHits.filter((h) => h.url === urlPath).length + 1;
    let status = 200;
    let body = buildNormalThreadHtml(urlPath);

    if (typeof behavior === 'function') {
      const out = behavior({ req, hitIndex });
      status = out.status;
      body = out.body ?? (status === 410 ? BAHA_410_HTML : buildNormalThreadHtml(urlPath));
    } else if (behavior === '410') {
      status = 410;
      body = BAHA_410_HTML;
    }

    serverHits.push({
      ts: Date.now(),
      url: urlPath,
      hitIndex,
      status,
      cacheControl: req.headers['cache-control'] || '',
      pragma: req.headers['pragma'] || '',
      secFetchDest: req.headers['sec-fetch-dest'] || '',
      secFetchMode: req.headers['sec-fetch-mode'] || ''
    });

    if (status === 410) {
      // Exact Bahamut 410 Gone headers: 2023 Last-Modified + ETag + Vary, NO Cache-Control/Expires
      res.writeHead(410, 'Gone', {
        'Content-Type': 'text/html',
        'Last-Modified': 'Wed, 08 Nov 2023 04:14:26 GMT',
        'ETag': 'W/"1048-6099c52ac6474-gzip"',
        'Vary': 'Accept-Encoding',
        'CF-Cache-Status': 'DYNAMIC'
      });
      res.end(body);
    } else {
      // Exact Bahamut 200 OK headers (DYNAMIC, no Cache-Control, no Last-Modified)
      res.writeHead(200, 'OK', {
        'Content-Type': 'text/html; charset=UTF-8',
        'Vary': 'Accept-Encoding',
        'CF-Cache-Status': 'DYNAMIC'
      });
      res.end(body);
    }
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const httpsPort = server.address().port;
  const cdpPort = await getFreePort();

  const launchArgs = [
    `--user-data-dir=${profileDir}`,
    `--remote-debugging-port=${cdpPort}`,
    `--load-extension=${ROOT}`,
    `--disable-extensions-except=${ROOT}`,
    `--host-resolver-rules=MAP forum.gamer.com.tw 127.0.0.1`,
    `--ignore-certificate-errors-spki-list=${spkiHash}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--window-size=1440,900',
    '--headless=new',
    'about:blank'
  ];

  const proc = spawn(exe, launchArgs, { stdio: 'ignore' });
  let cdp = null;

  try {
    let targets = [];
    let extId = null;
    for (let i = 0; i < 40; i++) {
      await sleep(250);
      try {
        const res = await fetch(`http://127.0.0.1:${cdpPort}/json/list`);
        targets = await res.json();
        const sw = targets.find(
          (t) =>
            t.type === 'service_worker' &&
            t.url?.startsWith('chrome-extension://') &&
            t.url.endsWith('/src/background.js')
        );
        if (sw) {
          extId = new URL(sw.url).hostname;
          break;
        }
      } catch {}
    }
    assert.ok(extId, 'Unpacked extension service worker failed to boot');

    // Allow background.js onInstalled/registerContentScripts to complete
    await sleep(800);

    const pageTarget = targets.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
    assert.ok(pageTarget, 'No CDP page target');

    cdp = new CDPClient(pageTarget.webSocketDebuggerUrl);
    await cdp.ready;
    await cdp.send('Page.enable');
    await cdp.send('Network.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1440,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false
    });

    const extErrors = [];
    const networkEvents = [];
    let loadCount = 0;

    cdp.on('Page.loadEventFired', () => {
      loadCount++;
    });

    cdp.on('Network.responseReceived', (params) => {
      const r = params.response || {};
      networkEvents.push({
        ts: Date.now(),
        type: params.type,
        url: r.url,
        status: r.status,
        fromDiskCache: Boolean(r.fromDiskCache),
        fromPrefetchCache: Boolean(r.fromPrefetchCache)
      });
    });

    cdp.on('Runtime.exceptionThrown', (params) => {
      const det = params.exceptionDetails || {};
      const url = det.url || '';
      const msg = det.exception?.description || det.text || 'Uncaught exception';
      if (url.includes(extId) || url.startsWith('chrome-extension://')) {
        extErrors.push({ url, msg });
      }
    });

    cdp.on('Runtime.consoleAPICalled', (params) => {
      if (params.type === 'error') {
        const topUrl = params.stackTrace?.callFrames?.[0]?.url || '';
        const msg = (params.args || []).map((a) => a.value ?? a.description ?? '').join(' ');
        if (topUrl.includes(extId) || topUrl.startsWith('chrome-extension://')) {
          extErrors.push({ url: topUrl, msg });
        }
      }
    });

    const evalJs = async (expression) => {
      const res = await cdp.send('Runtime.evaluate', {
        expression: `(() => (${expression}))()`,
        returnByValue: true
      });
      if (res.exceptionDetails) {
        throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text);
      }
      return res.result?.value;
    };

    const navigateAndWaitLoad = async (url) => {
      const beforeLoads = loadCount;
      const nav = await cdp.send('Page.navigate', { url });
      if (nav.errorText) throw new Error(`Navigation failed (${url}): ${nav.errorText}`);
      await waitFor(() => loadCount > beforeLoads, { timeoutMs: 10000, label: `load ${url}` });
    };

    const saveScreenshot = async (relPath) => {
      const outPath = path.resolve(ROOT, relPath);
      fs.mkdirSync(path.dirname(outPath), { recursive: true });
      const shot = await cdp.send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(outPath, Buffer.from(shot.data, 'base64'));
      return outPath;
    };

    console.log(`=== Real Chromium Disk Cache E2E Tests (extId=${extId}, port=${httpsPort}) ===`);

    // -----------------------------------------------------------------------
    // Scenario 1: Poisoned 410 Disk Cache -> Server Recovers 200 -> Revisit Auto-Recovers
    // -----------------------------------------------------------------------
    const s1Path = '/C.php?bsn=60076&snA=5170434&tnum=481171&last=1';
    const s1Url = `https://forum.gamer.com.tw:${httpsPort}${s1Path}#down`;
    routeBehaviors.set(s1Path, '410');

    // Step 1a: First visit hits real 410 -> enters Chromium Disk Cache
    await navigateAndWaitLoad(s1Url);
    await waitFor(
      async () => (await evalJs(`document.documentElement.dataset.bb410Recovery`)) === 'confirmed-410',
      { label: 'Scenario 1 initial confirmed-410' }
    );
    const s1HitsAfterPoison = serverHits.filter((h) => h.url === s1Path).length;
    assert.equal(s1HitsAfterPoison, 2, `Expected 2 hits during initial 410 visit (nav + reload probe), got ${s1HitsAfterPoison}`);

    // Step 1b: Server recovers to 200; leave page and revisit the exact same URL
    routeBehaviors.set(s1Path, '200');
    await navigateAndWaitLoad('about:blank');

    const netStartS1 = networkEvents.length;
    const hitsBeforeRevisit = serverHits.filter((h) => h.url === s1Path).length;
    await cdp.send('Page.navigate', { url: s1Url });

    // Wait until page finishes automatic recovery into the 200 normal thread page
    await waitFor(
      async () => await evalJs(`Boolean(document.querySelector('section.c-section#post_100001'))`),
      { timeoutMs: 10000, label: 'Scenario 1 auto-recovery to 200 thread' }
    );

    const s1RevisitNet = networkEvents.slice(netStartS1).filter((e) => e.url.includes('snA=5170434'));
    const cached410Doc = s1RevisitNet.find((e) => e.type === 'Document' && e.status === 410 && e.fromDiskCache === true);
    const reloadFetch200 = s1RevisitNet.find((e) => e.type === 'Fetch' && e.status === 200 && e.fromDiskCache === false);
    const reloadedDoc200 = s1RevisitNet.find((e) => e.type === 'Document' && e.status === 200);
    const s1FinalHash = await evalJs(`location.hash`);

    assert.ok(
      cached410Doc,
      `Expected revisit to hit REAL Chromium Disk Cache (410 fromDiskCache=true), events=${JSON.stringify(s1RevisitNet)}`
    );
    assert.ok(
      reloadFetch200,
      `Expected extension background fetch(cache:'reload') to get 200 from origin, events=${JSON.stringify(s1RevisitNet)}`
    );
    assert.ok(
      reloadedDoc200,
      `Expected window.location.reload() to load 200 document, events=${JSON.stringify(s1RevisitNet)}`
    );
    assert.equal(s1FinalHash, '#down', 'Expected #down hash to be preserved after reload');
    assert.ok(
      serverHits.filter((h) => h.url === s1Path).length >= hitsBeforeRevisit + 1,
      'Expected cache: reload fetch to reach origin server'
    );
    console.log('  PASS [1/5]: Poisoned 410 Disk Cache (fromDiskCache=true) auto-recovered to 200 with #down preserved');

    // -----------------------------------------------------------------------
    // Scenario 2: Disk Cache Permanently Cleaned (Leave & Revisit -> Direct 200, Never Old 410)
    // -----------------------------------------------------------------------
    await navigateAndWaitLoad('about:blank');
    const netStartS2 = networkEvents.length;
    const loadsBeforeS2 = loadCount;
    await navigateAndWaitLoad(s1Url);
    await sleep(500);

    const s2Net = networkEvents.slice(netStartS2).filter((e) => e.url.includes('snA=5170434'));
    const s2Has410 = s2Net.some((e) => e.status === 410);
    const s2Has200Doc = s2Net.some((e) => e.type === 'Document' && e.status === 200);
    const s2HasPost = await evalJs(`Boolean(document.querySelector('section.c-section#post_100001'))`);

    assert.equal(s2Has410, false, `Expected ZERO 410 responses after cache wash, got ${JSON.stringify(s2Net)}`);
    assert.equal(s2Has200Doc, true, `Expected direct 200 Document load, got ${JSON.stringify(s2Net)}`);
    assert.equal(s2HasPost, true, 'Expected normal thread post rendered directly');
    assert.equal(loadCount - loadsBeforeS2, 1, 'Expected exactly 1 page load (no extra reload)');
    console.log('  PASS [2/5]: Disk Cache verified clean on subsequent revisit (direct 200, zero stale 410)');

    // -----------------------------------------------------------------------
    // Scenario 3: Genuinely Deleted Thread (Persistent 410) -> No Reload, Dialog Intact
    // -----------------------------------------------------------------------
    const s3Path = '/C.php?bsn=60076&snA=999999999&last=1';
    const s3Url = `https://forum.gamer.com.tw:${httpsPort}${s3Path}`;
    routeBehaviors.set(s3Path, '410');

    await navigateAndWaitLoad('about:blank');
    const loadsBeforeS3 = loadCount;
    await navigateAndWaitLoad(s3Url);

    await waitFor(
      async () => (await evalJs(`document.documentElement.dataset.bb410Recovery`)) === 'confirmed-410',
      { label: 'Scenario 3 confirmed-410' }
    );
    await sleep(1200);

    const s3Loads = loadCount - loadsBeforeS3;
    const s3Hits = serverHits.filter((h) => h.url === s3Path);
    const s3Ui = await evalJs(`(() => {
      const frame = document.querySelector('.frame');
      const btn = document.getElementById('btn');
      const fr = frame ? frame.getBoundingClientRect() : null;
      const br = btn ? btn.getBoundingClientRect() : null;
      return {
        hasFrame: Boolean(frame),
        text: frame ? frame.textContent.trim() : '',
        btnText: btn ? btn.textContent.trim() : '',
        btnVisible: Boolean(br && br.width > 50 && br.height > 20),
        frameVisible: Boolean(fr && fr.width >= 300 && fr.height >= 150),
        state: document.documentElement.dataset.bb410Recovery
      };
    })()`);

    assert.equal(s3Loads, 1, `Expected 0 reloads on genuine 410, got ${s3Loads} total loads`);
    assert.equal(s3Hits.length, 2, `Expected exactly 2 server hits (initial 410 + 1 background probe), got ${s3Hits.length}`);
    assert.equal(s3Ui.hasFrame, true);
    assert.ok(s3Ui.text.includes('此文章/討論串不存在或已被刪除'));
    assert.equal(s3Ui.btnText, '確定');
    assert.equal(s3Ui.btnVisible, true);
    assert.equal(s3Ui.frameVisible, true);
    const s3Shot = await saveScreenshot('harness/.artifacts/verify-410-deleted.png');
    console.log(`  PASS [3/5]: Genuine 410 stays without reload; original .frame & button intact (${s3Shot})`);

    // -----------------------------------------------------------------------
    // Scenario 4: Anti-Loop Cooldown on Flapping Origin (410 -> 200 on fetch -> 410 on reload)
    // -----------------------------------------------------------------------
    const s4Path = '/C.php?bsn=60076&snA=7777777&last=1';
    const s4Url = `https://forum.gamer.com.tw:${httpsPort}${s4Path}`;
    routeBehaviors.set(s4Path, ({ hitIndex }) => {
      // Hit 1: initial nav -> 410
      // Hit 2: extension fetch(cache:'reload') -> 200 (triggers reload)
      // Hit 3+: reload and anything after -> 410 (simulates flapping server!)
      if (hitIndex === 2) return { status: 200 };
      return { status: 410 };
    });

    await navigateAndWaitLoad('about:blank');
    const loadsBeforeS4 = loadCount;
    await cdp.send('Page.navigate', { url: s4Url });

    await waitFor(
      async () => (await evalJs(`document.documentElement.dataset.bb410Recovery`)) === 'cooldown',
      { timeoutMs: 10000, label: 'Scenario 4 cooldown state after 1 reload' }
    );
    // Wait extra 1500ms to prove no further reloads or fetches fire
    await sleep(1500);

    const s4Loads = loadCount - loadsBeforeS4;
    const s4Hits = serverHits.filter((h) => h.url === s4Path);
    const s4StorageVal = await evalJs(`sessionStorage.getItem('bb_410_recover_ts:' + ${JSON.stringify(s4Url)})`);
    assert.equal(s4Loads, 2, `Expected exactly 2 loads (initial 410 + 1 auto-reload -> cooldown), got ${s4Loads}`);
    assert.equal(s4Hits.length, 3, `Expected exactly 3 server hits (410 nav, 200 fetch, 410 reload), got ${s4Hits.length}`);
    assert.ok(Number(s4StorageVal) > 0, `Expected valid cooldown timestamp in sessionStorage, got ${s4StorageVal}`);
    console.log('  PASS [4/5]: Anti-loop cooldown stopped flapping origin after 1 reload (zero infinite loop)');

    // -----------------------------------------------------------------------
    // Scenario 5: Co.php Single-Floor Poisoned 410 Disk Cache Auto-Recovery
    // -----------------------------------------------------------------------
    const s5Path = '/Co.php?bsn=60076&sn=44556677';
    const s5Url = `https://forum.gamer.com.tw:${httpsPort}${s5Path}`;
    routeBehaviors.set(s5Path, '410');

    await navigateAndWaitLoad(s5Url);
    await waitFor(
      async () => (await evalJs(`document.documentElement.dataset.bb410Recovery`)) === 'confirmed-410',
      { label: 'Scenario 5 Co.php initial confirmed-410' }
    );

    routeBehaviors.set(s5Path, '200');
    await navigateAndWaitLoad('about:blank');

    const netStartS5 = networkEvents.length;
    await cdp.send('Page.navigate', { url: s5Url });
    await waitFor(
      async () => await evalJs(`Boolean(document.querySelector('section.c-section#post_100001'))`),
      { timeoutMs: 10000, label: 'Scenario 5 Co.php auto-recovery to 200' }
    );
    const s5Net = networkEvents.slice(netStartS5).filter((e) => e.url.includes('sn=44556677'));
    assert.ok(
      s5Net.some((e) => e.type === 'Document' && e.status === 410 && e.fromDiskCache === true),
      `Expected Co.php revisit to hit real 410 Disk Cache, events=${JSON.stringify(s5Net)}`
    );
    assert.ok(
      s5Net.some((e) => e.type === 'Document' && e.status === 200),
      `Expected Co.php to recover to 200, events=${JSON.stringify(s5Net)}`
    );
    console.log('  PASS [5/5]: Co.php poisoned 410 Disk Cache auto-recovered to 200');

    assert.equal(extErrors.length, 0, `Extension raised runtime errors: ${JSON.stringify(extErrors)}`);
    console.log('\nALL 5 REAL CHROMIUM DISK CACHE SCENARIOS PASSED (0 extension runtime errors)');
  } finally {
    if (cdp) cdp.close();
    try { proc.kill(); } catch {}
    server.close();
    await sleep(400);
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
  }
}

main().catch((err) => {
  console.error('\nCHROMIUM DISK CACHE E2E FAILED:', err);
  process.exit(1);
});
