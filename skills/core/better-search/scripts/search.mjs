import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { plan, rank } from './plan.mjs';
import {
  assertPublic, blockedOrigin, canonicalUrl, isAllowedUrl, safeError, scope, timestamp, windowFor,
} from './policy.mjs';

export { canonicalUrl, isAllowedUrl };

// Import lazily so help, local filtering and offline tests never need an installed provider.
async function loadCore() {
  const entry = process.env.OMS_ROOT
    ? pathToFileURL(resolve(process.env.OMS_ROOT, 'packages/core/src/index.mjs'))
    : new URL('../vendor/oh-my-search/core/src/index.mjs', import.meta.url);
  try {
    const core = await import(entry.href);
    if (typeof core.search === 'function' && typeof core.fetchPage === 'function') return core;
  } catch (error) {
    if (error?.code !== 'ERR_MODULE_NOT_FOUND') throw error;
  }
  throw new Error('未找到兼容的 oh-my-search，请将 OMS_ROOT 指向其根目录。');
}

// An explicit anonymous profile avoids ambient GitHub credentials or metered providers.
function publicConfig() {
  return { keys: {}, github: { useGhCli: false }, deepseek: {}, searxng: {}, clientName: 'oh-my-search' };
}

function integer(raw, fallback, min, max, label) {
  const value = raw == null ? fallback : Number(raw);
  if (!Number.isInteger(value) || value < min || value > max) throw new Error(label + ' 需为 ' + min + '–' + max + ' 的整数。');
  return value;
}

function deadline(options) {
  options.signal?.throwIfAborted();
  const timeout = AbortSignal.timeout(integer(options.timeoutMs, 25000, 1, 300000, 'timeoutMs'));
  return options.signal ? AbortSignal.any([options.signal, timeout]) : timeout;
}

function collect(map, h, query, providers, position) {
  // Keep version paths and original anchors. Never merge different URLs by title alone.
  const key = canonicalUrl(h.url).replace(/^https?:\/\/(?:www\.)?/, '');
  const item = map.get(key) ?? {
    title: String(h.title || h.url), url: h.url, snippet: '', sources: [], queries: [],
    bestRank: position, publicationCandidates: [],
  };
  item.bestRank = Math.min(position, item.bestRank);
  if (h.url.startsWith('https:') && !item.url.startsWith('https:')) item.url = h.url;
  if ((h.snippet || '').length > item.snippet.length) item.snippet = String(h.snippet).slice(0, 600);
  const sources = h.sources?.length ? h.sources : providers.length === 1 ? providers : [];
  item.sources = [...new Set([...item.sources, ...sources])];
  if (!item.queries.includes(query)) item.queries.push(query);
  if (h.updatedAt && !item.updatedAt) item.updatedAt = h.updatedAt;
  if (h.publishedAt && !item.publicationCandidates.includes(h.publishedAt)) item.publicationCandidates.push(h.publishedAt);
  map.set(key, item);
}

function publication(hit) {
  const candidates = hit.publicationCandidates;
  const withTime = candidates.filter(t => Number.isFinite(timestamp(t)));
  const first = withTime[0] || candidates[0];
  if (first) hit.publishedAt = first;
  if (candidates.length < 2) delete hit.publicationCandidates;
  else hit.dateConflict = candidates.some(t => {
    const value = timestamp(t);
    if (Number.isFinite(value)) return value !== timestamp(first);
    return String(t).slice(0, 10) !== String(first).slice(0, 10);
  });
  return hit.dateConflict ? NaN : timestamp(first);
}

