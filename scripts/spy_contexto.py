#!/usr/bin/env python3
"""Contexto de la decisión, recalculado desde el precio de SPY.

Calcula lo mismo que el indicador de TradingView (EMA 9/21, VWAP, RSI 14, BB Width %, ATR, gap, rango de apertura,
cruces del VWAP, eficiencia, delta estimado con la regla del script y score del checklist) para el instante de una decisión, usando SOLO velas anteriores a
ese instante. Así no hay que teclear el Data Window en el momento: se registra el trade después y el contexto se
calcula solo. Los precios salen de una fuente pública gratuita, sin registro ni clave. Solo usa la biblioteca estándar.

  python3 scripts/spy_contexto.py actualizar
      Baja las velas de SPY de 1 minuto y las diarias y las guarda en datos/. Ejecutar al menos cada 3 semanas:
      la fuente solo conserva 30 días de velas de 1 minuto, y lo que no se guarda se pierde.
      Además escribe datos/spy_precios.json, el archivo que carga la app (Nuevo Trade → «Cargar precios de SPY…»):
      con él la app rellena sola el contexto al importar el estado de cuenta de TOS. El navegador no puede bajar
      los precios por su cuenta, por eso hay que cargarlo a mano después de cada `actualizar`.

  python3 scripts/spy_contexto.py calcular [--aplicar --salida archivo] [--si]
      Rellena el contexto de los registros de trades.json que no lo tienen. Por defecto solo muestra lo que
      rellenaría. Con --aplicar escribe OTRO archivo (nunca pisa el de entrada), tras pedir confirmación.

  python3 scripts/spy_contexto.py vela 2026-11-27 10:30        # valores de una vela de 15 min cerrada
  python3 scripts/spy_contexto.py en 2026-11-27 10:47:30      # valores en el instante de una decisión
  python3 scripts/spy_contexto.py verificar                   # velas de 15 min construidas contra las nativas
  python3 scripts/spy_contexto.py autoprueba                 # comprobaciones de los indicadores

Cómo se calcula
  - Velas de 15 min armadas desde las de 1 min, solo sesión regular (9:30–16:00 ET), ancladas a las 9:30.
  - Instante de la decisión: `horaOrden` del registro si existe (cuando se colocó la orden de entrada); si no, la
    `hora` de entrada tomada al segundo 0, para no usar ningún dato posterior.
  - Vela en formación: la vela de 15 min en curso, hecha solo con los minutos ya completados antes del instante.
  - VWAP con las velas de 1 min (así coincide con el Data Window); Bollinger con desviación típica.
  - Los indicadores necesitan 8 días de bolsa anteriores para converger; antes de eso no se calcula.

Validado contra el Data Window de TradingView el 2026-12-10 (vela del 27/11/2026 10:30): VWAP, ATR diario, gap,
cruces y eficiencia coinciden; EMA, RSI y ATR difieren en el segundo decimal porque la fuente de precios no es la
misma que la del gráfico.
"""
import argparse
import datetime
import http.cookiejar
import json
import math
import pathlib
import statistics
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from zoneinfo import ZoneInfo

ET = ZoneInfo('America/New_York')
RAIZ = pathlib.Path(__file__).resolve().parent.parent
ARCHIVO_1M = RAIZ / 'datos' / 'spy_1m.jsonl'
ARCHIVO_1D = RAIZ / 'datos' / 'spy_1d.jsonl'
ARCHIVO_PAQUETE = RAIZ / 'datos' / 'spy_precios.json'    # el que carga la app
DIAS_EN_NAVEGADOR = 60                                     # días de velas de 1 min que la app guarda en el navegador
APERTURA, CIERRE = 9 * 60 + 30, 16 * 60          # sesión regular, en minutos
FIN_RANGO_APERTURA = 10 * 60                    # i_reg_or_fin = 1000 en el script
AGENTE = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36'
DIAS_ARRANQUE = 8                                # días de bolsa previos que necesitan los indicadores
VERSION_CONTEXTO = 1
FUENTE = 'SPY, velas de 1 min (Yahoo Finance)'
CAMPOS_CONTEXTO = ['spyPrecioDecision', 'ema9', 'ema21', 'vwap', 'rsi', 'bbWidthPct', 'delta', 'velaEstado', 'scoreScript', 'checklistScript',
                   'spyEntryPrice', 'spyExitPrice',
                   'regAtr', 'regAtrDiario', 'regGap', 'regRangoAp', 'regCruces', 'regEfic']


# ───────── descarga ─────────
class Fuente:
    """Velas OHLCV de Yahoo Finance. Abre sesión con cookie + token, que es lo que exige."""

    def __init__(self):
        self.op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
        self.op.addheaders = [('User-Agent', AGENTE)]
        self.peticiones = 0
        self._crumb = None

    def _get(self, url):
        self.peticiones += 1
        with self.op.open(url, timeout=20) as r:
            return r.read()

    def serie(self, simbolo, intervalo, desde, hasta, max_dias=None):
        """{timestamp_utc: vela} entre `desde` y `hasta` (datetime con zona). `max_dias` parte el rango en trozos."""
        if self._crumb is None:
            try:
                self._get('https://fc.yahoo.com')                  # responde 404: es normal, deja la cookie
            except Exception:
                pass
            self._crumb = self._get('https://query2.finance.yahoo.com/v1/test/getcrumb').decode()
        out = {}
        p1, p2 = int(desde.timestamp()), int(hasta.timestamp())
        while p1 < p2:
            fin = p2 if not max_dias else min(p2, p1 + max_dias * 86400 - 1)
            url = 'https://query2.finance.yahoo.com/v8/finance/chart/' + urllib.parse.quote(simbolo) + '?' + urllib.parse.urlencode(
                dict(interval=intervalo, period1=p1, period2=fin, includePrePost='false', crumb=self._crumb))
            res = (json.loads(self._get(url)).get('chart') or {}).get('result')
            if res:
                q = res[0]['indicators']['quote'][0]
                for i, t in enumerate(res[0]['timestamp']):
                    if q['open'][i] is None or q['close'][i] is None:
                        continue                                # minuto sin negociar
                    out[t] = dict(t=t, o=q['open'][i], h=q['high'][i] or q['open'][i], l=q['low'][i] or q['open'][i],
                                  c=q['close'][i], v=q['volume'][i] or 0)
            p1 = fin
        return out


