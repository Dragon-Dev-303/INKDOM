// Draws the loading art and films the opening video (public/intro). Needs Microsoft Edge and two packages that the game itself does not use:
//   npm i --no-save playwright-core mp4-muxer
//   node tools/intro/make.mjs [art] [film] [stills]   (stills: pictures of the film in the folder STILLS)
//   node tools/intro/make.mjs ad|adstills|icon   (vertical advert and app icon into ../marketing; BRAND=STIKA/BOOM is the name, LINK=inkdom-2d.vercel.app the address to play, CHAT=discord.gg/… the Discord invite)
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const modules = process.env.INTRO_MODULES ?? path.join(root, 'node_modules');
const { chromium } = createRequire(path.join(modules, 'x.js'))('playwright-core');
const out = path.join(root, 'public/intro');
const what = process.argv.slice(2);
const all = !what.length;
fs.mkdirSync(out, { recursive: true });
const js = await build({ entryPoints: [path.join(root, 'tools/intro/page.mjs')], bundle: true, write: false, format: 'iife', nodePaths: [modules], alias: { '@': path.join(root, 'src') }, jsx: 'automatic', define: { 'process.env.NODE_ENV': '"production"' }, logLevel: 'error' });
const font = (f) => `url(data:font/woff2;base64,${fs.readFileSync(path.join(root, 'src/app/fonts', f)).toString('base64')})`;
const html = `<!doctype html><style>@font-face{font-family:Display;src:${font('lilita-one.woff2')}}@font-face{font-family:Body;src:${font('nunito.woff2')};font-weight:200 1000}:root{--font-display:Display;--font-body:Body}body{margin:0}</style><b style="font-family:Display">a</b><b style="font-family:Body">a</b>`;
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
page.on('pageerror', (e) => { console.error(e); process.exitCode = 1; });
page.on('console', (m) => console.log(m.text()));
await page.route('**/*', (r) => r.fulfill({ body: html, contentType: 'text/html' }));
await page.goto('https://localhost/'); // the encoder needs a secure page
await page.evaluate(() => document.fonts.ready);
await page.addScriptTag({ content: js.outputFiles[0].text });
const save = (name, data) => { const b = Buffer.from(data.slice(data.indexOf(',') + 1), 'base64'); fs.writeFileSync(path.join(out, name), b); console.log(name, `${Math.round(b.length / 1024)} kB`); };
if (all || what.includes('art')) for (const w of ['wide', 'tall']) for (const l of ['back', 'dragon', 'front']) save(`${w}-${l}.webp`, await page.evaluate(([a, b]) => window.intro.poster(a, b), [w, l]));
if (what.includes('stills')) { const at = Array.from({ length: 24 }, (_, i) => 0.3 + i * 0.41); (await page.evaluate((s) => window.intro.film(s), at)).forEach((d, i) => fs.writeFileSync(path.join(process.env.STILLS, `f${String(i).padStart(2, '0')}.jpg`), Buffer.from(d.slice(d.indexOf(',') + 1), 'base64'))); }
if (all || what.includes('film')) save('intro.mp4', await page.evaluate(() => window.intro.film()));
const market = path.resolve(root, '../marketing');
const brand = (process.env.BRAND ?? 'STIKA/BOOM').split('/');
const link = process.env.LINK ?? 'inkdom-2d.vercel.app';
const chat = process.env.CHAT ?? 'discord.gg/RPq3mQTzc';
const put = (file, data) => { fs.mkdirSync(path.dirname(file), { recursive: true }); const b = Buffer.from(data.slice(data.indexOf(',') + 1), 'base64'); fs.writeFileSync(file, b); console.log(path.basename(file), `${Math.round(b.length / 1024)} kB`); };
if (what.includes('icon')) { put(path.join(market, 'icon-1024.png'), await page.evaluate(() => window.intro.icon(1024, false))); put(path.join(market, 'icon-512-round.png'), await page.evaluate(() => window.intro.icon(512, true))); }
if (what.includes('adstills')) { const at = Array.from({ length: 25 }, (_, i) => 0.45 + i * 0.75); (await page.evaluate(([b, l, c, s]) => window.intro.ad(b, l, c, s), [brand, link, chat, at])).forEach((d, i) => fs.writeFileSync(path.join(process.env.STILLS, `a${String(i).padStart(2, '0')}.jpg`), Buffer.from(d.slice(d.indexOf(',') + 1), 'base64'))); }
if (what.includes('ad')) put(path.join(market, `tiktok-${brand.join('').toLowerCase()}.mp4`), await page.evaluate(([b, l, c]) => window.intro.ad(b, l, c), [brand, link, chat]));
await browser.close();
