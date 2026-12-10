# Extrae en SOLO LECTURA lo que usa el prototipo (entradas, salidas, traspasos, existencia) de una o todas las sucursales.
# Uso (desde Inventarios_Nieto/backend):  python ../../WMS/datos/extraer.py BCE   |   python ../../WMS/datos/extraer.py todas
# Salida: web/public/reales/<CLAVE>.json e índice web/public/reales/indice.json (carpeta fuera de cualquier repositorio).
import json, os, re, sys, time
from datetime import date, datetime
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from conexion import sucursal, SUCURSALES
from app import config

AQUI = os.path.dirname(os.path.abspath(__file__))
WEB = os.environ.get('WMS_REALES') or os.path.join(AQUI, '..', 'web', 'public', 'reales')

RX = re.compile(r'(?<![\d.])((?:LT|P)?\d{2,3}/\d{2}Z?R\d{2}(?:\.\d)?|(?:LT|P)?\d{3}R\d{2}|\d{1,2}(?:\.\d{1,2})?/?R\d{2}(?:\.\d)?|\d{2}X\d{1,2}(?:\.\d{1,2})?R\d{2}|\d{1,2}-\d{2}(?:\.\d)?)', re.I)
assert all(RX.search(t).group(1).upper().replace('/R', 'R') == m for t, m in [('LT165R14 ILINK', 'LT165R14'), ('90/90R18 TERRA', '90/90R18'), ('11/R22.50 16C', '11R22.5'), ('14.00R24 XGLA2', '14.00R24'), ('10-16.5 12PR', '10-16.5'), ('185/55R15 ENERGY', '185/55R15')])


def medida(a):
    an, se, ri = a.get('almancho') or 0, (a.get('almserie') or '').strip(), a.get('almrin') or 0
    if an >= 100 and se.isdigit() and ri:
        return f'{an:g}/{se}R{ri:g}'
    m = RX.search(a.get('almnom') or '')
    if m:
        return m.group(1).upper().replace('/R', 'R')
    return f'{an:g}R{ri:g}' if ri and an else ''


# Clase del grupo (almgru.gruclas): A auto/camioneta, C camión, D industrial, G agrícola, M industrial/OTR, E moto.
# Lo demás (aceites, rines, cámaras, cascos, consumibles) no es llanta.
CLASES_LLANTA = {'A': 'Auto y camioneta', 'C': 'Camión', 'D': 'Industrial', 'G': 'Agrícola', 'M': 'Industrial y OTR', 'E': 'Motocicleta'}
RUIDO = {'AUTO', 'CAMIONETA', 'CAMION', 'CAMIÓN', 'INDUSTRIAL', 'AGRICOLA', 'AGRÍCOLA', 'TCAR', 'NEUMATICOS', 'NEUMÁTICOS', 'LLANTAS', 'LLANTA', 'OTRAS', 'MARCAS', 'MOTOCICLETA', 'RADIAL', 'CONVENCIONAL', 'TBR', 'PCR', 'LT', 'OTR'}
from marcas import MARCAS as MARCAS_EXTRA, marca_real


def tipo(a, med, clase=None):
    if clase is not None and clase not in CLASES_LLANTA:
        return 'Otro'
    if clase == 'C':
        return 'Camión'
    if not med:
        return 'Otro'
    return 'Camión' if (a.get('almrin') or 0) in (17.5, 19.5, 22.5, 24.5) or re.match(r'^\d{1,2}(\.\d+)?R', med) else 'Llanta'


# Cantidad tal cual la guarda el ERP: entera si es entera; si es fracción (aceite en litros, renovado) se conserva
cant = lambda v: (lambda f: int(f) if f == int(f) else round(f, 3))(float(v or 0))

limpia = lambda t: re.sub(r'^(SAL(IDA)?\.?\s*(TRANS(F(ER)?)?|TRANF(ER)?)\.?\s*)', '', (t or '').strip(), flags=re.I).title()


