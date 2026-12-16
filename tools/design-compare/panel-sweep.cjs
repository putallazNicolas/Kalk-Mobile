#!/usr/bin/env node
/**
 * Barrido del panel con contenido extremo: 30 alumnos, una rutina de 6 días × 10 ejercicios con nombres
 * largos y un comentario largo, a 1440 y a 1024. Una captura por pantalla y ancho, y un chequeo
 * automático de desborde (scroll horizontal de la página o elementos que se salen de la ventana).
 * Uso: node tools/design-compare/panel-sweep.cjs <urlBase> <carpetaDeSalida>
 * La app tiene que estar servida (tools/web-preview/serve.js) desde un export web.
 */
const { chromium } = require('/opt/node-tools/node_modules/playwright');
const fs = require('fs');

const [base, out] = process.argv.slice(2);
if (!base || !out) {
  console.error('uso: panel-sweep.cjs <urlBase> <carpeta>');
  process.exit(2);
}
fs.mkdirSync(out, { recursive: true });

const LONG_TITLE = 'Programa de fuerza e hipertrofia de invierno';
const DAYS = [
  'Piernas A con énfasis en cuádriceps',
  'Torso A',
  'Piernas B',
  'Torso B',
  'Brazos y hombros',
  'Cuerpo completo y core',
];
const EXERCISES = [
  'Sentadilla',
  'Peso muerto rumano',
  'Press banca',
  'Remo con barra',
  'Press militar',
  'Sentadilla frontal',
  'Hip thrust',
  'Press banca inclinado',
  'Press banca agarre cerrado',
  'Elevación de talones en prensa',
];
const LONG_COMMENT =
  'Muy buena sesión, se nota el trabajo de las últimas semanas. En la sentadilla bajá un poco más controlado y cuidá que las rodillas sigan la línea de los pies; el jueves probá 102,5 en las tres series y si sale bien con la técnica de hoy, el lunes subimos otra vez. En el remo, ojo con el balanceo del torso: mejor menos kilos y más limpio. ' +
  'Descansá bien, tomá agua y avisame cómo amanece la espalda mañana.';

