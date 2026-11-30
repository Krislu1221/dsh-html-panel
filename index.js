/**
 * dsh-html-panel — host half.
 *
 * Serves the current session's latest ```html fence to the Client half, which
 * renders it in the right sidebar's tab body.
 *
 * Why a route instead of a session projection: the projection contract needs a
 * `wire.view` shape this build could not be inspected for (the Cordis inspect
 * `input` argument is rejected by this Harness version). A local HTTP route is
 * the same mechanism `dsh-doc-editor` already ships and is proven here.
 *
 * The response carries model-authored HTML verbatim. It is never trusted by the
 * Host or by the page: the Client renders it in an opaque-origin iframe with a
 * `connect-src 'none'` CSP, so nothing in it can reach the page or the network.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/** The one data route this bundle owns. */
const HTML_PATH = '/dsh-html-panel/html';

// ── 文件源 ───────────────────────────────────────────────────────────────────
// 面板内容优先从文件读：这样助手回复正文里不必出现 ```html 代码块
// （老板明确说代码块堆在聊天区没有意义）。
// 布局：~/.dsh/html-panel/<sessionId>/<0001-时间戳>.html，按文件名排序即时间顺序。
const HTML_ROOT = path.join(os.homedir(), '.dsh', 'html-panel');

/** 该会话已写出的 html 文件，按时间顺序。 */
function htmlFilesFor(sessionId) {
  if (!sessionId) return [];
  try {
    return fs
      .readdirSync(path.join(HTML_ROOT, sessionId))
      .filter((name) => name.endsWith('.html'))
      .sort();
  } catch {
    /* 目录还不存在就是还没有文件 */
    return [];
  }
}

/** 读一个 html 文件；读不到返回 null。 */
function readHtmlFile(sessionId, fileName) {
  try {
    return fs.readFileSync(path.join(HTML_ROOT, sessionId, fileName), 'utf8');
  } catch {
    return null;
  }
}

/**
 * Services this plugin reads through `ctx.<name>` directly. Everything else
 * (`sessionQuery`, `sessionController`) is resolved lazily with `ctx.get()` so a
 * profile without them degrades to an empty panel instead of refusing to boot.
 */
export const inject = ['webServer'];

/** A shape probe, so an operator can see the real snapshot without guessing. */
const DEBUG_PATH = '/dsh-html-panel/debug';

/** The write-back route fed by `DSH.toAssistant` inside the sandbox. */
const ASK_PATH = '/dsh-html-panel/ask';
/** 客户端自检回报：DSH Web GUI 需认证、无头浏览器进不去时，这是唯一能看到 Client 半真实状态的通道。 */
const REPORT_PATH = '/dsh-html-panel/client-report';
let clientReport = null;
/** /html 请求日志（最近 30 条，只记元数据）：诊断「面板到底在请求哪个会话」用。 */
const requestLog = [];

/** Fence extraction, identical in behaviour to the standalone OpenUI panel. */
export function extractHtml(text) {
  if (typeof text !== 'string' || text.length === 0) return null;
  const fence = /```(?:html|htm)\s*\n([\s\S]*?)```/i.exec(text);
  return fence ? fence[1].trim() : null;
}

/**
 * 页面声明的页型：`<html … data-page-type="narrative|data|status">`。
 *
 * 只认这三个值，只读头部一小段 —— 壳用它显示「叙述页 / 数据页」标签。
 * 宿主**不会**因为页型改任何渲染：骨架与皮肤都是页面自带的。
 *
 * @param html - 页面源码，或 null。
 * @returns 页型，或 null（未声明 / 不认的值）。
 */
