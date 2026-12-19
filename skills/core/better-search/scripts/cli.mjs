import { safeError } from './policy.mjs';

const usage = [
  'better-search  ·  Node.js 20.3+  ·  内含 oh-my-search Core 0.4.2，无需 API Key',
  '',
  'node search.mjs search "问题" [选项]',
  '  --mode auto|quick|code|source|compare|latest|discover|deep',
  '  --query "补充查询"        最多再给三条，指定时替代自动变体',
  '  --limit 8                1–20 条结果',
  '  --recency day|week|month|year  仅提示搜索引擎优先返回新内容',
  '  --since ISO --until ISO  带时区的发布时间窗口，含开始不含结束',
  '                           只有日期、时间不明或冲突的条目单列 undated',
  '  --no-expand              仅执行输入的查询，不自动改写',
  '  --retries 0|1            无命中时允许再尝试一次改写',
  '',
  'node search.mjs fetch "https://..." [选项]',
  '  --objective "原文术语"    定位相关片段',
  '  --fallback-objective "..."  定位失败时以备选术语重试',
  '  --offset 0               按字符偏移续读，不能与 --objective 同用',
  '  --max-chars 5000         每次读取 500–40000 字符',
  '  --no-cache               跳过本地缓存读取',
  '',
  '共用  --domain host[,host/path]  --exclude-domain host  --json  --timeout-ms 25000',
  'OMS_ROOT 可指向 oh-my-search 根目录。结果仍须核查原文与适用版本。',
].join('\n');

function parse([action, subject, ...args]) {
  if (!action || ['-h', '--help', 'help'].includes(action) || ['-h', '--help'].includes(subject)) return null;
  if (!['search', 'fetch'].includes(action) || !subject) throw new Error('命令无效，使用 --help 查看用法。');
  const options = { domains: [], excludeDomains: [], queries: [] };
  const flags = action === 'search'
    ? { '--mode': 'mode', '--limit': 'limit', '--recency': 'recency', '--query': 'queries',
        '--since': 'since', '--until': 'until', '--retries': 'retries' }
    : { '--max-chars': 'maxChars', '--offset': 'offset', '--objective': 'objective', '--fallback-objective': 'fallbackObjective' };
  Object.assign(flags, { '--domain': 'domains', '--exclude-domain': 'excludeDomains', '--timeout-ms': 'timeoutMs' });
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--json') options.json = true;
    else if (arg === '--no-expand' && action === 'search') options.expand = false;
    else if (arg === '--no-cache' && action === 'fetch') options.noCache = true;
    else {
      if (!Object.hasOwn(flags, arg)) throw new Error('未知参数，请给完整搜索词加引号或使用 --help 查看选项。');
      const key = flags[arg], value = args[++i];
      if (value === undefined || !value.trim() || value === '--json' || Object.hasOwn(flags, value)) throw new Error(arg + ' 缺少参数。');
      if (Array.isArray(options[key])) options[key].push(value);
      else options[key] = value;
    }
  }
  return { action, subject, options };
}

function render(result) {
  if (result.content !== undefined) {
    const parts = [result.title, result.finalUrl, result.content, '读取渠道 ' + result.source];
    if (result.objectiveNote) parts.push(result.objectiveNote);
    if (result.evidenceWarning) parts.push(result.evidenceWarning);
    if (result.hasMore) parts.push('继续阅读 --offset ' + result.nextOffset);
    if (result.upstreamTruncated) parts.push('上游正文不完整。');
    return parts.join('\n\n');
  }
  const lines = ['策略 ' + result.mode + ' · ' + result.providers.join(', ')];
  if (result.errors.length) lines.push(...result.errors.map(e => '检索提示 ' + e));
  const show = (h, i) => [
    '', (i + 1) + '. ' + h.title, h.url,
    [h.dateConflict ? '发布时间冲突' : h.publishedAt, h.sources.join(', ')].filter(Boolean).join(' · '),
    h.snippet,
  ].join('\n');
  if (!result.hits.length) lines.push('未找到符合条件的结果。');
  lines.push(...result.hits.map(show));
  if (result.undated.length) lines.push('\n待核实时间，未计入窗口', ...result.undated.map(show));
  return lines.join('\n');
}

export async function main(args, api) {
  try {
    const command = parse(args);
    if (!command) return console.log(usage);
    const { action, subject, options } = command;
    const result = await api[action === 'search' ? 'search' : 'fetchPage'](subject, options);
    console.log(options.json ? JSON.stringify(result, null, 2) : render(result));
    if (action === 'search' && !result.providers.length && result.errors.length) process.exitCode = 1;
  } catch (err) {
    const message = safeError(err);
    if (args.includes('--json')) console.log(JSON.stringify({ error: message, errors: [message] }));
    else console.error(message);
    process.exitCode = 1;
  }
}
