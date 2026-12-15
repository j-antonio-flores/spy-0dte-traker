#!/usr/bin/env python3
"""Migración de los registros anteriores al esquema 2 (sección 7 de la especificación).

Por defecto solo hace un ENSAYO: calcula y muestra el resumen de lo que cambiaría, sin escribir nada.
Nada se borra. Para aplicar hace falta --aplicar, una ruta de salida distinta del archivo de entrada y
escribir la palabra de confirmación (o --si, solo cuando el usuario ya aprobó el resumen).

  python3 scripts/migrar_esquema2.py trades.json
  python3 scripts/migrar_esquema2.py trades.json --aplicar --salida trades.esquema2.json
  python3 scripts/migrar_esquema2.py trades.json --aplicar --salida trades.esquema2.json --creado-en-desde-id

Qué hace
  1. origen: legado, esquema: 1 y entrenable: false en todos los registros anteriores al esquema 2.
  2. Marca, sin eliminar: duplicados (duplicadoDe), salidas anteriores a la entrada y entradas fuera de
     la ventana (avisos). El trade del 2026-09-16 (+$413) es válido según el usuario: sin marca.
  3. checklistEvaluado: null (evaluación desconocida). score y checklistDetalle no se tocan, salvo que se
     indique --checklist-cero con la respuesta del usuario.
  4. Repara la codificación de las notas dañadas, guardando antes el texto original en notasOriginal.
  5. No toca pnl, estado, prima ni primaOut (se comprueba al final).
  +. Con --corregir-tos: corrige 6 registros con lo que dicen sus estados de cuenta de TOS (cotejo del 2026-12-06):
     cuatro con el resultado o el P&L equivocados (tres eran ventas de la opción, que la app registraba como compras)
     y tres con la fecha o la hora equivocadas (uno de ellos está en los dos grupos). Cada campo corregido deja su
     valor anterior en `historial` y la fuente en `correccionTos`.

Se puede volver a ejecutar sobre un archivo ya migrado: no duplica nada.
"""
import argparse
import datetime
import json
import pathlib
import shutil
import sys
import time

