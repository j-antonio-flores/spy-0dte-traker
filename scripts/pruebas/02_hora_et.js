// Fecha y hora en Nueva York (C5): la fecha «hoy», los sellos creadoEn/editadoEn y la propuesta de origen.
// Se fijan relojes concretos para probar verano, invierno, medianoche y el cambio de día.
const H = require('./harness');
const { REPO, TODOS, ok, seccion, finalizar, cargar, tick, blobTexto, reloj, g, texto, escribir, elegir, marcar, toggle, ultimo, porId, avisos, notif, filaHist, parseCsv } = H;
const app = (trades, opts) => { const r = cargar(null, trades, opts); r.T = () => r.w.eval('trades'); return r; };   // síncrona, como en las suites
const base = H.base;
(async () => {
  const { w } = cargar(null, []);
  await tick(100);
  const fija = iso => reloj(w, iso);   // fija «ahora»
  // 2026-07-15 20:30 ET = 2026-07-16 00:30 UTC  (fecha UTC distinta a la fecha ET)
  fija('2026-07-16T00:30:00Z');
  ok('today() a las 20:30 ET da el día ET (no el UTC)', w.today() === '2026-07-15', w.today());
  ok('getETMinutes() a las 20:30 ET', JSON.stringify([w.getETMinutes().h, w.getETMinutes().m, w.getETMinutes().str]) === JSON.stringify([20, 30, '20:30:00']), JSON.stringify(w.getETMinutes()));
  // 2026-12-05 00:10 ET = 05:10 UTC: medianoche no debe dar "24"
  fija('2026-12-05T05:10:00Z');   // 00:10 ET
  ok('medianoche ET = 00, día 5', w.today() === '2026-12-05' && w.getETMinutes().h === 0, w.today() + ' ' + w.getETMinutes().h);
  const casos = [  // [fecha, hora ET, instante UTC esperado]
    ['2026-07-15', '10:28', '2026-07-15T14:28:00Z'],   // verano (EDT, −04:00)
    ['2026-12-05', '09:47', '2026-12-05T14:47:00Z'],   // invierno (EST, −05:00)
    ['2026-10-30', '11:45', '2026-10-30T15:45:00Z'],   // aún en horario de verano
    ['2026-11-05', '10:28', '2026-11-05T15:28:00Z'],   // ya en horario de invierno
    ['2026-06-30', '22:36', '2026-07-01T02:36:00Z'],   // de noche, cambia el día en UTC
  ];
  for (const [f, h, utc] of casos) {
    const ms = w.msDeHoraET(f, h);
    ok(`msDeHoraET(${f} ${h}) = ${utc}`, ms === Date.parse(utc), new Date(ms).toISOString());
  }
  ok('msDeHoraET inválida → NaN', Number.isNaN(w.msDeHoraET('', '10:00')) && Number.isNaN(w.msDeHoraET('2026-07-15', '')));
  const iso = w.isoET(w.Date.parse('2026-07-15T14:28:00Z')), isoInv = w.isoET(w.Date.parse('2026-12-05T14:47:00Z'));
  ok('isoET verano lleva -04:00', iso === '2026-07-15T10:28:00-04:00', iso);
  ok('isoET invierno lleva -05:00', isoInv === '2026-12-05T09:47:00-05:00', isoInv);
  ok('fmtIsoET', w.fmtIsoET(iso) === '15/07/2026 10:28 ET', w.fmtIsoET(iso));
  fija('2026-07-15T14:40:00Z');   // 12 min después de la entrada
  ok('origen propuesto en_vivo (<30 min)', w.proponerOrigen('2026-07-15', '10:28') === 'en_vivo');
  fija('2026-07-15T15:30:00Z');   // 62 min después
  ok('origen propuesto retroactivo (>30 min)', w.proponerOrigen('2026-07-15', '10:28') === 'retroactivo');
  fija('2026-07-15T14:10:00Z');   // 18 min antes de entrar
  ok('origen en_vivo si se registra justo antes de entrar', w.proponerOrigen('2026-07-15', '10:28') === 'en_vivo');
  ok('origen retroactivo si no hay hora', w.proponerOrigen('2026-07-15', '') === 'retroactivo');
  ok('minutosDeHora', w.minutosDeHora('09:45') === 585 && w.minutosDeHora('11:30') === 690 && w.minutosDeHora('') === null && w.minutosDeHora('x') === null);
  finalizar('Fecha y hora ET (C5)');
})();
