import { assertPublic, scope } from './policy.mjs';

export const modes = ['quick', 'code', 'source', 'compare', 'latest', 'discover', 'deep'];

function intent(q) {
  if (/源码|源代码|调用链|怎么实现|实现原理|\b(?:source code|implementation|call graph)\b/i.test(q)) return 'source';
  if (/对比|比较|选型|怎么选|优缺点|\b(?:vs\.?|versus|compare|tradeoffs?)\b/i.test(q)) return 'compare';
  if (/报错|排错|调试|异常|错误码|如何修复|\b(?:api|ERR_\w+|[a-z]*Error|stacktrace|exception)\b/i.test(q) ||
      /\bE[A-Z]{4,}\b/.test(q)) return 'code';
  if (/推荐|值得试|哪些|寻找|发现|\b(?:alternatives|discover|recommendations)\b/i.test(q)) return 'discover';
  if (/最新|最近|今天|近几天|刚刚|刚发布|\b(?:latest|recent|today|news)\b/i.test(q)) return 'latest';
  if (/深入|深度|全面研究|调研|争议|\b(?:research|in-depth|investigate)\b/i.test(q)) return 'deep';
  return 'quick';
}

const docs = [
  [/\bnode(?:\.js|js)?\b|\bERR_PACKAGE_/i, 'nodejs.org'],
  [/\bpython|asyncio\b/i, 'docs.python.org'],
  [/\bgit\s/i, 'git-scm.com'],
  [/\belectron\b/i, 'electronjs.org'],
  [/\breact\b/i, 'react.dev'],
  [/\brust\b/i, 'rust-lang.org'],
  [/\btypescript\b/i, 'typescriptlang.org'],
  [/\bvue(?:\.js)?\b/i, 'vuejs.org'],
  [/\btauri\b/i, 'tauri.app'],
  [/\b(?:JavaScript|DOM|CSS|WebGL)\b/i, 'developer.mozilla.org'],
];

// Extract literal identifiers. Never translate, stem or lowercase code tokens.
export function literals(q) {
  const parts = q.match(/"[^"]+"|--[A-Za-z][\w-]*|@?[\w][\w+.#/:@-]*/g) || [];
  return [...new Set(parts.filter(p => !/^(?:the|a|an|vs|or|and|how|why|what|is|do|are|to|my|in|does|with|for)$/i.test(p)))];
}

function variants(mode, q, focused, locked, doc) {
  const base = focused || q;
  const official = doc && !locked ? ' site:' + doc : '';
  const repository = locked ? '' : ' site:github.com';
  switch (mode) {
    case 'code': return [base + (official || ' documentation troubleshooting')];
    case 'source': return [base + ' implementation' + repository];
    case 'compare': return [base + ' benchmark limitations', base + ' migration issues'];
    case 'latest': return [base + ' release announcement' + official];
    case 'discover': {
      if (/开源|开发|工具|software|open source|developer|github/i.test(q)) return [q + ' open source' + repository];
      return [q + ' alternatives'];
    }
    case 'deep': return [base + ' evidence', base + ' limitations counterexamples'];
    default: return [];
  }
}

export function plan(query, options = {}) {
  if (typeof query !== 'string' || !query.trim()) throw new Error('请提供查询词。');
  const original = query.trim();
  assertPublic(original);
  const mode = !options.mode || options.mode === 'auto' ? intent(original) : options.mode;
  if (!modes.includes(mode)) throw new Error('未知模式，可选 auto 或 ' + modes.join(', '));
  const filters = scope(options, original);
  const additional = options.queries ?? [];
  if (!Array.isArray(additional) || additional.length > 3 || additional.some(q => typeof q !== 'string' || !q.trim())) {
    throw new Error('queries 应为最多三个非空的补充查询。');
  }
  const directives = [...original.matchAll(/(?:^|[\s(])(-?site:[^\s)"']+)/gi)].map(match => match[1]);
  const clean = original.replace(/(?:^|[\s(])-?site:[^\s)"']+/gi, ' ').replace(/\(\s*\)/g, ' ').trim();
  const names = literals(clean);
  const doc = docs.find(([re]) => re.test(clean))?.[1];
  // Avoid losing a Chinese subject when the only Latin token is "AI".
  const focused = names.some(p => p.length > 2) ? names.join(' ') : '';
  const generated = options.expand === false || additional.length || !clean ? [] :
    variants(mode, clean, focused, filters.explicit, doc);
  if (!filters.explicit && options.expand !== false && !additional.length && clean) {
    // Only open a specialist community route when the question calls for it.
    if (/哔哩哔哩|b\s*站|bilibili|视频(?:教程|讲解|演示)/i.test(clean)) generated.push(clean + ' site:bilibili.com');
    if (/掘金|中文(?:实战|排错|踩坑|实践)/.test(clean)) generated.push(clean + ' site:juejin.cn');
  }
  const scoped = text => [text, ...directives].join(' ');
  const queries = [...new Set([original, ...additional.map(q => q.trim()), ...generated.map(scoped)])].slice(0, 4);
  const targets = queries.map(text => {
    assertPublic(text);
    const rule = scope(options, text);
    return { text, rule };
  });
  let fallback = focused && focused !== clean ? focused : clean.replace(/[，。！？；?,]+/g, ' ').trim();
  if (fallback) fallback = scoped(fallback);
  if (queries.includes(fallback) || additional.length) fallback = '';
  return { mode, filters, targets, fallback, names, doc };
}

export function rank(hits, plan, limit) {
  const { mode, names, doc } = plan;
  const id = names.filter(n => /^--|_|\.|^[vV]?\d/.test(n));
  const score = h => {
    const url = new URL(h.url);
    const text = (h.title + ' ' + h.snippet + ' ' + h.url).toLowerCase();
    const covers = words => words.every(n => text.includes(n.toLowerCase().replace(/^"|"$/g, '')));
    const preferredDoc = doc && (url.hostname === doc || url.hostname.endsWith('.' + doc));
    const direct = (mode === 'source' && url.hostname === 'github.com' && /\/(?:blob|tree)\//.test(url.pathname)) ||
      (mode === 'latest' && /\/(?:releases|changelog|news|blog|announcements)\b/i.test(url.pathname));
    const site = mode === 'source' ? url.hostname === 'github.com' : preferredDoc || /^docs\./i.test(url.hostname);
    const recency = mode === 'latest' && !h.dateConflict ? Date.parse(h.publishedAt || '') : NaN;
    return [
      Number(covers(id)),
      Number(covers(names)),
      Number(Boolean(direct || site)),
      Number.isFinite(recency) && recency <= Date.now() ? recency : 0,
      -h.bestRank,
      h.sources.length,
    ];
  };
  const sorted = hits.map(hit => ({ hit, order: score(hit) })).sort((a, b) => {
    for (let i = 0; i < a.order.length; i++) {
      if (a.order[i] !== b.order[i]) return b.order[i] - a.order[i];
    }
    return 0;
  }).map(item => item.hit);

  // Keep the strongest candidate, then reserve a slot per otherwise unseen query.
  const selected = new Set(sorted.slice(0, 1));
  for (const { text } of plan.targets) {
    if ([...selected].some(hit => hit.queries.includes(text))) continue;
    const first = sorted.find(hit => hit.queries.includes(text));
    if (first) selected.add(first);
  }
  return [...new Set([...selected, ...sorted])].slice(0, limit);
}
