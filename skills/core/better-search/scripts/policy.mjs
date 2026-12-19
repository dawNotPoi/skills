// Domain and publication-time checks are reapplied after every provider response.
// Search engine "site:" and recency parameters are only hints.
const excluded = new Set((
  'jiqizhixin.com qbitai.com latepost.com 36kr.com aibase.com aitopics.cn ' +
  'ifanr.com leiphone.com tmtpost.com pingwest.com huxiu.com iheima.com ' +
  'syncedreview.com xinzhiyuan.com zhidongxi.com chinaz.com ithome.com ' +
  'jiemian.com donews.com infoq.cn techweb.com.cn woshipm.com ' +
  'csdn.net v2ex.com linux.do zhihu.com segmentfault.com cnblogs.com oschina.net ' +
  '51cto.com jb51.net jianshu.com juejin.im mp.weixin.qq.com xiaohongshu.com ' +
  'weibo.com weibo.cn douyin.com toutiao.com sohu.com baijiahao.baidu.com ' +
  'tieba.baidu.com zhidao.baidu.com wenku.baidu.com tencentcloudcommunity.com ' +
  'cloud.tencent.com/developer developer.aliyun.com/article v.qq.com ' +
  'news.qq.com new.qq.com 163.com kuaishou.com hostloc.com bbs.huaweicloud.com'
).split(' '));

