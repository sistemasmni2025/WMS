# Paso 4 (solo lectura): extrae de BCE los datos que usa el prototipo (entradas, salidas, traspasos, existencia).
# Salida: datos/bce/prototipo.json y copia en web/src/reales/bce.json (ambas fuera de cualquier repositorio).
import json, os, re, shutil, sys
from datetime import date
sys.path.insert(0, os.path.dirname(__file__))
from conexion import bce

s = bce(); q = lambda sql, p=(): s.consultar(sql, p)
AQUI = os.path.dirname(os.path.abspath(__file__))
WEB = os.path.join(AQUI, '..', 'web', 'src', 'reales')

RX = re.compile(r'(?<![\d.])((?:LT|P)?\d{2,3}/\d{2}Z?R\d{2}(?:\.\d)?|(?:LT|P)?\d{3}R\d{2}|\d{1,2}(?:\.\d{1,2})?/?R\d{2}(?:\.\d)?|\d{2}X\d{1,2}(?:\.\d{1,2})?R\d{2}|\d{1,2}-\d{2}(?:\.\d)?)', re.I)

assert all(RX.search(t).group(1).upper().replace('/R', 'R') == m for t, m in [('LT165R14 ILINK', 'LT165R14'), ('90/90R18 TERRA', '90/90R18'), ('11/R22.50 16C', '11R22.5'), ('14.00R24 XGLA2', '14.00R24'), ('10-16.5 12PR', '10-16.5'), ('185/55R15 ENERGY', '185/55R15')])


def medida(a):
    an, se, ri = a.get('almancho') or 0, (a.get('almserie') or '').strip(), a.get('almrin') or 0
    if an >= 100 and se.isdigit() and ri:
        return f'{an:g}/{se}R{ri:g}'
    m = RX.search(a.get('almnom') or '')
    if m:
        return m.group(1).upper().replace('/R', 'R')
    if ri and an:
        return f'{an:g}R{ri:g}'
    return ''


def tipo(a, med):
    ri = a.get('almrin') or 0
    if not med:
        return 'Otro'
    return 'Camión' if ri in (17.5, 19.5, 22.5, 24.5) or re.match(r'^\d{1,2}(\.\d+)?R', med) else 'Llanta'


articulos = {}


def art(fila):
    a = {k: fila.get(k) for k in ('almcve', 'almnom', 'almnpart', 'almancho', 'almserie', 'almrin')}
    med = medida(a)
    articulos[a['almcve']] = {'clave': a['almcve'], 'mspn': a['almnpart'] or '', 'ean': a['almnpart'] or a['almcve'], 'desc': a['almnom'], 'medida': med,
                              'rin': a['almrin'] or 0, 'marca': '', 'tipo': tipo(a, med)}
    return a['almcve']


CAT = "c.almcve, c.almnom, c.almnpart, c.almancho, c.almserie, c.almrin"
prov = {r['provcve']: r['provnom'] for r in q("SELECT provcve, provnom FROM catprov")}

# Entradas: pedidos por recibir (estado A) + los 20 más recientes ya recibidos en el ERP
cab = q("SELECT pednum, pedsuc, pedfech, pedcafechaf, pedfrec, pedestado, provcve, pedcafactura, pedtransfer FROM almped WHERE pedestado = 'A' AND pedfech >= TODAY - 120")
cab += q("SELECT FIRST 20 pednum, pedsuc, pedfech, pedcafechaf, pedfrec, pedestado, provcve, pedcafactura, pedtransfer FROM almped WHERE pedestado = 'R' ORDER BY pedfech DESC, pednum DESC")
entradas = []
for p in cab:
    lin = q(f"SELECT FIRST 40 l.pedlin, l.pedcant, l.pedsur, {CAT} FROM almped1 l, almcat c WHERE c.almcve = l.almcve AND l.pednum = ? AND l.pedsuc = ? ORDER BY l.pedlin",
            [p['pednum'], p['pedsuc']])
    lineas = {}
    for l in lin:  # una partida por artículo en el prototipo
        k = art(l); x = lineas.setdefault(k, {'clave': k, 'virtual': 0, 'fisico': 0, 'dot': None, 'ubic': None})
        x['virtual'] += int(l['pedcant'] or 0)
    entradas.append({'folio': f"PED-{p['pednum']}", 'tipo': 'Pedido a proveedor', 'origen': (prov.get(p['provcve']) or str(p['provcve'])).title(),
                     'llegada': p['pedfrec'] if p['pedestado'] == 'R' else f"Factura {p['pedcafechaf']}", 'factura': p['pedcafactura'],
                     'crossdock': p['pedtransfer'] or None, 'erp': p['pedestado'],
                     'estado': 'Por recibir' if p['pedestado'] == 'A' else 'Recibido en ERP', 'anden': '—', 'lineas': list(lineas.values())})