VENTANA_ABRE, VENTANA_CIERRA = 9 * 60 + 45, 11 * 60 + 30      # 9:45–11:30 ET
RESIDUOS_DANO = 'ÃÂâÅðÐÑ'                                      # letras que no aparecen en español normal: quedarían si la reparación fuera incompleta
# El usuario confirmó (2026-12-16) que el trade del 2026-09-16 (+$413) es una operación válida: NO se marca atipico.
DUPLICADO_ESPERADO = {'mrpnydulzn0i', 'mt6jxyorikc1'}          # 2026-07-17 10:17 CALL 747 (según la especificación)
CODIGOS_AVISOS = {'salida_antes_entrada', 'entrada_fuera_ventana'}   # los que calcula esta migración (se recalculan)
# Correcciones a partir de los estados de cuenta de TOS (cotejo del 2026-12-06 con los 51 archivos del repo).
# Solo se aplican con --corregir-tos. El valor anterior de cada campo queda en `historial` y la fuente en `correccionTos`.
# nivel: 'exacta'   = las ejecuciones del archivo identifican la operación sin ambigüedad;
#        'inferida' = el archivo rotula las dos ejecuciones como cierre y el emparejado se dedujo por contrato, hora y P&L.
CORRECCIONES_TOS = {
    # Venta de un put 10:34→10:46 (1.29 → 1.69). La app la registró como compra: ganancia +40 en vez de pérdida −40.
    'ms5edstokd4i': ('2026-07-24-AccountStatement.csv', 'exacta', dict(
        estado='perdida', pnl=-40, direccion='corto', motivoSalida='SL', tipoOrdenTos='STP', tipoOrdenEntradaTos='LMT',
        horaExacta='10:34:59', horaOutExacta='10:46:06', horaOrden='10:34:59', primaLimite=1.28, esCeroDte=True,
        slPct=30, slPrecio=1.67, tpPct=30, tpPrecio=0.90, comisiones=None, pnlNeto=None)),   # el archivo no trae sus comisiones
    # Salió por el stop a las 11:13 (0.76). La app la había emparejado con el cierre de las 11:20 de otra posición.
    'mtbnx94aa3dl': ('2026-08-24-AccountStatement.csv', 'exacta', dict(
        estado='perdida', pnl=-19, horaOut='11:13', primaOut=0.76, direccion='largo', motivoSalida='SL', tipoOrdenTos='STP',
        tipoOrdenEntradaTos='LMT', horaExacta='11:06:17', horaOutExacta='11:13:34', horaOrden='11:06:11', primaLimite=0.95,
        esCeroDte=True, slPct=20, slPrecio=0.76, tpPct=15, tpPrecio=1.10, comisiones=1.33, pnlNeto=-20.33)),
    # Venta de un call 11:20→11:23 (0.80 → 0.72): ganancia +8, no pérdida −8.
    'mtbny3yfifta': ('2026-08-25-AccountStatement.csv', 'exacta', dict(
        estado='ganancia', pnl=8, direccion='corto', motivoSalida='TP', tipoOrdenTos='LMT', tipoOrdenEntradaTos='LMT',
        horaExacta='11:20:36', horaOutExacta='11:23:28', horaOrden='11:20:26', primaLimite=0.77, esCeroDte=True,
        slPct=35, slPrecio=1.08, tpPct=10, tpPrecio=0.72, comisiones=1.33, pnlNeto=6.67)),
    # La entrada fue a las 10:26, no a las 11:09 (por eso figuraba «salida antes de entrada»).
    'mtbnsnkkr7mr': ('2026-08-27-AccountStatement.csv', 'exacta', dict(
        hora='10:26', direccion='largo', motivoSalida='TP', tipoOrdenTos='LMT', tipoOrdenEntradaTos='LMT',
        horaExacta='10:26:11', horaOutExacta='10:27:29', horaOrden='10:26:06', primaLimite=1.41, esCeroDte=True,
        slPct=20, slPrecio=1.12, tpPct=15, tpPrecio=1.61, comisiones=1.33, pnlNeto=20.67)),
    # Venta de 11:09 a 11:12 (1.11 → 1.13): pérdida de −2 $. La app había juntado la apertura de OTRA venta (11:20, a
    # 1.30, que siguió abierta) con este cierre, y de ahí salían su hora imposible y su P&L de −17.
    'mtbnu1le0j2w': ('2026-08-18-AccountStatement.csv', 'inferida', dict(
        hora='11:09', prima=1.11, horaOut='11:12', primaOut=1.13, direccion='corto', estado='perdida', pnl=-2,
        motivoSalida='SL', tipoOrdenTos='LMT', horaExacta='11:09:27', horaOutExacta='11:12:19', esCeroDte=True,
        comisiones=1.33, pnlNeto=-3.33)),
    # Es el trade del 23 de septiembre a las 11:02, no del 24 a las 14:36. Precios y P&L ya eran correctos.
    'mufvif5pa8yh': ('2026-09-23-AccountStatement.csv', 'exacta', dict(
        fecha='2026-09-23', hora='11:02', direccion='largo', motivoSalida='SL', tipoOrdenTos='STP', tipoOrdenEntradaTos='LMT',
        horaExacta='11:02:57', horaOutExacta='11:28:15', horaOrden='10:53:08', primaLimite=0.93, esCeroDte=True,
        slPct=35, slPrecio=0.61, tpPct=10, tpPrecio=1.03, comisiones=1.33, pnlNeto=-34.33)),
}
CAMPOS_PROTEGIDOS = ('pnl', 'estado', 'prima', 'primaOut')


# ───────── hora de Nueva York sin depender de zoneinfo (Windows no trae la base de zonas) ─────────
try:
    from zoneinfo import ZoneInfo
    _ET = ZoneInfo('America/New_York')
except Exception:                                              # noqa: BLE001 — falta tzdata
    _ET = None


def _domingo(n, mes, anio):
    """El n-ésimo domingo de un mes (n = 1, 2, … o -1 para el último)."""
    d = datetime.date(anio, mes, 1)
    offset = (6 - d.weekday()) % 7
    primero = d + datetime.timedelta(days=offset)
    if n > 0:
        return primero + datetime.timedelta(weeks=n - 1)
    siguiente = primero + datetime.timedelta(weeks=3)
    return siguiente if siguiente.month == mes else siguiente - datetime.timedelta(weeks=1)