export async function search(query, options = {}) {
  const strategy = plan(query, options);
  const { mode, filters, targets } = strategy;
  const limit = integer(options.limit, 8, 1, 20, 'limit');
  const retries = integer(options.retries, 1, 0, 1, 'retries');
  const window = windowFor(options);
  const recency = options.recency ?? (mode === 'latest' && !window.strict ? 'week' : undefined);
  if (recency && !['day', 'week', 'month', 'year'].includes(recency)) throw new Error('recency 应为 day、week、month 或 year。');
  const signal = deadline(options);
  const core = options.core ?? await loadCore();
  const candidates = new Map();
  const errors = [];
  const runs = [];
  let filtered = 0;

  async function run({ text, rule }) {
    if (rule.forbidden || filters.forbidden) return { hits: [], providers: [], errors: ['查询指定了已排除的来源。'] };
    const domains = filters.domains.length ? filters.domains : undefined;
    const excludeDomains = [...new Set([...rule.excludeDomains, ...filters.excludeDomains])];
    try {
      signal.throwIfAborted();
      return await core.search(text, {
        config: publicConfig(), provider: 'free', signal, num: Math.min(20, limit + 4),
        domains, excludeDomains: excludeDomains.length ? excludeDomains : undefined, recency,
      });
    } catch (err) {
      options.signal?.throwIfAborted();
      return { hits: [], providers: [], errors: [signal.aborted ? '搜索超时' : safeError(err)] };
    }
  }

  function combine(target, result) {
    const issues = (result.errors || []).map(safeError);
    const providers = result.providers || [];
    const run = { query: target.text, providers, errors: issues, returned: result.hits.length, accepted: 0 };
    runs.push(run);
    errors.push(...issues);
    for (const [index, hit] of result.hits.entries()) {
      if (!filters.accepts(hit.url) || !target.rule.accepts(hit.url) || blockedOrigin(hit.title, hit.snippet)) {
        filtered++;
        continue;
      }
      collect(candidates, hit, target.text, providers, index + 1);
      run.accepted++;
    }
  }

  // Consume in plan order, independent of response timing.
  const responses = await Promise.all(targets.map(run));
  responses.forEach((result, i) => combine(targets[i], result));
  if (!candidates.size && retries && !signal.aborted && !filters.forbidden && strategy.fallback && options.expand !== false) {
    const fallback = { text: strategy.fallback, rule: filters };
    targets.push(fallback);
    combine(fallback, await run(fallback));
  }
  options.signal?.throwIfAborted();
  const hits = [];
  const undated = [];
  let outside = 0;
  for (const hit of candidates.values()) {
    const published = publication(hit);
    if (window.strict && !Number.isFinite(published)) undated.push(hit);
    else if (window.strict && (published < window.start || published >= window.end)) outside++;
    else hits.push(hit);
  }
  return {
    query, mode, recency, strictWindow: window.strict, since: options.since, until: options.until,
    hits: rank(hits, strategy, limit), undated: rank(undated, strategy, limit), errors: [...new Set(errors)],
    filtered, outside, runs, providers: [...new Set(runs.flatMap(run => run.providers))],
    checkedAt: new Date().toISOString(),
  };
}

export async function fetchPage(url, options = {}) {
  const rule = scope(options);
  if (!rule.accepts(url)) throw new Error('地址不符合公开网址或来源限制。');
  const maxChars = integer(options.maxChars, 5000, 500, 40000, 'maxChars');
  const offset = integer(options.offset, 0, 0, Number.MAX_SAFE_INTEGER, 'offset');
  const objective = String(options.objective || '').trim();
  if (objective) assertPublic(objective);
  if (objective && offset) throw new Error('定位片段和从偏移处续读不能同时使用。');
  if (options.fallbackObjective) assertPublic(options.fallbackObjective);
  const signal = deadline(options);
  const core = options.core ?? await loadCore();
  // The OMS cache key includes the provider. Keep it stable across objective
  // lookup and offset reads. Structured GitHub/X URLs have dedicated readers.
  const dedicated = /(^|\.)(?:github\.com|x\.com|twitter\.com)$/i.test(new URL(url).hostname);
  let provider = dedicated && !options.raw ? 'auto' : 'local';
  const fallbacks = [];
  async function read(goal) {
    signal.throwIfAborted();
    let page;
    try {
      page = await core.fetchPage(url, { config: publicConfig(), provider, objective: goal || undefined,
        noCache: options.noCache === true && goal === objective, offset, maxChars, signal, raw: options.raw === true });
    } catch (error) {
      signal.throwIfAborted();
      if (provider === 'local' && !options.raw) {
        fallbacks.push('local: ' + safeError(error));
        provider = 'auto';
        return read(goal);
      }
      throw new Error(safeError(error));
    }
    signal.throwIfAborted();
    if (!rule.accepts(page.finalUrl) || page.private || blockedOrigin(page.title, page.content)) {
      throw new Error('网页最终地址、内容出处或可见性不符合来源限制。');
    }
    const result = {
      ...page, fallbacks: [...fallbacks, ...(page.fallbacks || []).map(safeError)],
      checkedAt: new Date().toISOString(),
    };
    if (page.extraction === 'excerpt' && page.objectiveSource !== 'local-bm25') {
      result.evidenceWarning = '远程摘录可能改写原文，仅供定位。引用前请移除 objective 回读原文。';
    }
    return result;
  }

  const first = await read(objective);
  // A failed objective in the original reader returns the start of the document.
  // Retry only when the caller supplied another language or exact API terms.
  if (objective && first.objectiveApplied === false && options.fallbackObjective && options.fallbackObjective !== objective) {
    const second = await read(options.fallbackObjective);
    return { ...second, originalObjective: objective, retryReason: first.objectiveNote };
  }
  return first;
}

if (import.meta.main ?? (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href)) {
  const { main } = await import('./cli.mjs');
  await main(process.argv.slice(2), { search, fetchPage });
}