const blockedPublishers = /机器之心|晚点\s*LatePost|新智元|智东西|雷峰网|钛媒体|36氪|爱范儿|虎嗅|极客公园|甲子光年|AI科技评论|AI科技大本营|硅星人|AI新榜|QBitAI|JiQiZhiXin/i;
const attribution = /(?:转载自?|来源|原文|作者|出品|转自|首发于?|本文来自|\bvia\b)\s*[:：·｜|]?\s*[「“【]?([^\n]{1,32})/gi;
export function blockedOrigin(title, text = '') {
  if (blockedPublishers.test(title) || /(?:[-|｜—_·]\s*量子位\s*$|^量子位\s*[|｜：:·]|【量子位】)/.test(title)) return true;
  // 量子位 is also an ordinary physics term. Require a byline/publisher marker.
  for (const [, source] of (String(title) + '\n' + text).matchAll(attribution)) {
    if (blockedPublishers.test(source) || /^(?:量子位|晚点)(?:[\s。，“”」】｜|：:·/@（(]|$)/.test(source)) return true;
  }
  return false;
}

// Reject common pasted secrets and machine-local file names before sending anything.
const secret = /(?:-----BEGIN [\w ]*PRIVATE KEY|\b(?:sk-(?:proj-|ant-)?|gh[pousr]_|github_pat_|AKIA|xox[baprs]-)[\w-]{12,}|eyJ[\w-]{10,}\.[\w-]{10,}\.[\w-]+|\bbearer\s+[\w.-]{8,}|(?:api[_-]?key|authorization|password|passwd|secret|access[_-]?token|refresh[_-]?token|token|cookie|sessionid|signature|x-amz-signature|private[_-]?key)["']?\s*[:=]\s*["']?[^\s"']{4,}|https?:\/\/[^/\s]+:[^/\s]+@|[a-z]:[\\/]Users[\\/]|(?:^|\s)(?:~\/|\/(?:Users|home)\/|file:\/\/))/i;
function sensitive(text) {
  return secret.test(text) || /\b[a-z][a-z0-9+.-]*:\/\/[^/\s@]+@/i.test(text) ||
    /(?:^|[\s"'(\x60\[=：])(?:[A-Za-z]:[\\/]|\\\\[^\s\\]+\\|~\/|\/(?:Users|home|root)\/|file:\/\/)/i.test(text);
}
export function assertPublic(text) {
  if (sensitive(text)) {
    throw new Error('疑似含凭证或本机路径，请仅提供已脱敏的公开信息。');
  }
}

export function safeError(err) {
  const detail = String(err?.message || err);
  if (sensitive(detail)) return '上游错误详情含敏感信息，已隐藏';
  return detail.replace(/[\u0000-\u001f]+/g, ' ').replace(/https?:\/\/\S+/g, '[URL]').slice(0, 220);
}

function publicUrl(value) {
  const u = new URL(value);
  const h = u.hostname.toLowerCase().replace(/\.+$/, '');
  // This is an input guard for public web searches, not a network sandbox.
  if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password ||
      !h.includes('.') || /(?:^|\.)(?:local|localhost|internal|lan|home|localdomain)$/.test(h) ||
      /^(?:\d+\.){3}\d+$/.test(h) || secret.test(u.href)) throw new Error('仅支持不含凭据的公开 HTTP(S) 域名链接。');
  for (const [key, val] of u.searchParams) assertPublic(key + '=' + val);
  u.hostname = h;
  return u;
}

function pathOf(url) {
  const path = decodeURIComponent(url.pathname).replace(/\/+$/, '');
  if (/(?:^|\/)\.\.?(?:$|\/)|\\/.test(path)) throw new Error('链接路径无效。');
  return path;
}

function target(raw) {
  const clean = String(raw).trim().replace(/^(?:https?:\/\/)?(?:\*\.)?/i, '');
  if (!clean || /[\s@?#]/.test(clean)) throw new Error('域名参数应为公开域名或域名/路径。');
  const u = publicUrl('https://' + clean);
  return { host: u.hostname.replace(/^www\./, ''), path: pathOf(u) };
}

export function list(value) {
  if (value == null) return [];
  return (Array.isArray(value) ? value : [value]).flatMap(v => String(v).split(',')).map(v => v.trim()).filter(Boolean);
}

const matches = (host, path, item) =>
  (host === item.host || host.endsWith('.' + item.host)) &&
  (!item.path || path === item.path || path.startsWith(item.path + '/'));

const bans = [...excluded].map(target);

export function scope(options = {}, query = '') {
  const allow = list(options.domains).map(target);
  const deny = list(options.excludeDomains).map(target);
  const inline = [];
  for (const match of query.matchAll(/(?:^|[\s(])(-?)site:([^\s)"']+)/gi)) {
    (match[1] ? deny : inline).push(target(match[2]));
  }
  const excludedHosts = deny.filter(t => !t.path).map(t => t.host);
  const positive = [allow, inline].filter(v => v.length);
  function permits(host, path) {
    const test = t => matches(host, path, t);
    return !bans.some(test) && !deny.some(test) && positive.every(group => group.some(test));
  }
  function accepts(value) {
    try {
      const u = publicUrl(value);
      return permits(u.hostname, pathOf(u));
    } catch {
      return false;
    }
  }
  // Suppress disallowed vertical routes even if explicitly requested.
  const forbidden = [...allow, ...inline].some(t => bans.some(b => matches(t.host, t.path, b)));
  return { accepts, forbidden, domains: allow.map(t => t.host), excludeDomains: excludedHosts, explicit: positive.length > 0 };
}

export function isAllowedUrl(url, options) {
  return scope(options).accepts(url);
}

export function canonicalUrl(value) {
  const url = publicUrl(value);
  for (const key of [...url.searchParams.keys()]) {
    if (/^(?:utm_.+|gclid|fbclid|msclkid|spm|igshid)$/i.test(key)) url.searchParams.delete(key);
  }
  // Keep version parameters, line ranges and fragment routes that distinguish content.
  if (!/^#(?:L\d+|\/|!)/.test(url.hash)) url.hash = '';
  return url.href;
}

export function timestamp(value) {
  if (value instanceof Date) value = value.getTime();
  if (typeof value === 'number' && Number.isFinite(new Date(value).getTime())) return value;
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d+)?)?(?:Z|[+-]\d\d:\d\d)$/i.test(value)) return NaN;
  const day = new Date(value.slice(0, 10));
  if (!Number.isFinite(+day) || day.toISOString().slice(0, 10) !== value.slice(0, 10)) return NaN;
  return Date.parse(value);
}

export function windowFor(options) {
  const start = options.since == null ? -Infinity : timestamp(options.since);
  const end = options.until == null ? Infinity : timestamp(options.until);
  if (!(end > start)) throw new Error('时间窗须为带时区的 ISO 时间，且 since 早于 until。');
  const strict = Number.isFinite(start) || Number.isFinite(end);
  return { start, end, strict };
}
