# Viajes reales entre sucursales para el carrusel, en SOLO LECTURA: facturas de traslado (tabla traslados) de los últimos 180 días.
# Por cada sucursal que manda: a qué sucursal de la red, cuántos viajes, km, qué días, a qué hora sale la factura y en qué unidad.
# Solo traspasos entre sucursales (las entregas a clientes se ignoran). No se guardan choferes, placas ni clientes.
# Si una base no responde se conserva lo que ya había de ella.
# Uso (desde Inventarios_Nieto/backend):  python ../../WMS/datos/viajes.py      Salida: web/public/reales/viajes.json
import collections, json, os, re, statistics, sys, time, unicodedata
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from conexion import sucursal, SUCURSALES

AQUI = os.path.dirname(os.path.abspath(__file__))
REALES = os.environ.get('WMS_REALES') or os.path.join(AQUI, '..', 'web', 'public', 'reales')
DIAS = 180
LIMITE = 240  # segundos para todas las bases
INICIO = time.time()

llano = lambda t: re.sub(r'\s+', ' ', ''.join(c for c in unicodedata.normalize('NFD', str(t or '').lower()) if unicodedata.category(c) != 'Mn').replace('.', ' ')).strip()
# "SAL TRANSFER CEL", "SALIDA TRANSF.TLALNEPANTLA", "SALIDA TRASNFER RENOVADO"... -> lo que queda es el destino
PREFIJO = re.compile(r'^sal(ida)?\s*tra[ns]\w*\s*')
# Destino escrito a mano en el ERP -> clave de la sucursal (las más largas primero: "bodega altamira" antes que "altamira")
DESTINOS = {'bodega altamira': 'BALT', 'bodega qro': 'BQRO', 'bga qro': 'BQRO', 'bodega2 mrt': 'MRT2', 'mrt': 'MRT2', 'gdl': 'GDL', 'bodega queretaro': 'BQRO', 'bodega mrt': 'MRT2', 'b central leon': 'LEO',
            'bc leon': 'LEO', 'bodega central leon': 'LEO', 'irapuato centro': 'IRC', 'irap centro': 'IRC', 'san luis matriz': 'SLP',
            's l p matriz': 'SLP', 'slp matriz': 'SLP', 'san luis': 'SLP', 'la viga': 'VIGA', 'tlalnepantla': 'TLA', 'guadalajara': 'GDL',
            'aguascalientes': 'AGS', 'ags': 'AGS', 'irapuato': 'IRA', 'queretaro': 'QRO', 'qro': 'QRO', 'celaya': 'CEL', 'cel': 'CEL',
            'altamira': 'ALT', 'silao': 'SIL', 'renovado': 'REN', 'bodega celaya': 'BCE', 'bce': 'BCE'}


def destino(ref):
    t = llano(ref)
    if not PREFIJO.match(t):
        return None  # entrega a un cliente
    t = PREFIJO.sub('', t)
    return next((c for k, c in sorted(DESTINOS.items(), key=lambda kv: -len(kv[0])) if t == k or t.startswith(k + ' ')), None)


RUIDO = {'TM', 'DH', 'AC', 'SBA', '4X2', 'DAYCAB', 'CARGO'}


def unidad(t):
    """'GD9267D NISSAN NP300  TM DH AC 2020' -> 'Nissan NP300'. Fleteras ('Multi del Norte') quedan igual. Sin placa ni año."""
    p = (t or '').split()
    if p and re.fullmatch(r'[A-Z0-9]{5,8}', p[0]) and re.search(r'\d', p[0]) and re.search(r'[A-Z]', p[0]):
        p = p[1:]  # placa
    p = [x for x in p if x.upper() not in RUIDO and not re.fullmatch(r'(19|20)\d\d', x) and not re.fullmatch(r'\w{2,3}-\w{2,3}-\w{1,3}', x)]  # año y placas con guiones
    return ' '.join(x if re.search(r'\d', x) or len(x) <= 3 else x.title() for x in p)