def guardar_cache(ruta, velas):
    """`velas`: {timestamp: dict}. Guarda ordenado, una vela por línea."""
    ruta.parent.mkdir(parents=True, exist_ok=True)
    temporal = ruta.with_suffix(ruta.suffix + '.tmp')
    with temporal.open('w', encoding='utf-8', newline='\n') as f:
        for t in sorted(velas):
            v = velas[t]
            f.write(json.dumps([t, round(v['o'], 4), round(v['h'], 4), round(v['l'], 4), round(v['c'], 4), int(round(v['v']))],
                               separators=(',', ':')) + '\n')
    temporal.replace(ruta)


def cargar_cache(ruta):
    out = {}
    if ruta.exists():
        for linea in ruta.read_text(encoding='utf-8').splitlines():
            if not linea.strip():
                continue
            t, o, h, l, c, v = json.loads(linea)
            out[t] = dict(t=t, o=o, h=h, l=l, c=c, v=v)
    return out


def guardar_paquete(quieto=False):
    """datos/spy_precios.json: el archivo que carga la app (botón «Cargar precios de SPY» en Nuevo Trade).
    Lleva los últimos DIAS_EN_NAVEGADOR días de velas de 1 min y las diarias; la app lo guarda en el navegador
    y con él rellena sola el contexto al importar el estado de cuenta de TOS."""
    m1, d1 = cargar_cache(ARCHIVO_1M), cargar_cache(ARCHIVO_1D)
    if not m1:
        return
    ahora = time.time()
    fila = lambda b: [b['t'], b['o'], b['h'], b['l'], b['c'], b['v']]
    paquete = dict(fuente=FUENTE, version=1, actualizado=datetime.datetime.now(ET).isoformat(timespec='seconds'),
                   minutos=[fila(m1[t]) for t in sorted(m1) if t >= ahora - DIAS_EN_NAVEGADOR * 86400],
                   diarias=[fila(d1[t]) for t in sorted(d1) if t >= ahora - 450 * 86400])
    ARCHIVO_PAQUETE.parent.mkdir(parents=True, exist_ok=True)
    ARCHIVO_PAQUETE.write_text(json.dumps(paquete, separators=(',', ':')), encoding='utf-8', newline='\n')
    if not quieto:
        dias = sorted({datetime.datetime.fromtimestamp(b[0], ET).date() for b in paquete['minutos']})
        print(f'       para la app: {ARCHIVO_PAQUETE.relative_to(RAIZ)} · velas de 1 min del {dias[0]} al {dias[-1]}'
              f' → en Nuevo Trade, «Cargar precios de SPY…»')


def actualizar(quieto=False):
    """Baja lo que falte de los últimos 30 días y lo junta con lo ya guardado. Devuelve (nuevas de 1 min, nuevas diarias)."""
    f = Fuente()
    ahora = datetime.datetime.now(ET)
    m1 = cargar_cache(ARCHIVO_1M)
    # sin caché se baja todo lo disponible (30 días); con caché, desde 10 minutos antes de la última vela guardada
    # (la última puede haber quedado a medias)
    desde = datetime.datetime.fromtimestamp(max(m1) - 600, ET) if m1 else ahora - datetime.timedelta(days=29, hours=14)
    nuevas = 0
    if desde < ahora:
        try:
            bajadas = f.serie('SPY', '1m', desde, ahora, max_dias=7)
        except urllib.error.HTTPError as e:
            raise SystemExit(f'La fuente no entregó velas de 1 min (HTTP {e.code}). Vuelve a intentarlo en unos minutos.')
        nuevas = len(set(bajadas) - set(m1))
        m1.update(bajadas)
        if m1:
            guardar_cache(ARCHIVO_1M, m1)
    d1 = cargar_cache(ARCHIVO_1D)
    try:
        bajadas_d = f.serie('SPY', '1d', ahora - datetime.timedelta(days=450), ahora)
    except urllib.error.HTTPError:
        bajadas_d = {}
    nuevas_d = len(set(bajadas_d) - set(d1))
    d1.update(bajadas_d)
    if d1:
        guardar_cache(ARCHIVO_1D, d1)
    if not quieto:
        dias = sorted({datetime.datetime.fromtimestamp(t, ET).date() for t in m1})
        print(f'datos: {len(m1)} velas de 1 min guardadas en {ARCHIVO_1M.relative_to(RAIZ)} · {len(dias)} días de bolsa'
              + (f', del {dias[0]} al {dias[-1]}' if dias else '') + f' · {nuevas} nuevas · {f.peticiones} peticiones')
        print(f'       {len(d1)} velas diarias en {ARCHIVO_1D.relative_to(RAIZ)} ({nuevas_d} nuevas)')
        if dias:
            primer_util = dias[DIAS_ARRANQUE] if len(dias) > DIAS_ARRANQUE else None
            print(f'       con contexto calculable desde: {primer_util}' if primer_util else
                  f'       aún no hay {DIAS_ARRANQUE} días de bolsa guardados: el contexto se podrá calcular a partir del {DIAS_ARRANQUE}º día')
        guardar_paquete()
    return nuevas, nuevas_d


