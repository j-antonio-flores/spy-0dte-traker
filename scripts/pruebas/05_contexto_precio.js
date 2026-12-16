// Contexto calculado desde el precio de SPY dentro de la app: mismos números que scripts/spy_contexto.py, y el
// flujo con el usuario (cargar precios, importar TOS, teclear a mano, señal no tomada, modal de edición).
// Los datos de prueba están congelados en fixtures/: un lote de velas (spy_precios_min.json) y lo que da el script
// de Python para 34 instantes con ese lote (contexto_esperado.json). No hacen falta red ni Python.
const fs = require('fs');
const path = require('path');
const H = require('./harness');
const { REPO, ok, seccion, finalizar, cargar, tick, blobTexto, reloj, g, texto, escribir, elegir, ultimo, porId, notif } = H;
const app = (trades, opts) => { const r = cargar(null, trades, opts); r.T = () => r.w.eval('trades'); return r; };
const FIX = path.join(REPO, 'scripts/pruebas/fixtures');
const lote = fs.readFileSync(path.join(FIX, 'spy_precios_min.json'), 'utf8');
const esperado = JSON.parse(fs.readFileSync(path.join(FIX, 'contexto_esperado.json'), 'utf8'));
const caso = (fecha, hora) => esperado.casos.find(c => c.fecha === fecha && c.hora === hora);
const ID_CAMPO = { spyPrecioDecision: 'spy', ema9: 'ema9', ema21: 'ema21', vwap: 'vwap', rsi: 'rsi', bbWidthPct: 'bbw', regAtr: 'atr', regAtrDiario: 'atrd',
                  regGap: 'gap', regRangoAp: 'ap', regCruces: 'cruces', regEfic: 'efic', velaEstado: 'vela' };
const msDe = (w, fecha, hora) => w.msDeHoraET(fecha, hora.slice(0, 5)) + Number(hora.slice(6) || 0) * 1000;
const cargarPrecios = async w => { w.cargarArchivoPrecios(new w.File([lote], 'spy_precios.json')); await tick(200); };
const contextoEn = (w, prefijo) => Object.fromEntries(Object.entries(ID_CAMPO).map(([k, id]) => [k, g(w, prefijo + id).value]));
// Un estado de cuenta de TOS mínimo con el formato real: compra de un call el 24/11/2026, orden colocada a las 10:47:12 y
// llenada a las 10:47:40; cierre por el stop a las 10:52:40.
const csvTos = ['Account Statement for PRUEBA (Individual) since 11/24/26 through 11/24/26', '',
  'Account Order History', 'Notes,,Time Placed,Spread,Side,Qty,Pos Effect,Symbol,Exp,Strike,Type,PRICE,,TIF,Status',
  ',,11/24/26 10:47:12,SINGLE,BUY,+1,TO OPEN,SPY,24 NOV 26,720,CALL,1.50,LMT,DAY,FILLED', '',
  'Account Trade History', ',Exec Time,Spread,Side,Qty,Pos Effect,Symbol,Exp,Strike,Type,Price,Net Price,Order Type',
  ',11/24/26 10:52:40,SINGLE,SELL,-1,TO CLOSE,SPY,24 NOV 26,720,CALL,1.10,1.10,STP',
  ',11/24/26 10:47:40,SINGLE,BUY,+1,TO OPEN,SPY,24 NOV 26,720,CALL,1.50,1.50,LMT'].join('\r\n');
const registro = (id, fecha, hora, extra) => Object.assign({ id, decision: 'tomada', ticker: 'SPY', tipo: 'CALL', fecha, hora, strike: 720, delta: 0.46, prima: 1.50, contratos: 1,
  modo: 'paper', estado: 'ganancia', horaOut: '10:50', primaOut: 1.80, pnl: 30, esPrueba: false, capturas: {} }, extra || {});

