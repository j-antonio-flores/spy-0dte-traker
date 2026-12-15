// Banco de pruebas de la app (index.html) sin navegador: jsdom + sustitutos de Chart, canvas, fetch, confirm y
// descargas. jsdom NO es necesario para usar la app; solo para estas pruebas.
//
//   npm install --prefix /tmp/jsdom jsdom
//   NODE_PATH=/tmp/jsdom/node_modules node scripts/pruebas_app.js
//
// Variables de entorno opcionales:
//   APP_HTML      ruta de la app a probar (por defecto index.html del repo)
//   APP_ORIGINAL  ruta de la app anterior, para comparar el CSV exportado byte a byte
//   APP_LIVE=0    omite la comprobación sobre el trades.json real
const fs = require('fs');
const path = require('path');
let jsdom;
try { jsdom = require('jsdom'); }
catch (e) {
  console.error('Falta jsdom. Instálalo fuera del repo y apunta NODE_PATH:\n  npm install --prefix /tmp/jsdom jsdom\n  NODE_PATH=/tmp/jsdom/node_modules node scripts/pruebas_app.js');
  process.exit(2);
}
const { JSDOM, VirtualConsole } = jsdom;

const REPO = path.resolve(__dirname, '..', '..');
const APP_HTML = process.env.APP_HTML || path.join(REPO, 'index.html');
const APP_ORIGINAL = process.env.APP_ORIGINAL ? path.resolve(process.env.APP_ORIGINAL) : null;
// Copia congelada de los 61 registros del esquema 1 (trades.json tal estaba el 2026-12-05). Las pruebas con
// valores concretos usan esta copia: siguen valiendo aunque el trades.json real cambie o se migre.
const TODOS = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'trades_esquema1_61.json'), 'utf8'));

/* ── aserciones ── */
let fallos = 0;
function ok(nombre, cond, detalle = '') {
  if (!cond) fallos++;
  console.log((cond ? 'ok   ' : 'FALLA') + ' ' + nombre + (detalle !== '' ? '  [' + String(detalle).replace(/\s+/g, ' ').slice(0, 260) + ']' : ''));
}
const seccion = t => console.log('\n── ' + t);
function finalizar(nombre) {
  console.log(fallos ? `\n${nombre}: ${fallos} FALLA(S)` : `\n${nombre}: todo ok`);
  process.exit(fallos ? 1 : 0);
}

/* ── carga de la app ── */
// Carga la app con `trades` sembrados en localStorage. Devuelve { w, llamadas, T }, donde T() da el array de
// trades en memoria (es una variable `let` del script: no cuelga de window, se lee con eval global).
function cargar(htmlPath, trades, opciones = {}) {
  const html = fs.readFileSync(htmlPath || APP_HTML, 'utf8');
  const llamadas = { fetch: [], confirm: [], downloads: [], errores: [] };
  const vc = new VirtualConsole();
  vc.on('jsdomError', e => { if (!/Not implemented/.test(String(e.message))) llamadas.errores.push(String(e.detail || e.message || e)); });
  vc.on('error', (...a) => { const m = a.map(String).join(' '); if (!/Not implemented/.test(m)) llamadas.errores.push(m); });
  const dom = new JSDOM(html, {
    runScripts: 'dangerously', url: 'https://spy-test.local/app/index.html', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w) {
      if (trades !== undefined) w.localStorage.setItem('ot_0dte_trades', JSON.stringify(trades));
      w.Chart = function () { return { destroy(){}, update(){} }; };              // Chart.js no corre aquí
      w.HTMLCanvasElement.prototype.getContext = () => ({});
      w.TextEncoder = TextEncoder; w.TextDecoder = TextDecoder;                  // jsdom no los expone; todo navegador actual sí
      w.scrollTo = () => {};
      w.fetch = opciones.fetch || (async (url, opts) => { llamadas.fetch.push({ url: String(url), opts }); return { ok: false, status: 404, json: async () => ({}) }; });
      w.confirm = msg => { llamadas.confirm.push(String(msg)); return opciones.confirm ? opciones.confirm(String(msg)) : false; };
      w.alert = msg => llamadas.errores.push('alert: ' + msg);
      w.URL.createObjectURL = blob => { llamadas.downloads.push(blob); return 'blob:x'; };
      w.URL.revokeObjectURL = () => {};
      w.HTMLAnchorElement.prototype.click = function () {};
      if (opciones.antes) opciones.antes(w);
      // Reloj controlable: new Date() y Date.now() del contexto de la app devuelven window.__fijo (o la hora real si es null)
      w.eval(`(() => { const R = Date; class F extends R { constructor(...a) { if (a.length === 0) super(window.__fijo ?? R.now()); else super(...a); } static now() { return window.__fijo ?? R.now(); } } window.Date = F; })()`);
    }
  });
  const w = dom.window;
  return { w, llamadas, dom, T: () => w.eval('trades') };
}
const tick = (ms = 50) => new Promise(r => setTimeout(r, ms));
const blobTexto = (w, b) => new Promise(res => { const fr = new w.FileReader(); fr.onload = () => res(fr.result); fr.readAsText(b); });

