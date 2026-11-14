# Typeset · 排版台

> **A long answer, readable at a glance.**

<p align="center">
  <img src="design/icons/icon-180.png" width="88" alt="Typeset">
</p>

---

## You have probably been here

You asked something non-trivial. The agent answered at length: conclusion, comparison, numbers, caveats.

And then you start **scrolling**:

- five or six screens, and the number you want is buried mid-way through the third
- Markdown tables fall apart when they get wide, so nothing sits side by side
- one font size, one colour — **the headline and the footnote look identical**
- you want to double-check one line, and you scroll back up again

The information is all there. **It just was never set.** Plain text and Markdown can carry structure,
but they cannot carry **weight**.

## Three ways to read the same answer

| Way | Hierarchy | Comparison | Key points at a glance |
|---|---|---|---|
| Plain text | blank lines | scroll up and down | ✗ |
| Markdown | `#` headings | tables that break when wide | barely |
| **A page set in HTML** | size, colour blocks, sections | side by side, bars, charts | ✓ |

HTML can do what Markdown structurally cannot: **give weight inside one page.**
The conclusion gets a block of its own, caveats fold into a side note, numbers become bars instead of a list.

## What Typeset does

It separates **rendering** from **conversation** — and puts them in the same window, side by side:

```
┌──────────────────────────────┬─────────────────────┐
│  the conversation, intact    │  Typeset            │
│                              │  ┌───────────────┐  │
│  you: compare these three    │  │ Conclusion    │  │
│  ai: done, it's on the right  │  │ ━━━━━━━━━ 62% │  │
│                              │  │ table · 3 pts │  │
│  details live on the left,   │  │ caveat: …     │  │
│  always checkable            │  └───────────────┘  │
│                              │   ‹   3 / 12   ›    │
└──────────────────────────────┴─────────────────────┘
```

**Three things:**

1. **Side by side** — the full original stays in the chat, the set page sits in the right pane. Verify anything without scrolling away.
2. **One page** — this turn's conclusion, numbers, comparison and caveats all fit on one screen.
3. **Kept** — one page per turn, `‹ ›` walks back. This morning's conclusion is still there this afternoon.

Which points are "the key ones" is up to whoever writes the page (usually the assistant, following a convention
in your `AGENTS.md`; you can also write it yourself). **Typeset's job is to present it well — not to editorialise.**

---

## Quick start

**1. Install** — through DSH's plugin manager, not by hand-editing the profile's `package.json`:

```
plugin_manager install_bundle → target = absolute path to this repo
```

**2. Reload the page.** A **Typeset** tab appears in the right sidebar, plus an **Open Typeset** button in the footer.

**3. Produce a page:**

```
mkdir -p ~/.dsh/html-panel/<session-id>
cat > ~/.dsh/html-panel/<session-id>/<timestamp>.html << 'EOF'
<!DOCTYPE html><html><body>…</body></html>
EOF
```

Filenames sort by time, so they define page order. Write the file and the page shows up within two seconds.

> Want the assistant to do this on every reply? Say so once in your workspace `AGENTS.md`.

---

## Features

| Feature | Detail |
|---|---|
| **Right-sidebar tab** | Beside the built-in browser / files / terminal tabs; never covers the chat |
| **Side by side** | Original stays in the chat, the set page in the right pane |
| **Page history** | Every page kept in order; `‹ ›` reaches any of them |
| **Auto-follow** | 2.5 s poll brings new pages in; paging back is **never yanked** to the latest |
| **Two sources** | File-based (preferred) plus legacy ` ```html ` fences in session events, so history survives the switch |
| **Honest staleness** | When the newest reply has no page yet, the tab says it is showing an older page instead of pretending to be current |
| **Theme-aware** | The shell uses host theme tokens and follows light/dark |
| **Self-contained pages** | The pane sandboxes your HTML and forbids external CDNs — by design |

---

## Security boundary

Model-generated HTML is untrusted. Two layers:

| Layer | Setting | Effect |
|---|---|---|
| **iframe** | `sandbox="allow-scripts"` **without** `allow-same-origin` | The document lives in an opaque origin: no host DOM, cookies or localStorage |
| **CSP** | `connect-src 'none'` · `frame-src 'none'` · `form-action 'none'` · `base-uri 'none'` | No `fetch`/XHR exfiltration, no nested frames, no form posts |

Verified in practice: `window.parent.document` → blocked; `fetch('https://…/steal')` → blocked.

> Opening `connect-src` to use a CDN means allowing model-generated pages to send data out.
> That guard is deliberate; leaving it in place is the point.

For interaction, use the bridge:

```html
<button onclick="DSH.toAssistant('Follow this conclusion and take the next step')">Continue</button>
```

---

## Known limits

- Pages belong to a session: `~/.dsh/html-panel/<session-id>/`, sessions never mix
- Polling, not event subscription — up to ~2.5 s behind while a reply is streaming
- Pages must be **self-contained**: no external scripts, styles or fonts
- The host must be able to read `~/.dsh/html-panel/`; a very strict sandbox policy may block it

---

## Page design language

Pages come in two **page types**: *narrative* (editorial paper) and *data* (Swiss grid).
The decision table is [design/page-types.md](design/page-types.md), tokens and rules are in
[design/设计语言.md](design/设计语言.md), and the templates are `design/templates/narrative-a.html`
/ `design/templates/data-b.html`.

A page declares `<html data-page-type="narrative|data" data-typeset="v1">`, which is what the
shell shows as a page-type chip — so a reader can tell why this page looks different.

What the two page types look like (click for the full sample):

| Narrative · A editorial paper | Data · B Swiss grid |
|---|---|
| [![Narrative sample](design/screenshots/narrative-a.png)](design/demo/narrative-a.html) | [![Data sample](design/screenshots/data-b.png)](design/demo/data-b.html) |

Screenshots and samples live under `design/`: `screenshots/` holds the PNGs, `demo/` the openable HTML.
After editing a demo, re-shoot with `node design/screenshot.mjs` (820 pt wide, 2×, matching the pane).

Tokens are **frozen into the page** (`TYPESET v1`); the host never repaints them. Changing the
look means shipping a `v2` template; old pages stay as they were.

---

## Technical notes

Registration contract, data routes and debugging history: [docs/技术说明.md](docs/技术说明.md).

One-line version: a sidebar tab is a **two-stage registration** (register the tab *type*, then its *body*);
skipping one stage gives you a blank pane.

---

## License

MIT
