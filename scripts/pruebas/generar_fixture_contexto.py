"""Genera los datos de prueba del contexto calculado en la app:
  - scripts/pruebas/fixtures/spy_precios_min.json : lote reducido de velas (11/11/2026 → 25/11/2026) en el formato del paquete de la app.
  - scripts/pruebas/fixtures/contexto_esperado.json : lo que da el script de Python para una lista de instantes con ese lote.
La app debe dar exactamente lo mismo (prueba 05_contexto_precio.js).
"""
import datetime
import importlib.util
import json
import pathlib
import sys

sys.dont_write_bytecode = True
RAIZ = pathlib.Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location('ctx', RAIZ / 'scripts/spy_contexto.py')
ctx = importlib.util.module_from_spec(spec)
spec.loader.exec_module(ctx)
ET = ctx.ET

paquete = json.loads((RAIZ / 'datos/spy_precios.json').read_text(encoding='utf-8'))
corte = datetime.datetime(2026, 11, 26, tzinfo=ET).timestamp()          # hasta el final de la sesión del 25/11/2026
reducido = dict(fuente='SPY, velas de 1 min (Yahoo Finance) — lote de prueba congelado el 2026-12-14', version=1,
                actualizado=paquete['actualizado'],
                minutos=[f for f in paquete['minutos'] if f[0] < corte], diarias=paquete['diarias'])
fixtures = RAIZ / 'scripts/pruebas/fixtures'
(fixtures / 'spy_precios_min.json').write_text(json.dumps(reducido, separators=(',', ':')), encoding='utf-8', newline='\n')

minutos = sorted((dict(dt=datetime.datetime.fromtimestamp(f[0], ET), o=f[1], h=f[2], l=f[3], c=f[4], v=f[5]) for f in reducido['minutos']), key=lambda b: b['dt'])
diarias = sorted((dict(dt=datetime.datetime.fromtimestamp(f[0], ET), o=f[1], h=f[2], l=f[3], c=f[4], v=f[5]) for f in reducido['diarias']), key=lambda b: b['dt'])
dias = sorted({b['dt'].date() for b in minutos if ctx.en_sesion(b)})

casos = []                                                                   # (fecha, hora)
for fecha, horas in [('2026-11-23', ['09:30:30', '09:44:59', '09:45:00', '10:00:00', '10:05:00', '10:30:00', '10:47:12', '11:29:59', '11:30:00', '12:15:00', '15:45:00', '08:00:00', '16:30:00']),
                     ('2026-11-24', ['09:31:00', '10:15:00', '10:15:01', '10:45:00', '10:47:12', '10:53:00', '11:31:00', '13:00:00', '16:00:00']),
                     ('2026-11-25', ['09:45:00', '10:00:00', '10:00:01', '10:20:00', '10:30:00', '10:41:00', '11:15:00', '11:59:59', '15:59:00']),
                     ('2026-11-20', ['10:30:00']),                            # solo 7 días de histórico antes: no calculable
                     ('2026-11-12', ['10:31:00']),                            # 1 día antes: no calculable
                     ('2026-11-26', ['10:30:00'])]:                           # día sin mercado (Acción de Gracias)
    casos += [(fecha, h) for h in horas]

salida = []
for fecha, hora in casos:
    instante = datetime.datetime.strptime(fecha + ' ' + hora, '%Y-%m-%d %H:%M:%S').replace(tzinfo=ET)
    previos = sum(1 for d in dias if d < instante.date())
    item = dict(fecha=fecha, hora=hora, instante=instante.isoformat(timespec='seconds'))
    if previos < ctx.DIAS_ARRANQUE:
        item.update(motivo='poco_historico')
    elif instante.date() not in dias:
        item.update(motivo='sin_velas')
    else:
        c = ctx.evaluar(minutos, diarias, instante)
        if c is None:
            item.update(motivo='fuera_de_sesion')
        else:
            strike = round(c['spy'] + 0.10 * (c['atr'] or 0))            # el strike que estima el script para un CALL
            item.update(strike=strike, tipo='CALL',
                        valores=ctx.valores_de(c, tipo='CALL', strike=strike), score=c['score'], detalle=c['detalle'],
                        en_formacion=c['en_formacion'], minutos_en_vela=c['minutos_en_vela'])
    salida.append(item)

(fixtures / 'contexto_esperado.json').write_text(json.dumps(dict(nota='Valores de referencia del script de Python (scripts/spy_contexto.py) para el lote spy_precios_min.json',
                                                                dias=dias and [str(d) for d in dias], casos=salida), ensure_ascii=False, indent=1), encoding='utf-8', newline='\n')
print(f'lote de prueba: {len(reducido["minutos"])} velas de 1 min, {len(reducido["diarias"])} diarias, {len(dias)} días de bolsa ({dias[0]} → {dias[-1]})')
print('casos:', len(salida), '| calculados:', sum(1 for c in salida if 'valores' in c), '| sin calcular:', [(c['fecha'], c['hora'], c['motivo']) for c in salida if 'motivo' in c])
for f in ('spy_precios_min.json', 'contexto_esperado.json'):
    print(f'  {f}: {(fixtures / f).stat().st_size:,} bytes')
