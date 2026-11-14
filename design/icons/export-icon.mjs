/**
 * 把仓库根目录的 icon.svg 导出成市场要用的位图。
 *
 * 用法：node design/icons/export-icon.mjs
 * 产出：design/icons/icon-180.png（市场卡片）、icon-512.png（高清/商店）
 * 依赖：playwright + 本机 Chrome（channel: 'chrome'）。
 *
 * 注意 SVG 里的衬线 T 用 Georgia 渲染 —— PNG 是烘焙好的，跨平台一致；
 * icon.svg 本身在别的系统上会回退到默认衬线，属预期。
 */
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const home = process.env.HOME || '';
let chromium;
try {
  chromium = require('playwright').chromium;
} catch {
  chromium = require(path.join(home, 'node_modules', 'playwright')).chromium;
}

const here = path.dirname(fileURLToPath(import.meta.url));
const icon = path.resolve(here, '..', '..', 'icon.svg');
const wrapper = path.join(here, '.export.html');
fs.writeFileSync(
  wrapper,
  '<style>html,body{margin:0;background:transparent}img{display:block;width:100%;height:100%}</style>' +
    '<img src="../../icon.svg">',
);

const browser = await chromium.launch({ channel: 'chrome' });
for (const size of [512, 180]) {
  const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
  await page.goto(pathToFileURL(wrapper).href, { waitUntil: 'load' });
  await page.waitForTimeout(150);
  await page.screenshot({ path: path.join(here, 'icon-' + size + '.png') });
  await page.close();
  console.log('wrote design/icons/icon-' + size + '.png');
}
await browser.close();
fs.unlinkSync(wrapper);
