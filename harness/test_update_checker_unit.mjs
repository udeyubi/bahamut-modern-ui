#!/usr/bin/env node
/**
 * Unit tests for Better Baha Latest Release Version Tracker (src/update-checker.js).
 * Runs cleanly in Node.js with zero external dependencies.
 */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const upd = require('../src/update-checker.js');

let passed = 0;
async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`  PASS: ${name}`);
  } catch (err) {
    console.error(`  FAIL: ${name}`);
    console.error(err);
    process.exitCode = 1;
  }
}

function makeMockResponse(status, body, headersObj = {}) {
  const map = new Map(Object.entries(headersObj).map(([k, v]) => [k.toLowerCase(), String(v)]));
  return {
    status,
    headers: {
      get: (k) => map.get(String(k).toLowerCase()) ?? null
    },
    json: async () => body
  };
}

console.log('=== Update Checker Core Unit Tests ===');

await test('parseSemver parses standard, v-prefixed, 2/4-part, prerelease, and build tags', () => {
  assert.deepEqual(upd.parseSemver('v1.0.0').core, [1, 0, 0, 0]);
  assert.equal(upd.parseSemver('V1.2.3').normalized, '1.2.3');
  assert.equal(upd.parseSemver(' 1.2 ').normalized, '1.2.0');
  assert.equal(upd.parseSemver('1.0.0.2').normalized, '1.0.0.2');
  assert.equal(upd.parseSemver('v1.2.0-beta.1+build.42').normalized, '1.2.0-beta.1');
  assert.equal(upd.parseSemver('v1.2.0-beta.1').isPrerelease, true);
  assert.equal(upd.parseSemver('v1.2.0').isPrerelease, false);

  assert.equal(upd.parseSemver(''), null);
  assert.equal(upd.parseSemver('latest'), null);
  assert.equal(upd.parseSemver('v1.x.0'), null);
  assert.equal(upd.parseSemver('1.0.0-'), null);
  assert.equal(upd.parseSemver('1.0.0-a..b'), null);
  assert.equal(upd.parseSemver(null), null);
});

await test('compareSemver orders versions numerically and follows SemVer 2.0.0 prerelease rules', () => {
  assert.equal(upd.compareSemver('1.0.0', 'v1.0.0'), 0);
  assert.equal(upd.compareSemver('1.0.1', '1.0.0'), 1);
  assert.equal(upd.compareSemver('1.10.0', '1.2.0'), 1);
  assert.equal(upd.compareSemver('0.9.4', '1.0.0'), -1);
  assert.equal(upd.compareSemver('1.0.0.1', '1.0.0'), 1);
  assert.equal(upd.compareSemver('1.0.0', '1.0.0-rc.1'), 1);
  assert.equal(upd.compareSemver('1.0.0-rc.1', '1.0.0-beta.2'), 1);
  assert.equal(upd.compareSemver('1.0.0-beta.10', '1.0.0-beta.2'), 1);
  assert.equal(upd.compareSemver('1.0.0-alpha.1', '1.0.0-alpha'), 1);
  assert.equal(upd.compareSemver('1.0.0+exp.1', '1.0.0+exp.2'), 0);
  assert.equal(upd.compareSemver('invalid', '1.0.0'), null);
});

await test('isNewerVersion detects stable upgrades and ignores prereleases/equal/older', () => {
  assert.equal(upd.isNewerVersion('1.0.0', 'v1.0.1'), true);
  assert.equal(upd.isNewerVersion('1.0.0', 'v1.1.0'), true);
  assert.equal(upd.isNewerVersion('0.9.4', 'v1.0.0'), true);
  assert.equal(upd.isNewerVersion('1.0.0', 'v1.0.0'), false);
  assert.equal(upd.isNewerVersion('1.0.0', 'v0.9.4'), false);
  assert.equal(upd.isNewerVersion('1.0.0', 'v1.1.0-beta.1'), false);
  assert.equal(upd.isNewerVersion('1.0.0', 'nightly'), false);
});

await test('sanitizeReleaseUrl restricts links to the official repository', () => {
  assert.equal(
    upd.sanitizeReleaseUrl('https://github.com/udeyubi/bahamut-modern-ui/releases/tag/v1.0.0'),
    'https://github.com/udeyubi/bahamut-modern-ui/releases/tag/v1.0.0'
  );
  assert.equal(
    upd.sanitizeReleaseUrl('javascript:alert(1)'),
    upd.RELEASES_PAGE_URL
  );
  assert.equal(
    upd.sanitizeReleaseUrl('https://evil.example.com/udeyubi/bahamut-modern-ui'),
    upd.RELEASES_PAGE_URL
  );
  assert.equal(
    upd.sanitizeReleaseUrl('https://github.com/other/repo/releases'),
    upd.RELEASES_PAGE_URL
  );
});

