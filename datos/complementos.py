# Complementos del prototipo, SIN tocar el ERP (corre después de extraer.py):
#  0. Marcas: claves del ERP sin nombre ("Hn") pasan a su nombre real (datos/marcas.py).
#  1b. Traspasos: a cada salida le pone `enDestino` (estado de la entrada en la sucursal que lo recibe), si esa sucursal está entre las 16.
#  1. Existencia en la red: a cada artículo de cada web/public/reales/<CLAVE>.json le agrega `red` = {sucursal: piezas}, sacado de los 16 archivos.
#  2. Fotos: a cada artículo de cada sucursal le pone `foto` solo si SU clave o SU MSPN (los de esa base) tienen foto en la carpeta
#     de Nieto 360° (la misma que usa Stock Nieto; solo se lee). Miniatura WebP en web/public/llantas/<nombre de la foto>.webp.
# Uso:  python WMS/datos/complementos.py  [carpeta de fotos]
import json, os, sys, glob
from concurrent.futures import ThreadPoolExecutor
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from marcas import MARCAS, marca_real

AQUI = os.path.dirname(os.path.abspath(__file__))
REALES = os.environ.get('WMS_REALES') or os.path.join(AQUI, '..', 'web', 'public', 'reales')
SALIDA = os.path.join(AQUI, '..', 'web', 'public', 'llantas')
FOTOS = sys.argv[1] if len(sys.argv) > 1 else os.environ.get('TIRES_DIR', 'C:/Users/SISTEMAS/Claude/Existencias/frontend/public/assets/tires')
LADO = 320

archivos = {k: json.load(open(f, encoding='utf-8')) for f in glob.glob(os.path.join(REALES, '*.json'))
            if (k := os.path.basename(f)[:-5]) not in ('indice', 'fotos', 'viajes', 'red', 'compras')}

# 0. Marcas: las que quedaron como clave ("Hn", "Ti") pasan a su nombre (misma regla que extraer.py)
for d in archivos.values():
    for a in d['articulos'].values():
        m = MARCAS.get(a['marca'].upper(), '').title() or a['marca']
        a['marca'] = marca_real(m, a['desc'])

# 1. Existencia en la red
red = {}
for suc, d in archivos.items():
    for e in d['existencias']:
        red.setdefault(e['clave'], {})[suc] = e['erp']
for suc, d in archivos.items():
    for e in d['existencias']:
        e['red'] = red[e['clave']]
    json.dump(d, open(os.path.join(REALES, f'{suc}.json'), 'w', encoding='utf-8'), ensure_ascii=False, default=str)
print('red: ok en', len(archivos), 'sucursales')

# 1b. Traspasos: estado en la sucursal destino. La entrada del destino guarda el folio de origen (traref) y quién lo mandó.
import unicodedata
llano = lambda t: ''.join(c for c in unicodedata.normalize('NFD', str(t or '').lower()) if unicodedata.category(c) != 'Mn').strip()
llegadas = {}
for k, d in archivos.items():
    for x in d['entradas']:
        if 'raspaso' in x.get('tipo', '') and x.get('folioOrigen'):
            llegadas.setdefault(str(x['folioOrigen']).strip(), []).append((k, x))
# Cómo escriben las sucursales a quién les manda (texto libre del ERP), además de su clave y nombre
OTROS_NOMBRES = {'LEO': ['b. central leon', 'bc leon'], 'SLP': ['s.l.p. matriz', 'slp matriz', 'san luis matriz', 'san luis potosi matriz'],
                 'MRT2': ['bodega2 mrt', 'mrt'], 'IRC': ['irap. centro', 'sal.tran.irap. centro'], 'BALT': ['bodega altamira']}
