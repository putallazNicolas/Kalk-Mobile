const { chromium, devices } = require(process.env.PLAYWRIGHT || 'playwright');
const out = process.argv[2];
require('fs').mkdirSync(out, { recursive: true });
(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({
    ...devices['iPhone 14 Pro'],
    viewport: { width: 393, height: 852 },
  });
  const page = await ctx.newPage();
  const log = [];
  page.on('pageerror', (e) => log.push('pageerror: ' + e.message));
  const shot = async (n) => {
    await page.waitForTimeout(900);
    await page.screenshot({ path: `${out}/${n}.png` });
    log.push('shot ' + n);
  };
  const button = (name) => page.getByRole('button', { name, exact: false }).first();
  const tab = (name) => page.getByText(name, { exact: true }).last();
  const visible = (loc) => loc.filter({ visible: true });
  const has = async (text) => (await visible(page.getByText(text, { exact: false })).count()) > 0;
  const hasLabel = async (re) => (await visible(page.getByLabel(re)).count()) > 0;
  // On web the chip has no aria-checked: "on" is drawn with its ✓ icon.
  const chipOn = async (name) =>
    (await visible(page.getByRole('switch', { name })).first().locator('svg').count()) > 0;
  const check = async (what, ok) => log.push(`${ok ? 'PASS' : 'FAIL'} ${what}`);
  try {
    await page.goto(process.env.URL || 'http://localhost:8199/', { waitUntil: 'networkidle' });
    await page.waitForTimeout(3000);
    // 01 Perfil: switch on, Straps and Muñequeras.
    await tab('Perfil').click();
    await page.waitForTimeout(800);
    await page.getByLabel('Accesorios por serie').first().click();
    await page.waitForTimeout(600);
    await page.getByLabel('Straps', { exact: true }).first().click();
    await page.getByLabel('Muñequeras', { exact: true }).first().click();
    await page.waitForTimeout(600);
    await page.getByText('2 elegidos').first().scrollIntoViewIfNeeded();
    await check('Perfil: 2 elegidos', await has('2 elegidos'));
    await shot('01-perfil');
    // Routine with Jalón al pecho.
    await tab('Hoy').click();
    await page.waitForTimeout(800);
    await button('Armá tu primera rutina').click();
    await page.getByRole('textbox').first().fill('Espalda');
    await page.getByRole('textbox').first().blur();
    await button('Agregar día').click();
    await page.getByRole('textbox').first().fill('Tirón');
    await page.getByRole('textbox').first().blur();
    await button('Agregar ejercicio').click();
    await page.getByText('Jalón al pecho', { exact: true }).first().click();
    await button('Agregar (1)').click();
    await page.goBack();
    await page.waitForTimeout(800);
    await page.getByRole('switch').first().click();
    await page.goBack();
    await page.waitForTimeout(800);
    await tab('Hoy').click();
    await button('Empezar').click();
    await page.waitForTimeout(2500);
    const strapsOn = await chipOn('Straps');
    const marks = await visible(page.getByLabel('Con Straps')).count();
    await check(
      `Entrenando: Straps prendido en la serie 1 (${strapsOn}) y marca en las otras 2 (${marks})`,
      strapsOn && marks === 2,
    );
    await shot('02-entrenando');
    for (const n of [1, 2]) {
      await page
        .getByLabel(new RegExp(`Kg, serie ${n}$`))
        .first()
        .fill('60');
      await page
        .getByLabel(new RegExp(`Rep.*serie ${n}$`))
        .first()
        .fill('10');
      await page
        .getByRole('checkbox', { name: new RegExp(`Completar serie ${n}$`) })
        .first()
        .click();
      await page.waitForTimeout(500);
      await page
        .getByLabel('Descartar descanso')
        .first()
        .click()
        .catch(() => {});
    }
    await page.getByRole('switch', { name: 'Straps' }).first().click();
    await page.waitForTimeout(600);
    const off = !(await chipOn('Straps'));
    const kept = await visible(page.getByLabel('Con Straps')).count();
    await check(
      `Entrenando: Straps apagado solo en la serie 3 (${off}), series 1-2 con marca (${kept})`,
      off && kept === 2,
    );
    await shot('03-serie3-sin-straps');
    await page
      .getByLabel(/Kg, serie 3$/)
      .first()
      .fill('55');
    await page
      .getByLabel(/Rep.*serie 3$/)
      .first()
      .fill('10');
    await page
      .getByRole('checkbox', { name: /Completar serie 3$/ })
      .first()
      .click();
    await page.waitForTimeout(1200);
    await page
      .getByLabel('Descartar descanso')
      .first()
      .click()
      .catch(() => {});
    await shot('04-completas');
    await page.getByRole('button', { name: 'Finalizar', exact: true }).first().click();
    await page.waitForTimeout(600);
    await page
      .getByRole('button', { name: 'Finalizar', exact: true })
      .last()
      .click({ timeout: 3000 })
      .catch(() => {});
    await page.waitForTimeout(2500);
    await check(
      `Resumen: marca STRAPS (${await page.getByLabel('Con Straps').count()}) y sección Series`,
      (await hasLabel(/^Con Straps$/)) && (await hasLabel('Series con accesorios')),
    );
    await shot('05-resumen');
    await page.getByLabel('Series con accesorios').first().scrollIntoViewIfNeeded();
    await shot('06-resumen-series');
    await page.goBack();
    await page.waitForTimeout(1000);
    await tab('Progreso').click();
    await page.waitForTimeout(2000);
    await check(
      'Progreso: Todas · Con straps · Sin straps',
      (await has('Todas')) && (await has('Con straps')) && (await has('Sin straps')),
    );
    await shot('07-progreso');
    await page.getByText('Sin straps', { exact: true }).first().click();
    await page.waitForTimeout(800);
    await check(
      'Progreso: "Sin straps" muestra 55 × 10 y no 60 × 10',
      (await has('55 × 10')) && !(await has('60 × 10')),
    );
    await shot('08-progreso-sin-straps');
    await page.getByText('Con straps', { exact: true }).first().click();
    await page.waitForTimeout(800);
    await check('Progreso: "Con straps" muestra 60 × 10', await has('60 × 10'));
    await shot('09-progreso-con-straps');
    // Switch off.
    await tab('Perfil').click();
    await page.waitForTimeout(800);
    await page.getByLabel('Accesorios por serie').first().click();
    await page.waitForTimeout(800);
    await shot('10-perfil-apagado');
    await tab('Progreso').click();
    await page.waitForTimeout(1500);
    await check(
      'Apagado: Progreso sin filtro',
      !(await has('Todas')) && !(await has('Con straps')) && !(await has('Sin straps')),
    );
    await shot('11-progreso-apagado');
    await tab('Hoy').click();
    await page.waitForTimeout(1200);
    await page
      .getByRole('button', { name: /Tirón|Día/ })
      .last()
      .click();
    await page.waitForTimeout(2000);
    await check(
      'Apagado: Resumen sin marca ni sección Series',
      !(await hasLabel(/^Con /)) && !(await hasLabel('Series con accesorios')),
    );
    await shot('12-resumen-apagado');
    await page.goBack();
    await page.waitForTimeout(1000);
    await button('Empezar').click();
    await page.waitForTimeout(2500);
    await check(
      'Apagado: Entrenando sin chips ni marcas',
      (await visible(page.getByRole('switch', { name: 'Straps' })).count()) === 0 &&
        !(await hasLabel(/^Con /)) &&
        !(await has('Straps')),
    );
    await shot('13-entrenando-apagado');
  } catch (e) {
    log.push('STEP FAILED: ' + e.message.split('\n')[0]);
    await shot('zz-fail');
  }
  console.log(log.join('\n'));
  await browser.close();
})();