def offset_et_ms(ms):
    """Minutos de Nueva York respecto a UTC para un instante (−240 en verano, −300 en invierno)."""
    if _ET is not None:
        return int(datetime.datetime.fromtimestamp(ms / 1000, _ET).utcoffset().total_seconds() // 60)
    utc = datetime.datetime.fromtimestamp(ms / 1000, datetime.timezone.utc)
    anio = utc.year
    # EE. UU.: de 2:00 del segundo domingo de marzo a 2:00 del primer domingo de noviembre
    inicia = datetime.datetime.combine(_domingo(2, 3, anio), datetime.time(7), datetime.timezone.utc)   # 2:00 EST
    termina = datetime.datetime.combine(_domingo(1, 11, anio), datetime.time(6), datetime.timezone.utc)  # 2:00 EDT
    return -240 if inicia <= utc < termina else -300


def iso_et(ms):
    dt = datetime.datetime.fromtimestamp(ms / 1000, datetime.timezone.utc) + datetime.timedelta(minutes=offset_et_ms(ms))
    off = offset_et_ms(ms)
    return dt.strftime('%Y-%m-%dT%H:%M:%S') + ('-' if off < 0 else '+') + '%02d:%02d' % (abs(off) // 60, abs(off) % 60)


# ───────── utilidades ─────────
def minutos(hora):
    try:
        h, m = str(hora).split(':')[:2]
        return int(h) * 60 + int(m)
    except Exception:                                           # noqa: BLE001 — hora vacía o mal formada
        return None


def es_no_tomada(t):
    return t.get('decision') == 'no_tomada' or t.get('estado') == 'no_tomada'


def capas_dano(texto):
    """(capas, texto_restaurado) si la nota se restaura completa; None si no se restaura con seguridad; (0, texto) si estaba bien.
    Cada capa es un «UTF-8 leído como latin-1»: se quita codificando a latin-1 y decodificando UTF-8."""
    actual, n = texto, 0
    while n < 40:
        try:
            siguiente = actual.encode('latin-1').decode('utf-8')
        except UnicodeError:
            break
        if siguiente == actual:
            break
        actual, n = siguiente, n + 1
    if n == 0:
        return 0, texto
    if any(ch in actual for ch in RESIDUOS_DANO):
        return None
    return n, actual


def creado_desde_id(id_):
    """Los ids de la app empiezan por Date.now() en base 36: de ahí se recupera el instante de creación."""
    try:
        ms = int(str(id_)[:8], 36)
    except ValueError:
        return None
    if not 1_600_000_000_000 <= ms <= 4_100_000_000_000:       # entre 2020 y 2100
        return None
    return ms


def num(v):
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


# ───────── migración ─────────
def aplicar_correccion_tos(t, info):
    """Corrige un registro con lo que dice su estado de cuenta. Devuelve el conjunto de campos que cambiaron.
    El valor anterior queda en `historial` (mismo formato que la app) y la fuente en `correccionTos`."""
    archivo, nivel, campos = CORRECCIONES_TOS[t.get('id')]
    cambios = {k: v for k, v in campos.items() if t.get(k) != v}
    if not cambios:
        return set()
    ahora = iso_et(int(time.time() * 1000))
    if not isinstance(t.get('historial'), list):
        t['historial'] = []
    t['historial'].extend({'en': ahora, 'campo': k, 'antes': t.get(k), 'despues': v} for k, v in cambios.items())
    t.update(cambios)
    ya_hechos = (t.get('correccionTos') or {}).get('campos', [])
    t['correccionTos'] = {'archivo': archivo, 'nivel': nivel, 'aplicadaEn': ahora, 'campos': sorted(set(ya_hechos) | set(cambios))}
    info['corregidos'].append((t.get('id'), sorted(cambios)))
    return set(cambios)


def metricas(trades):
    """(trades que cuentan, ganadores, perdedores, P&L): tomados, cerrados y que no son prueba."""
    tomados = [t for t in trades if not es_no_tomada(t) and t.get('estado') != 'abierto' and not t.get('esPrueba')]
    ganadores = sum(1 for t in tomados if (t.get('pnl') or 0) > 0)
    return len(tomados), ganadores, len(tomados) - ganadores, sum(t.get('pnl') or 0 for t in tomados)


def migrar(trades, opts):
    info = {k: [] for k in ('origen', 'duplicados', 'salida_antes', 'fuera_ventana', 'notas_reparadas', 'notas_dudosas',
                            'checklist', 'creado_en', 'ya_migrados', 'corregidos')}
    salida = []
    # duplicados por (fecha, hora, tipo, strike, prima) — la misma clave que usa la app para avisar
    grupos = {}
    for t in trades:
        grupos.setdefault((t.get('fecha'), t.get('hora'), t.get('tipo'), num(t.get('strike')), num(t.get('prima'))), []).append(t)
    duplicado_de = {}
    for clave, grupo in grupos.items():
        if len(grupo) > 1:
            orden = sorted(grupo, key=lambda x: creado_desde_id(x.get('id', '')) or 0)
            for t in orden[1:]:
                duplicado_de[id(t)] = orden[0]['id']

    for original in trades:
        t = dict(original)                                      # copia: el original no se modifica
        previo = {k: t.get(k) for k in CAMPOS_PROTEGIDOS + ('score', 'checklistDetalle')}
        permitidos = set()
        if opts.corregir_tos and t.get('id') in CORRECCIONES_TOS:   # solo con la opción explícita del usuario
            permitidos = aplicar_correccion_tos(t, info)
        if 'esquema' in t:
            info['ya_migrados'].append(t.get('id'))
        # 1. origen, esquema y entrenable
        if 'esquema' not in t:
            t['esquema'] = 1
            info['origen'].append(t.get('id'))
        t.setdefault('origen', 'legado')
        t.setdefault('entrenable', False)
        # 2. marcas (sin eliminar)
        if id(original) in duplicado_de:
            t.setdefault('duplicadoDe', duplicado_de[id(original)])
            info['duplicados'].append((t.get('id'), duplicado_de[id(original)]))
        avisos = []
        if not es_no_tomada(t):
            entrada, salida_h = minutos(t.get('hora')), minutos(t.get('horaOut'))
            if t.get('estado') != 'abierto' and entrada is not None and salida_h is not None and salida_h < entrada:
                avisos.append('salida_antes_entrada')
                info['salida_antes'].append((t.get('id'), t.get('fecha'), t.get('hora'), t.get('horaOut')))
            if entrada is not None and not VENTANA_ABRE <= entrada <= VENTANA_CIERRA:
                avisos.append('entrada_fuera_ventana')
                info['fuera_ventana'].append((t.get('id'), t.get('fecha'), t.get('hora')))
        previos_avisos = set(t.get('avisos') or []) - CODIGOS_AVISOS   # los de esta migración se recalculan (p. ej. tras una corrección)
        if avisos or previos_avisos:
            t['avisos'] = sorted(previos_avisos | set(avisos))
        elif 'avisos' in t:
            del t['avisos']                                         # quedaron sin efecto
        # 3. checklist: evaluación desconocida
        if 'checklistEvaluado' not in t:
            t['checklistEvaluado'] = None
            if t.get('score') == 0 and t.get('checklistDetalle') is not None and not any(t.get('checklistDetalle') or []):
                info['checklist'].append(t.get('id'))
                if opts.checklist_cero == 'no_evaluado':        # solo con la respuesta explícita del usuario
                    t['checklistEvaluado'], t['score'], t['checklistDetalle'] = False, None, None
                elif opts.checklist_cero == 'evaluado':
                    t['checklistEvaluado'] = True
        # 4. notas dañadas
        notas = t.get('notas')
        if isinstance(notas, str) and not notas.isascii():
            r = capas_dano(notas)
            if r is None:
                info['notas_dudosas'].append(t.get('id'))
            elif r[0] > 0:
                t.setdefault('notasOriginal', notas)
                t['notas'] = r[1]
                info['notas_reparadas'].append((t.get('id'), r[0]))
        # opcional: instante de creación recuperado del id
        if opts.creado_en_desde_id:
            ms = creado_desde_id(t.get('id', ''))
            if ms and 'creadoEn' not in t:
                t['creadoEn'], t['creadoEnInferido'] = iso_et(ms), True
                info['creado_en'].append(t.get('id'))
        # 5. lo protegido no cambia
        for k, v in previo.items():                             # .get: un campo ausente y uno null cuentan igual
            if k in permitidos:
                continue                                        # corregido a propósito con el estado de cuenta
            if opts.checklist_cero != 'no_evaluado' or k not in ('score', 'checklistDetalle'):
                assert t.get(k) == v, f'{k} cambió en {t.get("id")}'
        salida.append(t)

    # comprobaciones sobre el conjunto
    assert len(salida) == len(trades), 'cambió el número de registros'
    assert [t.get('id') for t in salida] == [t.get('id') for t in trades], 'cambió el orden o los ids'
    for o, t in zip(trades, salida):
        permitidos = set(CORRECCIONES_TOS[o.get('id')][2]) if (opts.corregir_tos and o.get('id') in CORRECCIONES_TOS) else set()
        for k in CAMPOS_PROTEGIDOS:
            if k not in permitidos:
                assert t.get(k) == o.get(k), f'{k} cambió en {o.get("id")}'
    return salida, info


def resumen(info, total, opts, antes, despues):
    p = print
    p(f'Registros: {total}')
    p(f"  1. origen legado + esquema 1 + entrenable false: {len(info['origen'])}"
      + (f"  (ya tenían esquema: {len(info['ya_migrados'])})" if info['ya_migrados'] else ''))
    p(f"  2. duplicadoDe: {len(info['duplicados'])}")
    for a, b in info['duplicados']:
        p(f"       {a} → duplicado de {b}")
    hallados = {x for par in info['duplicados'] for x in par}
    if hallados != DUPLICADO_ESPERADO:
        p(f"     ⚠ no coincide con el par que señala la especificación ({', '.join(sorted(DUPLICADO_ESPERADO))})")
    p(f"     salida antes de la entrada: {len(info['salida_antes'])}")
    for i, f, h, hs in info['salida_antes']:
        p(f'       {i}: {f} entrada {h} → salida {hs}')
    p(f"     entrada fuera de 9:45–11:30: {len(info['fuera_ventana'])}")
    for i, f, h in info['fuera_ventana']:
        p(f'       {i}: {f} a las {h}')
    p("     trade del 2026-09-16 (+$413): válido según el usuario (confirmado 2026-12-16) → sin marca atipico")
    p(f"  3. checklistEvaluado = null (desconocido) en todos")
    p(f"     de ellos, score 0 con checklist todo en falso: {len(info['checklist'])} → "
      + {'no_evaluado': 'marcados NO evaluados (score null, detalle null)', 'evaluado': 'marcados como evaluados (score 0 se mantiene)'}.get(opts.checklist_cero, 'sin cambiar (responde la pregunta 2 y usa --checklist-cero)'))
    capas = [n for _, n in info['notas_reparadas']]
    p(f"  4. notas con codificación dañada: {len(info['notas_reparadas'])} reparadas (capas por nota: {min(capas) if capas else 0} a {max(capas) if capas else 0}); texto original guardado en notasOriginal")
    if info['notas_dudosas']:
        p(f"     ⚠ no se pudieron restaurar con seguridad y se dejan igual: {len(info['notas_dudosas'])} → {', '.join(info['notas_dudosas'])}")
    if opts.corregir_tos:
        p(f"  5. pnl, estado, prima y primaOut: sin cambios en todo lo que no es una corrección con el estado de cuenta (comprobado)")
        p(f"  +. corregidos con su estado de cuenta de TOS: {len(info['corregidos'])}")
        for i, campos in info['corregidos']:
            p(f"       {i}: {', '.join(campos)}")
        if not info['corregidos'] and any(t.get('id') in CORRECCIONES_TOS for t in antes):
            p("       (ya estaban corregidos)")
    else:
        pendientes = sum(1 for t in antes if t.get('id') in CORRECCIONES_TOS and any(t.get(k) != v for k, v in CORRECCIONES_TOS[t['id']][2].items()))
        p(f"  5. pnl, estado, prima y primaOut: sin cambios (comprobado)" + (f". Hay {pendientes} registros que su estado de cuenta de TOS corrige: se aplican solo con --corregir-tos" if pendientes else ''))
    if opts.corregir_tos and metricas(antes) != metricas(despues):
        linea = lambda m: f"{m[0]} trades · {m[1]}G / {m[2]}P · win rate {m[1] / m[0] * 100:.1f} % · P&L {m[3]:+}$ (bruto)"
        p("     cifras de los trades que cuentan (tomados, cerrados, sin pruebas):")
        p(f"       antes:    {linea(metricas(antes))}")
        p(f"       después:  {linea(metricas(despues))}")
    if opts.creado_en_desde_id:
        p(f"  +. creadoEn recuperado del id (creadoEnInferido: true): {len(info['creado_en'])}")
    p('  Nada se elimina.')


def main():
    ap = argparse.ArgumentParser(description='Migración al esquema 2. Sin --aplicar solo muestra el resumen (ensayo).')
    ap.add_argument('entrada', help='trades.json de entrada (nunca se modifica)')
    ap.add_argument('--salida', help='archivo de salida (obligatorio con --aplicar; debe ser distinto del de entrada)')
    ap.add_argument('--aplicar', action='store_true', help='escribir el archivo de salida (pide confirmación)')
    ap.add_argument('--si', action='store_true', help='no pedir confirmación: usar solo cuando el usuario ya aprobó el resumen')
    ap.add_argument('--creado-en-desde-id', action='store_true', help='añade creadoEn recuperado del id de cada registro')
    ap.add_argument('--checklist-cero', choices=['no_evaluado', 'evaluado'], help='qué fueron los registros con score 0 y checklist sin marcar (pregunta 2)')
    ap.add_argument('--corregir-tos', action='store_true', help='corregir con sus estados de cuenta de TOS los registros con resultado o fecha equivocados (toca pnl, estado, prima y primaOut solo en ellos)')
    ap.add_argument('--backup-dir', default='backups', help='donde guardar la copia de seguridad antes de escribir (por defecto: backups/)')
    opts = ap.parse_args()

    entrada = pathlib.Path(opts.entrada)
    if not entrada.is_file():
        sys.exit(f'No existe {entrada}')
    if entrada.resolve() == pathlib.Path(opts.salida or '').resolve() and opts.salida:
        sys.exit('La salida debe ser otro archivo: el de entrada no se sobrescribe.')
    crudo = json.loads(entrada.read_text(encoding='utf-8'))
    if not isinstance(crudo, list):
        sys.exit('El archivo no es una lista de trades.')
    print(f'Entrada: {entrada}  ({len(crudo)} registros)\n')
    salida, info = migrar(crudo, opts)
    resumen(info, len(crudo), opts, crudo, salida)

    if not opts.aplicar:
        print('\nENSAYO: no se escribió nada. Para aplicar añade --aplicar --salida <archivo>.')
        return
    if not opts.salida:
        sys.exit('\nFalta --salida <archivo>.')
    salida_path = pathlib.Path(opts.salida)
    print(f'\nSalida: {salida_path}')
    if not opts.si and input(f'Para escribir {salida_path} escribe APLICAR: ').strip() != 'APLICAR':
        print('Cancelado: no se escribió nada.')
        return
    marca = datetime.datetime.now().strftime('%Y-%m-%d_%H%M%S')
    backup_dir = pathlib.Path(opts.backup_dir)
    backup_dir.mkdir(parents=True, exist_ok=True)
    respaldo = backup_dir / f'{entrada.name}.{marca}.antes_de_migrar'
    shutil.copy2(entrada, respaldo)
    print(f'Copia de seguridad de la entrada: {respaldo}')
    if salida_path.exists():
        respaldo_salida = backup_dir / f'{salida_path.name}.{marca}.anterior'
        shutil.copy2(salida_path, respaldo_salida)
        print(f'La salida ya existía: copia previa en {respaldo_salida}')
    texto = json.dumps(salida, indent=2, ensure_ascii=False) + '\n'
    salida_path.write_text(texto, encoding='utf-8', newline='\n')
    # se vuelve a leer lo escrito y se comprueba
    leido = json.loads(salida_path.read_text(encoding='utf-8'))
    assert [t.get('id') for t in leido] == [t.get('id') for t in crudo], 'verificación: ids'
    for o, t in zip(crudo, leido):
        permitidos = set(CORRECCIONES_TOS[o.get('id')][2]) if (opts.corregir_tos and o.get('id') in CORRECCIONES_TOS) else set()
        for k in CAMPOS_PROTEGIDOS:
            if k not in permitidos:
                assert o.get(k) == t.get(k), f'verificación: {k} en {o.get("id")}'
    m0, m1 = metricas(crudo), metricas(leido)
    print(f'Escrito y verificado: {len(leido)} registros, mismos ids y mismo orden, pnl/estado/prima/primaOut intactos '
          f'salvo las correcciones pedidas ({salida_path.stat().st_size:,} bytes).')
    print(f'Trades que cuentan: antes {m0[1]}G / {m0[2]}P · P&L {m0[3]:+}$ → después {m1[1]}G / {m1[2]}P · P&L {m1[3]:+}$')


if __name__ == '__main__':
    main()
