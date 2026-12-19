import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { isAllowedUrl, fetchPage, search, canonicalUrl } from '../skills/core/better-search/scripts/search.mjs';
import { timestamp } from '../skills/core/better-search/scripts/policy.mjs';

const cli = fileURLToPath(new URL('../skills/core/better-search/scripts/search.mjs', import.meta.url));
const row = (path, fields = {}) => ({
  url: 'https://example.org/' + path, title: 'Same heading for each version', snippet: 'sample', ...fields,
});
const stub = fn => ({ search: async (query, opts) => ({ hits: await fn(query, opts), providers: ['mock'], errors: [] }) });

test('CLI help and module import are offline and independent of cwd and OMS', () => {
  const opts = { cwd: process.env.TEMP || '/', encoding: 'utf8', env: { ...process.env, OMS_ROOT: '/missing' } };
  assert.match(execFileSync(process.execPath, [cli, '--help'], opts), /--since/);
  const moduleUrl = new URL('../skills/core/better-search/scripts/search.mjs', import.meta.url).href;
  assert.equal(execFileSync(process.execPath, ['--input-type=module', '-e', 'await import(' + JSON.stringify(moduleUrl) + ')'], opts), '');
  const result = spawnSync(process.execPath, [cli, 'search', 'keyword', '--json'], opts);
  assert.equal(result.status, 1);
  assert.match(JSON.parse(result.stdout).error, /OMS_ROOT/);
});

test('seven intent routes preserve literals and use bounded, purpose-specific queries', async () => {
  for (const [query, mode] of [
    ['git restore --staged', 'quick'], ['Node.js 报错 ERR_PACKAGE_PATH_NOT_EXPORTED', 'code'],
    ['React 源码', 'source'], ['Electron 和 Tauri 怎么选', 'compare'],
    ['OpenAI 最新公告', 'latest'], ['值得试的开源工具', 'discover'], ['深入研究 LLM', 'deep'],
  ]) {
    const result = await search(query, { core: stub(() => [row('one')]) });
    assert.equal(result.mode, mode);
    assert.equal(result.runs[0].query, query);
    assert.ok(result.runs.length <= 3);
    assert.equal(result.hits.length, 1);
    if (mode === 'quick') assert.equal(result.runs.length, 1);
    if (mode === 'code') assert.match(result.runs[1].query, /ERR_PACKAGE_PATH_NOT_EXPORTED site:nodejs\.org/);
    if (mode === 'compare') assert.ok(result.runs.some(r => /limitations/.test(r.query)));
  }
});

test('explicit variants reserve coverage and merge evidence by URL, without collapsing namesake articles', async () => {
  const core = stub(q => q === 'other'
    ? [row('b'), row('a', { sources: ['bar'], snippet: 'longer snippet' })]
    : [row('c'), row('a?utm_medium=tracking', { sources: ['foo'] }), row('d')]);
  const result = await search('x', { core, queries: ['other'], limit: 3 });
  assert.equal(result.hits.length, 3);
  const same = result.hits.find(h => h.url.includes('/a'));
  assert.deepEqual(same.queries, ['x', 'other']);
  assert.deepEqual(same.sources, ['foo', 'bar']);
  assert.equal(same.snippet, 'longer snippet');
  assert.equal(canonicalUrl('https://github.com/foo/bar/blob/sha/js?v=1&utm_source=x#L1-L4'),
    'https://github.com/foo/bar/blob/sha/js?v=1#L1-L4');
  assert.notEqual(canonicalUrl('https://example.org/?v=1'), canonicalUrl('https://example.org/?v=2'));
});

