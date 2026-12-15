// Protección al cargar desde GitHub (C9) y conversión UTF-8 ↔ base64 (C12), con un GitHub simulado.
// Nunca se toca GitHub real: el token es falso y fetch está sustituido.
const H = require('./harness');
const { REPO, TODOS, ok, seccion, finalizar, cargar, tick, blobTexto, reloj, g, texto, escribir, elegir, marcar, toggle, ultimo, porId, avisos, notif, filaHist, parseCsv } = H;
const app = (trades, opts) => { const r = cargar(null, trades, opts); r.T = () => r.w.eval('trades'); return r; };   // síncrona, como en las suites
const base = H.base;
const b64 = obj => Buffer.from(JSON.stringify(obj), 'utf8').toString('base64').replace(/(.{60})/g, '$1\n');
const CLAVE = 'spy_tracker_gh_config';
const config = JSON.stringify({ owner: 'o', repo: 'r', path: 'trades.json', token: 'prueba', sha: null }); // token falso, solo para la prueba

async function caso(nombre, { local, remoto, respuesta, confirmar = () => false }) {
  const puts = [];
  const fetch = async (url, opts = {}) => {
    if ((opts.method || 'GET') === 'PUT') { if (String(url).endsWith('/trades.json')) puts.push(JSON.parse(opts.body)); return { ok: true, status: 200, json: async () => ({ content: { sha: 'nuevo' } }) }; }
    if (respuesta) return respuesta;
    return { ok: true, status: 200, json: async () => ({ content: remoto === undefined ? '' : b64(remoto), sha: 'remoto123', encoding: remoto === undefined ? 'none' : 'base64' }) };
  };
  const { w, llamadas } = cargar(null, local, { fetch, confirm: confirmar, antes: win => win.localStorage.setItem(CLAVE, config) });
  await tick(120);
  return { w, llamadas, puts, T: () => w.eval('trades'), indicador: w.document.getElementById('sync-indicator').textContent, backups: w.eval('listarBackupsLocales()') };
}