await test('extractReleaseSummary strips markdown headings and formatting cleanly', () => {
  const md = [
    '## v1.0.0',
    '',
    '### 新增功能',
    '- **最新版本追蹤器**：自動比對 [GitHub Release](https://github.com/udeyubi/bahamut-modern-ui) 與 `manifest.json`。',
    '- 通知音效支援自訂檔案。'
  ].join('\r\n');
  const summary = upd.extractReleaseSummary(md, 90);
  assert.ok(!summary.includes('##'));
  assert.ok(!summary.includes('**'));
  assert.ok(!summary.includes(']('));
  assert.ok(summary.includes('最新版本追蹤器'));
  assert.ok(summary.length <= 90);
});

await test('extractReleaseInfo rejects drafts and prereleases, extractTagInfo picks highest stable tag', () => {
  assert.equal(upd.extractReleaseInfo({ tag_name: 'v1.1.0', draft: true }), null);
  assert.equal(upd.extractReleaseInfo({ tag_name: 'v1.1.0-rc.1', prerelease: true }), null);
  assert.equal(upd.extractReleaseInfo({ tag_name: 'v1.1.0-beta.1', prerelease: false }), null);

  const ok = upd.extractReleaseInfo({
    tag_name: 'v1.0.0',
    name: 'Release 1.0.0',
    draft: false,
    prerelease: false,
    published_at: '2026-12-23T12:00:00Z',
    html_url: 'https://github.com/udeyubi/bahamut-modern-ui/releases/tag/v1.0.0',
    body: '- 正式版釋出'
  });
  assert.equal(ok.latestVersion, '1.0.0');
  assert.equal(ok.source, 'release');

  const tagInfo = upd.extractTagInfo([
    { name: 'v0.9.3' },
    { name: 'v1.2.0-rc.1' },
    { name: 'v1.0.2' },
    { name: 'v1.0.10' },
    { name: 'not-a-tag' }
  ]);
  assert.equal(tagInfo.latestVersion, '1.0.10');
  assert.equal(tagInfo.source, 'tags');
  assert.equal(
    tagInfo.htmlUrl,
    'https://github.com/udeyubi/bahamut-modern-ui/releases/tag/v1.0.10'
  );
});

await test('cache TTL, rate-limit, and dismissal helpers enforce exact boundaries', () => {
  const now = 1_800_000_000_000;
  const fresh = upd.normalizeState({
    latestVersion: '1.1.0',
    checkedAt: now - upd.CACHE_TTL_MS + 1000
  });
  assert.equal(upd.isCacheFresh(fresh, now), true);
  assert.equal(upd.isCacheFresh({ ...fresh, checkedAt: now - upd.CACHE_TTL_MS }, now), false);
  assert.equal(upd.isCacheFresh({ ...fresh, lastError: { code: 'network', message: 'err', at: now } }, now), false);

  assert.equal(upd.isUpdateAvailable('1.0.0', fresh), true);
  assert.equal(upd.isUpdateReminderActive('1.0.0', fresh), true);

  const dismissed = upd.normalizeState({ ...fresh, dismissedVersion: 'v1.1.0' });
  assert.equal(upd.isUpdateAvailable('1.0.0', dismissed), true);
  assert.equal(upd.isUpdateReminderActive('1.0.0', dismissed), false);

  // Newer release v1.2.0 re-activates reminder even if v1.1.0 was dismissed
  const newer = upd.normalizeState({ ...dismissed, latestVersion: '1.2.0' });
  assert.equal(upd.isUpdateReminderActive('1.0.0', newer), true);

  assert.equal(upd.isRateLimited({ rateLimitedUntil: now + 60_000 }, now), true);
  assert.equal(upd.isRateLimited({ rateLimitedUntil: now - 1 }, now), false);
});