(async () => {
  // ───────────────────────── Mismos números que el script ─────────────────────────
  seccion('Mismos números que el script de Python (34 instantes)');
  {
    const { w } = cargar(null, []); await tick(150);
    ok('arranque sin precios cargados: el formulario lo dice', /Sin precios de SPY cargados/.test(texto(w, 'f-precios-estado')) && g(w, 'f-ctx-ema9').value === '');
    await cargarPrecios(w);
    const P = w.eval('preciosSpy');
    ok('cargar datos/spy_precios.json: días de bolsa, velas de 15 min y estado', P.dias.length === 11 && P.dias[0] === '2026-11-11' && P.cerradas.length === 286 && /Precios de SPY cargados: del 11\/11\/2026 al 25\/11\/2026/.test(texto(w, 'f-precios-estado')), `${P.dias.length} días · ${P.cerradas.length} velas`);
    const mal = [];
    let difMax = 0, calculados = 0;
    esperado.casos.forEach(c => {
      const r = w.contextoSpyEn(msDe(w, c.fecha, c.hora), 'hora', { strike: c.strike, tipo: c.tipo });
      if (c.motivo) {
        // a las 9:30:30 aún no hay ningún minuto completo; una fecha fuera del lote la app la distingue como «fuera de rango»
        const acepta = { fuera_de_sesion: ['fuera_de_sesion', 'sin_velas_aun'], sin_velas: ['sin_velas', 'fuera_de_rango'] }[c.motivo] || [c.motivo];
        if (!acepta.includes(r.motivo)) mal.push(`${c.fecha} ${c.hora}: motivo «${r.motivo || 'se calculó'}», esperado «${c.motivo}»`);
        return;
      }
      if (!r.valores) { mal.push(`${c.fecha} ${c.hora}: no se calculó (${r.motivo})`); return; }
      calculados++;
      Object.entries(c.valores).forEach(([k, v]) => {
        const real = k === 'velaEstado' ? (r.enFormacion ? 'en_formacion' : 'cerrada') : k === 'scoreScript' ? r.score : k === 'checklistScript' ? r.detalle : r.valores[k];
        if (typeof v === 'number' && real !== null && real !== '') { const d = Math.abs(v - real); difMax = Math.max(difMax, d); if (d > 0.00011) mal.push(`${c.fecha} ${c.hora} ${k}: ${real} ≠ ${v}`); }
        else if (JSON.stringify(real) !== JSON.stringify(v)) mal.push(`${c.fecha} ${c.hora} ${k}: ${JSON.stringify(real)} ≠ ${JSON.stringify(v)}`);
      });
      if (Boolean(c.en_formacion) !== Boolean(r.enFormacion)) mal.push(`${c.fecha} ${c.hora}: vela en formación ${r.enFormacion} ≠ ${c.en_formacion}`);
    });
    ok('velas cerradas, velas en formación, límites de sesión, días sin histórico y sin mercado: mismo resultado que el script', mal.length === 0, mal.slice(0, 5).join(' | '));
    ok(`…en los ${calculados} instantes calculados, la mayor diferencia numérica es ≤ 0.0001`, difMax <= 0.00011, difMax.toExponential(2));
    const v = w.contextoSpyEn(msDe(w, '2026-11-24', '10:47:12'), 'horaOrden', { strike: 715, tipo: 'CALL' });
    ok('la app guarda el origen del instante y los minutos con que se armó la vela en curso', v.valores && v.enFormacion && v.minutosEnVela === 2, JSON.stringify([v.enFormacion, v.minutosEnVela]));
  }

  // ───────────────────────── Importar el estado de cuenta de TOS ─────────────────────────
  seccion('Al importar el estado de cuenta de TOS');
  {
    const A = app([]); const w = A.w;
    await tick(100); reloj(w, '2026-11-24T16:00:00Z');
    w.handleTosFile(new w.File([csvTos], 'prueba-AccountStatement.csv')); await tick(200);
    ok('sin precios cargados: importa el trade, no rellena el contexto y explica por qué', g(w, 'f-prima').value === '1.5' && g(w, 'f-ctx-ema9').value === '' && /Con los precios de SPY cargados/.test(texto(w, 'f-ctx-calculo')), texto(w, 'f-ctx-calculo'));
  }
  {
    const A = app([]); const w = A.w;
    await tick(100); reloj(w, '2026-11-24T16:00:00Z');
    await cargarPrecios(w);
    ok('al cargar los precios se anuncia el rango guardado en el navegador', /Precios de SPY cargados: del 11\/11\/2026 al 25\/11\/2026 \(guardados en este navegador\)/.test(notif(w)) && JSON.parse(w.localStorage.getItem('ot_0dte_precios_spy')).minutos.length === 4290, notif(w));
    w.handleTosFile(new w.File([csvTos], 'prueba-AccountStatement.csv')); await tick(200);
    const ref = caso('2026-11-24', '10:47:12');
    const dif = Object.keys(ID_CAMPO).filter(k => contextoEn(w, 'f-ctx-')[k] !== String(ref.valores[k]));
    ok('los 13 campos de contexto se rellenan solos con lo calculado para la HORA DE LA ORDEN (10:47:12), no para la del llenado (10:47:40)', dif.length === 0, dif.map(k => `${k}: ${contextoEn(w, 'f-ctx-')[k]} ≠ ${ref.valores[k]}`).join(' | '));
    ok('van en verde (calculados) y la línea de estado lo dice, con el score del script', Object.values(ID_CAMPO).every(id => g(w, 'f-ctx-' + id).classList.contains('calculado'))
       && texto(w, 'f-ctx-calculo') === `Calculado para el 24/11/2026 a las 10:47:12 ET (hora de la orden) · vela en formación · score del script: ${ref.score}/5. En verde lo calculado; puedes corregirlo.`, texto(w, 'f-ctx-calculo'));
    ok('el indicador de completitud los cuenta', texto(w, 'f-ctx-completitud') === `7 de 9 campos · régimen ${['regAtr', 'regAtrDiario', 'regGap', 'regRangoAp', 'regCruces', 'regEfic'].filter(k => ref.valores[k] !== null).length} de 6`, texto(w, 'f-ctx-completitud'));
    w.saveTrade(); await tick(80);
    const t = ultimo(A);
    ok('al guardar, el registro trae el contexto y el score del script', t.ema9 === ref.valores.ema9 && t.vwap === ref.valores.vwap && t.regCruces === ref.valores.regCruces && t.velaEstado === ref.valores.velaEstado
       && t.scoreScript === ref.valores.scoreScript && JSON.stringify(t.checklistScript) === JSON.stringify(ref.valores.checklistScript), JSON.stringify([t.ema9, t.vwap, t.scoreScript, t.checklistScript, ref.valores.checklistScript]));
    ok('…y la trazabilidad: instante, que salió de la hora de la orden, y los campos rellenados por la app',
       t.contextoCalculado.instante === ref.instante && t.contextoCalculado.instanteOrigen === 'horaOrden' && t.contextoCalculado.campos.length === 18 && t.contextoCalculado.campos.includes('spyPrecioDecision')
       && t.contextoCalculado.campos.includes('scoreScript') && /^SPY, velas de 1 min/.test(t.contextoCalculado.fuente) && Number.isFinite(Date.parse(t.contextoCalculado.calculadoEn)), JSON.stringify(t.contextoCalculado));
    const deltaEsperado = Number(w.deltaEstimadoSpy(ref.valores.spyPrecioDecision, ref.valores.regAtr, 720, 'CALL').toFixed(4));   // la app redondea a 4, como el Data Window
    ok('delta: el CSV de TOS no lo trae y la app lo estimó con el strike 720 (misma regla del script), trazado en contextoCalculado',
       t.delta === deltaEsperado && t.delta >= 0.10 && t.delta <= 0.95 && t.contextoCalculado.campos.includes('delta'), `delta=${t.delta} esperado=${deltaEsperado} campos incluye delta=${t.contextoCalculado.campos.includes('delta')}`);
    ok('precios de SPY de ejecución: al entrar = el de la decisión; al salir = el cierre del minuto de la salida de TOS (10:52:40)',
       t.spyEntryPrice === ref.valores.spyPrecioDecision && t.spyExitPrice === w.precioSalida('2026-11-24', '10:52:40') && t.contextoCalculado.campos.includes('spyEntryPrice') && t.contextoCalculado.campos.includes('spyExitPrice'),
       JSON.stringify([t.spyEntryPrice, t.spyExitPrice, w.precioSalida('2026-11-24', '10:52:40')]));
    ok('lo que no se calcula queda vacío (tendencia de 1 min, tipo de mercado)', t.tendencia1m === null && t.tipoMercado === null);
  }

  // ───────────────────────── Lo tecleado a mano ─────────────────────────
  seccion('Lo tecleado a mano se respeta');
  {
    const A = app([]); const w = A.w;
    await tick(100); reloj(w, '2026-11-24T16:00:00Z');
    await cargarPrecios(w);
    w.handleTosFile(new w.File([csvTos], 'prueba-AccountStatement.csv')); await tick(200);
    escribir(w, 'f-ctx-ema9', '999');
    ok('teclear un campo: deja de estar en verde y se respeta', g(w, 'f-ctx-ema9').value === '999' && !g(w, 'f-ctx-ema9').classList.contains('calculado') && /1 campo tecreado a mano se respetan/.test(texto(w, 'f-ctx-calculo')), texto(w, 'f-ctx-calculo'));
    escribir(w, 'f-hora', '10:53');                                  // cambia la hora de entrada: se calcula para las 10:53:00
    const ref = caso('2026-11-24', '10:53:00');
    ok('al cambiar la hora, lo calculado se recalcula para la nueva hora y lo tecleado no', g(w, 'f-ctx-ema9').value === '999' && g(w, 'f-ctx-ema21').value === String(ref.valores.ema21) && g(w, 'f-ctx-vwap').value === String(ref.valores.vwap)
       && /Calculado para el 24\/11\/2026 a las 10:53:00 ET · vela/.test(texto(w, 'f-ctx-calculo')), `${g(w, 'f-ctx-ema9').value} ${g(w, 'f-ctx-ema21').value} ${ref.valores.ema21} | ${texto(w, 'f-ctx-calculo')}`);
    escribir(w, 'f-ctx-gap', '');                                     // vaciar un campo calculado también es una decisión del usuario
    escribir(w, 'f-delta', '0.46');                                   // y teclear el delta a mano también
    escribir(w, 'f-hora', '10:45');
    ok('vaciar un campo calculado y teclear el delta a mano: no se rellenan', g(w, 'f-ctx-gap').value === '' && g(w, 'f-delta').value === '0.46' && !g(w, 'f-delta').classList.contains('calculado') && /3 campos tecreados a mano se respetan/.test(texto(w, 'f-ctx-calculo')), texto(w, 'f-ctx-calculo'));
    elegir(w, 'f-estado', 'abierto');
    w.saveTrade(); await tick(80);
    const t = ultimo(A);
    ok('al guardar, el registro distingue lo tecleado de lo calculado', t.ema9 === 999 && t.regGap === null && t.ema21 === caso('2026-11-24', '10:45:00').valores.ema21
       && !t.contextoCalculado.campos.includes('ema9') && !t.contextoCalculado.campos.includes('regGap') && !t.contextoCalculado.campos.includes('delta') && t.delta === 0.46 && t.contextoCalculado.campos.includes('ema21')
       && t.contextoCalculado.instante === '2026-11-24T10:45:00-05:00' && t.contextoCalculado.instanteOrigen === 'hora' && !('horaOrden' in t), JSON.stringify([t.ema9, t.regGap, t.contextoCalculado && t.contextoCalculado.campos]));
    ok('después de guardar el formulario empieza limpio (nada calculado arrastrado)', g(w, 'f-ctx-ema9').value !== '999' && g(w, 'f-prima').value === '' && g(w, 'f-ctx-calculo').className === 'ctx-calculo ok');
  }

  // ───────────────────────── Señal no tomada y casos sin cálculo ─────────────────────────
  seccion('Señal no tomada, y fechas para las que no se puede calcular');
  {
    const A = app([]); const w = A.w;
    await tick(100); reloj(w, '2026-11-25T16:00:00Z');
    await cargarPrecios(w);
    w.navigate('nueva');
    escribir(w, 'f-fecha', '2026-11-25'); escribir(w, 'f-hora', '10:20');
    elegir(w, 'f-estado', 'no_tomada'); elegir(w, 'f-motivo-no-tomada', 'conflicto_15_1');
    const ref = caso('2026-11-25', '10:20:00');
    const valor = (k) => { const v = ref.valores[k]; return v === null || v === undefined ? '' : String(v); };
    const dif = Object.keys(ID_CAMPO).filter(k => contextoEn(w, 'f-ctx-')[k] !== valor(k));
    ok('una señal no tomada con solo fecha y hora: el contexto se rellena para esa hora (al segundo 0)', dif.length === 0 && /Calculado para el 25\/11\/2026 a las 10:20:00 ET · vela/.test(texto(w, 'f-ctx-calculo')), dif.join(','));
    w.saveTrade(); await tick(80);
    const nt = ultimo(A);
    ok('guardada como no tomada, con su contexto y su trazabilidad (instante = hora de entrada)', nt.decision === 'no_tomada' && nt.spyPrecioDecision === ref.valores.spyPrecioDecision && nt.scoreScript === ref.valores.scoreScript
       && nt.contextoCalculado.instanteOrigen === 'hora' && A.T().length === 1 && w.closedTrades().length === 0, JSON.stringify([nt.decision, nt.spyPrecioDecision, nt.scoreScript, ref.valores.scoreScript]));
    const textos = {};
    [['2026-07-24', '10:30', 'fuera'], ['2026-11-26', '10:30', 'sin'], ['2026-11-20', '10:30', 'poco'], ['2026-11-25', '08:00', 'sesion'], ['2026-11-25', '09:30', 'primer'], ['2026-11-25', '16:30', 'cierre']]
      .forEach(([fecha, hora, clave]) => {
        escribir(w, 'f-fecha', fecha); escribir(w, 'f-hora', hora);
        textos[clave] = texto(w, 'f-ctx-calculo');                        // se lee en el momento: la siguiente escritura lo cambia
        if (clave === 'fuera') textos.fueraEstado = [g(w, 'f-ctx-ema9').value, g(w, 'f-ctx-calculo').className];
      });
    ok('fecha anterior a los precios: lo dice y no deja valores de otra fecha', /El 24\/07\/2026 está fuera de los precios cargados \(del 11\/11\/2026 al 25\/11\/2026\)/.test(textos.fuera) && textos.fueraEstado[0] === '' && textos.fueraEstado[1] === 'ctx-calculo', JSON.stringify([textos.fuera, textos.fueraEstado]));
    ok('día sin mercado, poco histórico, antes de la apertura, primer minuto y después del cierre', /El 26\/11\/2026 está fuera de los precios cargados/.test(textos.sin) && /Faltan días de histórico antes del 20\/11\/2026/.test(textos.poco)
       && /El 25\/11\/2026 a esa hora está fuera de la sesión regular/.test(textos.sesion) && /A las 09:30:00 todavía no hay ningún minuto completo/.test(textos.primer) && /^Calculado para el 25\/11\/2026 a las 16:30:00 ET · vela cerrada · score del script: \d\/5\./.test(textos.cierre), JSON.stringify(textos));
  }

  // ───────────────────────── Guardado en el navegador y archivos ─────────────────────────
  seccion('Precios guardados en el navegador, recorte y archivos que no sirven');
  {
    // Recorte a 60 días: archivo con 100 días contados desde «ahora» (menos 1 de margen): el navegador guarda los últimos 60.
    {
      const { w } = app([]); await tick(100);
      const ahora = Math.floor(w.Date.now() / 1000);
      const cienDias = { fuente: 'prueba', minutos: Array.from({ length: 100 }, (_, k) => [ahora - (100 - k) * 86400, 1, 1, 1, 1, 1]), diarias: [] };
      w.cargarArchivoPrecios(new w.File([JSON.stringify(cienDias)], 'spy_precios.json')); await tick(200);
      const almacen = JSON.parse(w.localStorage.getItem('ot_0dte_precios_spy'));
      // las que el navegador debe conservar: las mismas que filtraría con su corte (comparación en coma flotante incluida)
      const esperadas = cienDias.minutos.filter(f => f[0] >= w.Date.now() / 1000 - 60 * 86400).length;
      ok('de un archivo con 100 días, el navegador guarda solo los últimos 60', almacen.minutos.length === esperadas && esperadas >= 55 && esperadas <= 60 && /guardados en este navegador\)/.test(notif(w)), `${almacen.minutos.length} de ${esperadas} esperadas · ${notif(w)}`);
    }
    // Velas todas fuera de la sesión (medianoche UTC = tarde/noche del día anterior en ET): 0 días de bolsa y sin contexto.
    {
      const mediaNocheUtc = Date.UTC(2026, 8, 7) / 1000;                   // 07/09/2026 00:00 UTC (en segundos): fuera de la sesión, fecha fija
      const fueraDeSesion = { fuente: 'prueba', minutos: Array.from({ length: 30 }, (_, k) => [mediaNocheUtc - k * 86400, 1, 1, 1, 1, 1]), diarias: [] };
      const { w } = app([]); await tick(100);
      w.cargarArchivoPrecios(new w.File([JSON.stringify(fueraDeSesion)], 'spy_precios.json')); await tick(200);
      ok('un archivo con velas todas fuera de la sesión: 0 días de bolsa y sin contexto que calcular', w.eval('preciosSpy.dias.length') === 0 && w.eval('preciosLeidos') === true && contextoEn(w, 'f-ctx-').ema9 === '' && /del 06\/09\/2026 al 08\/08\/2026/.test(notif(w)), `${w.eval('preciosSpy.dias.length')} días · ${notif(w)}`);
    }
    // Un archivo que no es el de precios: avisa y no toca lo guardado.
    {
      const { w } = app([]); await tick(100);
      const bueno = JSON.parse(fs.readFileSync(path.join(FIX, 'spy_precios_min.json'), 'utf8'));
      w.cargarArchivoPrecios(new w.File([lote], 'spy_precios.json')); await tick(200);
      w.cargarArchivoPrecios(new w.File(['{"hola": 1}'], 'otro.json')); await tick(150);
      const almacen = JSON.parse(w.localStorage.getItem('ot_0dte_precios_spy'));
      ok('un archivo que no es el de precios: avisa y no toca lo guardado', /Ese archivo no sirve/.test(notif(w)) && almacen.minutos.length === bueno.minutos.length && w.eval('preciosSpy.dias.length') === 11, `${almacen.minutos.length} · ${notif(w)}`);
    }
  }
  // ───────────────────────── Modal de edición ─────────────────────────
  seccion('Modal de edición: «Calcular desde el precio»');
  {
    const vacio = registro('e_vacio', '2026-11-25', '10:41'), conDato = registro('e_con_dato', '2026-11-25', '10:41', { ema9: 999 });
    const A = app([vacio, conDato]); const w = A.w;
    await tick(100); reloj(w, '2026-11-25T16:00:00Z');
    w.openEdit('e_vacio');
    w.calcularContextoEdicion();
    ok('sin precios cargados, el botón del modal dice cómo cargarlos', /Sin precios de SPY cargados: hazlo en Nuevo Trade/.test(texto(w, 'em-ctx-calculo')) && g(w, 'em-ctx-ema9').value === '', texto(w, 'em-ctx-calculo'));
    await cargarPrecios(w);
    w.calcularContextoEdicion();
    const ref = caso('2026-11-25', '10:41:00');
    const dif = Object.keys(ID_CAMPO).filter(k => ref.valores[k] !== null && contextoEn(w, 'em-ctx-')[k] !== String(ref.valores[k]));
    ok('con precios: rellena los campos vacíos con lo calculado para la hora de entrada', dif.length === 0 && /^Calculado para el 25\/11\/2026 a las 10:41:00 ET · vela en formación · score del script: \d\/5\. Campos rellenados: \d+\./.test(texto(w, 'em-ctx-calculo'))
       && g(w, 'em-ctx-ema9').classList.contains('calculado'), `${dif.join(',')} | ${texto(w, 'em-ctx-calculo')}`);
    escribir(w, 'em-hora', '11:15'); escribir(w, 'em-hora-out', '11:16');   // cambia la hora (y su salida, para no bloquear)
    ok('si cambia la hora, lo que rellenó el botón se recalcula para la nueva', g(w, 'em-ctx-ema21').value === String(caso('2026-11-25', '11:15:00').valores.ema21) && /a las 11:15:00 ET/.test(texto(w, 'em-ctx-calculo')), `${g(w, 'em-ctx-ema21').value} | ${texto(w, 'em-ctx-calculo')}`);
    w.saveEditTrade(); await tick(60);
    const d = porId(A, 'e_vacio');
    ok('al guardar: el registro trae el contexto para la hora final, el score del script y la trazabilidad', d.ema21 === caso('2026-11-25', '11:15:00').valores.ema21 && d.scoreScript === caso('2026-11-25', '11:15:00').valores.scoreScript
       && d.contextoCalculado.instante === '2026-11-25T11:15:00-05:00' && d.contextoCalculado.instanteOrigen === 'hora' && d.contextoCalculado.campos.includes('ema21') && d.contextoCalculado.campos.includes('scoreScript'), JSON.stringify([d.ema21, d.scoreScript, d.contextoCalculado]));
    w.openEdit('e_vacio');
    ok('al reabrir, el modal muestra el bloque «Contexto calculado desde el precio de SPY» con el instante', /Contexto calculado desde el precio de SPY/.test(texto(w, 'edit-modal-body')) && /25\/11\/2026 11:15:00 ET \(hora de entrada, al minuto\)/.test(texto(w, 'edit-modal-body')));
    w.closeModal();
    w.openEdit('e_con_dato');                                         // sin contexto: solo se rellenan los vacíos
    g(w, 'em-ctx-ema21').value = '111';                               // un valor que ya estaba
    w.calcularContextoEdicion();
    ok('no pisa lo que ya tenía el registro: ni su ema9 ni el ema21 que había', g(w, 'em-ctx-ema9').value === '999' && g(w, 'em-ctx-ema21').value === '111' && !g(w, 'em-ctx-ema9').classList.contains('calculado')
       && g(w, 'em-ctx-vwap').classList.contains('calculado'), `${g(w, 'em-ctx-ema9').value} ${g(w, 'em-ctx-ema21').value}`);
    w.saveEditTrade(); await tick(60);
    const c = porId(A, 'e_con_dato');
    ok('la trazabilidad lista solo lo que rellenó el botón', c.ema9 === 999 && c.ema21 === 111 && !c.contextoCalculado.campos.includes('ema9') && !c.contextoCalculado.campos.includes('ema21') && c.contextoCalculado.campos.includes('vwap'), JSON.stringify(c.contextoCalculado.campos));
    w.openEdit('e_con_dato'); w.saveEditTrade(); await tick(60);
    ok('guardar sin tocar después no altera el registro', JSON.stringify(porId(A, 'e_con_dato')) === JSON.stringify(c));
  }

  // ───────────────────────── Auto-refresco desde el repo ─────────────────────────
  seccion('Auto-refresco de precios desde GitHub raw al abrir la app');
  {
    // un paquete con tres velas del 11/12 (10:45–10:47 ET = 15:45–15:47 UTC): la app debe bajarlo sola al arrancar
    const seg = h => Date.UTC(2026, 11, 24, 15, h - 10) / 1000;
    const paquete = { fuente: 'prueba', version: 1, actualizado: '2026-12-15T20:00:00-05:00',
                      minutos: [[seg(45), 1, 1, 1, 1, 1], [seg(46), 1, 1, 1, 1, 1], [seg(47), 1, 1, 1, 1, 1]], diarias: [] };
    const fetchRepo = async url => url.includes('spy_precios.json')
      ? { ok: true, json: async () => paquete }
      : { ok: false, json: async () => ({}) };
    const A = app([], { fetch: fetchRepo }); const w = A.w;
    await tick(400);
    ok('al abrir la app baja los precios del repo solo y los guarda en el navegador',
       w.eval('preciosLeidos') === true && w.eval('preciosSpy.dias.length') === 1
       && JSON.parse(w.localStorage.getItem('ot_0dte_precios_spy')).minutos.length === 3
       && /Precios de SPY cargados/.test(texto(w, 'f-precios-estado')), texto(w, 'f-precios-estado'));
    const r = w.contextoSpyEn(msDe(w, '2026-12-24', '10:47'), 'hora');
    // el lote de prueba solo trae 1 día de velas: los indicadores necesitan 8 días previos, así que aquí se espera
    // el motivo «poco histórico» — basta para probar que los precios bajados solos quedaron listos y usables
    ok('…y con esos precios calcula (o explica por qué no puede) sin cargar nada a mano', r && (r.valores || r.motivo === 'poco_historico'), JSON.stringify(r.motivo || 'ok'));
    // si lo del navegador ya está al día, no avisa ni re-escribe
    const A2 = app([], { fetch: fetchRepo, antes: win => win.localStorage.setItem('ot_0dte_precios_spy', JSON.stringify(paquete)) });
    await tick(400);
    const antes = A2.w.localStorage.getItem('ot_0dte_precios_spy');
    await tick(100);
    ok('si lo guardado ya está al día, no re-descarga', A2.w.localStorage.getItem('ot_0dte_precios_spy') === antes);
    // sin red: se queda con lo que haya
    const A3 = app([], { fetch: async () => { throw new TypeError('sin red'); }, antes: win => win.localStorage.setItem('ot_0dte_precios_spy', JSON.stringify(paquete)) });
    await tick(400);
    ok('sin red: se queda con los precios del navegador sin romper nada', A3.w.eval('preciosSpy.dias.length') === 1);
  }

  // ───────────────────────── Stop por MARK-20% (formato de cuentas nuevas de TOS) ─────────────────────────
  seccion('Formato MARK del disparador del stop');
  {
    const csv = ['Account Order History', 'Notes,,Time Placed,Spread,Side,Qty,Pos Effect,Symbol,Exp,Strike,Type,PRICE,,TIF,Status',
      ',,12/15/26 11:01:58,SINGLE,BUY,+1,TO OPEN,SPY,15 DEC 26,693,PUT,~,MKT,DAY,FILLED',
      ',,12/15/26 11:01:58,SINGLE,SELL,-1,TO CLOSE,SPY,15 DEC 26,693,PUT,TRG+10.00%,LMT,DAY,CANCELED',
      ',,,TRG BY #1009017320885,,,,,,,,1.83,LMT,,',
      ',,,OCO #1009017320886,,,,,,,,,,,',
      ',,12/15/26 11:01:58,SINGLE,SELL,-1,TO CLOSE,SPY,15 DEC 26,693,PUT,~,MKT,DAY,FILLED',
      ',,,TRG BY #1009017320885,,,,,,,,MARK-20.00%,TR,MARK,',
      ',,,OCO #1009017320886,,,,,,,,1.38,STP,,', '',
      'Account Trade History',
      ',Exec Time,Spread,Side,Qty,Pos Effect,Symbol,Exp,Strike,Type,Price,Net Price,Order Type',
      ',12/15/26 11:01:58,SINGLE,BUY,+1,TO OPEN,SPY,15 DEC 26,693,PUT,1.72,1.72,MKT'].join('\r\n');
    const { w } = cargar(null, []); await tick(100);
    const r = w.eval('parseTosCsv(' + JSON.stringify(csv) + ')');
    const t = r.trades[0];
    ok('disparador MARK-20% del stop: slPct 20 y slPrecio 1.38 (como TRG-20%)', t && t.slPct === 20 && t.slPrecio === 1.38 && t.tpPct === 10 && t.tpPrecio === 1.83, t && JSON.stringify([t.slPct, t.slPrecio, t.tpPct, t.tpPrecio]));
  }

  finalizar('Contexto calculado desde el precio');
})();
