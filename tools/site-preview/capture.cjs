// Screenshots + layout checks of the site home. Usage: node tools/site-preview/capture.cjs [baseUrl] [outDir]
// Needs `wrangler dev --port 8787` running in apps/site and playwright installed.
// If Google Fonts is unreachable (sandboxed network), set FONTS_DIR to a folder with
// barlow-latin-400-normal.woff2 and barlow-condensed-latin-600-normal.woff2 (from @fontsource):
// the Google Fonts stylesheet is then answered locally with those files.
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

const base = process.argv[2] || 'http://localhost:8787';
const out = path.resolve(process.argv[3] || 'docs/verificacion/site-proximamente');
const fontsDir = process.env.FONTS_DIR;

function localFontsCss() {
  const face = (family, weight, file) => {
    const data = fs.readFileSync(path.join(fontsDir, file)).toString('base64');
    return `@font-face{font-family:'${family}';font-weight:${weight};font-display:swap;src:url(data:font/woff2;base64,${data}) format('woff2')}`;
  };
  return (
    face('Barlow', 400, 'barlow-latin-400-normal.woff2') +
    face('Barlow Condensed', 600, 'barlow-condensed-latin-600-normal.woff2')
  );
}

const shots = [
  { name: 'home-393x852', w: 393, h: 852 },
  { name: 'home-360x800', w: 360, h: 800 },
  { name: 'home-1440x900', w: 1440, h: 900 },
  { name: 'home-393x852-reduced-motion', w: 393, h: 852, reducedMotion: 'reduce' },
];

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch();
  let failed = false;
  for (const s of shots) {
    const ctx = await browser.newContext({
      viewport: { width: s.w, height: s.h },
      deviceScaleFactor: 1,
      reducedMotion: s.reducedMotion || 'no-preference',
      // The local fonts are data: URLs, which the page CSP (fonts.gstatic.com only) would block.
      bypassCSP: Boolean(fontsDir),
    });
    if (fontsDir) {
      await ctx.route('https://fonts.googleapis.com/**', (route) =>
        route.fulfill({ contentType: 'text/css', body: localFontsCss() }),
      );
    }
    const page = await ctx.newPage();
    await page.goto(base + '/', { waitUntil: 'load' }).catch(() => page.goto(base + '/'));
    await page.waitForTimeout(700);
    const r = await page.evaluate(() => {
      const box = (el) => el.getBoundingClientRect();
      const main = box(document.querySelector('main'));
      const kids = [...document.querySelectorAll('main > *')].map(box);
      const top = Math.min(...kids.map((b) => b.top));
      const bottom = Math.max(...kids.map((b) => b.bottom));
      const footer = box(document.querySelector('footer'));
      return {
        noHScroll: document.documentElement.scrollWidth <= innerWidth,
        contact: box(document.querySelector('.contact a')).height,
        privacy: box(document.querySelector('footer a')).height,
        centeredX: Math.max(...kids.map((b) => Math.abs(b.left + b.width / 2 - innerWidth / 2))),
        vOffset: Math.abs(top - (innerHeight - footer.height - bottom) - 0),
        footerAtBottom:
          Math.abs(footer.bottom - Math.max(innerHeight, document.documentElement.scrollHeight)) <=
          1,
        mainBottomVsFooter: main.bottom <= footer.top + 1,
        animation: getComputedStyle(document.body).animationName,
      };
    });
    const ok =
      r.noHScroll &&
      r.contact >= 44 &&
      r.privacy >= 44 &&
      r.footerAtBottom &&
      r.mainBottomVsFooter &&
      r.centeredX <= 1;
    if (!ok) failed = true;
    console.log(s.name, ok ? 'OK' : 'FAIL', JSON.stringify(r));
    await page.screenshot({ path: path.join(out, s.name + '.png'), fullPage: true });
    await ctx.close();
  }
  await browser.close();
  process.exit(failed ? 1 : 0);
})();