def extraer(clave):
    s = sucursal(clave); q = lambda sql, p=(): s.consultar(sql, p)
    articulos = {}
    # Marca y clase vienen del grupo del artículo (almgru.grumar -> catmar.marnom)
    marcas = {r['marcve']: r['marnom'] for r in q('SELECT marcve, marnom FROM catmar')} if s.columnas('catmar') else {}
    grupos = {r['grucve']: r for r in q('SELECT grucve, grunom, grumar, gruclas FROM almgru')}

    def art(f):
        a = {k: f.get(k) for k in ('almcve', 'almnom', 'almnpart', 'almancho', 'almserie', 'almrin')}
        g = grupos.get(f.get('grucve')) or {}
        clase, mc = g.get('gruclas'), (g.get('grumar') or '').strip()
        med = medida(a) if clase in CLASES_LLANTA or clase is None else ''
        marca = (marcas.get(mc) or MARCAS_EXTRA.get(mc) or mc or 'SIN MARCA').title()
        # "Otras marcas": el nombre del grupo suele traer la marca real (WESTLAKE 7.50 R17, APLUS TYRES, NOBHEX)
        nom = (g.get('grunom') or '').strip()
        if mc == 'OM' and nom and not re.match(r'(LLANTAS )?OTRAS|MUEVE OTRAS', nom, re.I):
            m = re.match(r"([A-ZÁÉÍÓÚÑ&' ]+?)(?=\s+\d|\s+(?:R|CONVENCIONAL|RADIAL|CAMION|AUTO)|$)", nom, re.I)
            limpio = ' '.join(w for w in (m.group(1) if m else '').split() if w.upper() not in RUIDO)
            if len(limpio) > 1:
                marca = limpio.title()
        marca = marca_real(marca, a['almnom'])
        articulos[a['almcve']] = {'clave': a['almcve'], 'mspn': a['almnpart'] or '', 'ean': a['almnpart'] or a['almcve'], 'desc': a['almnom'],
                                  'medida': med, 'rin': a['almrin'] or 0, 'marca': marca, 'clase': CLASES_LLANTA.get(clase, 'Otro'),
                                  'llanta': clase in CLASES_LLANTA, 'tipo': tipo(a, med, clase)}
        return a['almcve']

    CAT = 'c.almcve, c.almnom, c.almnpart, c.almancho, c.almserie, c.almrin, c.grucve'
    cp = s.columnas('almped')  # sucursales con versiones viejas del ERP no tienen todas las columnas
    prov = {r['provcve']: r['provnom'] for r in q('SELECT provcve, provnom FROM catprov')}
    # Dirección del proveedor (la del ERP, normalmente la fiscal): la plataforma la ubica en el mapa por ciudad y estado
    limpio = lambda v: ' '.join(str(v or '').split()).title()
    dirprov = {r['provcve']: {'ciudad': limpio(r['provciu']), 'estado': limpio(r['provedo']), 'direccion': ', '.join(x for x in (limpio(r['provcalle']), limpio(r['provcol']), str(r['provcp'] or '').strip()) if x)}
               for r in q('SELECT provcve, provcalle, provcol, provcp, provciu, provedo FROM catprov')}
    extra = [c for c in ('pedcafechaf', 'pedcafactura', 'pedtransfer') if c in cp]
    sel = ', '.join(['pednum', 'pedsuc', 'pedfech', 'pedfrec', 'pedestado', 'provcve'] + extra)
    cab = q(f"SELECT {sel} FROM almped WHERE pedestado = 'A' AND pedfech >= TODAY - 120")
    cab += q(f"SELECT FIRST 20 {sel} FROM almped WHERE pedestado = 'R' ORDER BY pedfech DESC, pednum DESC")
    for p in cab:
        for c in ('pedcafechaf', 'pedcafactura', 'pedtransfer'):
            p.setdefault(c, None)
    entradas = []
    for p in cab:
        lin = q(f'SELECT l.pedlin, l.pedcant, {CAT} FROM almped1 l, almcat c WHERE c.almcve = l.almcve AND l.pednum = ? AND l.pedsuc = ? ORDER BY l.pedlin', [p['pednum'], p['pedsuc']])
        lineas = {}
        for l in lin:  # una partida por artículo
            k = art(l); x = lineas.setdefault(k, {'clave': k, 'virtual': 0, 'fisico': 0, 'dot': None, 'ubic': None})
            x['virtual'] = cant(x['virtual'] + float(l['pedcant'] or 0))
        entradas.append({'folio': f"PED-{p['pednum']}", 'tipo': 'Pedido a proveedor', 'origen': (prov.get(p['provcve']) or str(p['provcve'])).title(),
                         'llegada': (p['pedfrec'] if (p['pedfrec'] or '') >= '2000' else p['pedfech']) if p['pedestado'] == 'R' else (f"Factura {p['pedcafechaf']}" if (p['pedcafechaf'] or '') >= '2000' else p['pedfech']),
                         'factura': p['pedcafactura'], 'crossdock': p['pedtransfer'] or None, 'erp': p['pedestado'], 'proveedor': dirprov.get(p['provcve']),
                         'estado': 'Por recibir' if p['pedestado'] == 'A' else 'Recibido en ERP', 'anden': '—', 'lineas': list(lineas.values())})

    # Traspasos: en cada base, trarec = 0 son los que salen y trarec = 1 los que llegan (N por recibir, P parcial, R recibido)
    EST = {'E': 'Enviado en ERP', 'R': 'Recibido', 'X': 'Cancelado', 'G': 'Generado', 'N': 'Por recibir', 'P': 'Recibido parcial'}
    origen_de = lambda t: re.sub(r'^(ENT(RADA)?\.?\s*(TRANS(F(ER)?)?|TRANF(ER)?)\.?\s*)', '', (t or '').strip(), flags=re.I).title()

    def lineas_de(tranum, sale):
        lin = q(f'SELECT l.tralin, l.tracant, l.recicant, {CAT} FROM almtra1 l, almcat c WHERE c.almcve = l.almcve AND l.tranum = ? ORDER BY l.tralin', [tranum])
        out = {}
        for l in lin:
            k = art(l); x = out.setdefault(k, {'clave': k, 'virtual': 0, 'fisico': 0, 'dot': None, 'ubic': None, **({'juego': False} if sale else {})})
            x['virtual'] = cant(x['virtual'] + float(l['tracant'] or 0))
        return list(out.values())

    dias_desde = lambda f: (date.today() - date.fromisoformat(f)).days if f else 0
    salidas, traspasos = [], []
    for t in q('SELECT FIRST 20 tranum, trafech, tradn, trastatus FROM almtra WHERE trarec = 0 ORDER BY trafech DESC, tranum DESC'):
        lineas = lineas_de(t['tranum'], True); est = EST.get(t['trastatus'], t['trastatus'] or '—')
        salidas.append({'folio': f"TRA-{t['tranum']}", 'tipo': 'Traspaso saliente', 'origen': limpia(t['tradn']), 'llegada': t['trafech'], 'estado': est, 'anden': '—', 'lineas': lineas})
        traspasos.append({'folio': f"TRA-{t['tranum']}", 'ruta': f"{clave} → {limpia(t['tradn'])}", 'piezas': sum(x['virtual'] for x in lineas),
                          'salida': t['trafech'], 'horas': dias_desde(t['trafech']) * 24 if t['trastatus'] == 'E' else 0, 'estado': est})

    # Unidad que lleva cada traspaso: la factura de traslado (traslados) lista sus traspasos en traslados1 (trastdoc 'T' o 'M' = tranum).
    # Se guarda el número de serie y la placa solo para ligarla con el GPS; si va en varios viajes cuenta el último.
    nums = [int(x['folio'][4:]) for x in salidas]
    if nums and s.columnas('traslados1'):
        viaje = {}
        for v in q(f"SELECT d.trasdocton, t.trasid, t.trasfecha, t.trastransporte, t.trastraplacas, t.trasexterno FROM traslados1 d, traslados t "
                   f"WHERE t.trasid = d.trasid AND d.trastdoc IN ('T', 'M') AND d.trasdocton IN ({','.join('?' * len(nums))}) ORDER BY t.trasid", nums):
            viaje[v['trasdocton']] = {'vin': (v['trastransporte'] or '').strip() or None, 'placa': (v['trastraplacas'] or '').strip() or None,
                                      'fletera': str(v['trasexterno']).strip() == '1', 'fecha': v['trasfecha']}
        for x in salidas + traspasos:
            if x['folio'].startswith('TRA-') and int(x['folio'][4:]) in viaje:
                x['viaje'] = viaje[int(x['folio'][4:])]

    # Chofer de cada unidad propia: el operador de su último traslado (carta porte). Solo para mostrarlo en el módulo GPS.
    choferes = {}
    if 'trasoperadors' in (s.columnas('traslados') or []):
        for v in q("SELECT FIRST 200 trasid, trasfecha, trastransporte, trastraplacas, trasoperadors FROM traslados WHERE (trasexterno IS NULL OR trasexterno <> '1') ORDER BY trasid DESC"):
            vin, chofer = (v['trastransporte'] or '').strip(), ', '.join(p.strip().title() for p in (v['trasoperadors'] or '').split(',') if p.strip())
            if vin and chofer and vin not in choferes:  # vienen del más reciente al más viejo
                choferes[vin] = {'vin': vin, 'placa': (v['trastraplacas'] or '').strip() or None, 'chofer': chofer, 'fecha': v['trasfecha']}

    # Llegadas: todo lo pendiente de recibir de los últimos 90 días y los 10 más recientes ya recibidos
    llegan = q("SELECT tranum, trafech, traon, trastatus, traref FROM almtra WHERE trarec = 1 AND trastatus IN ('N', 'P') AND trafech >= TODAY - 90 ORDER BY trafech DESC")
    llegan += q("SELECT FIRST 10 tranum, trafech, traon, trastatus, traref FROM almtra WHERE trarec = 1 AND trastatus = 'R' ORDER BY trafech DESC, tranum DESC")
    for t in llegan:
        lineas = lineas_de(t['tranum'], False); org = origen_de(t['traon'])
        est = {'N': 'Por recibir', 'P': 'Recibido parcial', 'R': 'Recibido en ERP'}.get(t['trastatus'], t['trastatus'])
        entradas.append({'folio': f"TRA-{t['tranum']}", 'tipo': 'Traspaso entrante', 'origen': org, 'llegada': t['trafech'], 'enviado': t['trafech'],
                         'folioOrigen': t['traref'] or None, 'estado': est, 'erp': t['trastatus'], 'anden': '—', 'lineas': lineas})
        if t['trastatus'] in ('N', 'P'):
            traspasos.append({'folio': f"TRA-{t['tranum']}", 'ruta': f"{org} → {clave}", 'piezas': sum(x['virtual'] for x in lineas),
                              'salida': t['trafech'], 'horas': dias_desde(t['trafech']) * 24, 'estado': 'En tránsito'})
    traspasos.sort(key=lambda x: x['salida'] or '', reverse=True)

    existencias = [{'clave': art(r), 'erp': cant(r['almuexi']), 'ubicaciones': []}
                   for r in q(f'SELECT {CAT}, c.almuexi FROM almcat c WHERE c.almuexi > 0 ORDER BY c.almuexi DESC')]
    return {'generado': datetime.now().isoformat(timespec='minutes'), 'sucursal': clave, 'nombre': config.POR_CLAVE[clave][1], 'articulos': articulos,
            'entradas': entradas, 'salidas': salidas, 'traspasos': traspasos, 'existencias': existencias, 'choferes': list(choferes.values())}


