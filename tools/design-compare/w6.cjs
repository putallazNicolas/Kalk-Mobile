#!/usr/bin/env node
/**
 * W6 de punta a punta con el teclado: arma una rutina de 4 días y la asigna a 3 alumnos con un ajuste.
 * Uso: node tools/design-compare/w6.cjs <urlBase> <carpetaDeSalida> [ancho=1440] [alto=860]
 * La app tiene que estar servida (tools/web-preview/serve.js) desde un export web. Usa los datos de
 * la vista previa (`?coach=muchos&status=ok`). Deja una captura por paso y falla si algo no aparece.
 */
const { chromium } = require('/opt/node-tools/node_modules/playwright');
const fs = require('fs');

const [base, out, w = '1440', h = '860'] = process.argv.slice(2);
if (!base || !out) {
  console.error('uso: w6.cjs <urlBase> <carpeta> [ancho] [alto]');
  process.exit(2);
}
fs.mkdirSync(out, { recursive: true });

const DAYS = [
  ['Piernas A', ['Sentadilla', 'Peso muerto rumano']],
  ['Torso A', ['Press banca', 'Remo con barra']],
  ['Piernas B', ['Sentadilla frontal', 'Hip thrust']],
  ['Torso B', ['Press banca inclinado', 'Dominadas']],
];
const STUDENTS = ['Juan Pérez', 'Tomás Sosa', 'Camila Ruiz'];
const pause = (p, ms = 350) => p.waitForTimeout(ms);

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: +w, height: +h } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  let n = 0;
  const shot = async (name) => {
    n += 1;
    await page.screenshot({ path: `${out}/${String(n).padStart(2, '0')}-${name}.png` });
    console.log('ok', n, name);
  };
  // Solo teclado: se enfoca el control y se aprieta Enter (nada de clics).
  const enter = async (label) => {
    await page.getByLabel(label, { exact: true }).first().focus();
    await page.keyboard.press('Enter');
    await pause(page);
  };

  await page.goto(`${base}/programas?coach=muchos&status=ok`);
  await pause(page, 1800);
  await shot('lista');
  await enter('Programa nuevo');
  await pause(page, 1000);
  await page.keyboard.type('Fuerza 4 días');
  await shot('titulo');
  await page.keyboard.press('Enter'); // crea el primer día
  await pause(page);

  for (const [i, [day, exercises]] of DAYS.entries()) {
    if (i > 0) await enter('Agregar día');
    await page.keyboard.type(day);
    await page.keyboard.press('Enter');
    await pause(page);
    for (const ex of exercises) {
      await enter(`Agregar ejercicio a ${day}`);
      await page.keyboard.type(ex, { delay: 20 });
      await pause(page);
      await page.keyboard.press('Enter'); // elige el primero de la lista
      await pause(page, 500);
      await page.keyboard.type('4', { delay: 40 });
      await page.keyboard.press('Tab');
      await pause(page, 80);
      await page.keyboard.type('8', { delay: 40 });
      await page.keyboard.press('Tab');
      await pause(page, 80);
      await page.keyboard.type('60', { delay: 40 });
      await page.keyboard.press('Enter');
      await pause(page);
    }
    await shot(`dia-${i + 1}`);
  }

  await page.keyboard.press('Escape');
  await shot('rutina-armada');
  await enter('Asignar a alumnos');
  await pause(page, 900);
  await shot('asignar-alumnos');
  for (const s of STUDENTS) {
    await page.getByLabel(s, { exact: true }).first().focus();
    await page.keyboard.press('Space');
    await pause(page, 150);
    console.log(
      'tras Space:',
      await page
        .getByText(/ELEGIDO/)
        .first()
        .innerText(),
    );
  }
  await shot('asignar-elegidos');
  await enter('Siguiente');
  await pause(page, 500);
  // Un ajuste por alumno: -10% para el segundo.
  await page.getByLabel(`Porcentaje para ${STUDENTS[1]}`, { exact: true }).focus();
  await page.keyboard.type('-10%');
  await page.keyboard.press('Enter');
  await pause(page);
  await shot('asignar-ajuste');
  await enter('Asignar a 3 alumnos');
  await pause(page, 900);
  await shot('asignado');
  const done = await page.getByText('Asignado', { exact: true }).count();
  await browser.close();
  if (errors.length) console.log('PAGEERRORS', errors.slice(0, 3));
  if (!done) {
    console.error('FALLO: no aparece «Asignado»');
    process.exit(1);
  }
  console.log('W6 OK');
})();
