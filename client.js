/**
 * dsh-html-panel — client half.
 *
 * Adds an `html` tab body to the right sidebar and renders the current
 * session's latest ```html fence inside it.
 *
 * Division of trust:
 * - The pane chrome (tab title, refresh control, empty state) is React using
 *   `--dsw-alias-*` theme tokens, so it follows the host palette and locale.
 * - The fence body is model-authored, untrusted HTML. It only ever lands in an
 *   iframe with `sandbox="allow-scripts"` and no `allow-same-origin` (opaque
 *   origin) plus a `connect-src 'none'` CSP, so it cannot reach this page's DOM,
 *   cookies, storage, or the network.
 */

window.__ModuleLoader__.load({
  id: 'dsh-html-panel',
  factory: (require) => {
    const React = require('react');
    const h = React.createElement;

    /** The Host half's data route. */
    const ENDPOINT = '/dsh-html-panel/html';
    /** The Host half's write-back route (feeds DSH.toAssistant). */
    const ASK_ENDPOINT = '/dsh-html-panel/ask';
    /** This tab body's key, shared by the pane and its title. */
    const TAB_KEY = 'html';
    /** 右栏标签的「实现标识」：body / title 两个槽位都以它为 key。 */
    const TAB_ID = 'dsh-html-panel';
    /** 右栏标签的「类型判别」：openTab(kind) 用它。不能与 guide/document/files/terminal/browser 撞。 */
    const TAB_KIND = 'html-panel';
    /** Locale namespace owned by this plugin. */
    const NS = 'dshHtmlPanel';
    /** Refresh cadence for the follow mode. */
    const POLL_MS = 2500;

    const zh = {
      title: '排版台',
      open: '打开排版台',
      refresh: '刷新',
      emptyTitle: '这一页还没有内容',
      emptyBody: '每次回答我都会排一页放在这里，翻页箭头可以往回看之前的。',
      errorTitle: '没取到面板数据',
      following: '跟随最新一页',
      sent: '已发回会话',
      close: '收起',
      guideTitle: '排版台',
      guideDesc: '把每次回答排成一页，可往回翻历史',
      updated: '更新于',
      staleHint: '最新回复没有排版页 · 显示较早的一页',
      history: '历史记录',
      unbound: '未绑定会话 · 跟随最近更新的页',
      prev: '上一页',
      next: '下一页',
      loadingTitle: '正在取这一页',
      pageTypeNarrative: '叙述页',
      pageTypeData: '数据页',
      pageTypeStatus: '状态页',
    };
    const en = {
      title: 'Typeset',
      open: 'Open typeset',
      refresh: 'Refresh',
      emptyTitle: 'Nothing on this page yet',
      emptyBody: 'Every reply gets laid out here as one page; the arrows page back through earlier ones.',
      errorTitle: 'Could not load the panel data',
      following: 'Following the latest page',
      sent: 'Sent back to the session',
      close: 'Hide',
      guideTitle: 'Typeset',
      guideDesc: 'Lay out each reply as one page, with history you can page back through',
      updated: 'Updated',
      staleHint: 'Latest reply has no page \u00b7 showing an earlier one',
      history: 'History',
      unbound: 'No session bound \u00b7 following the most recent',
      prev: 'Previous page',
      next: 'Next page',
      loadingTitle: 'Loading this page',
      pageTypeNarrative: 'Narrative',
      pageTypeData: 'Data',
      pageTypeStatus: 'Status',
    };

    /** Trusted shell for the untrusted document, same posture as the standalone panel. */
    const HTML_CSP =
      '<meta http-equiv="Content-Security-Policy" content="' +
      "default-src 'none'; " +
      "script-src 'unsafe-inline' 'unsafe-eval'; " +
      "style-src 'unsafe-inline'; " +
      'img-src data: blob: https:; ' +
      'font-src data: blob: https:; ' +
      "connect-src 'none'; " +
      "frame-src 'none'; " +
      "form-action 'none'; " +
      "base-uri 'none';\">";

    /**
     * The message bridge offered to the sandboxed document. It only posts to the
     * parent; the parent decides what is allowed. Built by concatenation so this
     * module never contains a literal script terminator.
     */
    const BRIDGE = [
      '<scr' + 'ipt>(function(){',
      'function post(message){try{parent.postMessage(Object.assign({dsh:1},message),"*");}catch(e){}}',
      'window.DSH={',
      'toAssistant:function(text){post({type:"toAssistant",text:String(text==null?"":text)});},',
      'openUrl:function(url){if(/^https?:\\/\\//i.test(String(url)))post({type:"openUrl",url:String(url)});},',
      'form:function(name,value){post({type:"form",name:String(name==null?"":name),value:value});},',
      'log:function(text){post({type:"log",text:String(text==null?"":text)});}',
      '};',
      'post({type:"ready"});',
      '})();<' + '/scr' + 'ipt>',
    ].join('');

    /** Whether the fence is already a whole document. */
    function isFullDocument(code) {
      return /<html[\s>]/i.test(code) || /<!doctype/i.test(code);
    }

    /**
     * Wrap a fence body into an iframe `srcdoc`: inject the CSP, set a neutral
     * base look, and append the bridge.
     *
     * @param code - the untrusted fence body.
     * @returns a complete HTML document string.
     */
    function toSrcdoc(code) {
      const source = typeof code === 'string' ? code : '';
      const inject = HTML_CSP + BRIDGE;
      if (isFullDocument(source)) {
        if (/<head[\s>]/i.test(source)) {
          return source.replace(/<head([^>]*)>/i, '<head$1>' + HTML_CSP) + BRIDGE;
        }
        if (/<html[\s>]/i.test(source)) {
          return source.replace(/<html([^>]*)>/i, '<html$1><head>' + HTML_CSP + '</head>');
        }
        return HTML_CSP + source + BRIDGE;
      }
      return (
        '<!doctype html><html><head><meta charset="utf-8">' +
        HTML_CSP +
        '<style>html,body{margin:0}body{background:#fff;' +
        'font:14px/1.7 -apple-system,"PingFang SC","Helvetica Neue",sans-serif;color:#1b2434}' +
        '</style></head><body>' +
        source +
        '</body>' +
        BRIDGE +
        '</html>'
      );
    }

    /** Read an optional service without making the plugin go inactive. */
    function pick(ctx, name) {
      if (!ctx) return undefined;
      if (ctx[name] !== undefined) return ctx[name];
      if (typeof ctx.get === 'function') {
        try {
          return ctx.get(name);
        } catch {
          return undefined;
        }
      }
      return undefined;
    }

    /** Shared runtime handles, filled in `apply`. */
    const runtime = { layout: undefined, locale: undefined, translate: null, sidebarRight: undefined, tabTypes: undefined };

    /**
     * Fetch one fence page. `index` omitted means "follow the latest"; omitting it
     * is also what the poll loop uses, so it always learns the current `total`.
     */
    function loadHtml(sessionId, index) {
      const params = [];
      if (typeof sessionId === 'string' && sessionId.length > 0) {
        params.push('sessionId=' + encodeURIComponent(sessionId));
      }
      if (typeof index === 'number' && index >= 0) params.push('index=' + index);
      const url = params.length > 0 ? ENDPOINT + '?' + params.join('&') : ENDPOINT;
      return fetch(url, {
        method: 'GET',
        headers: { accept: 'application/json' },
        cache: 'no-store',
      })
        .then((response) => response.json())
        .then((body) => ({
          html: body && typeof body.html === 'string' ? body.html : null,
          found: Boolean(body && body.html),
          sessionId: body ? body.sessionId || null : null,
          // 会话标题：让面板明说「正在跟哪个会话」，不然换会话后空状态像坏了
          title: body && typeof body.title === 'string' ? body.title : null,
          // 面板内容是否落后于最新的助手回复（最新那条没有 html 块）
          stale: Boolean(body && body.stale),
          // 页面自己声明的页型（<html data-page-type>）；宿主只读，不改渲染
          pageType: body && typeof body.pageType === 'string' ? body.pageType : null,
          // 请求没带 sessionId 时宿主自动挑的会话 —— 顶栏要如实标注
          autoPicked: Boolean(body && body.autoPicked),
          // 翻页：这个会话里一共有几段 html / 当前看的是第几段（0 基，-1 = 没有）
          total: body && typeof body.total === 'number' ? body.total : 0,
          index: body && typeof body.index === 'number' ? body.index : -1,
          error: body && body.ok === false ? String(body.message || body.code || '') : null,
        }))
        .catch((error) => ({
          html: null,
          found: false,
          sessionId: null,
          title: null,
          stale: false,
          pageType: null,
          autoPicked: false,
          total: 0,
          index: -1,
          error: String((error && error.message) || error),
        }));
    }

    /**
     * Find the session this tab belongs to without assuming one prop shape: the
     * slot is session-scoped, so the id is somewhere in the props, but its
     * nesting differs between Harness versions.
     *
     * @param props - the slot's props object.
     * @returns the session id, or null when it cannot be located.
     */
    function readSessionId(props) {
      if (!props || typeof props !== 'object') return null;
      const ID_KEYS = ['sessionId', 'sessionID', 'session_id'];
      for (const key of ID_KEYS) {
        const value = props[key];
        if (typeof value === 'string' && value.length > 0) return value;
      }
      const hosts = [
        props.session,
        props.info,
        props.target,
        props.tab,
        props.context,
        props.ctx,
        props.state,
        props.data,
        props.meta,
      ];
      for (const host of hosts) {
        if (!host || typeof host !== 'object') continue;
        for (const key of ID_KEYS) {
          const value = host[key];
          if (typeof value === 'string' && value.length > 0) return value;
        }
        if (typeof host.id === 'string' && host.id.length > 0) return host.id;
        if (host.session && typeof host.session === 'object') {
          for (const key of ID_KEYS) {
            const value = host.session[key];
            if (typeof value === 'string' && value.length > 0) return value;
          }
          if (typeof host.session.id === 'string' && host.session.id.length > 0) {
            return host.session.id;
          }
        }
      }
      for (const key of Object.keys(props)) {
        const value = props[key];
        if (typeof value === 'string' && /^session-[0-9a-z-]{8,}$/i.test(value)) return value;
      }
      return null;
    }

    /**
     * 跟随循环 + 历史翻页。
     *
     * 轮询始终取「最新一条」，顺便拿到 `total`；用户一旦翻到历史页就把那一页 pin 住，
     * 轮询只负责更新计数，不把视图拽回最新。
     *
     * @returns `[view, reload, jumpTo]`
     */
    function useHtml(sessionId) {
      const [live, setLive] = React.useState({
        loading: true,
        html: null,
        error: null,
        sessionId: null,
        title: null,
        stale: false,
        pageType: null,
        autoPicked: false,
        total: 0,
        index: -1,
        tick: 0,
        updatedAt: null,
      });
      // { index, html, error } 或 null —— 非 null 表示正在看历史页
      const [pin, setPin] = React.useState(null);
      const sequence = React.useRef(0);

      React.useEffect(() => {
        let alive = true;
        const run = () => {
          const mine = ++sequence.current;
          loadHtml(sessionId).then((next) => {
            if (!alive || mine !== sequence.current) return;
            setLive((previous) => {
              // Keep the same state when nothing changed, so the iframe is not rebuilt.
              if (
                previous.html === next.html &&
                previous.error === next.error &&
                previous.stale === next.stale &&
                previous.pageType === next.pageType &&
                previous.autoPicked === next.autoPicked &&
                previous.title === next.title &&
                previous.total === next.total &&
                previous.index === next.index &&
                !previous.loading
              ) {
                return previous;
              }
              return {
                loading: false,
                html: next.html,
                error: next.error,
                sessionId: next.sessionId,
                title: next.title,
                stale: next.stale,
                pageType: next.pageType,
                autoPicked: next.autoPicked,
                total: next.total,
                index: next.index,
                tick: previous.tick + 1,
                updatedAt: Date.now(),
              };
            });
          });
        };
        run();
        const timer = setInterval(run, POLL_MS);
        return () => {
          alive = false;
          clearInterval(timer);
        };
      }, [sessionId]);

      // 换会话就回到最新一页
      React.useEffect(() => {
        setPin(null);
      }, [sessionId]);

      /** 跳到第 target 段；落到最新那段时直接解除 pin，回到实时跟随。 */
      const jumpTo = React.useCallback(
        (target) => {
          const total = live.total;
          if (total <= 0) return;
          const clamped = Math.max(0, Math.min(total - 1, target));
          if (clamped === total - 1) {
            setPin(null);
            return;
          }
          const mine = ++sequence.current;
          loadHtml(sessionId, clamped).then((next) => {
            if (mine !== sequence.current) return;
            setPin({
              index: clamped,
              html: next.html,
              error: next.error,
              pageType: next.pageType,
            });
          });
        },
        [sessionId, live.total],
      );

      const reload = React.useCallback(() => {
        const mine = ++sequence.current;
        setPin(null);
        loadHtml(sessionId).then((next) => {
          if (mine !== sequence.current) return;
          // A manual pull always rebuilds the document, even when identical.
          setLive({
            loading: false,
            html: next.html,
            error: next.error,
            sessionId: next.sessionId,
            title: next.title,
            stale: next.stale,
            pageType: next.pageType,
            autoPicked: next.autoPicked,
            total: next.total,
            index: next.index,
            tick: Date.now(),
            updatedAt: Date.now(),
          });
        });
      }, [sessionId]);

      const view = pin
        ? {
            ...live,
            html: pin.html,
            error: pin.error,
            pageType: pin.pageType == null ? live.pageType : pin.pageType,
            index: pin.index,
            pinned: true,
            // 历史页的 tick 用页码，切页才会重建 iframe
            tick: 'pin' + pin.index,
          }
        : { ...live, pinned: false };

      return [view, reload, jumpTo];
    }

    /** Theme-token driven action button. */
    function ActionButton(props) {
      const [hover, setHover] = React.useState(false);
      return h(
        'button',
        {
          type: 'button',
          onClick: props.onClick,
          onMouseEnter: () => setHover(true),
          onMouseLeave: () => setHover(false),
          style: {
            font: 'inherit',
            fontSize: 12,
            lineHeight: 1.4,
            padding: '4px 10px',
            borderRadius: 7,
            border: '1px solid var(--dsw-alias-border-default, #d8deea)',
            background: hover
              ? 'var(--dsw-alias-bg-hover, #f1f4fa)'
              : 'var(--dsw-alias-bg-elevated, #ffffff)',
            color: 'var(--dsw-alias-text-primary, #1b2434)',
            cursor: 'pointer',
          },
        },
        props.children,
      );
    }

    /** 壳上的图标按钮：无边框、hover 才浮出来，不抢页面的戏。 */
    function IconButton(props) {
      const [hover, setHover] = React.useState(false);
      return h(
        'button',
        {
          type: 'button',
          onClick: props.onClick,
          title: props.title || undefined,
          'aria-label': props.title || undefined,
          onMouseEnter: () => setHover(true),
          onMouseLeave: () => setHover(false),
          style: {
            font: 'inherit',
            fontSize: 12,
            lineHeight: 1,
            width: 22,
            height: 22,
            padding: 0,
            display: 'grid',
            placeItems: 'center',
            borderRadius: 5,
            border: '1px solid ' + (hover ? 'var(--dsw-alias-border-subtle, #eef1f7)' : 'transparent'),
            background: hover ? 'var(--dsw-alias-bg-hover, #f1f4fa)' : 'transparent',
            color: 'var(--dsw-alias-text-secondary, #6b7688)',
            cursor: 'pointer',
          },
        },
        props.children,
      );
    }

    /** The right-sidebar tab body. */
    function HtmlPane(props) {
      const sessionId = readSessionId(props);
      const [state, reload, jumpTo] = useHtml(sessionId);
      const t = runtime.translate || ((key) => (zh[key] !== undefined ? zh[key] : key));
      const [notice, setNotice] = React.useState(null);

      // 诊断回报：这个面板实例解析到了哪个会话、props 长什么样。
      // 串台排查靠它 —— 不用再猜 props 形状（2026-12-01）。
      const propKeysRef = React.useRef(null);
      React.useEffect(() => {
        if (propKeysRef.current === sessionId) return;
        propKeysRef.current = sessionId;
        try {
          fetch('/dsh-html-panel/client-report', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
              pane: {
                session: sessionId,
                resolved: Boolean(sessionId),
                propKeys: props && typeof props === 'object' ? Object.keys(props).slice(0, 20) : null,
              },
            }),
          }).catch(() => {});
        } catch {
          /* 诊断失败不影响渲染 */
        }
      }, [sessionId]);

      // Accept the sandboxed document's write-back requests.
      React.useEffect(() => {
        const onMessage = (event) => {
          const data = event.data;
          if (!data || data.dsh !== 1) return;
          if (data.type !== 'toAssistant') return;
          const text = typeof data.text === 'string' ? data.text.trim() : '';
          if (!text) return;
          fetch(ASK_ENDPOINT, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ text, sessionId: state.sessionId || undefined }),
          })
            .then(() => setNotice(t('sent')))
            .catch(() => setNotice(null));
        };
        window.addEventListener('message', onMessage);
        return () => window.removeEventListener('message', onMessage);
      }, [state.sessionId, t]);

      const stamp = state.updatedAt
        ? ' · ' + t('updated') + ' ' +
          new Date(state.updatedAt).toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          })
        : '';
      const where = state.error
        ? t('errorTitle')
        : state.pinned
          ? t('history')
          : state.stale
            ? t('staleHint')
            : t('following');
      // 前面带上会话标题：换会话后一眼看出面板跟的是哪个，空状态就不会像坏掉
      // 面板没拿到本会话 ID 时，宿主只能猜一个 —— 必须让用户看得出这是猜的。
      const caption =
        (state.autoPicked ? t('unbound') + ' · ' : '') +
        (state.title ? state.title + ' · ' : '') + where + stamp;

      // ── 壳的语言（设计语言 §六）：
      // 元信息全用等宽；赤褐只出现两处 —— 台标小点、当前页码；其余全部用宿主主题色，
      // 所以深色模式下壳会跟着变，不会是一根白条。
      const MONO = 'ui-monospace,SFMono-Regular,Menlo,monospace';
      const metaColor = 'var(--dsw-alias-text-secondary, #6b7688)';
      const inkColor = 'var(--dsw-alias-text-primary, #1b2434)';
      const ruleColor = 'var(--dsw-alias-border-subtle, #eef1f7)';
      const ACCENT = '#B4502A';
      const total = state.total;
      const current = state.index >= 0 ? state.index + 1 : 0;
      const PAGE_TYPE_KEY = {
        narrative: 'pageTypeNarrative',
        data: 'pageTypeData',
        status: 'pageTypeStatus',
      };
      const pageTypeLabel =
        state.pageType && PAGE_TYPE_KEY[state.pageType] ? t(PAGE_TYPE_KEY[state.pageType]) : '';
      const loading = state.loading && !state.html && !state.error;

      return h(
        'div',
        {
          style: {
            display: 'flex',
            flexDirection: 'column',
            height: '100%',
            minHeight: 0,
            background: 'var(--dsw-alias-bg-default, #ffffff)',
            color: inkColor,
          },
        },
        // 顶栏：台标 · 会话/状态 · 页型 · 页码 · 翻页
        h(
          'div',
          {
            style: {
              display: 'flex',
              alignItems: 'center',
              gap: 7,
              padding: '7px 10px',
              borderBottom: '1px solid ' + ruleColor,
              flex: '0 0 auto',
              minWidth: 0,
            },
          },
          h('span', {
            style: {
              width: 6,
              height: 6,
              borderRadius: '50%',
              background: ACCENT,
              flex: '0 0 auto',
              opacity: 0.92,
            },
          }),
          h(
            'span',
            {
              style: {
                fontFamily: MONO,
                fontSize: 10.5,
                letterSpacing: '0.05em',
                color: metaColor,
                flex: '1 1 auto',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              },
            },
            notice || caption,
          ),
          pageTypeLabel
            ? h(
                'span',
                {
                  style: {
                    fontFamily: MONO,
                    fontSize: 9,
                    letterSpacing: '0.12em',
                    color: metaColor,
                    border: '1px solid ' + ruleColor,
                    borderRadius: 3,
                    padding: '3px 5px',
                    flex: '0 0 auto',
                  },
                },
                pageTypeLabel,
              )
            : null,
          total > 0
            ? h(
                'span',
                {
                  style: {
                    fontFamily: MONO,
                    fontSize: 10.5,
                    fontVariantNumeric: 'tabular-nums',
                    color: metaColor,
                    flex: '0 0 auto',
                  },
                },
                h('span', { style: { color: ACCENT, fontWeight: 600 } }, String(current)),
                h('span', { style: { margin: '0 3px' } }, '/'),
                h('span', { style: { color: metaColor } }, String(total)),
              )
            : null,
          state.index > 0
            ? h(
                IconButton,
                {
                  title: t('prev'),
                  onClick: () => {
                    setNotice(null);
                    jumpTo(state.index - 1);
                  },
                },
                '‹',
              )
            : null,
          total > 0 && state.index < total - 1
            ? h(
                IconButton,
                {
                  title: t('next'),
                  onClick: () => {
                    setNotice(null);
                    jumpTo(state.index + 1);
                  },
                },
                '›',
              )
            : null,
          h(
            IconButton,
            {
              title: t('refresh'),
              onClick: () => {
                setNotice(null);
                reload();
              },
            },
            '↻',
          ),
        ),
        state.html
          ? h('iframe', {
              key: 'f' + state.tick,
              title: t('title'),
              sandbox: 'allow-scripts',
              referrerPolicy: 'no-referrer',
              srcDoc: toSrcdoc(state.html),
              style: {
                flex: '1 1 auto',
                width: '100%',
                minHeight: 0,
                border: 0,
                display: 'block',
                background: '#ffffff',
              },
            })
          : h(
              'div',
              {
                style: {
                  flex: '1 1 auto',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 7,
                  padding: '30px 24px',
                  textAlign: 'center',
                },
              },
              // 空态/错误态：一行等宽眉标 + 一句说明，不用大色块
              h(
                'div',
                {
                  style: {
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    fontFamily: MONO,
                    fontSize: 9.5,
                    letterSpacing: '0.16em',
                    textTransform: 'uppercase',
                    color: metaColor,
                  },
                },
                h('span', {
                  style: {
                    width: 5,
                    height: 5,
                    borderRadius: '50%',
                    background: state.error || loading ? ACCENT : 'transparent',
                    border: state.error || loading ? 'none' : '1px solid ' + metaColor,
                  },
                }),
                state.error ? 'ERROR' : loading ? 'LOADING' : 'TYPESET',
              ),
              h(
                'div',
                { style: { fontSize: 13, fontWeight: 600 } },
                state.error
                  ? t('errorTitle')
                  : loading
                    ? t('loadingTitle')
                    : t('emptyTitle'),
              ),
              h(
                'div',
                {
                  style: {
                    fontSize: 11.5,
                    lineHeight: 1.7,
                    color: metaColor,
                    maxWidth: 300,
                  },
                },
                state.error || t('emptyBody'),
              ),
              state.error
                ? h(
                    IconButton,
                    {
                      title: t('refresh'),
                      onClick: () => {
                        setNotice(null);
                        reload();
                      },
                    },
                    '↻',
                  )
                : null,
            ),
      );
    }

    /** The tab's chip label. */
    function HtmlTitle() {
      const t = runtime.translate || ((key) => (zh[key] !== undefined ? zh[key] : key));
      return h('span', { style: { fontSize: 12 } }, t('title'));
    }

    // ── 浮层开关：模块级小 store，让侧栏按钮与 shell.overlay 里的面板共享状态 ──
    const overlayStore = { open: false, listeners: new Set() };
    function setOverlayOpen(next) {
      overlayStore.open = !!next;
      overlayStore.listeners.forEach((fn) => {
        try { fn(overlayStore.open); } catch { /* 单个订阅者出错不影响其他 */ }
      });
    }
    function useOverlayOpen() {
      const [open, setOpen] = React.useState(overlayStore.open);
      React.useEffect(() => {
        overlayStore.listeners.add(setOpen);
        setOpen(overlayStore.open);
        return () => overlayStore.listeners.delete(setOpen);
      }, []);
      return open;
    }

    /** shell.overlay 里的右侧浮层：直接用面板内空间，不开第二个窗口。 */
    function HtmlOverlay() {
      const t = runtime.translate || ((key) => (zh[key] !== undefined ? zh[key] : key));
      const open = useOverlayOpen();
      if (!open) return null;
      const border = '1px solid var(--dsw-alias-border-subtle, #eef1f7)';
      return h(
        'div',
        {
          style: {
            position: 'fixed',
            top: 0,
            right: 0,
            bottom: 0,
            width: 560,
            maxWidth: '94vw',
            display: 'flex',
            flexDirection: 'column',
            background: 'var(--dsw-alias-bg-default, #ffffff)',
            color: 'var(--dsw-alias-text-primary, #1b2434)',
            borderLeft: border,
            boxShadow: '-12px 0 32px rgba(0, 0, 0, 0.10)',
            zIndex: 9000,
          },
        },
        h(
          'div',
          {
            style: {
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '8px 12px',
              borderBottom: border,
              flex: '0 0 auto',
            },
          },
          h('span', { style: { flex: '1 1 auto', fontSize: 12, fontWeight: 600 } }, t('title')),
          h(ActionButton, { onClick: () => setOverlayOpen(false) }, t('close')),
        ),
        h('div', { style: { flex: '1 1 auto', minHeight: 0 } }, h(HtmlPane, {})),
      );
    }

    /** Sidebar-foot trigger: opens the docked right-panel tab (overlay only as fallback). */
    function OpenButton() {
      const t = runtime.translate || ((key) => (zh[key] !== undefined ? zh[key] : key));
      const open = useOverlayOpen();
      const onClick = () => {
        const svc = runtime.sidebarRight;
        if (svc && typeof svc.openTab === 'function') {
          try {
            svc.openTab(TAB_KIND);
            return;
          } catch {
            /* 没有可见会话时退回浮层 */
          }
        }
        setOverlayOpen(!open);
      };
      return h(ActionButton, { onClick }, t('open'));
    }

    return {
      // 右栏标签是「两件套」：
      //   sidebarRightTabs.register() 注册标签**类型**（第一步，缺了 body 永不渲染 → 空白）
      //   sidebarRight.openTab(kind)  打开它
      // 之前只做了 body 注册，所以右栏怎么点都空白。
      inject: ['slots', 'locale', 'sidebarRight', 'sidebarRightTabs'],
      apply(ctx) {
        runtime.locale = pick(ctx, 'locale');
        runtime.sidebarRight = pick(ctx, 'sidebarRight');
        const tabTypes = pick(ctx, 'sidebarRightTabs');
        runtime.tabTypes = tabTypes;

        if (ctx.locale && typeof ctx.locale.register === 'function') {
          ctx.effect(
            () => ctx.locale.register(NS, { zh, en }),
            'dsh-html-panel: dictionaries',
          );
          if (typeof ctx.locale.bind === 'function') {
            runtime.translate = ctx.locale.bind(NS);
          }
        }

        // 每次调用现取翻译：title / guide 都是 thunk，切语言不必重注册。
        const t = (key) => {
          if (runtime.translate) return runtime.translate(key);
          return zh[key] !== undefined ? zh[key] : key;
        };

        // ① 注册标签类型（本轮补上的关键一步，之前完全没做）
        let registeredType = false;
        let typeError = null;
        if (tabTypes && typeof tabTypes.register === 'function') {
          try {
            ctx.effect(
              () =>
                tabTypes.register({
                  id: TAB_ID,
                  kind: TAB_KIND,
                  priority: 'extension',
                  title: () => t('title'),
                  guide: [
                    {
                      id: 'open',
                      order: 45,
                      title: () => t('guideTitle'),
                      description: () => t('guideDesc'),
                    },
                  ],
                }),
              'dsh-html-panel: tab type',
            );
            registeredType = true;
          } catch (error) {
            typeError = String(error && error.message ? error.message : error);
          }
        }

        // ② 标签体：停靠在右栏，中间区会让位 —— 不再压住对话框
        ctx.slots.inject('sidebar.right.pane.tab', () =>
          ctx.slots.register(
            { name: 'sidebar.right.pane.tab', key: TAB_ID, locale: NS },
            HtmlPane,
          ),
        );

        // ③ 标签 chip 标题
        ctx.slots.inject('sidebar.right.pane.tab.title', () =>
          ctx.slots.register(
            { name: 'sidebar.right.pane.tab.title', key: TAB_ID, locale: NS },
            HtmlTitle,
          ),
        );

        // ④ 兜底浮层：只有拿不到右栏服务时才注册，避免两套 UI 同时出现
        if (!tabTypes || runtime.sidebarRight === undefined) {
          ctx.slots.inject('shell.overlay', () =>
            ctx.slots.register(
              { name: 'shell.overlay', id: 'dsh-html-panel:overlay', order: 900, label: '排版台' },
              HtmlOverlay,
            ),
          );
        }

        ctx.slots.inject('sidebar.footer.action', () =>
          ctx.slots.register(
            {
              name: 'sidebar.footer.action',
              id: 'dsh-html-panel:open',
              order: 20,
              label: '排版台',
            },
            OpenButton,
          ),
        );

        // ⑤ 客户端自检回报：DSH Web GUI 要认证、无头浏览器进不去，
        // 这是唯一能看到 Client 半真实状态的通道（GET /dsh-html-panel/client-report 读回）。
        try {
          fetch('/dsh-html-panel/client-report', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
              hasSlots: !!(ctx.slots && typeof ctx.slots.register === 'function'),
              hasSidebarRight: !!(
                runtime.sidebarRight && typeof runtime.sidebarRight.openTab === 'function'
              ),
              hasTabTypes: !!(tabTypes && typeof tabTypes.register === 'function'),
              registeredType,
              typeError,
              tabId: TAB_ID,
              tabKind: TAB_KIND,
            }),
          }).catch(() => {
            /* 诊断通道失败不影响功能 */
          });
        } catch {
          /* 同上 */
        }
      },
    };
  },
});
