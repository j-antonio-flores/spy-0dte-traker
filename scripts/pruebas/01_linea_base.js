// Línea base: la app carga los registros sin alterarlos y sus cifras coinciden con un cálculo independiente.
// No depende de cuántos registros haya: las cifras esperadas se calculan aquí, sin usar la app.
const fs = require('fs');
const path = require('path');
const H = require('./harness');
const { REPO, TODOS, APP_HTML, APP_ORIGINAL, ok, seccion, finalizar, cargar, tick, blobTexto } = H;

const CABECERA_CSV = ['Fecha','Cuenta','Versión estrategia','Hora entrada ET','Ticker','Tipo','Strike','Delta','Prima entrada','Prima salida','Contratos','RSI','BB Width/IV','Score','Estado','Hora cierre ET','P&L ($)','SPY entrada','SPY MFE','Delta MFE','Prima MFE est.','% camino a TP','SPY salida','ATR pts','ATR diario pts','Gap / ATR diario','Rango apertura / ATR diario','Cruces VWAP','Eficiencia','Tipo de mercado','Prima referencia','Notas'];

// Lo que la app debería mostrar, calculado aparte (sin pruebas, sin señales no tomadas)
function esperadoDe(trades) {
  const tomados  = trades.filter(t => t.decision !== 'no_tomada' && t.estado !== 'no_tomada');
  const cerrados = tomados.filter(t => t.estado !== 'abierto' && !t.esPrueba);
  const wins     = cerrados.filter(t => t.pnl > 0).length;
  const pnl      = cerrados.reduce((a, t) => a + (t.pnl || 0), 0);
  const dinero   = v => (v >= 0 ? '+$' : '-$') + Math.abs(v).toFixed(0);
  // el win rate se calcula sobre los trades CON resultado (los sin él no lo diluyen), igual que la app
  const decididos = cerrados.filter(t => t.pnl !== null && t.pnl !== undefined).length;
  return { tomados: tomados.length, cerrados: cerrados.length, wins, perdidas: decididos - wins, pnl,
           pnlTxt: dinero(pnl), capital: '$' + (2800 + pnl).toFixed(0), wr: decididos ? Math.round(wins / decididos * 100) + '%' : '—%' };
}

// Carga `trades`, comprueba dashboard, historial, informes y exportación. Devuelve el texto del CSV exportado.
async function comprobar(nombre, trades) {
  const { w, llamadas, T } = cargar(null, trades);
  await tick(250);
  const e = esperadoDe(trades);
  ok(`${nombre}: carga ${trades.length} registros sin alterarlos`, T().length === trades.length && JSON.stringify(T()) === JSON.stringify(trades));
  w.renderDashboard(); w.renderHistorial();
  const d = ['s-pnl', 's-wr', 's-wr-meta', 's-pnl-meta', 'sb-budget-val'].map(id => H.texto(w, id)).join(' | ');
  ok(`${nombre}: dashboard = P&L ${e.pnlTxt}, win rate ${e.wr}, ${e.wins}G / ${e.perdidas}P, ${e.cerrados} cerrados, capital ${e.capital}`, d === [e.pnlTxt, e.wr, `${e.wins}G / ${e.perdidas}P`, `${e.cerrados} trades cerrados`, e.capital].join(' | '), d);
  ok(`${nombre}: el historial lista los ${trades.length}`, w.document.querySelectorAll('#hist-body tr').length === trades.length);
  ['resumen', 'por-hora', 'por-mes', 'por-ticker', 'mfe', 'paper-real', 'por-version', 'regimen', 'modelo', 'comparar'].forEach(t => w.showReportTab(t));
  ok(`${nombre}: los 10 informes se renderizan sin excepciones`, llamadas.errores.length === 0, JSON.stringify(llamadas.errores).slice(0, 300));
  // al abrir solo se pide el archivo público de precios (auto-refresco); nunca la API de GitHub sin configurar
  const aApi = llamadas.fetch.filter(f => f.url.includes('api.github.com')).length;
  const aPrecios = llamadas.fetch.filter(f => f.url.includes('spy_precios.json')).length;
  ok(`${nombre}: al abrir, la única petición de red es el auto-refresco de precios (nunca la API de GitHub sin configurar)`,
     aApi === 0 && aPrecios >= 1 && aPrecios === llamadas.fetch.length, JSON.stringify(llamadas.fetch.map(f => f.url)));
  w.exportData();
  return blobTexto(w, llamadas.downloads[0]);
}

(async () => {
  seccion('Copia congelada de los 61 registros del esquema 1');
  {
    const csv = await comprobar('fixture', TODOS);
    const filas = H.parseCsv(csv);
    ok('fixture: cifras conocidas de ese conjunto (55 cerrados, 34G / 21P, 61.8 %, +$663)', JSON.stringify(esperadoDe(TODOS)) === JSON.stringify({ tomados: 61, cerrados: 55, wins: 34, perdidas: 21, pnl: 663, pnlTxt: '+$663', capital: '$3463', wr: '62%' }), JSON.stringify(esperadoDe(TODOS)));
    ok('CSV: mismas 32 columnas, en el mismo orden', JSON.stringify(Object.keys(filas[0])) === JSON.stringify(CABECERA_CSV), Object.keys(filas[0]).length + ' columnas');
    ok('CSV: una fila por registro', filas.length === TODOS.length, String(filas.length));
    if (APP_ORIGINAL) {
      const vieja = cargar(APP_ORIGINAL, TODOS);
      await tick(250);
      vieja.w.exportData();
      const csvViejo = await blobTexto(vieja.w, vieja.llamadas.downloads[0]);
      ok('CSV: idéntico byte a byte al de la app anterior', csv === csvViejo, csv.length + ' vs ' + csvViejo.length + ' bytes');
    } else console.log('      (sin APP_ORIGINAL: no se compara el CSV con la app anterior)');

    // Guardar sin tocar: cada registro viejo debe salir exactamente igual que entró
    const { w, T } = cargar(null, TODOS);
    await tick(200);
    let intactos = 0;
    for (const o of TODOS) {
      w.openEdit(o.id); w.saveEditTrade(); await tick(5);
      if (JSON.stringify(T().find(t => t.id === o.id)) === JSON.stringify(o)) intactos++;
    }
    ok('fixture: abrir y guardar cada registro sin tocar nada no lo altera', intactos === TODOS.length, `${intactos}/${TODOS.length}`);
  }

  // El trades.json real: mismas comprobaciones, con las cifras que correspondan a sus datos actuales
  const vivo = path.join(REPO, 'trades.json');
  if (process.env.APP_LIVE !== '0' && fs.existsSync(vivo)) {
    seccion('trades.json real del repositorio');
    const datos = JSON.parse(fs.readFileSync(vivo, 'utf8'));
    await comprobar('real', datos);
    const { w, T } = cargar(null, datos);
    await tick(200);
    let intactos = 0, conHistorial = 0;
    for (const o of datos) {
      const antes = JSON.stringify(o);
      try { w.openEdit(o.id); w.saveEditTrade(); await tick(5); } catch (err) { console.log('     ', String(err)); }
      const d = T().find(t => t.id === o.id);
      if (JSON.stringify(d) === antes) intactos++;
      if (d && Array.isArray(d.historial) && d.historial.length !== (o.historial || []).length) conHistorial++;
    }
    ok('real: guardar sin tocar no altera ningún registro ni les añade historial', intactos === datos.length && conHistorial === 0, `${intactos}/${datos.length} intactos, ${conHistorial} con historial nuevo`);
  }

  finalizar('Línea base');
})();
