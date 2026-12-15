#!/usr/bin/env node
// Corre todas las pruebas de la app, cada una en su propio proceso.
//
//   npm install --prefix /tmp/jsdom jsdom
//   NODE_PATH=/tmp/jsdom/node_modules node scripts/pruebas_app.js
//
// Opcionales (variables de entorno):
//   APP_HTML      ruta de la app a probar (por defecto index.html del repo)
//   APP_ORIGINAL  ruta de la app anterior, para comparar el CSV exportado byte a byte
//   APP_LIVE=0    omite la comprobación sobre el trades.json real
//   SOLO=04       corre solo la suite cuyo nombre empiece así
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const dir = path.join(__dirname, 'pruebas');
const suites = fs.readdirSync(dir).filter(f => /^\d\d_.*\.js$/.test(f)).sort()
  .filter(f => !process.env.SOLO || f.startsWith(process.env.SOLO));
if (!suites.length) { console.error('No hay suites que coincidan con SOLO=' + process.env.SOLO); process.exit(2); }

const resultados = [];
for (const f of suites) {
  if (suites.length > 1) console.log(`\n━━━━━━━━━━ ${f} ━━━━━━━━━━`);
  const r = spawnSync(process.execPath, [path.join(dir, f)], { stdio: 'inherit', env: process.env });
  resultados.push({ f, codigo: r.status });
}
if (suites.length > 1) {
  console.log('\n━━━━━━━━━━ Resumen ━━━━━━━━━━');
  resultados.forEach(x => console.log(`${x.codigo === 0 ? 'ok   ' : 'FALLA'} ${x.f}`));
  const mal = resultados.filter(x => x.codigo !== 0).length;
  console.log(mal ? `\n${mal} suite(s) con fallos` : '\ntodas las suites en verde');
  process.exit(mal ? 1 : 0);
}
process.exit(resultados[0] ? resultados[0].codigo : 2);
