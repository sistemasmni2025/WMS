# Datos de compras y abasto por llanta (base de compras mllnt, MySQL), en SOLO LECTURA, con las mismas reglas que el reporte
# de revisión de compras (GeneXus): promedio de ventas según la clasificación, pedidos a Michelin (orden de embarque,
# back order, pedido futuro), cobertura = (disponible + por recibir) / promedio, y nivel de inventario deseado.
# Todo sumado de toda la red, como en el reporte. Salida: web/public/reales/compras.json
# Acceso: en WMS/server/.env  COMPRAS_HOST, COMPRAS_PORT (3306), COMPRAS_USER, COMPRAS_PASS, COMPRAS_DB (mllnt).
# Sin esos datos no hace nada (la tarjeta del inventario simplemente no muestra la sección).
# Uso:  python WMS/datos/compras.py
import json, os, sys
from datetime import date, datetime

AQUI = os.path.dirname(os.path.abspath(__file__))
REALES = os.environ.get('WMS_REALES') or os.path.join(AQUI, '..', 'web', 'public', 'reales')
CATALOGOS = {'A', 'C', 'D', 'E', 'G', 'M', 'T'}  # clases que entran al reporte
ESTATUS = {'G', 'F', 'R'}


def entorno():
    f = os.path.join(AQUI, '..', 'server', '.env')
    if os.path.exists(f):
        for linea in open(f, encoding='utf-8'):
            if '=' in linea and not linea.lstrip().startswith('#'):
                k, v = linea.split('=', 1)
                os.environ.setdefault(k.strip(), v.strip())


def meses_promedio(clasif, meses_clasif, alta, hoy):
    """Cuántos meses se promedian: 12 sin clasificación; 'C' (nueva) los meses desde su alta; si no, los de la clasificación."""
    if not clasif:
        return 12
    if clasif == 'C':
        return round((hoy - alta).days / 30) if alta else 12
    return meses_clasif.get(clasif, 12)


def promedio(ventas, n):
    """ventas[0] = mes actual (no cuenta), ventas[1..12] = meses anteriores. Igual que TotalPromedia: suma del mes 1 al n."""
    if n <= 0:
        return 0
    return round(sum(ventas[1:min(n, 12) + 1]) / n)


def cobertura(disponible, transferencia, prom):
    """Meses de inventario. Sin ventas no hay cobertura que calcular (None)."""
    return round((disponible + transferencia) / prom, 1) if prom else None


assert meses_promedio('', {}, None, date(2026, 12, 9)) == 12 and meses_promedio('A', {'A': 6}, None, date(2026, 12, 9)) == 6
assert meses_promedio('C', {}, date(2026, 9, 10), date(2026, 12, 9)) == 3
assert promedio([99, 10, 20, 30, 0, 0, 0, 0, 0, 0, 0, 0, 0], 3) == 20 and promedio([0] * 13, 0) == 0
assert cobertura(80, 20, 40) == 2.5 and cobertura(5, 0, 0) is None


def extraer():
    import pymysql
    c = pymysql.connect(host=os.environ['COMPRAS_HOST'], port=int(os.environ.get('COMPRAS_PORT', '3306')), user=os.environ['COMPRAS_USER'],
                        password=os.environ.get('COMPRAS_PASS', ''), database=os.environ.get('COMPRAS_DB', 'mllnt'),
                        connect_timeout=20, read_timeout=300, cursorclass=pymysql.cursors.DictCursor)
    cur = c.cursor()
    cur.execute('SET SESSION TRANSACTION READ ONLY')
    q = lambda sql: (cur.execute(sql), cur.fetchall())[1]
    hoy = date.today()

    grupos = {r['GruCve']: r for r in q('SELECT GruCve, ClasCve, MarCve FROM grupos')}
    meses_clasif = {r['ClasVenCve']: int(r['ClasVenMR'] or 0) for r in q('SELECT ClasVenCve, ClasVenMR FROM clasificacionventas')}
    deseado = {(r['ClasVenCve'], r['ClasVenGruCve']): float(r['ClasVenNivelInv'] or 0) for r in q('SELECT ClasVenCve, ClasVenGruCve, ClasVenNivelInv FROM clasificacionventainventario')}
    suc = {r['k']: r for r in q('''SELECT ProdSucCve k, SUM(ProdSucDisponible) disp, SUM(ProdSucPendRec) transf, SUM(ProdSucPedidos) fact
                                    FROM productosucursal GROUP BY ProdSucCve''')}
    bo = {r['k']: r for r in q('SELECT PSBOCve k, SUM(PSBOEmb) emb, SUM(PSBOBO) bo, SUM(PSBOPF) pf FROM productosucursalbo GROUP BY PSBOCve')}
    meses = ', '.join(['SUM(PSVAMesActual) m0'] + [f'SUM(PSVAMes{i}) m{i}' for i in range(1, 13)])
    ventas = {r['k']: [float(r[f'm{i}'] or 0) for i in range(13)] for r in q(f'SELECT PSVACve k, {meses} FROM psvacumulado GROUP BY PSVACve')}

    out = {}
    for p in q('SELECT ProdCve, ProdCVCve, ProdStatus, GruCve, ProdFechaAlta FROM productos'):
        g = grupos.get(p['GruCve']) or {}
        if (g.get('ClasCve') or '').strip() not in CATALOGOS or (p['ProdStatus'] or '').strip() not in ESTATUS:
            continue
        k, clasif = str(p['ProdCve']).strip(), (p['ProdCVCve'] or '').strip()
        alta = p['ProdFechaAlta'].date() if isinstance(p['ProdFechaAlta'], datetime) else p['ProdFechaAlta']
        s, b, v = suc.get(p['ProdCve']) or {}, bo.get(p['ProdCve']) or {}, ventas.get(p['ProdCve'], [0] * 13)
        n = lambda d, c: float(d.get(c) or 0)
        prom = promedio(v, meses_promedio(clasif, meses_clasif, alta, hoy))
        fila = {'promedio': prom, 'cobertura': cobertura(n(s, 'disp'), n(s, 'transf'), prom), 'deseado': deseado.get((clasif, p['GruCve'])),
                'disponible': n(s, 'disp'), 'transferencia': n(s, 'transf'), 'facturado': n(s, 'fact'),
                'embarque': n(b, 'emb'), 'backorder': n(b, 'bo'), 'futuro': n(b, 'pf'), 'clasificacion': clasif or None}
        if prom or any(fila[x] for x in ('disponible', 'transferencia', 'embarque', 'backorder', 'futuro')):  # igual que el reporte: sin movimiento no entra
            out[k] = {a: (int(b_) if isinstance(b_, float) and b_ == int(b_) else b_) for a, b_ in fila.items()}
    return out


if __name__ == '__main__':
    entorno()
    if not os.environ.get('COMPRAS_HOST') or not os.environ.get('COMPRAS_USER'):
        print('compras: sin acceso configurado (COMPRAS_HOST / COMPRAS_USER en server/.env), no se actualiza')
        sys.exit(0)
    datos = extraer()
    archivo = os.path.join(REALES, 'compras.json')
    json.dump({'generado': datetime.now().strftime('%Y-%m-%dT%H:%M'), 'claves': datos}, open(archivo + '.tmp', 'w', encoding='utf-8'), ensure_ascii=False)
    os.replace(archivo + '.tmp', archivo)
    print('compras:', len(datos), 'llantas')
