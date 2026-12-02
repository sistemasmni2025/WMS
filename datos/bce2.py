# Paso 2 (solo lectura): pedidos a proveedor de BCE, últimos 90 días.
import sys, os, json
sys.path.insert(0, os.path.dirname(__file__))
from conexion import bce

s = bce(); q = lambda sql, p=(): s.consultar(sql, p)
SAL = os.path.join(os.path.dirname(__file__), 'bce'); os.makedirs(SAL, exist_ok=True)
guardar = lambda n, d: json.dump(d, open(os.path.join(SAL, n + '.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1, default=str)

print('tablas prov:', [r['tabname'] for r in q("SELECT tabname FROM systables WHERE tabname LIKE 'prov%' OR tabname LIKE '%prov'")])
cols = s.columnas('proveedor') or s.columnas('provee')
print('cols proveedor:', sorted(cols)[:40])

por_prov = q("""SELECT p.provcve, COUNT(*) pedidos, SUM(l.pedcant) pzas_pedidas, SUM(l.reccant) pzas_recibidas, COUNT(l.pedlin) partidas
  FROM almped p, almped1 l WHERE l.pednum = p.pednum AND l.pedsuc = p.pedsuc AND p.pedfech >= TODAY - 90
  GROUP BY 1 ORDER BY 3 DESC""")
print('por proveedor:', por_prov[:12]); guardar('pedidos_por_proveedor', por_prov)

# Fechas: pedido, factura del proveedor, recepción
fechas = q("""SELECT FIRST 15 pednum, pedsuc, pedfech, pedfechhr, pedcafechaf, pedfrec, pedfmich, pedestado, provcve, pedcafactura, pedtransfer, pedob
  FROM almped WHERE pedfech >= TODAY - 90 ORDER BY pedfech DESC, pednum DESC""")
print('fechas recientes:'); [print(' ', f) for f in fechas]; guardar('pedidos_recientes', fechas)

dif = q("""SELECT SUM(CASE WHEN l.reccant = l.pedcant THEN 1 ELSE 0 END) cuadran, SUM(CASE WHEN l.reccant < l.pedcant THEN 1 ELSE 0 END) faltan,
  SUM(CASE WHEN l.reccant > l.pedcant THEN 1 ELSE 0 END) sobran, COUNT(*) partidas
  FROM almped p, almped1 l WHERE l.pednum = p.pednum AND l.pedsuc = p.pedsuc AND p.pedfech >= TODAY - 90 AND p.pedestado = 'R'""")
print('cotejo pedido vs recibido (partidas):', dif)

tam = q("""SELECT p.pednum, p.pedsuc, COUNT(*) partidas, SUM(l.pedcant) pzas FROM almped p, almped1 l
  WHERE l.pednum = p.pednum AND l.pedsuc = p.pedsuc AND p.pedfech >= TODAY - 90 GROUP BY 1, 2""")
pz = sorted(t['pzas'] or 0 for t in tam); pa = sorted(t['partidas'] for t in tam)
print('pzas por pedido: mediana', pz[len(pz)//2], 'p90', pz[int(len(pz)*.9)], 'max', pz[-1], '| partidas: mediana', pa[len(pa)//2], 'max', pa[-1])

# Ejemplo completo: el pedido más reciente recibido con varias partidas
ej = max((t for t in tam), key=lambda t: (t['partidas'] >= 3, t['pednum']))
lin = q("""SELECT l.pedlin, l.almcve, c.almnom, c.almnpart, c.almancho, c.almserie, c.almrin, l.pedancho, l.pedrin, l.pedmarca, l.pedcant, l.pedsur, l.reccant,
  l.pedcar1, l.pedcar2, l.pedcar3, l.pedcan1, l.pedcan2, l.pedtxt, l.pedobs FROM almped1 l, almcat c
  WHERE c.almcve = l.almcve AND l.pednum = ? AND l.pedsuc = ? ORDER BY l.pedlin""", [ej['pednum'], ej['pedsuc']])
print('ejemplo pedido', ej); [print(' ', r) for r in lin]; guardar('pedido_ejemplo', {'pedido': ej, 'partidas': lin})

car = q("""SELECT FIRST 20 l.pedcar1, l.pedcan1, l.pedcar2, l.pedcan2, l.pedcar3, l.pedcan3 FROM almped p, almped1 l
  WHERE l.pednum = p.pednum AND l.pedsuc = p.pedsuc AND p.pedfech >= TODAY - 90 AND l.pedcar1 IS NOT NULL AND l.pedcar1 <> ''""")
print('pedcar (¿DOT?):', car[:10])