test('strict [since,until) uses publication instants only, rejecting stale, future and ambiguous dates', async () => {
  const since = '2026-12-18T08:00:00+08:00', until = '2026-12-19T08:00:00+08:00';
  const core = stub(q => q === 'other' ? [row('conflict', { publishedAt: '2026-12-17T00:00:00Z' })] : [
    row('onlyUpdated', { updatedAt: since }), row('old', { publishedAt: '2026-12-17T23:59:59Z' }),
    row('day', { publishedAt: '2026-12-18' }), row('from', { publishedAt: '2026-12-18T00:00:00Z' }),
    row('local', { publishedAt: '2026-12-18T00:00:00' }), row('to', { publishedAt: until }),
    row('conflict', { publishedAt: since }), row('future', { publishedAt: '2027-01-01T12:00:00Z' }),
  ]);
  const result = await search('x', { core, since, until, queries: ['other'] });
  assert.deepEqual(result.hits.map(h => h.url), ['https://example.org/from']);
  assert.equal(result.outside, 3);
  assert.equal(result.undated.length, 4);
  assert.equal(result.undated.find(h => h.url.endsWith('/conflict')).dateConflict, true);
  assert.ok(Number.isNaN(timestamp('2026-02-30T00:00:00Z')));
  await assert.rejects(search('q', { core, since: until, until: since }), /时间窗/);
  await assert.rejects(search('q', { core, since: '2026-12-18' }), /时间窗/);
});

test('blocked communities, publishers and attributed reposts are absent from every route', async () => {
  const links = ['v2ex.com', 'm.qbitai.com', '36kr.com', 'zhihu.com', 'linux.do', 'jiqizhixin.com',
    'juejin.cn', 'www.bilibili.com', 'docs.example.cn'];
  const core = stub(() => [
    ...links.map(h => row('a', { url: 'https://' + h + '/article' })),
    row('mirror', { url: 'https://juejin.cn/post/1', snippet: '转载自：机器之心' }),
    row('other', { title: '量子位 QbitAI' }),
  ]);
  const result = await search('AI 代码', { core, queries: ['技术实践'] });
  assert.deepEqual(result.hits.map(h => new URL(h.url).hostname).sort(), links.slice(-3).sort());
  assert.equal(result.filtered, 16);
  let calls = 0;
  await search('site:v2ex.com x', { core: stub(() => { calls++; return []; }) });
  assert.equal(calls, 0);
});

test('hard domain and path filters apply to variants, retries, redirects and fetched bodies', async () => {
  const core = stub(q => q.includes('报错') ? [] : [
    row('api/ok'), row('api/testing'), row('api2/no'), row('api/no', { url: 'https://example.org.attacker.invalid/api/no' }),
  ]);
  const result = await search('Node.js 报错 site:example.org/api -site:example.org/api/testing', { core });
  assert.deepEqual(result.hits.map(h => h.url), ['https://example.org/api/ok']);
  for (const run of result.runs) assert.match(run.query, /site:example.org\/api -site:example.org\/api\/testing/);
  const options = { domains: ['example.org/api'], excludeDomains: ['example.org/api/private'] };
  assert.equal(isAllowedUrl('https://docs.example.org/api/v1', options), true);
  assert.equal(isAllowedUrl('https://docs.example.org/api/private/x', options), false);
  assert.equal(isAllowedUrl('https://example.org/api/%2e%2e/private', options), false);
  for (const finalUrl of ['https://qbitai.com/article', 'https://example.org/api/private/x', 'https://elsewhere.org/']) {
    await assert.rejects(fetchPage('https://example.org/api', { ...options, core: { fetchPage: async () => ({ finalUrl }) } }), /来源限制/);
  }
  await assert.rejects(fetchPage('https://juejin.cn/post/100', { core: {
    fetchPage: async finalUrl => ({ finalUrl, content: '来源：量子位' }),
  } }), /来源限制/);
});

test('Chinese practice and video searches add their requested specialist route only', async () => {
  const core = stub(() => [row('sample')]);
  const j = await search('Electron 中文实战', { core });
  assert.ok(j.runs.some(r => r.query.includes('site:juejin.cn')));
  const b = await search('React 源码视频讲解', { core });
  assert.ok(b.runs.some(r => r.query.includes('site:bilibili.com')));
  const restricted = await search('React 源码视频讲解', { core, domains: ['example.org'] });
  assert.ok(!restricted.runs.some(r => r.query.includes('site:bilibili.com')));
});