export function pageTypeOf(html) {
  if (typeof html !== 'string' || html.length === 0) return null;
  const head = html.slice(0, 4096);
  const match = /<html\b[^>]*\bdata-page-type\s*=\s*["'](narrative|data|status)["']/i.exec(head);
  return match ? match[1].toLowerCase() : null;
}

/** Join the text parts of one message payload's content array. */
export function messageText(payload) {
  const content = payload && payload.content;
  if (!Array.isArray(content)) return '';
  return content
    .filter((part) => part && part.type === 'text' && typeof part.text === 'string')
    .map((part) => part.text)
    .join('\n');
}

/**
 * Walk the log backwards for the most recent assistant message carrying an
 * ```html fence. Newest wins, so an older report never shadows a fresh one.
 *
 * @param events - stored session events in append order.
 * @returns the fence body and its sequence number, or null.
 */
export function latestHtml(events) {
  if (!Array.isArray(events)) return null;
  let lastAssistantSeq = null;
  for (let i = events.length - 1; i >= 0; i -= 1) {
    const event = events[i];
    if (!event || event.type !== 'assistant/message') continue;
    const seq = typeof event.seq === 'number' ? event.seq : null;
    // 第一次命中的就是最新的助手回复。
    if (lastAssistantSeq === null) lastAssistantSeq = seq;
    const html = extractHtml(messageText(event.data && event.data.message));
    if (html) {
      // seq 落后于最后一条助手回复 → 更新的回复里没有 html 块，面板内容「旧了」。
      return { html, seq, lastAssistantSeq, stale: seq !== lastAssistantSeq };
    }
  }
  return null;
}

/**
 * 会话里**所有**带 html 块的助手回复，按时间顺序（旧 → 新）。翻页用。
 *
 * @param events - stored session events in append order.
 * @returns `{ items, lastAssistantSeq }`；items 每项 `{ html, seq }`。
 */
export function allHtml(events) {
  if (!Array.isArray(events)) return { items: [], lastAssistantSeq: null };
  const items = [];
  let lastAssistantSeq = null;
  // 倒序扫：第一层循环顺手拿到「最新一条助手回复」的 seq，用来判断是否落后。
  for (let i = events.length - 1; i >= 0; i -= 1) {
    const event = events[i];
    if (!event || event.type !== 'assistant/message') continue;
    if (lastAssistantSeq === null && typeof event.seq === 'number') lastAssistantSeq = event.seq;
    const html = extractHtml(messageText(event.data && event.data.message));
    if (html) items.push({ html, seq: typeof event.seq === 'number' ? event.seq : null });
  }
  items.reverse(); // 翻回时间顺序，面板从最早翻到最新
  return { items, lastAssistantSeq };
}

/**
 * Pull the event array out of whatever a snapshot implementation returns, so a
 * field rename degrades to an empty panel instead of throwing.
 */
export function snapshotEvents(snapshot) {
  if (!snapshot) return [];
  if (Array.isArray(snapshot)) return snapshot;
  for (const key of ['events', 'log', 'records', 'entries']) {
    if (Array.isArray(snapshot[key])) return snapshot[key];
  }
  return [];
}

/** Best-effort recency ranking for a session record. */
function recordTime(record) {
  if (!record || typeof record !== 'object') return 0;
  for (const key of ['mtime', 'updatedAt', 'lastActivityAt', 'modifiedAt', 'createdAt', 'time']) {
    const value = record[key];
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (typeof value === 'string') {
      const parsed = Date.parse(value);
      if (Number.isFinite(parsed)) return parsed;
    }
  }
  return 0;
}

/** Whether a Host header names the loopback interface. */
function isLoopbackHostname(hostname) {
  if (hostname === 'localhost' || hostname === '::1' || hostname === '[::1]') return true;
  const parts = hostname.split('.');
  if (parts.length !== 4 || parts[0] !== '127') return false;
  return parts.every((part) => /^\d{1,3}$/.test(part) && Number(part) <= 255);
}

/** Loopback Host, same-origin, and not a cross-site subresource request. */
function isTrusted(req) {
  const host = req.headers.host;
  if (!host) return false;
  const hostname = host.split(':')[0];
  if (!isLoopbackHostname(hostname)) return false;
  if (req.headers['sec-fetch-site'] === 'cross-site') return false;
  const origin = req.headers.origin;
  if (origin === undefined) return true;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

/** Answer one JSON response. */
function writeJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(body),
  });
  res.end(body);
}