cruzados = 0
for k, d in archivos.items():
    soy = {llano(k), llano(d['nombre']), *OTROS_NOMBRES.get(k, [])}
    for s_ in d['salidas']:
        s_.pop('enDestino', None)
        for k2, x in llegadas.get(s_['folio'][4:], []):
            if k2 != k and llano(x['origen']) in soy:  # mismo folio y lo mandó esta sucursal
                s_['enDestino'] = {'suc': k2, 'estado': x['estado'], 'folio': x['folio']}
                if s_.get('viaje'):  # la unidad que lo lleva también se ve desde la sucursal que lo recibe
                    x['viaje'] = s_['viaje']
                    for t in archivos[k2]['traspasos']:
                        if t['folio'] == x['folio']:
                            t['viaje'] = s_['viaje']
                cruzados += 1
print('traspasos cruzados con su destino:', cruzados)

# 2. Fotos: por clave o por MSPN; "BLT-758.jpg" antes que "BLT-758_02.jpg"
indice = {}
for f in sorted(os.listdir(FOTOS)):
    b, _, ext = f.rpartition('.')
    if ext.lower() not in ('png', 'jpg', 'jpeg', 'webp'):
        continue
    base, _, n = b.rpartition('_')
    k = (base if n.isdigit() and len(n) == 2 else b).upper()
    indice.setdefault(k, f)

pendientes = {}
for d in archivos.values():
    for a in d['articulos'].values():
        a.pop('foto', None)
        mspn = (a.get('mspn') or '').upper()
        k = a['clave'].upper() if a['clave'].upper() in indice else mspn if len(mspn) >= 5 and mspn in indice else None
        if k:
            a['foto'] = k
            pendientes[k] = indice[k]
os.makedirs(SALIDA, exist_ok=True)


def miniatura(par):
    clave, f = par
    dest = os.path.join(SALIDA, f'{clave}.webp')
    if os.path.exists(dest):
        return clave
    try:
        with Image.open(os.path.join(FOTOS, f)) as im:
            im.draft('RGB', (LADO * 2, LADO * 2))  # JPEG: decodifica ya reducido
            im = im.convert('RGBA') if im.mode in ('P', 'LA', 'RGBA') else im.convert('RGB')
            im.thumbnail((LADO, LADO))
            im.save(dest + '.tmp', 'WEBP', quality=80)
        os.replace(dest + '.tmp', dest)
        return clave
    except Exception as ex:
        print('foto', clave, f, str(ex)[:80])


with ThreadPoolExecutor(4) as ex:
    hechas = {c for c in ex.map(miniatura, pendientes.items()) if c}
for suc, d in archivos.items():
    for a in d['articulos'].values():
        if a.get('foto') not in hechas:
            a.pop('foto', None)
    json.dump(d, open(os.path.join(REALES, f'{suc}.json'), 'w', encoding='utf-8'), ensure_ascii=False, default=str)
for f in os.listdir(SALIDA):  # miniaturas que ya no corresponden a ningún artículo
    if f.endswith('.webp') and f[:-5] not in hechas:
        os.remove(os.path.join(SALIDA, f))
print('fotos:', len(hechas), 'de', len(pendientes))

# 3. Catálogo de la red para el carrusel: cada llanta con existencia en alguna sucursal, con su existencia por sucursal.
#    Así se encuentra aunque la sucursal elegida no la tenga. Solo llantas (accesorios y consumibles no se piden entre sucursales).
catalogo = {}
for suc, d in archivos.items():
    for e in d['existencias']:
        a = d['articulos'].get(e['clave'])
        if not a or not a.get('llanta') or not any(n > 0 for n in e['red'].values()):
            continue
        if e['clave'] not in catalogo or (a.get('foto') and not catalogo[e['clave']].get('foto')):
            catalogo[e['clave']] = {**{k: a[k] for k in ('clave', 'desc', 'medida', 'rin', 'marca', 'clase', 'tipo', 'mspn', 'foto') if a.get(k) is not None},
                                    'red': {s: n for s, n in e['red'].items() if n > 0}}
json.dump(list(catalogo.values()), open(os.path.join(REALES, 'red.json'), 'w', encoding='utf-8'), ensure_ascii=False, default=str)
print('catálogo de la red:', len(catalogo), 'llantas')