if __name__ == '__main__':
    claves = [c[0] for c in SUCURSALES] if sys.argv[1:] == ['todas'] else sys.argv[1:] or ['BCE']
    os.makedirs(WEB, exist_ok=True)
    ruta_idx = os.path.join(WEB, 'indice.json')
    indice = {i['clave']: i for i in (json.load(open(ruta_idx, encoding='utf-8')) if os.path.exists(ruta_idx) else [])}
    for c in claves:
        t0 = time.time()
        try:
            d = extraer(c)
            json.dump(d, open(os.path.join(WEB, f'{c}.json'), 'w', encoding='utf-8'), ensure_ascii=False, default=str)
            indice[c] = {'clave': c, 'nombre': d['nombre'], 'generado': d['generado'], 'piezas': sum(e['erp'] for e in d['existencias'])}
            print(f"{c}: ok en {time.time() - t0:.0f} s, entradas {len(d['entradas'])}, salidas {len(d['salidas'])}, existencias {len(d['existencias'])}", flush=True)
        except Exception as e:
            print(f'{c}: ERROR {str(e).splitlines()[0][:160]}', flush=True)
    orden = [s[0] for s in SUCURSALES]  # bodegas primero
    json.dump(sorted(indice.values(), key=lambda i: orden.index(i['clave']) if i['clave'] in orden else 99), open(ruta_idx, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
