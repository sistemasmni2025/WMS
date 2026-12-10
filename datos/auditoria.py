# Auditoría de datos del prototipo contra el ERP EN VIVO (solo lectura: únicamente SELECT).
# Compara lo que muestra el WMS (web/public/reales/<CLAVE>.json) con lo que hay en este momento en la base de cada sucursal.
# Uso (desde Inventarios_Nieto/backend):  python ../../WMS/datos/auditoria.py [CLAVE ...]   (sin claves = todas las que tienen archivo)
# Salida: resumen en pantalla y detalle en WMS/datos/auditoria/<fecha-hora>.json
import json, os, sys, glob, time, random
from datetime import datetime
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from conexion import sucursal

AQUI = os.path.dirname(os.path.abspath(__file__))
REALES = os.path.join(AQUI, '..', 'web', 'public', 'reales')
SALIDA = os.path.join(AQUI, 'auditoria')
archivos = {os.path.basename(f)[:-5]: json.load(open(f, encoding='utf-8')) for f in glob.glob(os.path.join(REALES, '*.json'))
            if os.path.basename(f)[:-5] not in ('indice', 'fotos', 'viajes', 'red', 'compras')}
claves = sys.argv[1:] or sorted(archivos)


def num(x):
    return float(x or 0)


def auditar(clave):
    d = archivos[clave]
    s = sucursal(clave)
    q = lambda sql, p=(): s.consultar(sql, p)
    r = {'sucursal': clave, 'nombre': d['nombre'], 'generado': d['generado'], 'fallas': [], 'avisos': [], 'pruebas': {}}
    falla = lambda t: r['fallas'].append(t)
    aviso = lambda t: r['avisos'].append(t)
    if not str(d['generado']).startswith(datetime.now().date().isoformat()):
        falla(f"Datos viejos: la extracción es del {d['generado']}, no de hoy")

    # 1. Existencia: total de piezas y artículos, y artículo por artículo
    vivo = {x['almcve'].strip(): num(x['almuexi']) for x in q('SELECT almcve, almuexi FROM almcat WHERE almuexi > 0')}
    wms = {e['clave']: e['erp'] for e in d['existencias']}
    sum_v, sum_w = sum(vivo.values()), sum(wms.values())
    difs = sorted(((k, wms.get(k, 0), vivo.get(k, 0)) for k in set(vivo) | set(wms) if abs(wms.get(k, 0) - vivo.get(k, 0)) >= 0.5), key=lambda x: -abs(x[1] - x[2]))
    decimales = [k for k, v in vivo.items() if v != int(v)]
    r['pruebas']['existencia'] = {'piezas_wms': sum_w, 'piezas_erp': sum_v, 'articulos_wms': len(wms), 'articulos_erp': len(vivo), 'articulos_distintos': len(difs), 'muestra_diferencias': difs[:15]}
    if difs:
        falla(f'Existencia: {len(difs)} artículos con otra cantidad (WMS {sum_w:,.0f} pzas, ERP {sum_v:,.0f} pzas)')
    if decimales:
        aviso(f'Existencia: {len(decimales)} artículos se miden en fracción (litros, kilos); el WMS conserva la fracción, p. ej. {decimales[:3]}')

    # 2. Datos de artículo (descripción y MSPN) en una muestra
    muestra = random.Random(7).sample(sorted(wms), min(40, len(wms)))
    malos = []
    for k in muestra:
        x = q('SELECT almnom, almnpart FROM almcat WHERE almcve = ?', [k])
        a = d['articulos'][k]
        if not x or (x[0]['almnom'] or '').strip() != (a['desc'] or '').strip() or (x[0]['almnpart'] or '').strip() != (a['mspn'] or '').strip():
            malos.append(k)
    r['pruebas']['articulos_muestra'] = {'revisados': len(muestra), 'distintos': malos}
    if malos:
        falla(f'Artículos: {len(malos)} de {len(muestra)} con descripción o MSPN distinto: {malos[:5]}')

    # 3. Documentos: encabezado y TODAS las partidas, contra el ERP
    docs_mal, partidas_incompletas, revisados = [], [], 0
    for tipo in ('entradas', 'salidas'):
        for doc in d[tipo]:
            revisados += 1
            folio = doc['folio']; n = int(folio[4:])
            esperado = {l['clave']: l['virtual'] for l in doc['lineas']}
            if folio.startswith('PED'):
                cab = q('SELECT pednum, pedsuc, pedestado, pedfech FROM almped WHERE pednum = ?', [n])
                if not cab:
                    docs_mal.append((folio, 'no existe en el ERP')); continue
                if len(cab) > 1:
                    aviso(f'{folio}: hay {len(cab)} pedidos con ese número (distinta pedsuc)')
                cab = next((c for c in cab if c['pedestado'] == doc['erp']), cab[0])
                if cab['pedestado'] != doc['erp']:
                    docs_mal.append((folio, f"estado WMS {doc['erp']} / ERP {cab['pedestado']}"))
                lin = q('SELECT almcve, SUM(pedcant) cant FROM almped1 WHERE pednum = ? AND pedsuc = ? GROUP BY 1', [n, cab['pedsuc']])
            else:
                rec = 1 if tipo == 'entradas' else 0
                cab = q('SELECT tranum, trastatus, trafech FROM almtra WHERE tranum = ? AND trarec = ?', [n, rec])
                if not cab:
                    docs_mal.append((folio, 'no existe en el ERP')); continue
                est_wms = doc.get('erp') or {'Enviado en ERP': 'E', 'Recibido': 'R', 'Cancelado': 'X', 'Generado': 'G'}.get(doc['estado'], doc['estado'])
                if cab[0]['trastatus'] != est_wms:
                    docs_mal.append((folio, f"estado WMS {est_wms} / ERP {cab[0]['trastatus']}"))
                lin = q('SELECT almcve, SUM(tracant) cant FROM almtra1 WHERE tranum = ? GROUP BY 1', [n])
            real = {(x['almcve'] or '').strip(): num(x['cant']) for x in lin}
            if len(real) > len(esperado):
                partidas_incompletas.append((folio, len(esperado), len(real)))
            dif = [k for k in set(real) | set(esperado) if abs(real.get(k, 0) - esperado.get(k, 0)) >= 0.5]
            if dif:
                docs_mal.append((folio, f'{len(dif)} partidas distintas (WMS {sum(esperado.values()):.0f} pzas / ERP {sum(real.values()):.0f} pzas)'))
    r['pruebas']['documentos'] = {'revisados': revisados, 'con_diferencia': docs_mal, 'partidas_incompletas': partidas_incompletas}
    if docs_mal:
        falla(f'Documentos: {len(docs_mal)} de {revisados} con diferencia, p. ej. {docs_mal[:3]}')
    if partidas_incompletas:
        falla(f'Documentos: {len(partidas_incompletas)} con partidas de menos en el WMS, p. ej. {partidas_incompletas[:3]}')

    # 5. Tablero: llantas en existencia (solo grupos de llanta: A, C, D, G, M, E)
    llantas_erp = num(q("SELECT SUM(c.almuexi) n FROM almcat c, almgru g WHERE g.grucve = c.grucve AND c.almuexi > 0 AND g.gruclas IN ('A', 'C', 'D', 'G', 'M', 'E')")[0]['n'])
    llantas_wms = sum(e['erp'] for e in d['existencias'] if d['articulos'][e['clave']].get('llanta'))
    r['pruebas']['tablero_llantas'] = [llantas_wms, llantas_erp]
    if abs(llantas_wms - llantas_erp) >= 0.5:
        falla(f'Tablero, llantas en existencia: WMS {llantas_wms:,.0f}, ERP {llantas_erp:,.0f}')

    # 4. Que no falten documentos pendientes (las ventanas de extracción)
    ped_a = q("SELECT COUNT(*) n FROM almped WHERE pedestado = 'A' AND pedfech >= TODAY - 120")[0]['n']
    ped_a_wms = sum(1 for x in d['entradas'] if x['folio'].startswith('PED') and x.get('erp') == 'A')
    tra_p = q("SELECT COUNT(*) n FROM almtra WHERE trarec = 1 AND trastatus IN ('N', 'P') AND trafech >= TODAY - 90")[0]['n']
    tra_p_wms = sum(1 for x in d['entradas'] if x['folio'].startswith('TRA') and x.get('erp') in ('N', 'P'))
    viejos = q("SELECT COUNT(*) n FROM almped WHERE pedestado = 'A' AND pedfech < TODAY - 120")[0]['n']
    r['pruebas']['pendientes'] = {'pedidos_por_recibir': [ped_a_wms, ped_a], 'traspasos_por_recibir': [tra_p_wms, tra_p], 'pedidos_abiertos_mas_de_120_dias': viejos}
    if ped_a != ped_a_wms:
        falla(f'Pedidos por recibir: WMS {ped_a_wms}, ERP {ped_a}')
    if tra_p != tra_p_wms:
        falla(f'Traspasos por recibir: WMS {tra_p_wms}, ERP {tra_p}')
    if viejos:
        aviso(f'{viejos} pedidos siguen abiertos en el ERP con más de 120 días; el WMS no los muestra')
    return r


