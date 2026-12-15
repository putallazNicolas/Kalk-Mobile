#!/usr/bin/env node
/*
 * Side-by-side design check (CLAUDE.md, "Verificación contra el diseño").
 *
 *   node tools/design-compare/compare.cjs list  <artboard.dc.html>
 *       Lists the 393 × 852 phones inside an artboard, with the nearest label above each.
 *   node tools/design-compare/compare.cjs board <artboard.dc.html> <index> <out.png>
 *       Screenshots phone <index> (from `list`) at 393 × 852.
 *   node tools/design-compare/compare.cjs shot <url> <w> <h> <out.png>
 *       Panel (desktop): the app at w × h. `deskside <design.png> <app.png> <out.png> <w> <h> [skip=40]`
 *       composes design (without its 40 px fake browser bar) above the app.
 *   node tools/design-compare/compare.cjs side <design.png> <app.png> <out.png> [title]
 *       Composes design | app side by side. The app capture gets an iOS overlay (status bar with
 *       the Dynamic Island and the home indicator), so anything drawn under them is visible.
 *
 * App captures come from the web preview (`npx expo export --platform web`, served with
 * tools/web-preview/serve.js), at 393 × 852. The web build already simulates an iPhone's
 * safe-area insets (components/PreviewInsets.web.tsx). Uses the preinstalled Playwright.
 */
const path = require('path');
const fs = require('fs');

function loadPlaywright() {
  for (const id of ['playwright', '/opt/node-tools/node_modules/playwright']) {
    try {
      return require(id);
    } catch {
      // try the next one
    }
  }
  throw new Error('Playwright not found (expected the preinstalled one).');
}

const PHONE = { width: 393, height: 852 };

async function withPage(viewport, fn) {
  const { chromium } = loadPlaywright();
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport });
    return await fn(page);
  } finally {
    await browser.close();
  }
}

/** Phones of an artboard: elements laid out at 393 × 852, in document order. */
async function phones(page, file) {
  await page.goto('file://' + path.resolve(file));
  await page.waitForTimeout(800);
  return page.evaluate(({ width, height }) => {
    const all = [...document.querySelectorAll('body *')];
    const found = all.filter((el) => {
      const r = el.getBoundingClientRect();
      return Math.round(r.width) === width && Math.round(r.height) === height;
    });
    // Keep the outermost element of each phone.
    const outer = found.filter((el) => !found.some((o) => o !== el && o.contains(el)));
    return outer.map((el, i) => {
      el.setAttribute('data-phone-index', String(i));
      // The nearest text above the phone (the variant label, e.g. "(c) PLANILLA · SUPERSERIE").
      const r = el.getBoundingClientRect();
      let label = '';
      let best = Infinity;
      for (const t of all) {
        if (el.contains(t) || t.children.length > 0 || t.closest('style, script, head')) continue;
        const tr = t.getBoundingClientRect();
        const text = (t.textContent || '').trim();
        if (!text || tr.bottom > r.top || r.top - tr.bottom > 80) continue;
        const d = r.top - tr.bottom + Math.abs(tr.left - r.left) / 4;
        if (d < best) {
          best = d;
          label = text.slice(0, 70);
        }
      }
      return { index: i, x: Math.round(r.left), y: Math.round(r.top), label };
    });
  }, PHONE);
}

async function list(file) {
  const size = { width: 2400, height: 1200 };
  const result = await withPage(size, (page) => phones(page, file));
  for (const p of result) console.log(`${p.index}\t(${p.x}, ${p.y})\t${p.label}`);
}

async function board(file, index, out) {
  await withPage({ width: 2400, height: 1200 }, async (page) => {
    await phones(page, file);
    const el = await page.$(`[data-phone-index="${index}"]`);
    if (!el) throw new Error(`No phone ${index} in ${file} (see "list").`);
    await el.screenshot({ path: out });
  });
  console.log(out);
}