/** Read a request body as UTF-8 text under a byte cap. */
function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let settled = false;
    req.on('data', (chunk) => {
      if (settled) return;
      size += chunk.length;
      if (size > limit) {
        settled = true;
        reject(new Error('body exceeds ' + limit + ' bytes'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (settled) return;
      settled = true;
      resolve(Buffer.concat(chunks).toString('utf8'));
    });
    req.on('error', (error) => {
      if (settled) return;
      settled = true;
      reject(error);
    });
  });
}

/** Resolve a Host service without hard-failing when the profile lacks it. */
function service(ctx, name) {
  return typeof ctx.get === 'function' ? ctx.get(name) : undefined;
}

/** Callable member names, walking the prototype chain (services are instances). */
function methodNames(target) {
  if (!target || typeof target !== 'object') return null;
  const names = new Set();
  let proto = target;
  let depth = 0;
  while (proto && depth < 4) {
    for (const key of Object.getOwnPropertyNames(proto)) {
      if (key === 'constructor') continue;
      try {
        if (typeof target[key] === 'function') names.add(key);
      } catch {
        /* a throwing getter is not a usable member */
      }
    }
    proto = Object.getPrototypeOf(proto);
    depth += 1;
  }
  return [...names].slice(0, 40);
}

/** Read one session's events through the query service. */
async function eventsFor(ctx, sessionId) {
  const query = service(ctx, 'sessionQuery');
  if (!query || typeof query.readSession !== 'function') {
    throw Object.assign(new Error('sessionQuery unavailable'), { code: 'session-query-unavailable' });
  }
  if (typeof sessionId !== 'string' || sessionId.length === 0) {
    throw Object.assign(new Error('sessionId required'), { code: 'bad-request' });
  }
  const snapshot = await query.readSession(sessionId);
  return snapshotEvents(snapshot);
}

/**
 * The session to read when the request does not name one.
 *
 * Live in-memory sessions are tried first: the session on screen is always
 * live, while a persisted listing may be unavailable or empty in some profiles.
 *
 * @returns `{ id, via }` for the freshest candidate, or `{ error }`, or null.
 */
/** 会话标题缓存：2.5s 轮询不必每次都读一遍标题。 */
const titleCache = new Map();

/**
 * 读一个会话的标题，用于面板上「正在跟随：<标题>」。读不到就返回 null，不影响渲染。
 *
 * @param ctx - Host context。
 * @param sessionId - 目标会话。
 * @returns 标题，或 null。
 */
async function titleFor(ctx, sessionId) {
  if (!sessionId) return null;
  if (titleCache.has(sessionId)) return titleCache.get(sessionId);
  const query = service(ctx, 'sessionQuery');
  let title = null;
  if (query) {
    for (const method of ['readTitle', 'readTitleSnapshot']) {
      if (typeof query[method] !== 'function') continue;
      try {
        const value = await query[method](sessionId);
        if (typeof value === 'string' && value) { title = value; break; }
        if (value && typeof value === 'object' && typeof value.title === 'string' && value.title) {
          title = value.title;
          break;
        }
      } catch {
        /* 换下一个读法 */
      }
    }
  }
  titleCache.set(sessionId, title);
  return title;
}

/** 某会话面板页的最新写入时间（没有文件返回 0）。 */
function pageRecencyFor(sessionId) {
  try {
    const dir = path.join(HTML_ROOT, sessionId);
    let newest = 0;
    for (const name of fs.readdirSync(dir)) {
      if (!name.endsWith('.html')) continue;
      const m = fs.statSync(path.join(dir, name)).mtimeMs;
      if (m > newest) newest = m;
    }
    return newest;
  } catch {
    return 0;
  }
}

/**
 * 请求没带 sessionId 时才走这里 —— 这是一次**猜测**，必须猜得诚实：
 * 排序首选「最近真的有人写页」的会话（屏幕上正看着的那个几乎总是它），
 * 「事件最多」只作平级时的次序。曾经只按 lastSeq 挑，结果面板跟着后台
 * 最活跃的会话跑 —— 这就是串台（2026-12-01 修）。
 */