assert destino('SAL TRANSFER CEL') == 'CEL' and destino('SALIDA TRANSF.BODEGA ALTAMIRA') == 'BALT' and destino('SALIDA TRANSF.ALTAMIRA') == 'ALT'
assert destino('SAL.TRANSF. S.L.P. MATRIZ') == 'SLP' and destino('SALIDA TRASNFER RENOVADO') == 'REN' and destino('SALIDA TRANSF. IRAPUATO CENTRO') == 'IRC'
assert destino('SAL. TRANSF.BGA QRO') == 'BQRO' and destino('SALIDA TRANSF. BODEGA2 MRT') == 'MRT2'
assert destino('LLANTAS DEL BAJIO SA') is None and destino('SALIDA TRANSF. SJR') is None
assert unidad('GD9267D NISSAN NP300  TM DH AC 2020') == 'Nissan NP300' and unidad('Multi del Norte') == 'Multi del Norte' and unidad('SX4329C HINO 500 2013') == 'Hino 500' and unidad('ISUZU 49-BE-4G') == 'Isuzu'


def rutas_de(clave):
    s = sucursal(clave)
    if not s.columnas('traslados'):
        return {}
    filas = s.consultar(f"SELECT trasfecha, trasref, traskm, trastransportes, trasexterno, trasfdxml FROM traslados WHERE trasfecha >= TODAY-{DIAS}")
    out = collections.defaultdict(lambda: {'viajes': 0, 'km': [], 'dias': [0] * 7, 'horas': collections.Counter(), 'unidades': collections.Counter(), 'fletera': 0})
    for f in filas:
        d = destino(f['trasref'])
        if not d or d == clave:
            continue
        r = out[d]
        r['viajes'] += 1
        if (f['traskm'] or 0) > 0:
            r['km'].append(float(f['traskm']))
        r['dias'][date.fromisoformat(str(f['trasfecha'])[:10]).weekday()] += 1  # 0 = lunes
        m = re.search(r'Fecha="\d{4}-\d\d-\d\dT(\d\d)', str(f['trasfdxml'] or ''))
        if m:
            r['horas'][int(m.group(1))] += 1
        u = unidad(f['trastransportes'])
        if u:
            r['unidades'][u] += 1
        if str(f['trasexterno']).strip() == '1':
            r['fletera'] += 1
    return {d: {'viajes': r['viajes'], 'km': round(statistics.median(r['km'])) if r['km'] else None, 'dias': r['dias'],
                'hora': round(statistics.median(list(r['horas'].elements()))) if r['horas'] else None,
                'unidades': dict(r['unidades'].most_common(4)), 'fletera': r['fletera']} for d, r in out.items()}


if __name__ == '__main__':
    archivo = os.path.join(REALES, 'viajes.json')
    previo = json.load(open(archivo, encoding='utf-8')) if os.path.exists(archivo) else {'rutas': {}}
    rutas = dict(previo.get('rutas', {}))
    # Todas a la vez y con tiempo límite: una base que se cuelga no detiene a las demás
    pool = ThreadPoolExecutor(len(SUCURSALES))
    tareas = {c[0]: pool.submit(rutas_de, c[0]) for c in SUCURSALES}
    for k, t in tareas.items():
        try:
            rutas[k] = t.result(timeout=max(1, LIMITE - (time.time() - INICIO)))
            print(k, 'ok,', sum(r['viajes'] for r in rutas[k].values()), 'viajes a', len(rutas[k]), 'sucursales')
        except Exception as e:  # base caída o lenta: se queda lo anterior
            print(k, 'sin respuesta, se conserva lo anterior:', str(e)[:100] or 'tardó demasiado')
    json.dump({'generado': datetime.now().strftime('%Y-%m-%dT%H:%M'), 'dias': DIAS, 'rutas': rutas}, open(archivo + '.tmp', 'w', encoding='utf-8'), ensure_ascii=False)
    os.replace(archivo + '.tmp', archivo)
    sys.stdout.flush()
    os._exit(0)  # no esperar a las conexiones colgadas