def cargar_datos():
    """(minutos, diarias) desde la caché, con fecha y hora de Nueva York."""
    m1 = [dict(v, dt=datetime.datetime.fromtimestamp(v['t'], ET)) for v in cargar_cache(ARCHIVO_1M).values()]
    d1 = [dict(v, dt=datetime.datetime.fromtimestamp(v['t'], ET)) for v in cargar_cache(ARCHIVO_1D).values()]
    return sorted(m1, key=lambda b: b['t']), sorted(d1, key=lambda b: b['t'])


# ───────── velas de 15 min a partir de las de 1 min ─────────
def en_sesion(b):
    return APERTURA <= b['dt'].hour * 60 + b['dt'].minute < CIERRE


def vela15(minutos):
    return dict(o=minutos[0]['o'], h=max(b['h'] for b in minutos), l=min(b['l'] for b in minutos), c=minutos[-1]['c'], v=sum(b['v'] for b in minutos))


def construir_velas15(minutos, hasta=None):
    """Velas de 15 min cerradas. `hasta` (datetime) descarta la que aún no cerraba en ese instante."""
    grupos = {}
    for b in minutos:
        if en_sesion(b):
            grupos.setdefault((b['dt'].date(), (b['dt'].hour * 60 + b['dt'].minute - APERTURA) // 15), []).append(b)
    out = []
    for (dia, k) in sorted(grupos):
        ini = datetime.datetime.combine(dia, datetime.time(0, 0), tzinfo=ET) + datetime.timedelta(minutes=APERTURA + 15 * k)
        if hasta is not None and ini + datetime.timedelta(minutes=15) > hasta:
            continue
        v = vela15(grupos[(dia, k)])
        v.update(dia=dia, ini=ini, fin=ini + datetime.timedelta(minutes=15), n=len(grupos[(dia, k)]), lote=grupos[(dia, k)])
        out.append(v)
    return out


def vela_en_formacion(minutos, instante):
    """La vela de 15 min en curso en `instante`, hecha solo con los MINUTOS ya completados antes de ese instante."""
    if not (APERTURA <= instante.hour * 60 + instante.minute < CIERRE):
        return None
    k = (instante.hour * 60 + instante.minute - APERTURA) // 15
    ini = instante.replace(hour=0, minute=0, second=0, microsecond=0) + datetime.timedelta(minutes=APERTURA + 15 * k)
    lote = [b for b in minutos if ini <= b['dt'] < instante.replace(second=0) and en_sesion(b)]   # a las 10:47:30 el minuto 10:47 no ha terminado
    if not lote:
        return None
    v = vela15(lote)
    v.update(dia=instante.date(), ini=ini, fin=ini + datetime.timedelta(minutes=15), n=len(lote), lote=lote, formacion=True)
    return v


# ───────── indicadores, con las mismas definiciones que Pine ─────────
def ema(valores, n):                                   # ta.ema
    a, e, out = 2 / (n + 1), None, []
    for v in valores:
        e = v if e is None else a * v + (1 - a) * e
        out.append(e)
    return out


def rma(valores, n):                                   # ta.rma: arranca con la media de los primeros n valores
    out, s, ini = [], None, []
    for v in valores:
        if s is None:
            ini.append(v)
            if len(ini) == n:
                s = sum(ini) / n
        else:
            s = (v + (n - 1) * s) / n
        out.append(s)
    return out


def rsi(cierres, n=14):                                # ta.rsi
    cambios = [cierres[i] - cierres[i - 1] for i in range(1, len(cierres))]
    sube = rma([max(x, 0) for x in cambios], n)
    baja = rma([max(-x, 0) for x in cambios], n)
    out = [None]
    for u, d in zip(sube, baja):
        out.append(None if u is None or (u == 0 and d == 0) else (100.0 if d == 0 else 100 - 100 / (1 + u / d)))
    return out


def sma(valores, n):
    out = []
    for i in range(len(valores)):
        ventana = valores[i - n + 1:i + 1]
        out.append(None if i < n - 1 or any(v is None for v in ventana) else sum(ventana) / n)
    return out


def bandas(cierres, n=20, mult=2.0):                   # ta.bb, con desviación típica (la convención del Data Window)
    medio, ancho = [], []
    for i in range(len(cierres)):
        if i < n - 1:                                   # aún no hay 20 velas
            medio.append(None); ancho.append(None)
            continue
        ventana = cierres[i - n + 1:i + 1]
        m = statistics.fmean(ventana)
        medio.append(m)
        ancho.append(2 * mult * statistics.pstdev(ventana) / m * 100)
    promedio = sma(ancho, 5)                            # bb_width_avg = ta.sma(bb_width, 5)
    # iv_expanding = bb_width > bb_width[1] and bb_width > bb_width_avg
    expanding = [bool(i and ancho[i] is not None and ancho[i - 1] is not None and promedio[i] is not None
                      and ancho[i] > ancho[i - 1] and ancho[i] > promedio[i]) for i in range(len(ancho))]
    return dict(medio=medio, ancho=ancho, expanding=expanding)


def atr(velas, n=14):                                  # ta.atr
    rango = []
    for i, v in enumerate(velas):
        if i == 0:
            rango.append(v['h'] - v['l'])
        else:
            c = velas[i - 1]['c']
            rango.append(max(v['h'] - v['l'], abs(v['h'] - c), abs(v['l'] - c)))
    return rma(rango, n)


def cruce(a0, b0, a1, b1):                             # ta.cross
    return (a0 < b0 and a1 > b1) or (a0 > b0 and a1 < b1)


def delta_estimado(spy, atr, strike, tipo):
    """Delta estimado del contrato con la regla del script de TradingView (series «Delta CALL/PUT estimado»):
    0.50 − distancia al strike en ATR × 0.12, acotado a 0.10–0.95. CALL mide hacia arriba, PUT hacia abajo.
    Es la aproximación del script (no el delta real de la cadena de TOS): se puede sobreescribir a mano."""
    if spy is None or atr is None or not strike or atr <= 0:
        return None
    dist = ((strike - spy) / atr) if tipo == 'CALL' else ((spy - strike) / atr)
    return round(min(0.95, max(0.10, 0.50 - dist * 0.12)), 4)


def contexto(velas, diarias):
    """Valores de todas las series en la ÚLTIMA vela de `velas` (cerradas + la en formación, si la hay)."""
    cierres = [v['c'] for v in velas]
    e9, e21 = ema(cierres, 9), ema(cierres, 21)
    r = rsi(cierres, 14)
    bb = bandas(cierres, 20, 2.0)
    a = atr(velas, 14)
    i = len(velas) - 1
    dia, actual = velas[i]['dia'], velas[i]
    de_hoy = [v for v in velas if v['dia'] == dia]
    # VWAP de la sesión (ta.vwap(hlc3)), con las velas de 1 min: es como lo calcula TradingView
    vw, pv, vv = [], 0.0, 0.0
    for v in de_hoy:
        for b in v['lote']:
            tp = (b['h'] + b['l'] + b['c']) / 3
            pv += tp * b['v']
            vv += b['v']
        vw.append(pv / vv if vv else v['c'])
    # ATR diario hasta AYER (request.security(..., "D", ta.atr(14)[1])) y cierre de ayer
    previas = [d for d in diarias if d['dt'].date() < dia]
    atr_d = atr(previas, 14)[-1] if len(previas) >= 15 else None
    cierre_ayer = previas[-1]['c'] if previas else None
    # apertura de hoy: la de la vela diaria (d_open del script). El primer minuto a veces no trae el precio de subasta.
    apertura_hoy = next((d['o'] for d in diarias if d['dt'].date() == dia), de_hoy[0]['lote'][0]['o'])
    gap = (abs(apertura_hoy - cierre_ayer) / max(atr_d, 0.01)) if None not in (cierre_ayer, atr_d) else None
    # rango de apertura / ATR diario: de 9:30 a 10:00, disponible desde las 10:00
    rango_ap = None
    if actual['ini'].hour * 60 + actual['ini'].minute >= FIN_RANGO_APERTURA and atr_d is not None:
        franja = [v for v in de_hoy if v['ini'].hour * 60 + v['ini'].minute < FIN_RANGO_APERTURA]
        if franja:
            rango_ap = (max(v['h'] for v in franja) - min(v['l'] for v in franja)) / max(atr_d, 0.01)
    # cruces del VWAP hoy (no cuenta la primera vela del día)
    cruces, base = 0, len(velas) - len(de_hoy)          # `vw` solo trae las velas de hoy
    for k in range(base + 1, len(velas)):
        if cruce(cierres[k - 1], vw[k - 1 - base], cierres[k], vw[k - base]):
            cruces += 1
    # eficiencia: movimiento neto ÷ recorrido en las últimas 4 velas, solo si hoy hay más de 4
    efic = None
    if len(de_hoy) > 4 and i >= 4:
        ruta = sum(abs(cierres[k] - cierres[k - 1]) for k in range(i - 3, i + 1))
        if ruta > 0:
            efic = abs(cierres[i] - cierres[i - 4]) / ruta
    # score del checklist del script
    vw_actual = vw[-1]                                   # VWAP de la vela actual (hoy)
    c1 = (e9[i] > e21[i] and cierres[i] > vw_actual) or (e9[i] < e21[i] and cierres[i] < vw_actual)
    c2 = r[i] is not None and 35 <= r[i] <= 70
    c3 = bb['ancho'][i] is not None and bb['ancho'][i] < 3.5 and not bb['expanding'][i]
    hm = actual['ini'].hour * 60 + actual['ini'].minute
    c4 = 9 * 60 + 45 <= hm <= 11 * 60 + 30
    c5 = actual['ini'].weekday() not in (0, 2, 4)       # lunes, miércoles, viernes
    detalle = [bool(c1), bool(c2), bool(c3), bool(c4), bool(c5)]
    return dict(spy=cierres[i], ema9=e9[i], ema21=e21[i], vwap=vw_actual, rsi=r[i], bbWidthPct=bb['ancho'][i], atr=a[i], atr_diario=atr_d,
                gap=gap, rango_ap=rango_ap, cruces=cruces, efic=efic, score=sum(detalle), detalle=detalle,
                en_formacion=bool(actual.get('formacion')), minutos_en_vela=actual['n'], vela=actual)


def evaluar(minutos, diarias, instante):
    """Contexto tal como se veía en `instante`: velas cerradas hasta ese momento + la vela en formación.
    None si a esa hora todavía no había ninguna vela del día (antes de las 9:30)."""
    cerradas = construir_velas15(minutos, hasta=instante)
    formando = vela_en_formacion(minutos, instante)
    velas = cerradas + ([formando] if formando else [])
    if not velas or velas[-1]['dia'] != instante.date():
        return None                                  # antes de la apertura: todavía no hay ninguna vela del día
    return contexto(velas, diarias)


# ───────── aplicación a los registros ─────────
def redondear(valores):
    out = {}
    for k, v in valores.items():
        if isinstance(v, float):
            out[k] = round(v, 4)
        else:
            out[k] = v
    return out


DECIMALES = dict(spyPrecioDecision=2, ema9=2, ema21=2, vwap=2, rsi=2, bbWidthPct=4, delta=4, regAtr=4, regAtrDiario=4, regGap=4, regRangoAp=4, regEfic=4)


def valores_de(c, tipo=None, strike=None):
    """Campos del registro a partir del contexto calculado (null donde la serie aún no existe a esa hora).
    Precios y RSI con 2 decimales, como el Data Window; el resto con 4. El delta se estima si hay strike."""
    n = lambda k, x: None if x is None else round(x, DECIMALES[k])
    return dict(
        spyPrecioDecision=n('spyPrecioDecision', c['spy']), ema9=n('ema9', c['ema9']), ema21=n('ema21', c['ema21']), vwap=n('vwap', c['vwap']),
        rsi=n('rsi', c['rsi']), bbWidthPct=n('bbWidthPct', c['bbWidthPct']),
        delta=delta_estimado(c['spy'], c['atr'], strike, tipo),
        velaEstado='en_formacion' if c['en_formacion'] else 'cerrada',
        scoreScript=c['score'], checklistScript=c['detalle'],
        regAtr=n('regAtr', c['atr']), regAtrDiario=n('regAtrDiario', c['atr_diario']), regGap=n('regGap', c['gap']), regRangoAp=n('regRangoAp', c['rango_ap']),
        regCruces=c['cruces'], regEfic=n('regEfic', c['efic']))


def precio_salida(minutos, t):
    """Cierre del minuto que contiene la salida del trade (horaOut, o horaOutExacta con segundos). null si no hay velas."""
    if not minutos or t.get('decision') == 'no_tomada' or t.get('estado') == 'no_tomada' or t.get('estado') == 'abierto':
        return None
    fecha, hora = t.get('fecha') or '', str(t.get('horaOut') or '')
    if len(hora) < 5:
        return None
    seg = 0
    exacta = str(t.get('horaOutExacta') or '')
    if len(exacta) == 8 and exacta[:5] == hora and not re.match(r'^\d{1,2}:\d{2}:\d{2}$', hora):
        seg = int(exacta[6:])
    try:
        d = datetime.date.fromisoformat(fecha)
        h, m = map(int, hora[:5].split(':'))
        instante = datetime.datetime.combine(d, datetime.time(h, m, seg), tzinfo=ET)
    except ValueError:
        return None
    anterior = None
    for b in minutos:                                   # vienen ordenados: se corta al pasar del instante
        if b['dt'].date() > d:
            break
        if b['dt'].date() != d or b['dt'] > instante:
            continue
        anterior = b
    return round(anterior['c'], 2) if anterior else None


def instante_de(t):
    """(datetime, de dónde salió) del instante de la decisión de un registro, o (None, motivo)."""
    fecha, hora = t.get('fecha') or '', t.get('hora') or ''
    try:
        d = datetime.date.fromisoformat(fecha)
    except ValueError:
        return None, 'sin fecha'
    orden = str(t.get('horaOrden') or '')
    if len(orden) == 8 and orden[2] == ':' and orden[5] == ':':
        h, m, s = map(int, orden.split(':'))
        return datetime.datetime.combine(d, datetime.time(h, m, s), tzinfo=ET), 'horaOrden'
    if len(hora) == 5 and hora[2] == ':':
        h, m = map(int, hora.split(':'))
        return datetime.datetime.combine(d, datetime.time(h, m, 0), tzinfo=ET), 'hora'
    return None, 'sin hora'


def calcular(args):
    entrada = pathlib.Path(args.trades)
    if not entrada.is_file():
        raise SystemExit(f'No existe {entrada}')
    if args.aplicar:
        if not args.salida:
            raise SystemExit('Con --aplicar hace falta --salida <archivo>.')
        if pathlib.Path(args.salida).resolve() == entrada.resolve():
            raise SystemExit('La salida debe ser otro archivo: el de entrada no se sobrescribe.')
    registros = json.loads(entrada.read_text(encoding='utf-8'))
    if not isinstance(registros, list):
        raise SystemExit('El archivo no es una lista de trades.')
    if not ARCHIVO_1M.exists():
        print('No hay datos guardados: ejecuta primero `actualizar`.')
        raise SystemExit(1)
    minutos, diarias = cargar_datos()
    dias = sorted({b['dt'].date() for b in minutos if en_sesion(b)})
    if not dias:
        raise SystemExit('La caché de velas está vacía: ejecuta `actualizar`.')
    salida, informes = [], []
    for original in registros:
        t = dict(original)
        instante, origen = instante_de(t)
        if instante is None:
            salida.append(t); continue
        previos = sum(1 for d in dias if d < instante.date())
        # Falta un campo si está vacío y este script no lo intentó ya para ese mismo instante. Una serie que aún no
        # existía a esa hora (la eficiencia antes de las 10:30) queda vacía a propósito y no se repite en cada ejecución.
        # Si el registro cambió de hora, lo calculado antes ya no vale y se repite.
        previo = t.get('contextoCalculado') or {}
        mismo_instante = previo.get('instante') == instante.isoformat(timespec='seconds')
        ya = previo.get('campos', []) if mismo_instante else []
        faltan = [k for k in CAMPOS_CONTEXTO if t.get(k) is None and k not in ya]
        if not mismo_instante:
            faltan += [k for k in previo.get('campos', []) if k in CAMPOS_CONTEXTO]   # lo calculado para otra hora ya no vale
        if args.recalcular:
            faltan = sorted(set(faltan) | set(ya))
        if not faltan:
            salida.append(t); continue
        if instante.date() < dias[0]:
            motivo = f'anterior al primer día guardado ({dias[0]:%d/%m/%Y}): la fuente solo conserva 30 días de velas de 1 min'
        elif instante.date() > dias[-1]:
            motivo = 'todavía no hay velas de ese día (ejecuta `actualizar` cuando haya cerrado el mercado)'
        elif instante.date() not in dias:
            motivo = 'no hay velas de 1 min de ese día (día sin mercado)'
        elif previos < DIAS_ARRANQUE:
            motivo = f'solo {previos} días de bolsa guardados antes (los indicadores necesitan {DIAS_ARRANQUE})'
        else:
            motivo = None
        if motivo:
            informes.append((t, instante, origen, None, motivo))
            salida.append(t); continue
        c = evaluar(minutos, diarias, instante)
        if c is None:
            informes.append((t, instante, origen, None, 'fuera de la sesión regular (9:30–16:00 ET)'))
            salida.append(t); continue
        valores = valores_de(c, tipo=t.get('tipo'), strike=t.get('strike'))
        valores['spyEntryPrice'] = valores['spyPrecioDecision']             # mismo instante que la decisión
        valores['spyExitPrice'] = precio_salida(minutos, t)
        faltan = [k for k in faltan if valores.get(k) is not None or k not in ('spyExitPrice',)]   # sin hora de salida no se intenta
        for k in faltan:
            t[k] = valores[k]
        t['contextoCalculado'] = dict(fuente=FUENTE, version=VERSION_CONTEXTO, calculadoEn=datetime.datetime.now(ET).isoformat(timespec='seconds'),
                                      instante=instante.isoformat(timespec='seconds'), instanteOrigen=origen, campos=sorted(set(ya) | set(faltan)))
        # el resto de la lectura de 1 min (tendencia, tipo de mercado) sigue siendo del usuario
        informes.append((t, instante, origen, c, None))
        salida.append(t)
    hechos = [i for i in informes if i[3]]
    pendientes = [i for i in informes if i[3] is None]
    print(f'Registros: {len(registros)} · con contexto calculado ahora: {len(hechos)} · sin poder calcular: {len(pendientes)}'
          f' · sin cambios: {len(registros) - len(hechos) - len(pendientes)}')
    celda = lambda x, ancho, dec=2: f"{(format(x, f'.{dec}f') if x is not None else '—'):>{ancho}}"
    if hechos:
        print(f"\n{'id':13} {'instante':20} {'sale de':8} {'SPY':>8} {'EMA 9':>8} {'EMA 21':>8} {'VWAP':>8} {'RSI':>6} {'BBW':>6} {'Δest':>6} {'ATR':>6} {'scr':>4}  vela")
        for t, instante, origen, c, _ in hechos:
            v = valores_de(c, tipo=t.get('tipo'), strike=t.get('strike'))
            print(f"{str(t.get('id', '?')):13} {instante:%d/%m/%Y %H:%M:%S} {'orden' if origen == 'horaOrden' else 'hora':8} {celda(v['spyPrecioDecision'], 8)} {celda(v['ema9'], 8)} "
                  f"{celda(v['ema21'], 8)} {celda(v['vwap'], 8)} {celda(v['rsi'], 6)} {celda(v['bbWidthPct'], 6, 4)} {celda(v['delta'], 6)} {celda(v['regAtr'], 6)} {v['scoreScript']:>4}  "
                  f"{'en formación' if v['velaEstado'] == 'en_formacion' else 'cerrada'}")
        print('\nSe rellenan solo los campos que están vacíos: lo que ya tuviera el registro no se toca.')
        print('Queda para ti: tendencia de 1 min, tipo de mercado, y el motivo si fue una señal no tomada.')
    if pendientes:
        print('\nSin calcular:')
        for t, instante, origen, c, motivo in pendientes:
            print(f"   {t.get('id', '?'):13} {str(t.get('fecha')):10} {str(t.get('hora') or ''):5} → {motivo}")
    if not args.aplicar:
        print('\nENSAYO: no se escribió nada. Para aplicar añade --aplicar --salida <archivo>.')
        return
    destino = pathlib.Path(args.salida)
    print(f'\nSalida: {destino}')
    if not args.si and input(f'Para escribir {destino} escribe APLICAR: ').strip() != 'APLICAR':
        print('Cancelado: no se escribió nada.')
        return
    destino.parent.mkdir(parents=True, exist_ok=True)
    if destino.exists():
        respaldo = destino.with_name(f'{destino.name}.{datetime.datetime.now():%Y-%m-%d_%H%M%S}.anterior')
        destino.replace(respaldo)
        print(f'La salida ya existía: la anterior quedó en {respaldo}')
    destino.write_text(json.dumps(salida, indent=2, ensure_ascii=False) + '\n', encoding='utf-8', newline='\n')
    leido = json.loads(destino.read_text(encoding='utf-8'))
    assert [x.get('id') for x in leido] == [x.get('id') for x in registros], 'verificación: ids'
    for o, n in zip(registros, leido):
        for k, v in o.items():
            assert n.get(k) == v or k in CAMPOS_CONTEXTO or k == 'contextoCalculado', f'verificación: {k} en {o.get("id")}'
    print(f'Escrito y verificado: {len(leido)} registros. Solo cambiaron campos de contexto que estaban vacíos.')


# ───────── consulta y comprobación ─────────
COLUMNAS = [('spy', 'SPY', '{:.2f}'), ('ema9', 'EMA 9', '{:.2f}'), ('ema21', 'EMA 21', '{:.2f}'), ('vwap', 'VWAP', '{:.2f}'), ('rsi', 'RSI 14', '{:.2f}'),
            ('bbWidthPct', 'BB Width', '{:.4f}'), ('atr', 'ATR pts', '{:.4f}'), ('atr_diario', 'ATR diario', '{:.2f}'), ('gap', 'Gap/ATRd', '{:.4f}'),
            ('rango_ap', 'Rango/ATRd', '{:.4f}'), ('cruces', 'Cruces', '{}'), ('efic', 'Efic', '{:.4f}'), ('score', 'Score', '{}')]


def mostrar(c, titulo):
    print(f'{titulo:<24}' + ''.join(f'{(fmt.format(c[k]) if c[k] is not None else "—"):>12}' for k, _, fmt in COLUMNAS)
          + f"   {'en formación' if c['en_formacion'] else 'cerrada'}")


def consultar(args, es_vela):
    if not ARCHIVO_1M.exists():
        actualizar(quieto=True)
    minutos, diarias = cargar_datos()
    dias = {b['dt'].date() for b in minutos}
    instantes = []
    for dia, hora in (args.vela if es_vela else args.en):
        d = datetime.date.fromisoformat(dia)
        partes = list(map(int, hora.split(':')))
        if es_vela:
            if len(partes) != 2 or (partes[0] * 60 + partes[1] - APERTURA) % 15:
                raise SystemExit(f'--vela {hora}: tiene que ser el inicio de una vela de 15 min (…, 10:15, 10:30, 10:45, …)')
            instantes.append((f'vela {d:%d/%m/%Y} {hora}', datetime.datetime.combine(d, datetime.time(*partes), tzinfo=ET) + datetime.timedelta(minutes=15)))
        else:
            if len(partes) != 3:
                raise SystemExit(f'--en {hora}: formato HH:MM:SS')
            instantes.append((f'en {d:%d/%m/%Y} {hora}', datetime.datetime.combine(d, datetime.time(*partes), tzinfo=ET)))
    faltan = [i for _, i in instantes if i.date() not in dias]
    if faltan:
        raise SystemExit(f'Sin velas de 1 min guardadas del {faltan[0]:%d/%m/%Y}. La fuente solo conserva 30 días; ejecuta `actualizar`.')
    print(' ' * 24 + ''.join(f'{lbl:>12}' for _, lbl, _ in COLUMNAS))
    for titulo, instante in instantes:
        c = evaluar(minutos, diarias, instante)
        if c is None:
            print(f'{titulo:<24}fuera de la sesión regular')
            continue
        mostrar(c, titulo)
    if es_vela:
        print('\nPara comprobar: gráfico de SPY a 15 min, cursor en esa vela, y compara con el Data Window.')


def verificar(args):
    f = Fuente()
    ahora = datetime.datetime.now(ET)
    try:
        nativas = f.serie('SPY', '15m', ahora - datetime.timedelta(days=59), ahora)
    except urllib.error.HTTPError as e:
        raise SystemExit(f'La fuente no entregó velas de 15 min (HTTP {e.code}).')
    minutos, _ = cargar_datos()
    constr = {int(v['ini'].timestamp()): v for v in construir_velas15(minutos) if v['n'] == 15}
    comparadas = [(v, nativas[int(v['ini'].timestamp())]) for v in constr.values() if int(v['ini'].timestamp()) in nativas]
    if not comparadas:
        raise SystemExit('Sin velas para comparar: ejecuta `actualizar`.')
    peor = {k: max(abs(v[k] - n[k]) for v, n in comparadas) for k in 'ohlc'}
    grandes = sum(1 for v, n in comparadas if max(abs(v[k] - n[k]) for k in 'hlc') > 0.05)
    print(f'{len(comparadas)} velas de 15 min construidas desde 1 min, comparadas con las nativas de la fuente.')
    print(f"   mayor diferencia — máximo {peor['h']:.2f}, mínimo {peor['l']:.2f}, cierre {peor['c']:.2f}, abierto {peor['o']:.2f}")
    print(f'   velas con máximo, mínimo o cierre a más de 0.05: {grandes}. El abierto de la primera vela del día puede diferir: la serie nativa usa el precio de subasta.')
    print('   (el cálculo solo usa máximo, mínimo y cierre, además de la apertura diaria para el gap)')


def autoprueba():
    assert rsi([float(i) for i in range(60)])[-1] == 100, 'RSI de una serie que solo sube debe ser 100'
    assert rsi([float(-i) for i in range(60)])[-1] == 0, 'RSI de una serie que solo baja debe ser 0'
    assert next(i for i, v in enumerate(rsi([float(i % 3) for i in range(60)])) if v is not None) == 14, 'RSI se define desde la 14.ª vela'
    serie = [1 + math.sin(i / 3) * 2 + i / 50 for i in range(120)]
    e = ema(serie, 9)[-1]                                  # EMA 9 con alfa 0.2 equivale a (valor + 4·anterior)/5
    s = statistics.fmean(serie[:9])
    for x in serie[9:]:
        s = (x + 4 * s) / 5
    assert abs(s - e) < 1e-9, 'EMA 9 no coincide con la formulación (valor + 4·anterior)/5'
    bb = bandas(serie, 20, 2.0)
    m, dev = statistics.fmean(serie[-20:]), statistics.pstdev(serie[-20:])
    assert abs(bb['ancho'][-1] - 4 * dev / m * 100) < 1e-9 and abs(bb['medio'][-1] - m) < 1e-9, 'Bollinger no coincide con statistics'
    assert len(bb['expanding']) == len(bb['ancho']), 'expanding debe tener la misma longitud que el ancho'
    # 5 velas de 15 min de 3 minutos cada una, con el mismo volumen por minuto
    dia = datetime.date(2026, 11, 27)                      # viernes
    t0 = datetime.datetime.combine(dia, datetime.time(9, 30), tzinfo=ET)
    minutos = [dict(dt=t0 + datetime.timedelta(minutes=15 * k + j), o=100 + k, h=101 + k, l=99 + k, c=100.5 + k, v=2)
               for k in range(5) for j in range(3)]
    velas = construir_velas15(minutos)
    assert len(velas) == 5 and velas[2]['h'] == 103 and velas[2]['l'] == 101 and velas[2]['c'] == 102.5 and velas[2]['n'] == 3, 'construcción de velas de 15 min'
    v = vela_en_formacion(minutos, t0 + datetime.timedelta(minutes=31, seconds=30))
    assert v is not None and v['ini'] == t0 + datetime.timedelta(minutes=30) and v['n'] == 1, 'vela en formación con los minutos completados'
    assert vela_en_formacion(minutos, t0 + datetime.timedelta(minutes=30)) is None, 'a las 10:00:00 la vela de 10:00 acaba de abrir'
    assert vela_en_formacion(minutos, t0 + datetime.timedelta(minutes=-1)) is None, 'fuera de la sesión no hay vela en formación'
    diarias = [dict(dt=datetime.datetime.combine(dia - datetime.timedelta(days=40 - k), datetime.time(16), tzinfo=ET), h=50, l=40, c=45, o=45)
               for k in range(20)]                            # 20 días anteriores, todos iguales
    c = contexto(velas, diarias)
    # con volumen igual por minuto el VWAP es la media de hlc3 de los 15 minutos: (100 + 1/6) + (0+1+2+3+4)/5
    assert abs(c['vwap'] - (100 + 1 / 6 + 2)) < 1e-9, f'VWAP: {c["vwap"]}'
    assert c['atr_diario'] == 10 and c['gap'] == 5.5 and c['efic'] == 1 and c['cruces'] == 0, 'ATR diario, gap, eficiencia y cruces'
    # serie de solo 5 velas: RSI y Bollinger aún no existen; cuenta la tendencia (EMA 9 > EMA 21 y cierre > VWAP) y la hora (10:30)
    assert c['score'] == 2 and c['detalle'] == [True, False, False, True, False], f'score: {c["score"]} {c["detalle"]}'
    # con días anteriores en la serie: el VWAP y los cruces se reinician cada día y el resultado no cambia
    minutos_ayer = [dict(b, dt=b['dt'] - datetime.timedelta(days=1)) for b in minutos]
    c2 = contexto(construir_velas15(minutos_ayer + minutos), diarias)
    assert c2['vwap'] == c['vwap'] and c2['cruces'] == c['cruces'] and c2['rango_ap'] == c['rango_ap'], 'con días anteriores debe dar igual en la última vela'
    # un cruce dentro del día: el precio pasa de estar por debajo del VWAP a por encima
    cruzando = ([dict(dt=t0 + datetime.timedelta(minutes=5 * k), o=99, h=99.5, l=98.5, c=98.8, v=1) for k in range(3)]   # cierre bajo el VWAP
                + [dict(dt=t0 + datetime.timedelta(minutes=5 * k), o=101, h=101.5, l=100.5, c=101, v=1) for k in range(3, 6)])
    c3 = contexto(construir_velas15(cruzando), diarias)
    assert c3['cruces'] == 1, f'cruces: {c3["cruces"]}'
    # el gap usa la apertura de la vela diaria del día si existe; si no, la del primer minuto
    c4 = contexto(velas, diarias + [dict(dt=t0, h=130, l=110, c=120, o=102)])
    assert abs(c4['gap'] - 5.7) < 1e-9, f'gap con apertura diaria: {c4["gap"]}'
    assert delta_estimado(725.0, 3.0, 725, 'CALL') == 0.5, 'delta estimado: strike en el precio → 0.50'
    assert delta_estimado(725.0, 3.0, 724, 'CALL') > 0.5 and delta_estimado(725.0, 3.0, 724, 'PUT') < 0.5, 'strike ITM: CALL sube, PUT baja'
    assert delta_estimado(725.0, 3.0, 100, 'CALL') == 0.95 and delta_estimado(725.0, 3.0, 1000, 'CALL') == 0.10, 'acotado a 0.10–0.95'   # muy ITM arriba, muy OTM abajo
    assert delta_estimado(725.0, 3.0, None, 'CALL') is None and delta_estimado(725.0, 0, 725, 'CALL') is None, 'sin strike o sin ATR → null'
    print('autoprueba: RSI, EMA, Bollinger, velas de 15 min, vela en formación, VWAP, cruces y delta correctos ✓')


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest='comando', required=True)
    sub.add_parser('actualizar', help='bajar y guardar velas de SPY (ejecutar al menos cada 3 semanas)')
    p = sub.add_parser('calcular', help='rellenar el contexto de los registros de trades.json')
    p.add_argument('--trades', default=str(RAIZ / 'trades.json'), help='archivo de entrada (por defecto trades.json)')
    p.add_argument('--aplicar', action='store_true', help='escribir el archivo de salida (pide confirmación)')
    p.add_argument('--salida', help='archivo de salida; obligatorio con --aplicar y distinto del de entrada')
    p.add_argument('--si', action='store_true', help='no pedir confirmación: usar solo cuando el usuario ya aprobó el resumen')
    p.add_argument('--recalcular', action='store_true', help='recalcular también los campos que este script ya había rellenado')
    for nombre, ayuda in (('vela', 'valores de una vela de 15 min cerrada (AAAA-MM-DD HH:MM de INICIO de la vela)'),
                          ('en', 'valores en el instante de una decisión (AAAA-MM-DD HH:MM:SS)')):
        p = sub.add_parser(nombre, help=ayuda)
        p.add_argument('momento', nargs=2, metavar=('AAAA-MM-DD', 'HH:MM' if nombre == 'vela' else 'HH:MM:SS'))
        p.add_argument('--mas', nargs=2, action='append', default=[], metavar=('AAAA-MM-DD', 'HH:MM'))
    sub.add_parser('paquete', help='recrear datos/spy_precios.json para la app a partir de los datos ya guardados')
    sub.add_parser('verificar', help='comparar las velas de 15 min construidas con las nativas')
    sub.add_parser('autoprueba', help='comprobaciones de los indicadores')
    args = ap.parse_args()
    if args.comando == 'actualizar':
        actualizar()
    elif args.comando == 'calcular':
        calcular(args)
    elif args.comando in ('vela', 'en'):
        momentos = [args.momento] + args.mas
        tipo = args.momento[1].count(':')
        for extra in args.mas:
            if extra[1].count(':') != tipo:
                raise SystemExit('todas las horas tienen que tener el mismo formato')
        ns = argparse.Namespace(vela=momentos if args.comando == 'vela' else [], en=momentos if args.comando == 'en' else [])
        consultar(ns, args.comando == 'vela')
    elif args.comando == 'paquete':
        guardar_paquete()
    elif args.comando == 'verificar':
        verificar(args)
    elif args.comando == 'autoprueba':
        autoprueba()


if __name__ == '__main__':
    main()