const pause = (p, ms = 350) => p.waitForTimeout(ms);
const results = [];

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 860 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));

  const enter = async (label) => {
    await page.getByLabel(label, { exact: true }).first().focus();
    await page.keyboard.press('Enter');
    await pause(page);
  };
  const overflow = () =>
    page.evaluate(() => {
      const bad = [];
      const w = window.innerWidth;
      if (document.documentElement.scrollWidth > w + 1)
        bad.push('la página hace scroll horizontal');
      const scrolls = (el) => {
        for (let n = el.parentElement; n; n = n.parentElement) {
          const o = getComputedStyle(n).overflowX;
          if ((o === 'auto' || o === 'scroll' || o === 'hidden') && n.scrollWidth > n.clientWidth)
            return true;
        }
        return false;
      };
      for (const el of document.querySelectorAll('body *')) {
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        if (r.right > w + 1 && !scrolls(el)) {
          bad.push(
            `${el.tagName.toLowerCase()} «${(el.innerText || el.getAttribute('aria-label') || '').slice(0, 40)}» se sale ${Math.round(r.right - w)} px`,
          );
          if (bad.length > 5) break;
        }
      }
      return bad;
    });
  let n = 0;
  const check = async (name, width) => {
    n += 1;
    // Cada captura arranca arriba y a la izquierda (el teclado deja los scrolls donde quedó el cursor).
    await page.evaluate(() => {
      for (const el of document.querySelectorAll('*')) {
        if (el.scrollTop > 0) el.scrollTop = 0;
        if (el.scrollLeft > 0) el.scrollLeft = 0;
      }
    });
    await pause(page, 150);
    const bad = await overflow();
    await page.screenshot({ path: `${out}/${String(n).padStart(2, '0')}-${name}-${width}.png` });
    results.push({ name, width, bad });
    console.log(bad.length ? 'PROBLEMA' : 'ok', name, width, bad.join(' | '));
  };
  const step = async (name, fn) => {
    try {
      await fn();
    } catch (e) {
      results.push({ name, width: '-', bad: [`no se pudo llegar: ${String(e).split('\n')[0]}`] });
      console.log('PROBLEMA', name, String(e).split('\n')[0]);
    }
  };
  const sidebar = async (label) => {
    await page
      .getByRole('link', { name: new RegExp(`^${label}`) })
      .first()
      .click()
      .catch(async () => {
        await page.getByText(label, { exact: true }).first().click();
      });
    await pause(page, 900);
  };
  const both = async (name, prepare) => {
    for (const [w, h] of [
      [1440, 860],
      [1024, 728],
    ]) {
      await page.setViewportSize({ width: w, height: h });
      await pause(page, 500);
      if (prepare) await prepare();
      await check(name, w);
    }
    await page.setViewportSize({ width: 1440, height: 860 });
    await pause(page, 400);
  };

  await page.goto(`${base}/programas?coach=muchos&status=ok`);
  await pause(page, 1800);

  // 1. La rutina extrema, armada con el teclado (como el W6).
  await enter('Programa nuevo');
  await pause(page, 1000);
  await page.keyboard.type(LONG_TITLE);
  await page.keyboard.press('Enter');
  await pause(page);
  for (const [i, day] of DAYS.entries()) {
    if (i > 0) await enter('Agregar día');
    await page.keyboard.type(day);
    await page.keyboard.press('Enter');
    await pause(page);
    for (const ex of EXERCISES) {
      await enter(`Agregar ejercicio a ${day.slice(0, 40)}`);
      await page.keyboard.type(ex, { delay: 10 });
      await pause(page, 250);
      await page.keyboard.press('Enter');
      await pause(page, 350);
      await page.keyboard.type('4', { delay: 30 });
      await page.keyboard.press('Tab');
      await pause(page, 60);
      await page.keyboard.type('8-10', { delay: 30 });
      await page.keyboard.press('Tab');
      await pause(page, 60);
      await page.keyboard.type('102.5', { delay: 30 });
      await page.keyboard.press('Enter');
      await pause(page, 200);
    }
    console.log('día', i + 1);
  }
  await page.keyboard.press('Escape');
  await step('constructor 6 días × 10', () => both('constructor-6x10'));
  await step('constructor con panel lateral', async () => {
    await page
      .getByLabel(/^Ejercicio Press banca agarre cerrado$/)
      .first()
      .click();
    await pause(page, 500);
    await both('constructor-panel-lateral');
    await page.keyboard.press('Escape');
  });
  await step('menú del día', async () => {
    await page
      .getByLabel(/^Más opciones de Piernas A/)
      .first()
      .click();
    await pause(page, 400);
    await both('constructor-menu-dia');
    await page.keyboard.press('Escape');
  });

  // 2. Asignar con 30 alumnos y 6 días × 10 ejercicios en el ajuste.
  await step('asignar', async () => {
    await enter('Asignar a alumnos');
    await pause(page, 900);
    await both('asignar-30-alumnos');
    await page.getByLabel('Juan Pérez', { exact: true }).first().focus();
    await page.keyboard.press('Space');
    await page.getByLabel('María Fernanda González Rodríguez', { exact: true }).first().focus();
    await page.keyboard.press('Space');
    await page.getByLabel('Rocío Paz', { exact: true }).first().focus();
    await page.keyboard.press('Space');
    await enter('Siguiente');
    await pause(page, 600);
    await both('asignar-ajuste-6x10');
    await page.getByLabel('Atrás', { exact: true }).first().focus();
    await page
      .getByLabel('Cancelar', { exact: true })
      .first()
      .focus()
      .catch(() => {});
    await page.keyboard.press('Escape');
    await page
      .getByLabel('Cerrar', { exact: true })
      .first()
      .click({ timeout: 2000 })
      .catch(() => {});
    await pause(page, 500);
  });

  // 3. Las demás pantallas del panel, navegando por la barra lateral (los datos viven en memoria).
  await step('programas', async () => {
    await sidebar('Programas');
    await both('programas-lista');
  });
  await step('alumnos', async () => {
    await sidebar('Alumnos');
    await both('alumnos-30');
  });
  await step('ficha larga', async () => {
    await page.getByText('María Fernanda González Rodríguez', { exact: true }).first().click();
    await pause(page, 1400);
    await both('ficha');
    await page
      .getByLabel(/^Piernas A\./)
      .first()
      .click();
    await pause(page, 900);
    const field = page.getByTestId('comment-field').first();
    await field.click();
    await field.fill(LONG_COMMENT);
    await pause(page, 400);
    await both('ficha-comentario-largo');
    await page.keyboard.press('Control+Enter');
    await pause(page, 900);
    await both('ficha-comentario-enviado');
  });

  // 4. Pantallas con otros datos de la vista previa (cada goto reinicia la memoria).
  await step('invitaciones', async () => {
    await page.goto(`${base}/invitaciones?coach=muchas&status=ok`);
    await pause(page, 1800);
    await both('invitaciones-30');
    await page.getByText('Invitar alumno', { exact: true }).first().click();
    await pause(page, 900);
    await both('invitar-dialogo');
    await page.keyboard.press('Escape');
  });
  await step('sin conexión', async () => {
    await page.goto(`${base}/alumnos?coach=muchos&status=sinSenal`);
    await pause(page, 1800);
    await both('alumnos-sin-conexion');
  });
  await step('login', async () => {
    await page.goto(`${base}/`);
    await pause(page, 1800);
    await both('login');
  });

  await browser.close();
  fs.writeFileSync(`${out}/resultado.json`, JSON.stringify(results, null, 2));
  if (errors.length) console.log('PAGEERRORS', errors.slice(0, 3));
  console.log(results.filter((r) => r.bad.length).length, 'con problemas de', results.length);
})();
