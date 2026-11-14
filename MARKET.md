# 上架材料 · Listing kit

给 `awesome-dsh-plugin` 提 PR 用。目录里的插件列表就是市场的索引，加一条通常一天内生效。

---

## 一行简介（中文）

```
- [Krislu1221/dsh-html-panel](https://github.com/Krislu1221/dsh-html-panel) - 排版台：agent 回复往往长到要翻好几屏、Markdown 又抓不住重点，它把每轮回答排成一页 HTML 放在侧边栏与原文左右对照，一页看清要点，可 ‹ › 翻回历史；页面跑在不透明源沙箱里且禁止外部 CDN。
```

## One-line description (English)

```
- [Krislu1221/dsh-html-panel](https://github.com/Krislu1221/dsh-html-panel) - Typeset: agent answers run several screens long and Markdown flattens the hierarchy, so it sets each reply as one HTML page beside the original in the right sidebar — key points readable on a single screen, with ‹ › paging back through history; pages run in an opaque-origin sandbox with external CDNs blocked.
```

## 卡片描述（市场卡片用，中文）

> 复杂的回答要翻好几屏，Markdown 又只有一种字号、一种颜色，重点和备注长得一样。
> 排版台给每轮回答排一页 HTML，放在右栏与原文**左右对照** —— 结论、数据、对比、注意事项一屏看全，
> `‹ ›` 还能翻回历史。HTML 不落进聊天区；页面跑在不透明源沙箱里、禁用外部 CDN。
> 文件源与旧版会话围栏两路数据都读，切换机制不丢历史。

## Card description (English)

> A **Typeset** tab in the right sidebar: every answer becomes a page, pages stay in order, and `‹ ›` walks back through history.
> HTML never lands in the chat. Pages run in an opaque-origin sandbox with external CDNs blocked.
> Reads a file-based source plus legacy in-session fences, so switching sources keeps history.

---

## 截图

| 叙述页 · A 编辑纸感 | 数据页 · B 瑞士网格 |
|---|---|
| ![叙述页](design/screenshots/narrative-a.png) | ![数据页](design/screenshots/data-b.png) |

样例可直接打开：`design/demo/narrative-a.html` · `design/demo/data-b.html`
（截图 820 pt 宽、2× 缩放，来自 `design/screenshots/`）。

---

## 建议分类

`Docs & Rendering` —— 与「把内容渲染成可看的页面」同类。
若觉得更偏界面增强，`UI Enhancements` 也说得通，但主行为是渲染。

## 上架前要齐的几样

| 项 | 状态 |
|---|---|
| `dsh.bundle` 清单 + 可用 `dsh plugin add` 安装 | ✅ 已有 `cordis.patch.yml` |
| `package.json` 非 `private`、有 `license` / `keywords` | ✅ 已改 |
| 中英文 README | ✅ `README.md` / `README.en.md` |
| 图标 | ✅ 赤褐纸感（`icon.svg` + `design/icons/icon-180.png` / `icon-512.png`） |
| 一行简介与真实行为一致 | ✅ 见上 |
| 仓库地址 | ✅ https://github.com/Krislu1221/dsh-html-panel |
| 提交条目 | ✅ `docs/listing.yml`（等仓库满 1 天再向 awesome-dsh-plugin 提 PR） |
| 截图 | ✅ 页面样例 2 张（`design/screenshots/`，叙述页 / 数据页）；右栏 UI 截图待补 |

## 一句话的自查（提交前）

目录审核会拿描述去对源码，"说 46 个工具就有人数"。
所以简介里**不要写没做的能力**。上面两条简介只说了三件事：右栏标签、翻页留档、沙箱隔离 —— 这三件都真实存在。