(async () => {
  // ───────── C12 ─────────
  {
    const { w } = cargar(null, []);
    await tick(80);
    const textos = ['Importado de TOS - cerrado via Stop Loss automático', '✓ EMA 9 > EMA 21 · RSI 35–70 · ñ Ñ ¿¡ «comillas»', 'emoji 🚀 café ✓✗—–', 'a', '日本語テキスト', ''];
    let bien = true;
    for (const t of textos) {
      let x = t;
      for (let i = 0; i < 5; i++) x = w.ghDecodificar(w.ghCodificar(x));
      if (x !== t) bien = false;
    }
    ok('C12: 5 ciclos guardar/cargar dejan el texto idéntico (acentos, guion largo, ✓✗, emoji, CJK)', bien);
    const notas = TODOS.slice(0, 10).map(t => ({ ...t, notas: '✓ RSI 35–70 — café ñ ' + t.notas.slice(0, 40) }));
    let arr = notas, igual = true;
    for (let i = 0; i < 3; i++) { arr = JSON.parse(w.ghDecodificar(w.ghCodificar(JSON.stringify(arr, null, 2)))); igual = igual && JSON.stringify(arr) === JSON.stringify(notas); }
    ok('C12: 3 ciclos completos con 10 registros (JSON con saltos de línea) son idénticos', igual);
    const conSaltos = Buffer.from('hola ñ', 'utf8').toString('base64').replace(/(.{2})/g, '$1\n');
    ok('C12: el base64 partido en líneas (formato GitHub) se decodifica bien', w.ghDecodificar(conSaltos) === 'hola ñ');
    let lanza = false; try { w.ghDecodificar(Buffer.from([0xc3, 0x28]).toString('base64')); } catch { lanza = true; }
    ok('C12: contenido que no es UTF-8 válido lanza error (no guarda caracteres de reemplazo)', lanza);
    // El daño de las notas viejas no es lo que hace guardar/cargar: es UTF-8 leído como latin-1.
    const danado = Buffer.from('automático', 'utf8').toString('latin1');
    ok('C12: una nota ya dañada no empeora ni se "repara" al cargar (queda igual)', w.ghDecodificar(w.ghCodificar(danado)) === danado && danado === 'automÃ¡tico');
  }

  // ───────── C9 ─────────
  const remotos = TODOS.slice(0, 18);
  let c = await caso('remoto con menos registros, usuario cancela', { local: TODOS, remoto: remotos });
  ok('C9: GitHub con 18 y local 61 → se pide confirmación', c.llamadas.confirm.length === 1, c.llamadas.confirm[0].split('\n')[0]);
  ok('C9: al cancelar, los 61 registros locales quedan intactos', c.T().length === 61 && JSON.stringify(c.T()) === JSON.stringify(TODOS));
  ok('C9: al cancelar, el indicador avisa del conflicto', c.indicador.includes('menos datos'), c.indicador);
  ok('C9: al cancelar no se escribe nada en GitHub', c.puts.length === 0);

  c = await caso('remoto con menos registros, usuario acepta', { local: TODOS, remoto: remotos, confirmar: () => true });
  ok('C9: al aceptar, los datos pasan a ser los 18 de GitHub', c.T().length === 18);
  ok('C9: al aceptar, queda una copia local con los 61 previos', c.backups.length === 1 && c.backups[0].registros === 61, JSON.stringify(c.backups));

  const viejos = TODOS.map(t => ({ ...t, editadoEn: '2026-07-21T16:49:00-04:00' }));
  const nuevos = TODOS.map((t, i) => ({ ...t, ...(i === 0 ? { editadoEn: '2026-12-05T10:00:00-05:00' } : {}) }));
  c = await caso('mismo número, remoto más antiguo', { local: nuevos, remoto: viejos });
  ok('C9: mismo número de registros pero GitHub más antiguo → se pide confirmación', c.llamadas.confirm.length === 1 && c.T().length === 61);

  const mas = TODOS.concat([{ ...TODOS[0], id: 'nuevito01', fecha: '2026-12-05', hora: '10:00' }]);
  c = await caso('remoto con más registros', { local: TODOS, remoto: mas });
  ok('C9: GitHub con más registros → se carga sin preguntar', c.llamadas.confirm.length === 0 && c.T().length === 62);
  ok('C9: …y antes se guardó copia de los 61 locales', c.backups.length === 1 && c.backups[0].registros === 61);

  c = await caso('remoto idéntico', { local: TODOS, remoto: TODOS });
  ok('C9: contenido idéntico → no pregunta ni gasta una copia', c.llamadas.confirm.length === 0 && c.backups.length === 0 && c.T().length === 61);

  c = await caso('remoto vacío', { local: TODOS, remoto: [] });
  ok('C9: GitHub con 0 registros → se pide confirmación (y al cancelar no se borra nada)', c.llamadas.confirm.length === 1 && c.T().length === 61);

  c = await caso('remoto sin contenido (>1 MB)', { local: TODOS, remoto: undefined });
  ok('C9: archivo de más de 1 MB → error claro, datos locales intactos', c.T().length === 61 && c.indicador.includes('error') && c.llamadas.confirm.length === 0, c.indicador);

  c = await caso('remoto que no es una lista', { local: TODOS, respuesta: { ok: true, status: 200, json: async () => ({ content: Buffer.from('{"ops":1}').toString('base64'), encoding: 'base64' }) } });
  ok('C9: archivo que no es una lista → error, datos locales intactos (antes se vaciaba la lista)', c.T().length === 61 && c.indicador.includes('error'));

  c = await caso('404', { local: TODOS, respuesta: { ok: false, status: 404, json: async () => ({}) } });
  ok('C9: archivo inexistente en GitHub → estado ok y datos locales intactos', c.T().length === 61 && c.indicador.includes('GitHub'));

  c = await caso('sin datos locales', { local: [], remoto: remotos });
  ok('C9: navegador sin datos → carga los de GitHub sin preguntar ni copiar', c.llamadas.confirm.length === 0 && c.T().length === 18 && c.backups.length === 0);

  // Guardar y volver a cargar por la vía real de la app (PUT + GET), con acentos
  {
    const store = {};
    const fetch = async (url, opts = {}) => {
      if ((opts.method || 'GET') === 'PUT') { store.body = JSON.parse(opts.body); return { ok: true, status: 200, json: async () => ({ content: { sha: store.body.content.length } }) }; }
      return { ok: true, status: 200, json: async () => ({ content: store.body.content, sha: 'x', encoding: 'base64' }) };
    };
    const { w } = cargar(null, TODOS, { fetch, antes: win => win.localStorage.setItem(CLAVE, config) });
    await tick(100);
    for (let i = 1; i <= 3; i++) {
      const T = () => w.eval('trades');
      T()[0].notas = `Vuelta ${i}: ✓ acentó — ñ «é» 🚀`;
      w.save(); await tick(60);
      ok(`C12/C9: ciclo ${i} por save()/loadFromGitHub() conserva el texto`, store.body.content.length > 0);
      await w.loadFromGitHub(); await tick(60);
      ok(`C12/C9: ciclo ${i} tras recargar, el texto es idéntico`, T()[0].notas === `Vuelta ${i}: ✓ acentó — ñ «é» 🚀`, T()[0].notas);
      ok(`C12/C9: ciclo ${i} tras recargar siguen los 61 registros`, T().length === 61);
    }
  }
  // Restaurar una copia desde la consola
  {
    const puts = [];
    const fetch = async (url, opts = {}) => { if ((opts.method || 'GET') === 'PUT') { if (String(url).endsWith('/trades.json')) puts.push(1); return { ok: true, status: 200, json: async () => ({ content: { sha: 's' } }) }; } return { ok: true, status: 200, json: async () => ({ content: b64(remotos), sha: 'r', encoding: 'base64' }) }; };
    const { w } = cargar(null, TODOS, { fetch, confirm: () => true, antes: win => win.localStorage.setItem(CLAVE, config) });
    await tick(120);
    const clave = w.eval('listarBackupsLocales()')[0].clave;
    ok('C9: tras aceptar la versión vieja, la copia es recuperable', w.eval('trades').length === 18);
    w.restaurarBackupLocal(clave);
    await tick(60);
    ok('C9: restaurarBackupLocal(clave) devuelve los 61 registros y los sube', w.eval('trades').length === 61 && puts.length === 1);
  }
  // Tope de copias
  {
    const store = {};
    const fetch = async (url, opts = {}) => {
      if ((opts.method || 'GET') === 'PUT') { store.n = (store.n || 0) + 1; return { ok: true, status: 200, json: async () => ({ content: { sha: String(store.n) } }) }; }
      const n = store.n || 0; return { ok: true, status: 200, json: async () => ({ content: b64(TODOS.map((t, i) => ({ ...t, notas: 'cambio ' + n + ' ' + i }))), sha: 'x', encoding: 'base64' }) };
    };
    const { w } = cargar(null, TODOS, { fetch, antes: win => win.localStorage.setItem(CLAVE, config) });
    await tick(120);
    for (let i = 0; i < 8; i++) { w.eval('trades')[0].notas = 'distinto ' + i + Math.random(); await w.loadFromGitHub(); await tick(40); }
    const b = w.eval('listarBackupsLocales()');
    ok('C9: solo se conservan las 5 copias más recientes', b.length === 5, b.length);
  }
  finalizar('Sincronización y codificación (C9, C12)');
})();