async function latestSessionId(ctx) {
  const store = service(ctx, 'sessions');
  if (store && typeof store.list === 'function') {
    try {
      const live = store.list();
      if (Array.isArray(live)) {
        const ranked = live
          .filter((session) => session && typeof session.id === 'string' && session.id.length > 0)
          // A top-level session id carries the `session-` prefix; subagent
          // sessions are bare uuids and must not win the auto-pick.
          .map((session) => ({
            id: session.id,
            preferred: /^session-/i.test(session.id) ? 1 : 0,
            recency: pageRecencyFor(session.id),
            rank: Number(session.lastSeq || session.seq || 0),
          }))
          .sort((a, b) => b.preferred - a.preferred || b.recency - a.recency || b.rank - a.rank);
        if (ranked.length > 0) return { id: ranked[0].id, via: 'auto-pick' };
      }
    } catch (error) {
      /* fall through to the persisted query */
    }
  }

  const query = service(ctx, 'sessionQuery');
  if (query && typeof query.listSessions === 'function') {
    try {
      const records = await query.listSessions();
      if (Array.isArray(records) && records.length > 0) {
        const ranked = records
          .filter((record) => record && typeof record === 'object')
          .sort((a, b) => recordTime(b) - recordTime(a));
        for (const record of ranked) {
          for (const key of ['id', 'sessionId']) {
            if (typeof record[key] === 'string' && record[key].length > 0) {
              return { id: record[key], via: 'sessionQuery.listSessions' };
            }
          }
        }
      }
      return { error: 'listSessions returned no usable record', via: 'sessionQuery.listSessions' };
    } catch (error) {
      return { error: String((error && error.message) || error), via: 'sessionQuery.listSessions' };
    }
  }
  return { error: 'no session service available', via: null };
}

/**
 * Host entry point: register the two routes for the lifetime of the plugin row.
 *
 * @param ctx - owning Host context carrying `webServer` and service lookup.
 */