def cruces():
    """Traspasos: el estado 'recibido en destino' que muestra el WMS contra la base de la sucursal destino."""
    mal, ok = [], 0
    for clave, d in archivos.items():
        for s_ in d['salidas']:
            e = s_.get('enDestino')
            if not e:
                continue
            try:
                x = sucursal(e['suc']).consultar('SELECT trastatus FROM almtra WHERE trarec = 1 AND tranum = ?', [int(e['folio'][4:])])
            except Exception as ex:
                mal.append((clave, s_['folio'], e['suc'], e['folio'], e['estado'], 'sin conexión: ' + str(ex)[:60])); continue
            est = {'N': 'Por recibir', 'P': 'Recibido parcial', 'R': 'Recibido en ERP'}.get(x[0]['trastatus'], x[0]['trastatus']) if x else None
            if est == e['estado']:
                ok += 1
            else:
                mal.append((clave, s_['folio'], e['suc'], e['folio'], e['estado'], est))
    return {'revisados': ok + len(mal), 'distintos': mal}


if __name__ == '__main__':
    os.makedirs(SALIDA, exist_ok=True)
    inicio = time.time(); res = []
    for c in claves:
        t0 = time.time()
        try:
            r = auditar(c)
        except Exception as ex:
            r = {'sucursal': c, 'fallas': [f'No se pudo auditar: {str(ex).splitlines()[0][:150]}'], 'avisos': [], 'pruebas': {}}
        res.append(r)
        p = r['pruebas'].get('existencia', {})
        print(f"{c}: {'OK' if not r['fallas'] else 'FALLAS ' + str(len(r['fallas']))} en {time.time() - t0:.0f} s | piezas WMS {p.get('piezas_wms', 0):,.0f} / ERP {p.get('piezas_erp', 0):,.0f}", flush=True)
        for f in r['fallas']:
            print('   x', f, flush=True)
        for a in r['avisos']:
            print('   !', a, flush=True)
    cx = cruces() if len(claves) > 1 else None
    if cx:
        print(f"Cruces de traspasos: {cx['revisados']} revisados, {len(cx['distintos'])} distintos {cx['distintos'][:5]}")
    nombre = os.path.join(SALIDA, datetime.now().strftime('%Y-%m-%d_%H%M%S') + ('_todas' if len(claves) > 1 else '_' + '_'.join(claves)) + '.json')
    json.dump({'fecha': datetime.now().isoformat(timespec='seconds'), 'sucursales': res, 'cruces': cx}, open(nombre, 'w', encoding='utf-8'), ensure_ascii=False, indent=1, default=str)
    print(f'Listo en {time.time() - inicio:.0f} s; detalle en {nombre}')
