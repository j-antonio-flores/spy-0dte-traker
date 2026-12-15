// Captura de datos para el modelo (C1–C8, C10, C11, C13). Maneja el formulario y el modal de edición como lo
// haría un usuario, sobre la copia congelada de los 61 registros del esquema 1.
const fs = require('fs');
const path = require('path');
const H = require('./harness');
const { REPO, TODOS, ok, seccion, finalizar, cargar, tick, blobTexto, reloj, g, texto, escribir, elegir, marcar, toggle, ultimo, porId, avisos, notif, filaHist, parseCsv } = H;
const app = (trades, opts) => { const r = cargar(null, trades, opts); r.T = () => r.w.eval('trades'); return r; };   // síncrona, como en las suites
const base = H.base;
(async () => {
  // ───────────────────────── Trade tomado completo ─────────────────────────
  seccion('Trade tomado completo, capturado en vivo (C2 C3 C4 C5 C8 C11)');
  {
    const A = app([]); const w = A.w;
    await tick(100); reloj(w, '2026-12-08T15:40:00Z'); w.navigate('nueva');   // martes 10:40 ET
    ok('C5: al abrir el formulario con la hora actual propone origen «en vivo»', g(w, 'f-origen').value === 'en_vivo', g(w, 'f-origen').value);
    base(w);
    ok('C5: fecha «hoy» prellenada en ET (10:40, no 15:40 UTC)', g(w, 'f-fecha').value === '2026-12-08' && g(w, 'f-hora').value === '10:32', g(w, 'f-fecha').value + ' ' + g(w, 'f-hora').value);
    ok('C5: al cambiar la hora de entrada se vuelve a proponer el origen (8 min → en vivo)', g(w, 'f-origen').value === 'en_vivo');
    // Contexto en el orden del Data Window. Los 0 son a propósito: RSI 0 y BB Width 0 deben conservarse.
    const ctx = { 'f-ctx-spy': '612.45', 'f-ctx-ema9': '612.30', 'f-ctx-ema21': '611.95', 'f-ctx-vwap': '612.10', 'f-ctx-rsi': '0', 'f-ctx-bbw': '0',
                  'f-ctx-atr': '0.65', 'f-ctx-atrd': '6.10', 'f-ctx-gap': '0.20', 'f-ctx-ap': '', 'f-ctx-cruces': '0', 'f-ctx-efic': '0' };
    Object.entries(ctx).forEach(([id, v]) => escribir(w, id, v));
    w.copiarPrecioDecision();
    ok('C3: «＝ usar el de SPY al decidir» copia el precio a «SPY al entrar»', g(w, 'f-spy-entry').value === '612.45');
    elegir(w, 'f-ctx-vela', 'en_formacion');
    ok('C2: sin tendencia de 1 min no hay alineación (null → campo vacío)', g(w, 'f-ctx-alin').value === '');
    elegir(w, 'f-ctx-t1m', 'alcista');
    ok('C2: CALL + tendencia 1 min alcista → «Coincide»', g(w, 'f-ctx-alin').value === 'Coincide', g(w, 'f-ctx-alin').value);
    elegir(w, 'f-tipo', 'PUT');
    ok('C2: PUT + alcista → «Conflicto»', g(w, 'f-ctx-alin').value === 'Conflicto');
    elegir(w, 'f-ctx-t1m', 'lateral');
    ok('C2: 1 min lateral → «Neutro»', g(w, 'f-ctx-alin').value === 'Neutro');
    elegir(w, 'f-tipo', 'CALL'); elegir(w, 'f-ctx-t1m', 'alcista');
    elegir(w, 'f-ctx-tipo', 'tendencia_fuerte');
    ok('C2: completitud en vivo «9 de 9 campos · régimen 5 de 6»', texto(w, 'f-ctx-completitud') === '9 de 9 campos · régimen 5 de 6', texto(w, 'f-ctx-completitud'));
    const orden = [...w.document.querySelectorAll('#f-contexto-block input[type=number]')].map(i => i.id.replace('f-ctx-', ''));
    ok('C2: los campos van en el orden del Data Window (SPY, EMA 9, EMA 21, VWAP, RSI, BB Width, régimen)', orden.join(',') === 'spy,ema9,ema21,vwap,rsi,bbw,atr,atrd,gap,ap,cruces,efic', orden.join(','));
    escribir(w, 'f-prima-ref', '1.40');
    escribir(w, 'f-spy-entry', '612.50');
    elegir(w, 'f-estado', 'ganancia');
    ok('C6: al elegir «ganancia» se sugiere la prima de salida +30 % (1.89) y el motivo TP', g(w, 'f-prima-out').value === '1.89' && g(w, 'f-motivo-salida').value === 'TP', g(w, 'f-prima-out').value);
    ok('C6: se avisa junto al campo de que es un valor sugerido', /Valor sugerido/.test(texto(w, 'f-prima-out-hint')));
    ok('C3: aviso en vivo: falta el precio de SPY al salir', avisos(w, 'f-avisos').some(a => /SPY al salir/.test(a)), avisos(w, 'f-avisos').join(' | '));
    escribir(w, 'f-prima-out', '1.95');                                    // precio real de salida
    ok('C6: al escribir la prima real desaparece el aviso de sugerido', texto(w, 'f-prima-out-hint') === '');
    escribir(w, 'f-hora-out', '10:47');
    escribir(w, 'f-spy-out', '613.10');
    escribir(w, 'f-notas', 'Entrada con acentós ✓ y ñ');
    ok('C4: el score ya no es un desplegable editable: solo lectura', !g(w, 'f-score') && g(w, 'f-chk-score').readOnly === true);
    ok('C4: por defecto el checklist está «Sin evaluar»', g(w, 'f-chk-eval').value === 'no' && g(w, 'f-chk-score').value === 'Sin evaluar' && texto(w, 'f-chk-texto') === 'Sin evaluar');
    [0, 1, 2, 3].forEach(i => toggle(w, 'f-chk-', i));
    ok('C4: al tocar los interruptores pasa a «Evaluado» y el score sale de ellos (4/5)', g(w, 'f-chk-eval').value === 'si' && g(w, 'f-chk-score').value === '4/5', g(w, 'f-chk-score').value);
    elegir(w, 'f-chk-eval', 'no');
    ok('C4: al volver a «Sin evaluar» se apagan los interruptores', g(w, 'f-chk-score').value === 'Sin evaluar' && w.document.querySelectorAll('#f-chk-lista .toggle.on').length === 0);
    [0, 1, 2, 3].forEach(i => toggle(w, 'f-chk-', i));
    ok('C10: sin avisos cuando todo es coherente', avisos(w, 'f-avisos').length === 0, avisos(w, 'f-avisos').join(' | '));
    w.saveTrade(); await tick(60);
    const t = ultimo(A);
    ok('se guardó 1 registro y la app fue al historial', A.T().length === 1 && g(w, 'page-historial').classList.contains('active'));
    ok('C8: esquema 2', t.esquema === 2);
    ok('C1: decision = tomada', t.decision === 'tomada' && t.motivoNoTomada === null && t.motivoNoTomadaTexto === null);
    ok('C5: creadoEn con desfase de Nueva York (invierno −05:00); editadoEn aún null', t.creadoEn === '2026-12-08T10:40:00-05:00' && t.editadoEn === null, t.creadoEn);
    ok('C5: origen en_vivo (propuesto) y zona America/New_York', t.origen === 'en_vivo' && t.zonaHoraria === 'America/New_York');
    ok('C2: contexto guardado tal cual (EMA, VWAP, SPY al decidir, régimen; el rango no existía → null)', t.spyPrecioDecision === 612.45 && t.ema9 === 612.30 && t.ema21 === 611.95 && t.vwap === 612.10 && t.regAtr === 0.65 && t.regAtrDiario === 6.10 && t.regGap === 0.2 && t.regRangoAp === null);
    ok('C2: lectura de 1 min y lectura experta', t.velaEstado === 'en_formacion' && t.tendencia1m === 'alcista' && t.alineacion === 'coincide' && t.tipoMercado === 'tendencia_fuerte');
    ok('C11: un 0 real se conserva (RSI 0, BB Width 0, 0 cruces, eficiencia 0)', t.rsi === 0 && t.bbWidthPct === 0 && t.regCruces === 0 && t.regEfic === 0);
    ok('C11: el campo se llama bbWidthPct y ya no iv', !('iv' in t) && 'bbWidthPct' in t);
    ok('C4: score 4 con su detalle, checklistEvaluado = true', t.score === 4 && t.checklistEvaluado === true && JSON.stringify(t.checklistDetalle) === '[true,true,true,true,false]');
    ok('notas: el checklist evaluado se antepone al texto y los acentos se conservan', t.notas.startsWith('Checklist (4/5):\n✓ EMA 9 > EMA 21 + precio sobre VWAP\n✓ RSI 35–70 (15 min)') && t.notas.endsWith('Entrada con acentós ✓ y ñ'), JSON.stringify(t.notas.slice(-30)));
    ok('C3: precios de SPY al entrar y al salir', t.spyEntryPrice === 612.5 && t.spyExitPrice === 613.1);
    ok('C6: prima de salida real → motivo TP y no marcada como autocompletada', t.primaOut === 1.95 && t.motivoSalida === 'TP' && t.primaSalidaAutocompletada === false);
    ok('resultado: pnl 50, estado ganancia, hora de cierre', t.pnl === 50 && t.estado === 'ganancia' && t.horaOut === '10:47');
    ok('C7: sin marca de prueba, los campos de auditoría van en null', t.esPrueba === false && t.marcadoPruebaEn === null && t.marcadoPruebaConResultado === null && t.motivoPrueba === null);
    ok('notificación al guardar: «Trade guardado ✓ · contexto 9 de 9» en verde', /Trade guardado ✓ · contexto 9 de 9/.test(notif(w)) && g(w, 'notif').style.color === 'var(--green)', notif(w));
    ok('el formulario quedó listo para el siguiente (sin restos)', g(w, 'f-prima').value === '' && g(w, 'f-ctx-spy').value === '' && g(w, 'f-chk-eval').value === 'no' && g(w, 'f-estado').value === 'abierto' && g(w, 'f-prueba').checked === false && g(w, 'f-spy-entry').value === '');
    ok('aparece en el historial con score 4/5', /4\/5/.test(filaHist(w, t.id).textContent));
    ok('página Checklist independiente sigue funcionando igual', (() => { w.document.querySelector('#page-checklist .toggle').click(); return texto(w, 'full-score-text') === '1/5 — No operar'; })());
  }

  // ───────────────────────── C6: prima de salida sugerida ─────────────────────────
  seccion('Prima de salida autocompletada (C6)');
  {
    const A = app([]); const w = A.w;
    await tick(100); reloj(w, '2026-12-08T15:40:00Z'); w.navigate('nueva');
    base(w, { prima: '1.40', estado: 'perdida' });
    ok('C6: «pérdida» sugiere −30 % (0.98) y motivo SL', g(w, 'f-prima-out').value === '0.98' && g(w, 'f-motivo-salida').value === 'SL');
    escribir(w, 'f-hora-out', '10:39');
    w.saveTrade(); await tick(60);
    const t = ultimo(A);
    ok('C6: si no se toca, primaOut = sugerido y primaSalidaAutocompletada = true', t.primaOut === 0.98 && t.primaSalidaAutocompletada === true);
    ok('resultado: pnl −42 con el valor sugerido, motivo SL', t.pnl === -42 && t.motivoSalida === 'SL' && t.estado === 'perdida');
    ok('C4: checklist sin evaluar → score null, detalle null, sin texto de checklist en notas', t.score === null && t.checklistDetalle === null && t.checklistEvaluado === false && t.notas === '');
    ok('C4: un score null no cuenta como 0 en los informes', w.closedTrades().length === 1 && w.stats(w.closedTrades()).wr === 0 && w.stats(w.closedTrades()).pnl === -42);
    w.renderHistorial();
    ok('C4: el historial muestra «sin eval.» en vez de null/5', /sin eval\./.test(filaHist(w, t.id).textContent) && !/null/.test(filaHist(w, t.id).textContent));
  }
  {
    const A = app([]); const w = A.w;
    await tick(100); reloj(w, '2026-12-08T15:40:00Z'); w.navigate('nueva');
    base(w, { prima: '1.50', estado: 'ganancia' });
    escribir(w, 'f-prima', '1.20');                                        // cambia la prima de entrada después de elegir el estado
    ok('C6: la sugerida sigue a la prima de entrada (1.20 → 1.56)', g(w, 'f-prima-out').value === '1.56', g(w, 'f-prima-out').value);
    escribir(w, 'f-prima-out', '1.56');                                    // el usuario reescribe el mismo número
    escribir(w, 'f-hora-out', '10:40');
    w.saveTrade(); await tick(60);
    ok('C6: si el usuario escribe la prima (aunque sea el mismo número) no se marca como autocompletada', ultimo(A).primaSalidaAutocompletada === false);
  }

  // ───────────────────────── C1: decisión no tomada ─────────────────────────
  seccion('Decisión no tomada (C1)');
  {
    const A = app(TODOS); const w = A.w;
    await tick(100); reloj(w, '2026-12-08T15:40:00Z'); w.navigate('nueva');
    base(w, { fecha: '2026-12-08', hora: '10:35' });
    elegir(w, 'f-estado', 'no_tomada');
    ok('C1: al elegir «señal no tomada» aparece el motivo y desaparecen cierre, SPY de entrada y marca de prueba', g(w, 'f-no-tomada-fields').style.display === 'block' && g(w, 'cierre-fields').style.display === 'none' && g(w, 'f-spy-fields').style.display === 'none' && g(w, 'f-prueba-fila').style.display === 'none');
    ok('C1: el motivo trae el catálogo acordado', [...g(w, 'f-motivo-no-tomada').options].map(o => o.value).join(',') === ',checklist_incompleto,conflicto_15_1,fuera_ventana,dia_cautela,prima_fuera_rango,sin_tiempo,sin_senal,otro');
    ok('C1: el botón cambia de texto y la prima se marca como opcional', /Guardar decisión no tomada/.test(texto(w, 'btn-save-trade')) && /opcional/.test(texto(w, 'f-prima-nota')));
    escribir(w, 'f-ctx-spy', '612.10'); escribir(w, 'f-ctx-ema9', '612.30'); escribir(w, 'f-ctx-ema21', '612.40'); escribir(w, 'f-ctx-vwap', '612.05');
    toggle(w, 'f-chk-', 0);
    w.saveTrade(); await tick(60);
    ok('C1: sin motivo no se guarda y explica por qué (en rojo)', A.T().length === 61 && /Elige el motivo/.test(notif(w)) && g(w, 'notif').style.color === 'var(--red)', notif(w));
    elegir(w, 'f-motivo-no-tomada', 'otro');
    ok('C1: con «otro» aparece el texto libre', g(w, 'f-motivo-otro-fila').style.display === 'block');
    w.saveTrade(); await tick(60);
    ok('C1: «otro» sin descripción no se guarda', A.T().length === 61 && /Describe el motivo/.test(notif(w)));
    escribir(w, 'f-motivo-otro', 'Esperaba el retroceso a VWAP y no llegó');
    w.saveTrade(); await tick(60);
    const t = ultimo(A);
    ok('C1: se guarda sin resultado (la prima escrita se conserva como prima candidata)', A.T().length === 62 && t.prima === 1.45 && t.pnl === null && t.primaOut === null && t.horaOut === null && t.estado === 'no_tomada' && t.motivoSalida === null);
    ok('C1: decision, motivo y descripción', t.decision === 'no_tomada' && t.motivoNoTomada === 'otro' && t.motivoNoTomadaTexto === 'Esperaba el retroceso a VWAP y no llegó');
    ok('C1/C2: guarda el contexto que se vio al decidir y el checklist (1/5)', t.spyPrecioDecision === 612.10 && t.ema9 === 612.30 && t.score === 1 && t.checklistEvaluado === true && t.spyEntryPrice === null && t.creadoEn === '2026-12-08T10:40:00-05:00');
    ok('C1: no entra en P&L, win rate ni conteo de trades cerrados (siguen 55 / 61.8 % / $663)', w.closedTrades().length === 55 && w.stats(w.closedTrades()).pnl === 663 && Math.round(w.stats(w.closedTrades()).wr * 1000) / 10 === 61.8);
    w.renderDashboard();
    ok('C1: no cuenta como trade de hoy', texto(w, 's-today') === '0' && texto(w, 's-pnl') === '+$663' && texto(w, 's-pnl-meta') === '55 trades cerrados');
    ok('C1: aparece en «Últimos trades» con su motivo y sin P&L', /NO TOMADA/.test(texto(w, 'dash-recent-list')) && /Otro/.test(texto(w, 'dash-recent-list')));
    w.renderHistorial();
    ok('C1: aparece en el historial con la etiqueta «No tomada»', /No tomada/.test(filaHist(w, t.id).textContent) && w.stateInfo('no_tomada').label === 'No tomada');
    elegir(w, 'filter-decision', 'no_tomada');
    ok('C1: filtro propio → solo la no tomada', w.document.querySelectorAll('#hist-body tr').length === 1 && /1 registro/.test(texto(w, 'hist-count')));
    elegir(w, 'filter-decision', 'tomada');
    ok('C1: filtro → solo tomadas (61)', w.document.querySelectorAll('#hist-body tr').length === 61);
    elegir(w, 'filter-decision', ''); elegir(w, 'filter-estado', 'no_tomada');
    ok('C1: también filtrable por estado', w.document.querySelectorAll('#hist-body tr').length === 1);
    elegir(w, 'filter-estado', '');
    // editar una no tomada
    w.openEdit(t.id);
    ok('C1: el modal de una no tomada pide el motivo y no ofrece estado ni resultado', !!g(w, 'em-motivo-no-tomada') && !g(w, 'em-estado') && !g(w, 'em-prima-out') && /Señal no tomada · motivo/.test(texto(w, 'edit-modal-body')));
    elegir(w, 'em-motivo-no-tomada', 'conflicto_15_1');
    elegir(w, 'em-ctx-t1m', 'bajista');
    reloj(w, '2026-12-08T16:00:00Z');
    w.saveEditTrade(); await tick(60);
    const t2 = porId(A, t.id);
    ok('C1: editar el motivo queda en el historial; la alineación se recalcula (CALL vs 1 min bajista → conflicto)', t2.motivoNoTomada === 'conflicto_15_1' && t2.motivoNoTomadaTexto === null && t2.alineacion === 'conflicto' && JSON.stringify(t2.historial.map(h => h.campo)) === JSON.stringify(['motivoNoTomada', 'motivoNoTomadaTexto', 'tendencia1m', 'alineacion']) && t2.decision === 'no_tomada');
  }
  {
    const B = app([]); const w2 = B.w;
    await tick(100); reloj(w2, '2026-12-08T16:50:00Z'); w2.navigate('nueva');
    base(w2, { hora: '11:50', prima: null }); elegir(w2, 'f-estado', 'no_tomada');
    ok('C10: una señal fuera de ventana no genera aviso si es «no tomada» (es un motivo, no una desviación)', avisos(w2, 'f-avisos').length === 0, avisos(w2, 'f-avisos').join(' | '));
    elegir(w2, 'f-motivo-no-tomada', 'fuera_ventana');
    w2.saveTrade(); await tick(60);
    ok('C1: guardada sin prima, con hora fuera de ventana', B.T().length === 1 && B.T()[0].motivoNoTomada === 'fuera_ventana' && B.T()[0].origen === 'en_vivo' && B.T()[0].prima === null);
  }

  // ───────────────────────── C10: bloqueos y avisos ─────────────────────────
  seccion('Validaciones (C10)');
  {
    const A = app(TODOS); const w = A.w;
    await tick(100); reloj(w, '2026-12-08T15:40:00Z'); w.navigate('nueva');
    ok('C10: un formulario recién abierto no muestra errores de campos vacíos', g(w, 'f-avisos').innerHTML === '', g(w, 'f-avisos').innerHTML);
    base(w);
    escribir(w, 'f-prima', ''); w.saveTrade(); await tick(60);
    ok('C10: bloquea prima vacía en trade tomado', A.T().length === 61 && /prima de entrada/.test(notif(w)));
    escribir(w, 'f-prima', '0'); w.saveTrade(); await tick(60);
    ok('C10: bloquea prima 0 en trade tomado', A.T().length === 61 && /prima de entrada/.test(notif(w)));
    escribir(w, 'f-prima', '1.45'); escribir(w, 'f-ticker', '  '); w.saveTrade(); await tick(60);
    ok('C10: bloquea ticker vacío', A.T().length === 61 && /ticker/.test(notif(w)));
    escribir(w, 'f-ticker', 'spy'); escribir(w, 'f-fecha', ''); w.saveTrade(); await tick(60);
    ok('C10: bloquea fecha de entrada vacía', A.T().length === 61 && /fecha de entrada/.test(notif(w)));
    escribir(w, 'f-fecha', '2026-12-08'); escribir(w, 'f-hora', ''); w.saveTrade(); await tick(60);
    ok('C10: bloquea hora de entrada vacía', A.T().length === 61 && /hora de entrada/.test(notif(w)));
    escribir(w, 'f-hora', '10:32'); elegir(w, 'f-estado', 'ganancia'); escribir(w, 'f-hora-out', '10:27');
    ok('C10: el bloqueo por salida anterior a entrada se ve en vivo, antes de guardar', avisos(w, 'f-avisos').some(a => /⛔ La hora de cierre \(10:27\) es anterior a la de entrada \(10:32\)/.test(a)), avisos(w, 'f-avisos').join(' | '));
    w.saveTrade(); await tick(60);
    ok('C10: bloquea hora de cierre anterior a la de entrada', A.T().length === 61 && /anterior a la de entrada/.test(notif(w)), notif(w));
    escribir(w, 'f-hora-out', '10:40');
    escribir(w, 'f-delta', '0.60'); escribir(w, 'f-prima', '2.66');
    const av = avisos(w, 'f-avisos').join(' | ');
    ok('C10: avisos en vivo que no bloquean (delta, prima, falta SPY)', /⚠ Delta 0.6 fuera del rango 0.45–0.50/.test(av) && /⚠ Prima 2.66 fuera del rango \$0.90–\$1.79/.test(av) && /Falta el precio de SPY al entrar y al salir/.test(av), av);
    escribir(w, 'f-ctx-rsi', '150');
    ok('C2: la completitud marca «revisa los valores»', texto(w, 'f-ctx-completitud') === 'revisa los valores');
    w.saveTrade(); await tick(60);
    ok('C10/C2: un valor de contexto fuera de rango sí bloquea (RSI 150)', A.T().length === 61 && /RSI 14 \(35–70\): valor no válido \(entre 0 y 100\)/.test(notif(w)), notif(w));
    escribir(w, 'f-ctx-rsi', '55');
    w.saveTrade(); await tick(60);
    ok('C10: con avisos pendientes el registro SÍ se guarda', A.T().length === 62);
    ok('C10: la notificación sale en ámbar y lista los avisos', g(w, 'notif').style.color === 'var(--amber)' && /⚠ Delta 0.6/.test(notif(w)) && /⚠ Prima 2.66/.test(notif(w)) && /Falta el precio de SPY al entrar y al salir/.test(notif(w)), notif(w));
  }
  {
    const B = app(TODOS.concat([{ ...TODOS[0], id: 'xxx', fecha: '2026-12-08', hora: '09:50', estado: 'ganancia', pnl: 10 }])); const w2 = B.w;
    await tick(100); reloj(w2, '2026-12-08T17:30:00Z'); w2.navigate('nueva');
    base(w2, { hora: '11:45', delta: null, prima: null });
    const av2 = avisos(w2, 'f-avisos').join(' | ');
    ok('C10: aviso de entrada fuera de la ventana 9:45–11:30 y de otro trade el mismo día', /11:45 ET, fuera de la ventana/.test(av2) && /Ya hay otro trade tomado el 08\/12\/2026/.test(av2), av2);
    ok('C5: entrada de hace 45 min → origen propuesto «retroactivo»', g(w2, 'f-origen').value === 'retroactivo', g(w2, 'f-origen').value);
    elegir(w2, 'f-origen', 'en_vivo'); escribir(w2, 'f-hora', '12:20');
    ok('C5: si el usuario elige el origen, ya no se le vuelve a proponer', g(w2, 'f-origen').value === 'en_vivo');
  }
  {
    // el duplicado real del 2026-07-17 10:17 CALL 747
    const A = app(TODOS.filter(t => t.id !== 'mt6jxyorikc1')); const w = A.w;
    await tick(100); reloj(w, '2026-07-17T14:20:00Z'); w.navigate('nueva');
    base(w, { fecha: '2026-07-17', hora: '10:17', strike: '747', prima: '1.75', estado: 'perdida' });
    escribir(w, 'f-hora-out', '10:32');
    const av = avisos(w, 'f-avisos').join(' | ');
    ok('C10: posible duplicado avisa con el id del otro registro y no bloquea', /Posible duplicado/.test(av) && /mrpnydulzn0i/.test(av), av);
    w.saveTrade(); await tick(60);
    ok('C10: el posible duplicado se guarda igualmente', A.T().length === 61);
  }

  // ───────────────────────── C8: historial de ediciones ─────────────────────────
  seccion('Historial de ediciones (C8) y compatibilidad de los 61 registros');
  {
    const A = app(TODOS); const w = A.w;
    await tick(100); reloj(w, '2026-12-08T16:00:00Z');
    const t = porId(A, 'mrpnydulzn0i');            // 2026-07-17 10:17 CALL 747, pérdida −56
    const antes = JSON.parse(JSON.stringify(t));
    w.openEdit(t.id);
    ok('modal: muestra creación sin sello, origen legado y esquema del registro viejo', /sin sello \(anterior al esquema 2\)/.test(texto(w, 'edit-modal-body')) && /Origen: Anterior al esquema 2/.test(texto(w, 'edit-modal-body')) && g(w, 'em-origen').value === 'legado');
    ok('modal: en un registro viejo el checklist ofrece «conservar lo guardado» y muestra su score', g(w, 'em-chk-eval').value === 'conservar' && /Se conserva lo guardado \(score 0\/5\)/.test(texto(w, 'em-chk-texto')), texto(w, 'em-chk-texto'));
    w.saveEditTrade(); await tick(60);
    ok('C8: guardar sin tocar nada NO altera un registro viejo', JSON.stringify(porId(A, t.id)) === JSON.stringify(antes) && notif(w).startsWith('Sin cambios que guardar'), notif(w));

    w.openEdit(t.id);
    escribir(w, 'em-prima-out', '2.01'); escribir(w, 'em-estado', 'ganancia');
    escribir(w, 'em-ctx-ema9', '612.30');
    escribir(w, 'em-delta', '0.50');
    reloj(w, '2026-12-08T16:05:00Z');
    w.saveEditTrade(); await tick(60);
    const d = porId(A, t.id);
    ok('C8: el historial registra exactamente los campos cambiados', JSON.stringify(d.historial.map(h => h.campo).sort()) === JSON.stringify(['delta', 'ema9', 'estado', 'primaOut']), JSON.stringify(d.historial.map(h => h.campo)));
    const hp = d.historial.find(h => h.campo === 'primaOut');
    ok('C8: cada entrada lleva instante, valor anterior y nuevo (1.19 → 2.01)', hp.en === '2026-12-08T11:05:00-05:00' && hp.antes === 1.19 && hp.despues === 2.01, JSON.stringify(hp));
    ok('C8: editadoEn con el instante de la edición', d.editadoEn === '2026-12-08T11:05:00-05:00');
    ok('edición: valores aplicados y pnl recalculado (26)', d.primaOut === 2.01 && d.estado === 'ganancia' && d.pnl === 26 && d.ema9 === 612.3 && d.delta === 0.5);
    ok('edición: lo que no se tocó sigue igual (fecha, strike, prima, notas, score, iv)', d.fecha === antes.fecha && d.strike === antes.strike && d.prima === antes.prima && d.notas === antes.notas && d.esPrueba === antes.esPrueba && d.score === antes.score && d.iv === antes.iv && !('bbWidthPct' in d));
    ok('edición: no se añaden claves vacías a un registro viejo', !('ema21' in d) && !('origen' in d) && !('decision' in d) && !('marcadoPruebaEn' in d));
    w.openEdit(t.id);
    const det = [...w.document.querySelectorAll('#edit-modal-body details')].at(-1);
    ok('modal: el historial se ve en el modal (4 cambios, el más reciente arriba)', /Historial de cambios \(4\)/.test(texto(w, 'edit-modal-body')) && det.open && /Prima de salida: 1\.19 → 2\.01/.test(det.textContent) && /Estado: perdida → ganancia/.test(det.textContent), det.textContent.slice(0, 160));
    w.saveEditTrade(); await tick(60);
    ok('C8: un segundo guardado sin cambios no añade entradas ni mueve editadoEn', porId(A, t.id).historial.length === 4 && porId(A, t.id).editadoEn === d.editadoEn);
    w.openEdit(t.id);
    escribir(w, 'em-hora-out', '09:00');
    ok('C10: en el modal, salida anterior a entrada se ve y bloquea sin tocar el registro', (() => { const visto = avisos(w, 'em-avisos').some(a => /anterior a la de entrada/.test(a)); w.saveEditTrade(); return visto && /anterior a la de entrada/.test(notif(w)) && porId(A, t.id).horaOut === '10:32' && porId(A, t.id).historial.length === 4; })(), notif(w));
    g(w, 'em-hora-out').value = '10:32'; w.closeModal();

    // C6: la marca de «prima de salida sugerida» es editable y queda en el historial
    w.openEdit(t.id);
    ok('C6: en un registro viejo la casilla de prima sugerida está sin marcar (desconocido: no se inventa)', g(w, 'em-prima-auto').checked === false && !('primaSalidaAutocompletada' in porId(A, t.id)));
    marcar(w, 'em-prima-auto', true);
    reloj(w, '2026-12-08T16:30:00Z'); w.saveEditTrade(); await tick(60);
    ok('C6: marcarla guarda true y lo registra en el historial', porId(A, t.id).primaSalidaAutocompletada === true && porId(A, t.id).historial.at(-1).campo === 'primaSalidaAutocompletada');
    w.openEdit(t.id);
    ok('C6: al reabrir, la casilla recuerda el valor', g(w, 'em-prima-auto').checked === true);
    escribir(w, 'em-prima-out', '2.05');
    ok('C6: al reescribir la prima de salida la casilla se desmarca sola', g(w, 'em-prima-auto').checked === false);
    w.saveEditTrade(); await tick(60);
    ok('C6: …y se guarda false', porId(A, t.id).primaSalidaAutocompletada === false && porId(A, t.id).primaOut === 2.05 && porId(A, t.id).historial.some(h => h.campo === 'primaSalidaAutocompletada' && h.despues === false));

    // Los otros 60 registros viejos: abrir, comprobar lo que muestran y guardar sin tocar.
    let intactos = 0, errores = 0;
    for (const o of TODOS) {
      if (o.id === t.id) continue;
      try {
        w.openEdit(o.id);
        if (g(w, 'em-ctx-bbw').value !== (o.iv == null ? '' : String(o.iv))) throw new Error('BB Width mal mostrado ' + o.id);
        if (g(w, 'em-prima-out').value !== (o.primaOut == null ? '' : String(o.primaOut))) throw new Error('prima salida ' + o.id);
        if (g(w, 'em-estado').value !== o.estado) throw new Error('estado ' + o.id);
        w.saveEditTrade(); await tick(5);
        if (JSON.stringify(porId(A, o.id)) === JSON.stringify(o)) intactos++; else throw new Error('cambió ' + o.id);
      } catch (e) { errores++; console.log('     ', String(e)); }
    }
    ok('compatibilidad: los otros 60 registros viejos abren, muestran sus valores y se guardan sin alterarse', intactos === 60 && errores === 0, `intactos ${intactos}/60, errores ${errores}`);
    ok('C8: los registros viejos no ganan historial por guardar sin cambios (salvo el que se editó a propósito)', TODOS.every(o => o.id === t.id || (porId(A, o.id).historial || []).length === 0));
  }

  // ───────────────────────── C4 en el modal / C7 marca de prueba ─────────────────────────
  seccion('Checklist en registros viejos (C4) y marca de prueba auditada (C7)');
  {
    const A = app(TODOS); const w = A.w;
    await tick(100); reloj(w, '2026-12-08T16:00:00Z');
    const a = porId(A, 'mrv4mt50a31o');       // score 5 con detalle todo true; evaluación desconocida
    w.openEdit(a.id);
    ok('C4: registro viejo con score 5 → «conservar»; los interruptores muestran el detalle guardado', g(w, 'em-chk-eval').value === 'conservar' && w.document.querySelectorAll('#em-chk-lista .toggle.on').length === 5);
    elegir(w, 'em-chk-eval', 'si');
    w.saveEditTrade(); await tick(60);
    const d = porId(A, a.id);
    ok('C4: al marcar «evaluado» se guarda checklistEvaluado true; el score sigue saliendo de los interruptores (5) y solo se registra ese cambio', d.checklistEvaluado === true && d.score === 5 && d.historial.length === 1 && d.historial[0].campo === 'checklistEvaluado' && d.historial[0].antes === null);
    const b = porId(A, 'ms5edstokd4i');       // score 0 con checklist sin marcar: ¿no evaluado o falló todo?
    w.openEdit(b.id);
    elegir(w, 'em-chk-eval', 'no');
    w.saveEditTrade(); await tick(60);
    const e = porId(A, b.id);
    ok('C4: al marcar «sin evaluar» el 0 se convierte en null y queda en el historial', e.score === null && e.checklistEvaluado === false && e.checklistDetalle === null && JSON.stringify(e.historial.map(h => [h.campo, h.antes, h.despues])) === JSON.stringify([['score', 0, null], ['checklistEvaluado', null, false], ['checklistDetalle', [false, false, false, false, false], null]]), JSON.stringify(e.historial));

    // C7 en el alta
    reloj(w, '2026-12-08T16:10:00Z'); w.navigate('nueva');
    base(w, { estado: 'perdida' }); escribir(w, 'f-hora-out', '10:40');
    marcar(w, 'f-prueba', true);
    ok('C7: al marcar prueba aparece el motivo opcional', g(w, 'f-prueba-motivo-fila').style.display === 'block');
    escribir(w, 'f-prueba-motivo', 'Entrada contra la tendencia para comprobar el patrón A');
    w.saveTrade(); await tick(60);
    const p = ultimo(A);
    ok('C7: la marca queda fechada y dice que el trade YA tenía resultado', p.esPrueba === true && p.marcadoPruebaEn === '2026-12-08T11:10:00-05:00' && p.marcadoPruebaConResultado === true && p.motivoPrueba === 'Entrada contra la tendencia para comprobar el patrón A', JSON.stringify([p.marcadoPruebaEn, p.marcadoPruebaConResultado]));
    reloj(w, '2026-12-08T16:12:00Z'); w.navigate('nueva');
    base(w); marcar(w, 'f-prueba', true);
    w.saveTrade(); await tick(60);
    ok('C7: marcada con el trade abierto → marcadoPruebaConResultado = false', ultimo(A).esPrueba === true && ultimo(A).marcadoPruebaConResultado === false && ultimo(A).marcadoPruebaEn === '2026-12-08T11:12:00-05:00');
    // C7 en la edición: marcar un trade viejo que ya tiene resultado
    const q = porId(A, 'mqzbd5ge2w20');
    w.openEdit(q.id);
    marcar(w, 'em-prueba', true);
    reloj(w, '2026-12-08T16:20:00Z'); w.saveEditTrade(); await tick(60);
    const qd = porId(A, q.id);
    ok('C7: marcar en edición deja sello, «ya tenía resultado» y entra al historial', qd.esPrueba === true && qd.marcadoPruebaEn === '2026-12-08T11:20:00-05:00' && qd.marcadoPruebaConResultado === true && qd.historial.some(h => h.campo === 'esPrueba' && h.antes === false && h.despues === true));
    ok('C7: la marca de prueba lo saca de las métricas (55 → 54)', w.closedTrades().length === 54);
    w.openEdit(q.id);
    ok('C7: el modal explica cuándo se marcó', /Marcado como prueba el 08\/12\/2026 11:20 ET, cuando el trade ya tenía resultado/.test(texto(w, 'edit-modal-body')));
    marcar(w, 'em-prueba', false);
    w.saveEditTrade(); await tick(60);
    ok('C7: desmarcar no borra el sello de la marca anterior y queda en el historial', porId(A, q.id).esPrueba === false && porId(A, q.id).marcadoPruebaEn !== null && porId(A, q.id).historial.at(-1).campo === 'esPrueba' && w.closedTrades().length === 55);
  }

  // ───────────────────────── Importador de TOS ─────────────────────────
  seccion('Importador de TOS: posición, OCO, comisiones y cuenta (C5, C6)');
  {
    // Estado de cuenta sintético con el formato de una cuenta de Schwab (sin aviso de paperMoney y sin la columna
    // «Total Cost» del historial de órdenes). Tres trades: compra cerrada por el stop, compra cerrada por el límite
    // y VENTA de un put cerrada por el stop (pérdida, con el signo que corresponde a una posición corta).
    const orden = (t, lado, qty, efecto, contrato, precio, tipo, tif, estado) => `,,${t},SINGLE,${lado},${qty},${efecto},${contrato},${precio},${tipo},${tif},${estado}`;
    const stopHijos = (ref, pct, precioStop) => [`,,,TRG BY #${ref},,,,,,,,,${pct}%,STP,STD,`, `,,,OCO #${ref}0,,,,,,,,,${precioStop},STP,`];
    const limHijos  = (ref, precioLimite) => [`,,,TRG BY #${ref},,,,,,,,,,${precioLimite},LMT,`, `,,,OCO #${ref}0,,,,,,,,,,,,`];
    const csvReal = [
      'Account Statement for PRUEBA (Individual) since 7/16/26 through 7/24/26', '',
      'Cash Balance',
      'DATE,TIME,TYPE,REF #,DESCRIPTION,Misc Fees,Commissions & Fees,AMOUNT,BALANCE',
      '7/16/26,01:00:00,BAL,,Cash balance at the start of business day 16.07 CST,,,,"100,000.00"',
      '7/16/26,10:30:24,TRD,="1",BOT +1 SPY 100 (Weeklys) 16 JUL 26 754 CALL @1.23,-0.01,-0.65,-123.00,"99,877.00"',
      '7/16/26,10:55:19,TRD,="1",SOLD -1 SPY 100 (Weeklys) 16 JUL 26 754 CALL @.86,-0.02,-0.65,86.00,"99,963.00"',
      '7/17/26,10:17:56,TRD,="2",BUY +1 SPY 100 (Weeklys) 17 JUL 26 747 CALL @1.75,-0.01,-0.65,-175.00,"99,788.00"',
      '7/17/26,10:32:55,TRD,="2",SOLD -1 SPY 100 (Weeklys) 17 JUL 26 747 CALL @2.10,-0.02,-0.65,210.00,"99,998.00"',
      '7/24/26,10:34:59,TRD,="3",SOLD -1 SPY 100 (Weeklys) 24 JUL 26 738 PUT @1.29,-0.02,-0.65,129.00,"100,127.00"',
      '7/24/26,10:46:06,TRD,="3",BOT +1 SPY 100 (Weeklys) 24 JUL 26 738 PUT @1.69,-0.01,-0.65,-169.00,"99,958.00"',
      ',,,,TOTAL,($0.09),($3.90),($42.00),"$99,958.00"', '',
      'Account Order History',
      'Notes,,Time Placed,Spread,Side,Qty,Pos Effect,Symbol,Exp,Strike,Type,PRICE,,TIF,Status',
      orden('7/16/26 10:30:24', 'SELL', -1, 'TO CLOSE', 'SPY,16 JUL 26,754,CALL', '~', 'MKT', 'DAY', 'FILLED'), ...stopHijos(1, 'TRG-30.00', '.87'),
      orden('7/16/26 10:30:24', 'SELL', -1, 'TO CLOSE', 'SPY,16 JUL 26,754,CALL', 'TRG-30.00', 'LMT', 'DAY', 'CANCELED'), ...limHijos(1, '1.60'),
      orden('7/16/26 10:30:24', 'BUY', 1, 'TO OPEN', 'SPY,16 JUL 26,754,CALL', '1.30', 'LMT', 'DAY', 'FILLED'),
      orden('7/17/26 10:17:56', 'SELL', -1, 'TO CLOSE', 'SPY,17 JUL 26,747,CALL', '~', 'MKT', 'DAY', 'CANCELED'), ...stopHijos(2, 'TRG-30.00', '1.23'),
      orden('7/17/26 10:17:56', 'SELL', -1, 'TO CLOSE', 'SPY,17 JUL 26,747,CALL', 'TRG+30.00', 'LMT', 'DAY', 'FILLED'), ...limHijos(2, '2.28'),
      orden('7/17/26 10:17:56', 'BUY', 1, 'TO OPEN', 'SPY,17 JUL 26,747,CALL', '1.72', 'LMT', 'DAY', 'FILLED'),
      orden('7/24/26 10:34:59', 'BUY', 1, 'TO CLOSE', 'SPY,24 JUL 26,738,PUT', '~', 'MKT', 'DAY', 'FILLED'), ...stopHijos(3, 'TRG+30.00', '1.67'),
      orden('7/24/26 10:34:59', 'BUY', 1, 'TO CLOSE', 'SPY,24 JUL 26,738,PUT', 'TRG-30.00', 'LMT', 'DAY', 'CANCELED'), ...limHijos(3, '.90'),
      orden('7/24/26 10:34:59', 'SELL', -1, 'TO OPEN', 'SPY,24 JUL 26,738,PUT', '1.28', 'LMT', 'DAY', 'FILLED'), '',
      'Account Trade History',
      ',Exec Time,Spread,Side,Qty,Pos Effect,Symbol,Exp,Strike,Type,Price,Net Price,Order Type',
      ',7/24/26 10:46:06,SINGLE,BUY,+1,TO CLOSE,SPY,24 JUL 26,738,PUT,1.69,1.69,STP',
      ',7/24/26 10:34:59,SINGLE,SELL,-1,TO OPEN,SPY,24 JUL 26,738,PUT,1.29,1.29,LMT',
      ',7/17/26 10:32:55,SINGLE,SELL,-1,TO CLOSE,SPY,17 JUL 26,747,CALL,2.10,2.10,LMT',
      ',7/17/26 10:17:56,SINGLE,BUY,+1,TO OPEN,SPY,17 JUL 26,747,CALL,1.75,1.75,LMT',
      ',7/16/26 10:55:19,SINGLE,SELL,-1,TO CLOSE,SPY,16 JUL 26,754,CALL,.86,.86,STP',
      ',7/16/26 10:30:24,SINGLE,BUY,+1,TO OPEN,SPY,16 JUL 26,754,CALL,1.23,1.23,LMT',
    ].join('\r\n');
    const esperado = [
      { fecha: '2026-07-16', hora: '10:30:24', salida: '10:55:19', tipo: 'CALL', strike: 754, dir: 'largo', prima: 1.23, primaOut: 0.86, orden: 'STP', estado: 'perdida',  pnl: -37, motivo: 'SL', limite: 1.30, sl: 30, slP: 0.87, tp: 30, tpP: 1.60 },
      { fecha: '2026-07-17', hora: '10:17:56', salida: '10:32:55', tipo: 'CALL', strike: 747, dir: 'largo', prima: 1.75, primaOut: 2.10, orden: 'LMT', estado: 'ganancia', pnl: 35,  motivo: 'TP', limite: 1.72, sl: 30, slP: 1.23, tp: 30, tpP: 2.28 },
      { fecha: '2026-07-24', hora: '10:34:59', salida: '10:46:06', tipo: 'PUT',  strike: 738, dir: 'corto', prima: 1.29, primaOut: 1.69, orden: 'STP', estado: 'perdida',  pnl: -40, motivo: 'SL', limite: 1.28, sl: 30, slP: 1.67, tp: 30, tpP: 0.90 },
    ];
    const A = app([]); const w = A.w;
    await tick(100); reloj(w, '2026-07-24T15:30:00Z');
    w.handleTosFile(new w.File([csvReal], 'prueba-AccountStatement.csv'));
    await tick(150);
    const imp = w.eval('tosImportacion');
    ok('importador: empareja 3 trades por posición real, sin ejecuciones sueltas', imp.trades.length === 3 && imp.sinEmparejar.length === 0, JSON.stringify([imp.trades.length, imp.sinEmparejar.length]));
    ok('importador: reconoce la cuenta por el archivo (sin aviso de paperMoney → dinero real)', imp.modo === 'real' && /cuenta de Schwab \(dinero real\)/.test(texto(w, 'tos-import-status')));
    ok('importador: muestra los tres candidatos con compra o venta y su P&L', /10:30:24 SPY 754 CALL compra/.test(texto(w, 'tos-import-status')) && /10:34:59 SPY 738 PUT VENTA — \$1.29 → \$1.69 \(perdida, -\$40\)/.test(texto(w, 'tos-import-status')), texto(w, 'tos-import-status').replace(/\s+/g, ' ').slice(0, 300));
    for (let i = 0; i < esperado.length; i++) {
      const e = esperado[i], tag = `${e.fecha} ${e.hora}`;
      w.fillFormFromTos(i);
      ok(`${tag}: horas, primas y posición copiadas tal cual (${e.dir})`, g(w, 'f-fecha').value === e.fecha && g(w, 'f-hora').value === e.hora.slice(0, 5) && g(w, 'f-hora-out').value === e.salida.slice(0, 5) && g(w, 'f-prima-out').value === String(e.primaOut) && g(w, 'f-direccion').value === e.dir && g(w, 'f-estado').value === e.estado);
      ok(`${tag}: C5 origen «tos» y cuenta tomada del archivo (real)`, g(w, 'f-origen').value === 'tos' && w.eval('modoNuevo') === 'real');
      ok(`${tag}: motivo de salida «${e.motivo}» según la orden que cerró (${e.orden})`, g(w, 'f-motivo-salida').value === e.motivo);
      ok(`${tag}: la prima de salida del CSV no cuenta como sugerida`, texto(w, 'f-prima-out-hint') === '');
      ok(`${tag}: el estado de la importación explica orden, OCO y comisiones`, g(w, 'tos-import-status').innerHTML.includes('Orden de entrada (límite $' + e.limite.toFixed(2) + ') colocada a las ' + e.hora) && texto(w, 'tos-import-status').includes(`SL −${e.sl} % ($${e.slP.toFixed(2)}) · TP +${e.tp} % ($${e.tpP.toFixed(2)})`) && texto(w, 'tos-import-status').includes('comisiones $1.33'));
      w.saveTrade(); await tick(60);
      const t = A.T()[A.T().length - 1];
      ok(`${tag}: guardado con posición, P&L con su signo, neto, OCO, comisiones y horas exactas`, A.T().length === i + 1 && t.origen === 'tos' && t.modo === 'real' && t.direccion === e.dir && t.tipo === e.tipo && t.strike === e.strike && t.prima === e.prima && t.primaOut === e.primaOut && t.estado === e.estado && t.pnl === e.pnl && t.motivoSalida === e.motivo && t.primaSalidaAutocompletada === false
        && t.hora === e.hora.slice(0, 5) && t.horaOut === e.salida.slice(0, 5) && t.horaExacta === e.hora && t.horaOutExacta === e.salida && t.horaOrden === e.hora
        && t.tipoOrdenTos === e.orden && t.tipoOrdenEntradaTos === 'LMT' && t.primaLimite === e.limite && t.esCeroDte === true
        && t.slPct === e.sl && t.slPrecio === e.slP && t.tpPct === e.tp && t.tpPrecio === e.tpP && t.comisiones === 1.33 && t.pnlNeto === Math.round((e.pnl - 1.33) * 100) / 100,
        t && JSON.stringify([t.direccion, t.pnl, t.pnlNeto, t.motivoSalida, t.slPct, t.slPrecio, t.tpPct, t.tpPrecio, t.comisiones, t.horaExacta, t.horaOrden, t.primaLimite, t.esCeroDte]));
    }
    ok('la venta queda registrada como pérdida (antes salía como ganancia +40)', porId(A, A.T()[2].id).pnl === -40 && porId(A, A.T()[2].id).estado === 'perdida');
    ok('el aviso de venta fuera de estrategia aparece al guardar (ámbar, no bloquea)', /Venta de la opción \(posición corta\)/.test(notif(w)) && g(w, 'notif').style.color === 'var(--amber)', notif(w));
    ok('cifras: 3 cerrados y P&L −37 + 35 − 40 = −42', w.closedTrades().length === 3 && w.stats(w.closedTrades()).pnl === -42);
    w.renderHistorial();
    ok('historial: la venta lleva la etiqueta VENTA', /VENTA/.test(filaHist(w, A.T()[2].id).textContent) && !/VENTA/.test(filaHist(w, A.T()[0].id).textContent));
    w.openEdit(A.T()[2].id);
    const cuerpo = texto(w, 'edit-modal-body');
    ok('modal: muestra la posición y el bloque de solo lectura con los datos del estado de cuenta', g(w, 'em-direccion').value === 'corto' && /Datos del estado de cuenta de TOS/.test(cuerpo) && /Comisiones \(ida y vuelta\)\$1.33 · P&L neto -\$41.33/.test(cuerpo) && /OCO colocadoSL −30 % \(\$1.67\) · TP \+30 % \(\$0.90\)/.test(cuerpo));
    reloj(w, '2026-07-24T16:00:00Z');
    elegir(w, 'em-direccion', 'largo');
    w.saveEditTrade(); await tick(60);
    const fv = porId(A, A.T()[2].id);
    ok('edición: al cambiar la posición el P&L y el estado siguen (y ambos quedan en el historial)', fv.direccion === 'largo' && fv.pnl === 40 && fv.estado === 'ganancia' && fv.historial.some(h => h.campo === 'direccion' && h.antes === 'corto' && h.despues === 'largo') && fv.historial.some(h => h.campo === 'estado' && h.antes === 'perdida' && h.despues === 'ganancia'));
  }
  {
    // Archivo de paperMoney (con aviso y con la columna «Total Cost»): una compra cerrada a mano, dos cierres sin
    // apertura en el archivo (órdenes mal rotuladas por TOS) y una venta que sigue abierta.
    const csvPaper = [
      'This document was exported from the paperMoney® platform which provides a simulated trading environment.', '',
      'Account Statement for PRUEBA (ira) since 8/18/26 through 8/18/26', '',
      'Cash Balance',
      'DATE,TIME,TYPE,REF #,DESCRIPTION,Misc Fees,Commissions & Fees,AMOUNT,BALANCE',
      '8/18/26,01:00:00,BAL,,Cash balance at the start of business day 18.08 CST,,,,"100,000.00"',
      '8/18/26,11:07:37,TRD,="4",BOT +1 SPY 100 (Weeklys) 18 AUG 26 768 PUT @.94,-0.01,-0.65,-94.00,"99,906.00"',
      '8/18/26,11:08:41,TRD,="4",SOLD -1 SPY 100 (Weeklys) 18 AUG 26 768 PUT @1.02,-0.02,-0.65,102.00,"100,008.00"',
      '8/18/26,11:09:27,TRD,="5",SOLD -1 SPY 100 (Weeklys) 18 AUG 26 768 PUT @1.11,-0.02,-0.65,111.00,"100,119.00"',
      '8/18/26,11:12:19,TRD,="5",BOT +1 SPY 100 (Weeklys) 18 AUG 26 768 PUT @1.13,-0.01,-0.65,-113.00,"100,006.00"',
      '8/18/26,11:20:22,TRD,="6",SOLD -1 SPY 100 (Weeklys) 18 AUG 26 768 PUT @1.30,-0.02,-0.65,130.00,"100,136.00"',
      ',,,,TOTAL,($0.08),($3.25),$136.00,"$100,136.00"', '',
      'Account Order History',
      'Notes,,Time Placed,Spread,Side,Qty,Total Cost,Pos Effect,Symbol,Exp,Strike,Type,PRICE,,TIF,Status',
      ',,8/18/26 11:07:34,SINGLE,SELL,-1,,TO CLOSE,SPY,18 AUG 26,768,PUT,~,MKT,DAY,FILLED',
      ',,8/18/26 11:07:34,SINGLE,BUY,+1,,TO OPEN,SPY,18 AUG 26,768,PUT,.95,LMT,DAY,FILLED',
      ',,8/18/26 11:20:22,SINGLE,SELL,-1,,TO OPEN,SPY,18 AUG 26,768,PUT,1.31,LMT,DAY,FILLED', '',
      'Account Trade History',
      ',Exec Time,Spread,Side,Qty,Total Cost,Pos Effect,Symbol,Exp,Strike,Type,Price,Net Price,Order Type',
      ',8/18/26 11:20:22,SINGLE,SELL,-1,0.00,TO OPEN,SPY,18 AUG 26,768,PUT,1.30,1.30,LMT',
      ',8/18/26 11:12:19,SINGLE,BUY,+1,0.00,TO CLOSE,SPY,18 AUG 26,768,PUT,1.13,1.13,LMT',
      ',8/18/26 11:09:27,SINGLE,SELL,-1,0.00,TO CLOSE,SPY,18 AUG 26,768,PUT,1.11,1.11,LMT',
      ',8/18/26 11:08:41,SINGLE,SELL,-1,0.00,TO CLOSE,SPY,18 AUG 26,768,PUT,1.02,1.02,MKT',
      ',8/18/26 11:07:37,SINGLE,BUY,+1,0.00,TO OPEN,SPY,18 AUG 26,768,PUT,.94,.94,LMT',
    ].join('\r\n');
    const A = app([]); const w = A.w;
    await tick(100); reloj(w, '2026-08-18T15:30:00Z'); w.setModoNuevo('real');
    w.handleTosFile(new w.File([csvPaper], 'prueba2-AccountStatement.csv'));
    await tick(150);
    const imp = w.eval('tosImportacion');
    ok('paperMoney: reconoce la cuenta paper (con la columna «Total Cost» de más)', imp.modo === 'paper' && /Archivo de paperMoney/.test(texto(w, 'tos-import-status')));
    ok('paperMoney: 2 trades (una cerrada a mano y una venta abierta) y 2 cierres sin pareja', imp.trades.length === 2 && imp.sinEmparejar.length === 2, JSON.stringify([imp.trades.map(t => [t.hora, t.direccion, t.estado]), imp.sinEmparejar.map(p => p.instante.hora)]));
    ok('paperMoney: avisa de las ejecuciones que no se pudieron emparejar, en vez de inventar un trade', /⚠ 2 ejecución\(es\) de cierre sin apertura/.test(texto(w, 'tos-import-status')) && /11:09:27/.test(texto(w, 'tos-import-status')) && /11:12:19/.test(texto(w, 'tos-import-status')));
    w.fillFormFromTos(0);
    ok('cierre a mano (MKT): motivo «manual», sin OCO, y la cuenta vuelve a paper', g(w, 'f-motivo-salida').value === 'manual' && g(w, 'f-direccion').value === 'largo' && w.eval('modoNuevo') === 'paper');
    w.saveTrade(); await tick(60);
    const t1 = A.T()[0];
    ok('guardada: +8 brutos, $1.33 de comisiones, +6.67 netos, sin niveles de OCO', t1.pnl === 8 && t1.comisiones === 1.33 && t1.pnlNeto === 6.67 && t1.slPct === null && t1.tpPct === null && t1.motivoSalida === 'manual' && t1.modo === 'paper');
    w.fillFormFromTos(1);
    ok('posición abierta: sale como abierta, en venta, sin resultado', g(w, 'f-estado').value === 'abierto' && g(w, 'f-direccion').value === 'corto');
    w.saveTrade(); await tick(60);
    const t2 = A.T()[1];
    ok('guardada la venta abierta: sin P&L, con la comisión de la entrada y la hora de la orden', t2.estado === 'abierto' && t2.pnl === null && t2.pnlNeto === null && t2.direccion === 'corto' && t2.comisiones === 0.67 && t2.horaOrden === '11:20:22' && t2.primaLimite === 1.31);
  }
  {
    // Venta abierta por error en paperMoney: el bróker la liquida («LIQ»), la cuenta vuelve a su saldo inicial y no
    // hay precio de cierre. La compra posterior es otra posición (abre, no cierra).
    const csvLiq = [
      'This document was exported from the paperMoney® platform which provides a simulated trading environment.', '',
      'Account Statement for PRUEBA (ira) since 7/16/26 through 7/16/26', '',
      'Cash Balance',
      'DATE,TIME,TYPE,REF #,DESCRIPTION,Misc Fees,Commissions & Fees,AMOUNT,BALANCE',
      '7/16/26,01:00:00,BAL,,Cash balance at the start of business day 16.07 CST,,,,"100,000.00"',
      '7/16/26,10:24:39,TRD,="1",SOLD -1 SPY 100 (Weeklys) 16 JUL 26 753 CALL @1.61,-0.02,-0.65,161.00,"100,160.33"',
      '7/16/26,10:27:59,LIQ,="2",Cash liquidation,,,-160.33,"100,000.00"',
      '7/16/26,10:28:22,TRD,="3",BOT +1 SPY 100 (Weeklys) 16 JUL 26 753 CALL @1.97,-0.01,-0.65,-197.00,"99,802.34"', '',
      'Account Trade History',
      ',Exec Time,Spread,Side,Qty,Total Cost,Pos Effect,Symbol,Exp,Strike,Type,Price,Net Price,Order Type',
      ',7/16/26 10:28:22,SINGLE,BUY,+1,0.00,TO OPEN,SPY,16 JUL 26,753,CALL,1.97,1.97,MKT',
      ',7/16/26 10:24:39,SINGLE,SELL,-1,0.00,TO OPEN,SPY,16 JUL 26,753,CALL,1.61,1.61,LMT',
    ].join('\r\n');
    const A = app([]); const w = A.w;
    await tick(100); reloj(w, '2026-07-16T15:30:00Z');
    w.handleTosFile(new w.File([csvLiq], 'prueba3-AccountStatement.csv'));
    await tick(150);
    const imp = w.eval('tosImportacion');
    ok('liquidación: la venta queda cerrada por el bróker sin resultado y la compra posterior abre otra posición', imp.liquidadas.length === 1 && imp.trades.length === 2 && imp.sinEmparejar.length === 0, JSON.stringify(imp.trades.map(t => [t.hora, t.direccion, t.estado, t.primaOut, t.pnl, t.cierreVia])));
    const liq = imp.trades.find(x => x.cierreVia === 'LIQ'), abierta = imp.trades.find(x => x.estado === 'abierto');
    ok('liquidación: cierre forzado a las 10:27:59, sin prima de salida ni P&L', !!liq && liq.direccion === 'corto' && liq.estado === 'forzado' && liq.horaOut === '10:27:59' && liq.primaOut === null && liq.pnl === null && liq.motivoSalida === 'forzado');
    ok('liquidación: la compra de las 10:28 no se empareja con la venta (sigue abierta)', !!abierta && abierta.direccion === 'largo' && abierta.hora === '10:28:22' && abierta.prima === 1.97);
    ok('liquidación: el aviso lo explica', /liquidada\(s\) por el bróker/.test(texto(w, 'tos-import-status')) && /SPY 16 JUL 26 753 CALL/.test(texto(w, 'tos-import-status')));
  }
  {
    // Quien vendió pierde cuando la prima sube: un cierre por LÍMITE por encima de la entrada es el lado de pérdida.
    const csv = ['Account Trade History', ',Exec Time,Spread,Side,Qty,Pos Effect,Symbol,Exp,Strike,Type,Price,Net Price,Order Type',
      ',9/1/26 11:12:19,SINGLE,BUY,+1,TO CLOSE,SPY,1 SEP 26,765,PUT,1.13,1.13,LMT', ',9/1/26 11:09:27,SINGLE,SELL,-1,TO OPEN,SPY,1 SEP 26,765,PUT,1.11,1.11,LMT',
      ',9/1/26 10:33:00,SINGLE,SELL,-1,TO CLOSE,SPY,1 SEP 26,764,CALL,1.20,1.20,LMT', ',9/1/26 10:31:00,SINGLE,BUY,+1,TO OPEN,SPY,1 SEP 26,764,CALL,1.30,1.30,LMT'].join('\r\n');
    const { w } = app([]); await tick(100);
    const r = w.eval('parseTosCsv(' + JSON.stringify(csv) + ')');
    const venta = r.trades.find(x => x.direccion === 'corto'), compra = r.trades.find(x => x.direccion === 'largo');
    ok('motivo de salida por el lado del OCO que se tocó: venta cerrada por límite con pérdida → SL; compra por límite con pérdida → SL', r.trades.length === 2 && venta.pnl === -2 && venta.motivoSalida === 'SL' && compra.pnl === -10 && compra.motivoSalida === 'SL', JSON.stringify(r.trades.map(x => [x.direccion, x.pnl, x.motivoSalida])));
    ok('sin sección de comisiones en el archivo: comisiones quedan null (no 0)', venta.comisiones === null && compra.comisiones === null, JSON.stringify([venta.comisiones, compra.comisiones]));
  }
  {
    // A mano, sin CSV: una venta con la prima sugerida y el signo del P&L
    const A = app([]); const w = A.w;
    await tick(100); reloj(w, '2026-12-08T15:40:00Z'); w.navigate('nueva');
    base(w, { prima: '1.50', estado: 'ganancia' });
    elegir(w, 'f-direccion', 'corto');
    ok('venta manual: la prima sugerida se invierte (ganancia = prima a la baja, 1.05) y el aviso lo dice', g(w, 'f-prima-out').value === '1.05' && /Valor sugerido/.test(texto(w, 'f-prima-out-hint')), g(w, 'f-prima-out').value + ' ' + texto(w, 'f-prima-out-hint'));
    ok('venta manual: los niveles OCO se invierten (stop por encima de la entrada, $1.95; TP $1.05)', /Stop Loss 30%<\/div><div class="oco-box-val red">\$1.95/.test(g(w, 'f-oco-preview').innerHTML) && /Take Profit 30%<\/div><div class="oco-box-val green">\$1.05/.test(g(w, 'f-oco-preview').innerHTML) && /Venta \(posición corta\)/.test(texto(w, 'f-oco-preview')), texto(w, 'f-oco-preview').replace(/\s+/g, ' ').slice(0, 160));
    escribir(w, 'f-hora-out', '10:45');
    ok('venta manual: aviso en vivo de venta fuera de estrategia', avisos(w, 'f-avisos').some(a => /Venta de la opción/.test(a)));
    w.saveTrade(); await tick(60);
    ok('venta manual guardada: venta, +45 y estado ganancia', ultimo(A).direccion === 'corto' && ultimo(A).pnl === 45 && ultimo(A).estado === 'ganancia' && !('comisiones' in ultimo(A)));
  }

  // ───────────────────────── Exportación (C13) y CSV ─────────────────────────
  seccion('Exportación completa (C13) y CSV de siempre');
  {
    const A = app(TODOS); const w = A.w;
    await tick(100); reloj(w, '2026-12-08T16:00:00Z'); w.navigate('nueva');
    base(w, { hora: '10:35', delta: null, prima: null, strike: null }); elegir(w, 'f-estado', 'no_tomada'); elegir(w, 'f-motivo-no-tomada', 'sin_senal');
    escribir(w, 'f-ctx-bbw', '0'); escribir(w, 'f-ctx-rsi', '0');
    w.saveTrade(); await tick(60);
    w.exportCompleto();
    const json = JSON.parse(await blobTexto(w, A.llamadas.downloads.at(-1)));
    ok('C13: JSON con todos los registros (61 + la no tomada), pruebas incluidas', json.registros.length === 62 && json.registros.filter(t => t.esPrueba).length === 6 && json.registros.at(-1).decision === 'no_tomada');
    ok('C13: metadatos: esquema, instante ET y zona horaria', json.esquema === 2 && json.exportadoEn === '2026-12-08T11:00:00-05:00' && json.zonaHoraria === 'America/New_York');
    ok('C13: copia exacta: trae id y checklistDetalle de los viejos y los campos nuevos de los nuevos', json.registros[0].id === TODOS[0].id && JSON.stringify(json.registros.find(t => t.id === 'mrv4mt50a31o').checklistDetalle) === '[true,true,true,true,true]' && json.registros.at(-1).bbWidthPct === 0 && !('historial' in json.registros.at(-1)));
    w.setModoVista('real');
    w.exportCompleto(); w.exportData();
    ok('C13: no aplica el filtro Paper/Real (con el filtro en «Real» sigue exportando 62)', JSON.parse(await blobTexto(w, A.llamadas.downloads.at(-2))).registros.length === 62);
    const filas = parseCsv(await blobTexto(w, A.llamadas.downloads.at(-1)));
    const nt = filas.find(r => r.Estado === 'no_tomada');
    const conIv = TODOS.find(t => t.iv !== null && t.iv !== undefined);
    ok('CSV: mismas 32 columnas de siempre y una fila por registro (62 + cabecera)', Object.keys(filas[0]).length === 32 && filas.length === 62, Object.keys(filas[0]).length + ' col · ' + filas.length + ' filas');
    ok('CSV: la no tomada va sin strike, delta ni prima; BB Width y RSI en 0; score vacío', nt['Tipo'] === 'CALL' && nt.Strike === '' && nt.Delta === '' && nt['Prima entrada'] === '' && nt['BB Width/IV'] === '0' && nt.RSI === '0' && nt.Score === '', JSON.stringify(nt));
    ok('CSV: el BB Width de un registro viejo sigue saliendo por su alias iv', filas.find(r => r['Fecha'] === conIv.fecha && r['Hora entrada ET'] === conIv.hora)['BB Width/IV'] === String(conIv.iv));
  }

  // ───────────────────────── Informes con registros nuevos ─────────────────────────
  seccion('Informes y dashboard con registros del esquema 2');
  {
    const nt = { ...TODOS[0], id: 'notomada01', decision: 'no_tomada', estado: 'no_tomada', motivoNoTomada: 'chop', fecha: '2026-12-08', hora: '10:40', pnl: null, primaOut: null, prima: null, esPrueba: false, score: null, checklistEvaluado: false, checklistDetalle: null };
    const s2 = { ...TODOS[1], id: 'esquema2_01', esquema: 2, decision: 'tomada', fecha: '2026-12-08', hora: '10:50', score: null, checklistEvaluado: false, checklistDetalle: null, iv: undefined, bbWidthPct: 0.8, tipoMercado: 'tendencia_fuerte', pnl: 30, primaOut: 1.65, estado: 'ganancia', esPrueba: false, spyEntryPrice: 612, spyExitPrice: 612.6, delta: 0.46, creadoEn: '2026-12-08T10:55:00-05:00', origen: 'en_vivo' };
    const A = app(TODOS.concat([nt, s2])); const w = A.w;
    await tick(100);
    reloj(w, '2026-12-08T16:00:00Z');
    w.renderDashboard(); w.renderHistorial();
    ['resumen', 'por-hora', 'por-mes', 'por-ticker', 'mfe', 'paper-real', 'por-version', 'regimen', 'modelo', 'comparar'].forEach(t => w.showReportTab(t));
    ok('todos los informes se renderizan con registros nuevos, sin excepciones', A.llamadas.errores.length === 0, JSON.stringify(A.llamadas.errores).slice(0, 300));
    const st = w.stats(w.closedTrades());
    ok('la no tomada no entra y el trade nuevo sí: 56 cerrados, WR 35/56, P&L $693', w.closedTrades().length === 56 && st.wins === 35 && st.pnl === 693 && texto(w, 's-pnl') === '+$693' && texto(w, 's-wr-meta') === '35G / 21P', texto(w, 's-pnl') + ' ' + texto(w, 's-wr-meta'));
    ok('dashboard: «trades hoy» cuenta 1 (el tomado), no 2', texto(w, 's-today') === '1', texto(w, 's-today'));
    const tt = texto(w, 'r-ticker-table');
    ok('Por ticker: score medio solo sobre los evaluados (55) y avisa de los sin evaluar', /\/5 \(55\)/.test(tt) && /1 sin eval\./.test(tt), (tt.match(/[0-9.]+\/5 \([0-9]+\)/) || ['?'])[0] + ' | ' + (tt.match(/[0-9]+ sin eval\./) || ['?'])[0]);
    ok('Régimen: categorías nuevas de tipo de mercado', /Tendencia fuerte/.test(texto(w, 'r-reg-tipo')) && /Chop \/ lateral/.test(texto(w, 'r-reg-tipo')) && !/Momentum/.test(texto(w, 'r-reg-tipo')));
    ok('Modelo vs real: usa los precios de SPY del registro nuevo', /1 de 56 trades cerrados tienen los datos/.test(texto(w, 'r-mod-resumen')), texto(w, 'r-mod-resumen').slice(0, 120));
    w.showReportTab('resumen');
    ok('Estadísticas generales correctas con el registro nuevo', /Total trades/.test(texto(w, 'r-stats-general')) && texto(w, 'r-ver-table').includes('v'));
  }

  // ───────────────────────── Contexto calculado desde el precio ─────────────────────────
  seccion('Contexto calculado desde el precio de SPY (scripts/spy_contexto.py)');
  {
    // Registro real generado por el script: la compra del 27/11/2026 a las 10:47:12 ET (hora de la orden en TOS).
    const rec = JSON.parse(fs.readFileSync(path.join(REPO, 'scripts/pruebas/fixtures/contexto_calculado.json'), 'utf8'));
    const A = app([JSON.parse(JSON.stringify(rec))]); const w = A.w;
    await tick(100); reloj(w, '2026-12-14T16:00:00Z');
    w.openEdit(rec.id);
    const cuerpo = texto(w, 'edit-modal-body');
    ok('modal: bloque «Contexto calculado desde el precio de SPY» con el instante de la orden y el score del script',
       /Contexto calculado desde el precio de SPY/.test(cuerpo) && /27\/11\/2026 10:47:12 ET \(hora de la orden\)/.test(cuerpo)
       && /Score del script de TradingView3\/5/.test(cuerpo) && /Campos calculadosBB Width %/.test(cuerpo) && /, SPY al decidir, /.test(cuerpo) && /VWAP/.test(cuerpo), cuerpo.slice(cuerpo.indexOf('Contexto calculado'), cuerpo.indexOf('Contexto calculado') + 330));
    ok('modal: los valores calculados están en los campos de contexto',
       g(w, 'em-ctx-spy').value === String(rec.spyPrecioDecision) && g(w, 'em-ctx-ema9').value === String(rec.ema9) && g(w, 'em-ctx-vwap').value === String(rec.vwap)
       && g(w, 'em-ctx-bbw').value === String(rec.bbWidthPct) && g(w, 'em-ctx-rsi').value === String(rec.rsi) && g(w, 'em-ctx-efic').value === '1');
    w.saveEditTrade(); await tick(60);
    ok('guardar sin tocar no altera el registro ni su contexto calculado', JSON.stringify(porId(A, rec.id)) === JSON.stringify(rec));
    w.openEdit(rec.id);
    escribir(w, 'em-ctx-ema9', '721.70');
    w.saveEditTrade(); await tick(60);
    const d = porId(A, rec.id);
    ok('corregir a mano un valor calculado funciona y queda en el historial', d.ema9 === 721.7 && d.historial.some(h => h.campo === 'ema9' && h.antes === rec.ema9 && h.despues === 721.7));
    ok('…y el bloque sigue diciendo qué campos fueron calculados', d.contextoCalculado.campos.includes('ema9') && d.contextoCalculado.instante === rec.contextoCalculado.instante);
    w.exportCompleto(); w.exportData();
    const json = JSON.parse(await blobTexto(w, A.llamadas.downloads.at(-2)));
    ok('exportación completa: trae el contexto calculado, el score del script y su trazabilidad',
       json.registros[0].scoreScript === rec.scoreScript && JSON.stringify(json.registros[0].checklistScript) === JSON.stringify(rec.checklistScript) && json.registros[0].contextoCalculado.campos.length === rec.contextoCalculado.campos.length);
    const filaCsv = parseCsv(await blobTexto(w, A.llamadas.downloads.at(-1)))[0];
    ok('CSV de siempre: RSI y BB Width salen de los campos calculados', filaCsv.RSI === String(rec.rsi) && filaCsv['BB Width/IV'] === String(rec.bbWidthPct), JSON.stringify([filaCsv.RSI, filaCsv['BB Width/IV']]));
  }

  finalizar('Captura para el modelo (C1–C8, C10, C11, C13)');
})();