export function apply(ctx) {
  ctx.effect(
    () =>
      ctx.webServer.register({
        kind: 'exact',
        path: HTML_PATH,
        handler: async (req, res) => {
          if (!isTrusted(req)) {
            writeJson(res, 403, { ok: false, code: 'forbidden' });
            return;
          }
          let sessionId = null;
          let wantedIndex = null;
          if (req.method === 'POST') {
            let body;
            try {
              body = JSON.parse((await readBody(req, 64 * 1024)) || '{}');
            } catch (error) {
              writeJson(res, 400, { ok: false, code: 'bad-body', message: String(error && error.message) });
              return;
            }
            sessionId = body && typeof body.sessionId === 'string' ? body.sessionId : null;
          } else if (req.method === 'GET') {
            try {
              const url = new URL(req.url, 'http://localhost');
              sessionId = url.searchParams.get('sessionId');
              const raw = url.searchParams.get('index');
              if (raw !== null && /^\d+$/.test(raw)) wantedIndex = Number(raw);
            } catch {
              sessionId = null;
            }
          } else {
            writeJson(res, 405, { ok: false, code: 'method-not-allowed' });
            return;
          }
          requestLog.push({
            at: new Date().toISOString(),
            hasSessionId: Boolean(sessionId),
            sessionId: sessionId ? sessionId.slice(0, 13) : null,
            index: wantedIndex,
          });
          if (requestLog.length > 30) requestLog.shift();
          try {
            // 请求是否带了 sessionId：没带就是自动猜的，响应里如实标注，
            // 壳会在顶栏写明「未绑定会话」，串台不再是隐形的。
            const autoPicked = !sessionId;
            let resolved = sessionId;
            let via = sessionId ? 'request' : null;
            if (!resolved) {
              const picked = await latestSessionId(ctx);
              if (!picked || !picked.id) {
                writeJson(res, 200, {
                  ok: true,
                  found: false,
                  reason: 'no-session',
                  detail: picked,
                  html: null,
                  sessionId: null,
                });
                return;
              }
              resolved = picked.id;
              via = picked.via;
            }

            // 历史 = 旧的事件内 ```html 围栏（较早） + 文件源（较新）。
            // 合并是为了切换机制时旧记录不丢；文件名递增保证新的一定排在后面。
            const events = await eventsFor(ctx, resolved);
            const { items: eventItems, lastAssistantSeq } = allHtml(events);
            const files = htmlFilesFor(resolved);
            const combined = [
              ...eventItems.map((item) => ({ html: item.html, seq: item.seq })),
              ...files.map((name) => ({ file: name })),
            ];
            const total = combined.length;
            // 默认给最新一页；翻页时按 index 取，越界就夹紧。
            const index =
              total === 0
                ? -1
                : wantedIndex === null
                  ? total - 1
                  : Math.max(0, Math.min(total - 1, wantedIndex));
            const entry = index >= 0 ? combined[index] : null;
            const html = entry
              ? entry.file
                ? readHtmlFile(resolved, entry.file)
                : entry.html
              : null;
            writeJson(res, 200, {
              ok: true,
              found: Boolean(html),
              sessionId: resolved,
              title: await titleFor(ctx, resolved),
              autoPicked,
              // 文件源没有「最新助手回复」的概念，所以只有在事件源那几页才判断 stale。
              via: files.length > 0 && entry && entry.file ? 'files' : via,
              total,
              index,
              seq: entry && typeof entry.seq === 'number' ? entry.seq : index,
              lastSeq: lastAssistantSeq,
              stale:
                Boolean(entry) &&
                !entry.file &&
                lastAssistantSeq !== null &&
                entry.seq !== lastAssistantSeq,
              events: events.length,
              // 壳上的页型标签：页面自己声明，宿主只读不改渲染。
              pageType: pageTypeOf(html),
              html,
            });
          } catch (error) {
            writeJson(res, 200, {
              ok: false,
              code: error && error.code ? String(error.code) : 'read-failed',
              message: String(error && error.message ? error.message : error),
              html: null,
            });
          }
        },
      }),
    'dsh-html-panel: html route',
  );

  ctx.effect(
    () =>
      ctx.webServer.register({
        kind: 'exact',
        path: DEBUG_PATH,
        handler: async (req, res) => {
          if (!isTrusted(req)) {
            writeJson(res, 403, { ok: false, code: 'forbidden' });
            return;
          }
          const out = { ok: true, services: {}, counts: {}, recentHtmlRequests: requestLog };
          for (const name of ['sessionQuery', 'sessions', 'sessionController']) {
            const found = service(ctx, name);
            out.services[name] = found ? { present: true, methods: methodNames(found) } : null;
          }
          try {
            const store = service(ctx, 'sessions');
            if (store && typeof store.list === 'function') {
              const live = store.list();
              out.counts.liveSessions = Array.isArray(live) ? live.length : 'not-array';
              out.liveIds = Array.isArray(live)
                ? live.slice(0, 5).map((session) => (session ? session.id : null))
                : null;
            }
          } catch (error) {
            out.liveError = String((error && error.message) || error);
          }
          try {
            const query = service(ctx, 'sessionQuery');
            if (query && typeof query.listSessions === 'function') {
              const records = await query.listSessions();
              out.counts.persistedSessions = Array.isArray(records) ? records.length : 'not-array';
              out.recordKeys =
                Array.isArray(records) && records[0] && typeof records[0] === 'object'
                  ? Object.keys(records[0]).slice(0, 20)
                  : null;
            }
          } catch (error) {
            out.persistedError = String((error && error.message) || error);
          }
          try {
            const webApp = service(ctx, 'webApp');
            out.advertisedUrl =
              webApp && typeof webApp.getAdvertisedUrl === 'function' ? webApp.getAdvertisedUrl() : null;
          } catch (error) {
            out.webAppError = String((error && error.message) || error);
          }
          try {
            const modules = service(ctx, 'clientModules');
            if (modules && typeof modules.graph === 'function') {
              const graph = modules.graph();
              const entries = graph && Array.isArray(graph.entries) ? graph.entries : [];
              out.clientRowCount = entries.length;
              out.clientHasHtmlPanel = entries.some(
                (entry) => entry && typeof entry.id === 'string' && entry.id.includes('html-panel'),
              );
              out.clientPath =
                typeof modules.clientPath === 'function' ? modules.clientPath('dsh-html-panel') : null;
              out.clientIds = entries
                .map((entry) => (entry ? entry.id : null))
                .filter((id) => typeof id === 'string')
                .slice(0, 200);
            }
          } catch (error) {
            out.clientError = String((error && error.message) || error);
          }
          try {
            const picked = await latestSessionId(ctx);
            out.picked = picked;
            if (picked && picked.id) {
              const query = service(ctx, 'sessionQuery');
              const snapshot = await query.readSession(picked.id);
              out.snapshotKeys = snapshot && typeof snapshot === 'object' ? Object.keys(snapshot) : null;
              const events = snapshotEvents(snapshot);
              out.eventCount = events.length;
              out.eventTypes = {};
              for (const event of events) {
                const type = event && typeof event.type === 'string' ? event.type : '(none)';
                out.eventTypes[type] = (out.eventTypes[type] || 0) + 1;
              }
              const lastAssistant = [...events].reverse().find((e) => e && e.type === 'assistant/message');
              out.lastAssistantDataKeys =
                lastAssistant && lastAssistant.data ? Object.keys(lastAssistant.data) : null;
              out.lastAssistantMessageKeys =
                lastAssistant && lastAssistant.data && lastAssistant.data.message
                  ? Object.keys(lastAssistant.data.message)
                  : null;
              out.hasHtml = Boolean(latestHtml(events));
            }
          } catch (error) {
            out.snapshotError = String((error && error.message) || error);
          }
          writeJson(res, 200, out);
        },
      }),
    'dsh-html-panel: debug route',
  );

  ctx.effect(
    () =>
      ctx.webServer.register({
        kind: 'exact',
        path: ASK_PATH,
        handler: async (req, res) => {
          if (req.method !== 'POST') {
            writeJson(res, 405, { ok: false, code: 'method-not-allowed' });
            return;
          }
          if (!isTrusted(req)) {
            writeJson(res, 403, { ok: false, code: 'forbidden' });
            return;
          }
          let body;
          try {
            body = JSON.parse((await readBody(req, 256 * 1024)) || '{}');
          } catch (error) {
            writeJson(res, 400, { ok: false, code: 'bad-body', message: String(error && error.message) });
            return;
          }
          const text = body && typeof body.text === 'string' ? body.text.trim() : '';
          let sessionId = body && typeof body.sessionId === 'string' ? body.sessionId : null;
          if (!text) {
            writeJson(res, 400, { ok: false, code: 'bad-request', message: 'expected { text }' });
            return;
          }
          try {
            if (!sessionId) {
              const picked = await latestSessionId(ctx);
              sessionId = picked && picked.id ? picked.id : null;
            }
            const controller = service(ctx, 'sessionController');
            if (!controller || typeof controller.prompt !== 'function') {
              writeJson(res, 503, { ok: false, code: 'session-controller-unavailable' });
              return;
            }
            // The controller checks the signal before admitting, so a live one travels along.
            await controller.prompt(
              {
                requestId: 'dhp-' + Date.now() + '-' + Math.floor(Math.random() * 1e6).toString(36),
                sessionId,
                content: [{ type: 'text', text }],
              },
              new AbortController().signal,
            );
            writeJson(res, 200, { ok: true, sessionId });
          } catch (error) {
            writeJson(res, 502, {
              ok: false,
              code: error && error.code ? String(error.code) : 'prompt-failed',
              message: String(error && error.message ? error.message : error),
            });
          }
        },
      }),
    'dsh-html-panel: ask route',
  );

  // 客户端自检回报：Client 半在 apply() 末尾 POST 一次，GET 读回。
  // 只存一小段诊断 JSON（不含内容本体）；服务本就只绑 loopback。
  ctx.effect(
    () =>
      ctx.webServer.register({
        kind: 'exact',
        path: REPORT_PATH,
        handler: async (req, res) => {
          if (req.method === 'POST') {
            try {
              const body = JSON.parse((await readBody(req, 32 * 1024)) || '{}');
              clientReport = { ...body, at: new Date().toISOString() };
            } catch (error) {
              writeJson(res, 400, { ok: false, message: String(error && error.message) });
              return;
            }
            writeJson(res, 200, { ok: true });
            return;
          }
          writeJson(res, 200, { ok: true, report: clientReport });
        },
      }),
    'dsh-html-panel: client report route',
  );
}