const OVERLAY = `
<div style="position:absolute;inset:0;pointer-events:none">
  <div style="position:absolute;top:0;left:0;right:0;height:54px;display:flex;align-items:center;
    justify-content:space-between;padding:0 30px 0 42px;font:600 17px -apple-system,Helvetica,sans-serif;
    color:#fff;mix-blend-mode:difference">
    <span>9:41</span><span>●●● ▮</span>
  </div>
  <div style="position:absolute;top:11px;left:50%;width:126px;height:37px;margin-left:-63px;
    border-radius:20px;background:#000"></div>
  <div style="position:absolute;bottom:8px;left:50%;width:134px;height:5px;margin-left:-67px;
    border-radius:3px;background:#fff;opacity:0.85"></div>
  <div style="position:absolute;top:59px;left:0;right:0;border-top:1px dashed rgba(255,0,170,0.7)"></div>
  <div style="position:absolute;bottom:34px;left:0;right:0;border-top:1px dashed rgba(255,0,170,0.7)"></div>
</div>`;

async function side(design, app, out, title = '') {
  const img = (p) => 'data:image/png;base64,' + fs.readFileSync(p).toString('base64');
  const html = `<!doctype html><html><body style="margin:0;background:#2a2a2e;font:14px Helvetica,sans-serif;color:#ddd">
    <div style="padding:12px 16px">${title}</div>
    <div style="display:flex;gap:24px;padding:0 16px 16px">
      <figure style="margin:0"><figcaption style="padding-bottom:6px">Diseño</figcaption>
        <img src="${img(design)}" style="width:393px;height:852px;display:block"></figure>
      <figure style="margin:0"><figcaption style="padding-bottom:6px">App (web, insets de iPhone; guías rosas = safe area)</figcaption>
        <div style="position:relative;width:393px;height:852px">
          <img src="${img(app)}" style="width:393px;height:852px;display:block">${OVERLAY}</div></figure>
    </div></body></html>`;
  await withPage({ width: 393 * 2 + 24 + 32, height: 852 + 80 }, async (page) => {
    await page.setContent(html);
    await page.screenshot({ path: out, fullPage: true });
  });
  console.log(out);
}

/** Panel (desktop) screens: the app at <w> × <h> from a URL, e.g. the web preview. */
async function shot(url, w, h, out) {
  await withPage({ width: Number(w), height: Number(h) }, async (page) => {
    await page.goto(url, { waitUntil: 'networkidle' });
    await page.waitForTimeout(600);
    await page.screenshot({ path: out });
  });
  console.log(out);
}

/** Desktop artboards draw a 40 px fake browser bar on top: `skip` crops it so both are the page. */
async function deskside(design, app, out, w, h, skip = '40', title = '') {
  const img = (p) => 'data:image/png;base64,' + fs.readFileSync(p).toString('base64');
  const W = Number(w);
  const H = Number(h);
  const html = `<!doctype html><html><body style="margin:0;background:#2a2a2e;font:14px Helvetica,sans-serif;color:#ddd">
    <div style="padding:12px 16px">${title}</div>
    <div style="display:flex;flex-direction:column;gap:16px;padding:0 16px 16px">
      <figure style="margin:0"><figcaption style="padding-bottom:6px">Diseño</figcaption>
        <div style="width:${W}px;height:${H}px;overflow:hidden"><img src="${img(design)}"
          style="display:block;margin-top:-${Number(skip)}px"></div></figure>
      <figure style="margin:0"><figcaption style="padding-bottom:6px">App (web)</figcaption>
        <img src="${img(app)}" style="width:${W}px;height:${H}px;display:block"></figure>
    </div></body></html>`;
  await withPage({ width: W + 32, height: H * 2 + 120 }, async (page) => {
    await page.setContent(html);
    await page.screenshot({ path: out, fullPage: true });
  });
  console.log(out);
}

const [cmd, ...args] = process.argv.slice(2);
const run = { list, board, side, shot, deskside }[cmd];
if (!run) {
  console.error('Usage: compare.cjs list|board|side … (see the header of this file)');
  process.exit(1);
}
run(...args).catch((e) => {
  console.error(e.message);
  process.exit(1);
});