await test('fetchLatestRelease handles 200, 304, 404->tags fallback, 403/429 rate-limit, and network error', async () => {
  const now = 1_800_000_000_000;

  // 1. 200 OK with ETag
  const res200 = await upd.fetchLatestRelease({
    now,
    fetchImpl: async (url, opts) => {
      assert.equal(url, upd.API_LATEST_RELEASE_URL);
      assert.equal(opts.headers.Accept, 'application/vnd.github+json');
      return makeMockResponse(
        200,
        {
          tag_name: 'v1.1.0',
          name: 'v1.1.0',
          draft: false,
          prerelease: false,
          published_at: '2026-12-23T12:00:00Z',
          html_url: 'https://github.com/udeyubi/bahamut-modern-ui/releases/tag/v1.1.0',
          body: '### Highlights\n- New version tracker'
        },
        { etag: '"abc123"' }
      );
    }
  });
  assert.equal(res200.status, 'ok');
  assert.equal(res200.release.latestVersion, '1.1.0');
  assert.equal(res200.etag, '"abc123"');
  const stateAfter200 = upd.mergeCheckResult(null, res200, now);
  assert.equal(stateAfter200.latestVersion, '1.1.0');
  assert.equal(stateAfter200.etag, '"abc123"');

  // 2. 304 Not Modified sends If-None-Match and preserves cached release
  const t2 = now + 7 * 3600 * 1000;
  const res304 = await upd.fetchLatestRelease({
    now: t2,
    etag: stateAfter200.etag,
    fetchImpl: async (_url, opts) => {
      assert.equal(opts.headers['If-None-Match'], '"abc123"');
      return makeMockResponse(304, null);
    }
  });
  assert.equal(res304.status, 'not_modified');
  const stateAfter304 = upd.mergeCheckResult(stateAfter200, res304, t2);
  assert.equal(stateAfter304.latestVersion, '1.1.0');
  assert.equal(stateAfter304.checkedAt, t2);
  assert.equal(stateAfter304.lastError, null);

  // 3. 404 on /releases/latest falls back to /tags
  const calls = [];
  const resFallback = await upd.fetchLatestRelease({
    now,
    fetchImpl: async (url) => {
      calls.push(url);
      if (url === upd.API_LATEST_RELEASE_URL) return makeMockResponse(404, { message: 'Not Found' });
      if (url === upd.API_TAGS_URL) {
        return makeMockResponse(200, [{ name: 'v0.9.4' }, { name: 'v1.0.5' }]);
      }
      throw new Error(`Unexpected URL ${url}`);
    }
  });
  assert.deepEqual(calls, [upd.API_LATEST_RELEASE_URL, upd.API_TAGS_URL]);
  assert.equal(resFallback.status, 'ok');
  assert.equal(resFallback.release.latestVersion, '1.0.5');
  assert.equal(resFallback.release.source, 'tags');

  // 4. 404 on /releases/latest + empty /tags -> no_release
  const resNoRelease = await upd.fetchLatestRelease({
    now,
    fetchImpl: async (url) => {
      if (url === upd.API_LATEST_RELEASE_URL) return makeMockResponse(404, {});
      return makeMockResponse(200, []);
    }
  });
  assert.equal(resNoRelease.status, 'no_release');

  // 5. 403 rate limit preserves previously cached latestVersion
  const resetSec = Math.floor((now + 10 * 60 * 1000) / 1000);
  const res403 = await upd.fetchLatestRelease({
    now,
    fetchImpl: async () =>
      makeMockResponse(403, { message: 'API rate limit exceeded' }, { 'x-ratelimit-reset': resetSec })
  });
  assert.equal(res403.status, 'rate_limited');
  assert.ok(res403.rateLimitedUntil > now);
  const stateAfter403 = upd.mergeCheckResult(stateAfter200, res403, now + 5000);
  assert.equal(stateAfter403.latestVersion, '1.1.0');
  assert.equal(stateAfter403.lastError.code, 'rate_limited');
  assert.ok(stateAfter403.rateLimitedUntil > now);

  // 6. Network failure preserves cached release and records error
  const resNetErr = await upd.fetchLatestRelease({
    now,
    fetchImpl: async () => {
      throw new TypeError('Failed to fetch');
    }
  });
  assert.equal(resNetErr.status, 'error');
  assert.equal(resNetErr.code, 'network');
  const stateAfterNetErr = upd.mergeCheckResult(stateAfter200, resNetErr, now + 9000);
  assert.equal(stateAfterNetErr.latestVersion, '1.1.0');
  assert.equal(stateAfterNetErr.lastError.code, 'network');
});

if (process.exitCode) {
  console.error('\nUNIT TESTS FAILED');
  process.exit(1);
} else {
  console.log(`\nALL ${passed} UNIT TESTS PASSED`);
}
