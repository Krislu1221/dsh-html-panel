/**
 * 重新生成 design/screenshots/ 里的两张样例图。
 *
 * 用法：node design/screenshot.mjs
 * 依赖：playwright + 本机 Chrome（channel: 'chrome'，不用额外下载 chromium）。
 * 口径：820 pt 宽（与排版台右栏一致）、2× 缩放、浅色、按内容高度全页截。
 * 改了 design/demo/*.html 之后跑一遍，图和实物就不会对不上。
 */
import path from 'node:path';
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
const shots = [
  { src: 'demo/narrative-a.html', out: 'screenshots/narrative-a.png' },
  { src: 'demo/data-b.html', out: 'screenshots/data-b.png' },
];

const browser = await chromium.launch({ channel: 'chrome' });
for (const shot of shots) {
  const page = await browser.newPage({
    viewport: { width: 820, height: 200 },
    deviceScaleFactor: 2,
    colorScheme: 'light',
  });
  await page.goto(pathToFileURL(path.join(here, shot.src)).href, { waitUntil: 'load' });
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(here, shot.out), fullPage: true });
  console.log('wrote design/' + shot.out);
  await page.close();
}
await browser.close();