/* ── helpers para manejar la app como lo haría un usuario ── */
async function app(trades, opciones) { const r = cargar(null, trades, opciones); await tick(100); return r; }
const reloj = (w, iso) => { w.__fijo = w.Date.parse(iso); };                  // fija «ahora» en un instante ISO
const g = (w, id) => w.document.getElementById(id);
const texto = (w, id) => { const e = g(w, id); return e ? e.textContent : null; };
function escribir(w, id, v) {                                               // el usuario escribe (input + change)
  const el = g(w, id);
  if (!el) throw new Error('no existe #' + id);
  el.value = v;
  el.dispatchEvent(new w.Event('input', { bubbles: true }));
  el.dispatchEvent(new w.Event('change', { bubbles: true }));
}
function elegir(w, id, v) { g(w, id).value = v; g(w, id).dispatchEvent(new w.Event('change', { bubbles: true })); }
function marcar(w, id, v) { g(w, id).checked = v; g(w, id).dispatchEvent(new w.Event('change', { bubbles: true })); }
function toggle(w, prefix, i) { w.document.querySelectorAll('#' + prefix + 'lista .toggle')[i].click(); }
const ultimo = A => A.T()[A.T().length - 1];
const porId = (A, id) => A.T().find(t => t.id === id);
const avisos = (w, id) => [...w.document.querySelectorAll('#' + id + ' .avisos > div')].map(d => d.textContent);
const notif = w => texto(w, 'notif');
const filaHist = (w, id) => [...w.document.querySelectorAll('#hist-body tr')].find(tr => tr.innerHTML.includes(id));
const parseCsv = textoCsv => {
  const filas = []; let fila = [], cur = '', q = false;
  for (let i = 0; i < textoCsv.length; i++) {
    const ch = textoCsv[i];
    if (ch === '"') { if (q && textoCsv[i + 1] === '"') { cur += '"'; i++; } else q = !q; }
    else if (ch === ',' && !q) { fila.push(cur); cur = ''; }
    else if (ch === '\n' && !q) { fila.push(cur); filas.push(fila); fila = []; cur = ''; }
    else cur += ch;
  }
  fila.push(cur); filas.push(fila);
  const h = filas[0];
  return filas.slice(1).filter(r => r.length === h.length && r[0] !== '').map(r => Object.fromEntries(h.map((k, i) => [k, r[i]])));
};
// Campos comunes de un trade tomado, tal como los rellena un usuario en «Nuevo Trade»
function base(w, o = {}) {
  escribir(w, 'f-fecha', o.fecha || '2026-12-08');
  escribir(w, 'f-hora', o.hora || '10:32');
  elegir(w, 'f-tipo', o.tipo || 'CALL');
  if (o.strike !== null) escribir(w, 'f-strike', o.strike ?? '615');
  if (o.delta !== null) escribir(w, 'f-delta', o.delta ?? '0.46');
  if (o.prima !== null) escribir(w, 'f-prima', o.prima ?? '1.45');
  elegir(w, 'f-estado', o.estado || 'abierto');
}

module.exports = { REPO, APP_HTML, APP_ORIGINAL, TODOS, ok, seccion, finalizar, cargar, app, tick, blobTexto,
  reloj, g, texto, escribir, elegir, marcar, toggle, ultimo, porId, avisos, notif, filaHist, parseCsv, base };