# Salidas: 20 traspasos más recientes desde BCE
limpia = lambda t: re.sub(r'^(SAL(IDA)?\.?\s*TRAN(S)?F(ER)?\.?\s*)', '', (t or '').strip(), flags=re.I).title()
tcab = q("SELECT FIRST 20 tranum, trafech, trad, tradn, trastatus FROM almtra ORDER BY trafech DESC, tranum DESC")
salidas, traspasos = [], []
for t in tcab:
    lin = q(f"SELECT FIRST 40 l.tralin, l.tracant, {CAT} FROM almtra1 l, almcat c WHERE c.almcve = l.almcve AND l.tranum = ? ORDER BY l.tralin", [t['tranum']])
    lineas = {}
    for l in lin:
        k = art(l); x = lineas.setdefault(k, {'clave': k, 'virtual': 0, 'fisico': 0, 'dot': None, 'ubic': None, 'juego': False})
        x['virtual'] += int(l['tracant'] or 0)
    est = {'E': 'Enviado en ERP', 'R': 'Recibido', 'X': 'Cancelado', 'G': 'Generado'}.get(t['trastatus'], t['trastatus'])
    salidas.append({'folio': f"TRA-{t['tranum']}", 'tipo': 'Traspaso saliente', 'origen': limpia(t['tradn']), 'llegada': t['trafech'], 'estado': est, 'anden': '—', 'lineas': list(lineas.values())})
    dias = (date.today() - date.fromisoformat(t['trafech'])).days
    traspasos.append({'folio': f"TRA-{t['tranum']}", 'ruta': f"BCE → {limpia(t['tradn'])}", 'piezas': sum(x['virtual'] for x in lineas.values()),
                      'salida': t['trafech'], 'horas': dias * 24 if t['trastatus'] == 'E' else 0, 'estado': est})

# Existencia actual de BCE por artículo (el ERP no sabe ubicaciones: van vacías hasta que exista el WMS)
existencias = []
for r in q(f"SELECT {CAT}, c.almuexi FROM almcat c WHERE c.almuexi > 0 ORDER BY c.almuexi DESC"):
    existencias.append({'clave': art(r), 'erp': int(r['almuexi']), 'ubicaciones': []})

datos = {'generado': date.today().isoformat(), 'sucursal': 'BCE', 'articulos': articulos, 'entradas': entradas, 'salidas': salidas, 'traspasos': traspasos, 'existencias': existencias}
os.makedirs(os.path.join(AQUI, 'bce'), exist_ok=True); os.makedirs(WEB, exist_ok=True)
ruta = os.path.join(AQUI, 'bce', 'prototipo.json')
json.dump(datos, open(ruta, 'w', encoding='utf-8'), ensure_ascii=False, default=str)
shutil.copy(ruta, os.path.join(WEB, 'bce.json'))
sinmed = sum(1 for a in articulos.values() if not a['medida'])
print(f"entradas {len(entradas)} (por recibir {sum(e['erp'] == 'A' for e in entradas)}, cross-dock {sum(bool(e['crossdock']) for e in entradas)}), salidas {len(salidas)}, existencias {len(existencias)}, artículos {len(articulos)}, sin medida {sinmed}")
print('ejemplos medida:', [(a['desc'][:40], a['medida']) for a in list(articulos.values())[:8]])