test('credential and local path detection run before first call, including variants', async () => {
  let calls = 0;
  const core = stub(() => { calls++; return []; });
  for (const unsafe of ['Authorization: Bearer abcd1234567890', 'C:\\Users\\alice\\private.log', 'API_KEY=12345678']) {
    await assert.rejects(search('Public', { core, queries: [unsafe] }), /脱敏/);
  }
  assert.equal(calls, 0);
  for (const unsafe of ['file:///etc', 'http://127.0.0.1/', 'http://localhost/', 'https://foo:pwd@host.com/',
    'https://private.internal/', 'https://host.org/?token=12345678', 'http://[::1]/']) assert.equal(isAllowedUrl(unsafe), false);
});

test('partial errors retain valid hits, caller abort propagates, no-expand avoids extra requests', async () => {
  const core = stub(q => {
    if (q === 'q') throw Error('upstream API_KEY=secret123');
    return [row('ok')];
  });
  const res = await search('q', { core, queries: ['survivor'] });
  assert.equal(res.hits.length, 1);
  assert.equal(res.errors.length, 1);
  assert.doesNotMatch(JSON.stringify(res), /secret123/);
  await assert.rejects(search('q', { core, signal: AbortSignal.abort() }), { name: 'AbortError' });
  const one = await search('Node.js 报错', { core: stub(() => []), expand: false });
  assert.equal(one.runs.length, 1);
});

test('objective failure retries with the alternate language, never silently combines offset and objective', async () => {
  const terms = [];
  const core = { fetchPage: async (url, opts) => {
    terms.push(opts.objective);
    assert.deepEqual(opts.config.keys, {});
    return { finalUrl: url, objectiveApplied: opts.objective === 'TaskGroup', content: 'evidence', hasMore: false };
  } };
  const opts = { core, objective: '任务组', fallbackObjective: 'TaskGroup' };
  const page = await fetchPage('https://docs.python.org/', opts);
  assert.deepEqual(terms, ['任务组', 'TaskGroup']);
  assert.ok(page.objectiveApplied);
  assert.equal(page.originalObjective, opts.objective);
  await assert.rejects(fetchPage('https://docs.python.org/', { ...opts, offset: 123 }), /同时/);
});

test('ordinary objectives and offsets share the local reader, GitHub continues through the structured route', async () => {
  const providers = [];
  const core = { fetchPage: async (finalUrl, o) => {
    providers.push(o.provider);
    return { finalUrl, content: '原文', extraction: o.objective ? 'excerpt' : 'full', objectiveSource: 'local-bm25' };
  } };
  const url = 'https://docs.python.org/3/library/asyncio-task.html';
  const excerpt = await fetchPage(url, { core, objective: 'TaskGroup' });
  assert.equal(excerpt.evidenceWarning, undefined);
  await fetchPage(url, { core, offset: 2000 });
  await fetchPage('https://github.com/org/repo/blob/v1.0/example.js#L10-L14', { core });
  assert.deepEqual(providers, ['local', 'local', 'auto']);
});

test('differentiates quantum physics from attributed publisher, warns about remote excerpts', async () => {
  const core = stub(() => [
    row('physics', { title: '研究组实现多量子位纠错，展示量子位操控' }),
    row('news', { title: '快讯 | 量子位' }),
    row('mirror', { snippet: '本文转载自：量子位' }),
  ]);
  const result = await search('多量子位', { core });
  assert.deepEqual(result.hits.map(h => h.url), ['https://example.org/physics']);
  core.fetchPage = async (finalUrl, options) => {
    if (options.provider === 'local') throw new Error('JS-gated');
    return { finalUrl, content: 'remote', extraction: 'excerpt', objectiveSource: 'parallel' };
  };
  const page = await fetchPage('https://example.org/physics', { core, objective: 'qubit' });
  assert.match(page.evidenceWarning, /仅供定位/);
  assert.deepEqual(page.fallbacks, ['local: JS-gated']);
});
