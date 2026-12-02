# Paso 1 (solo lectura): columnas reales y volumen de pedidos y traspasos en la base de BCE.
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from conexion import bce

s = bce()
for t in ['almped', 'almped1', 'almtra', 'almtra1', 'almcat', 'almmov']:
    cols = sorted(s.columnas(t))
    print(t, len(cols), ' '.join(cols))
    print()

q = lambda sql, p=(): s.consultar(sql, p)
print('pedidos ult 90d:', q("SELECT COUNT(*) n FROM almped WHERE pedfech >= TODAY - 90"))
print('pedidos por estado/aut 90d:', q("SELECT pedestado, pedcaut, COUNT(*) n FROM almped WHERE pedfech >= TODAY - 90 GROUP BY 1, 2 ORDER BY 3 DESC"))
print('traspasos ult 90d:', q("SELECT COUNT(*) n FROM almtra WHERE trafech >= TODAY - 90"))
print('compras almmov tipo 1 90d:', q("SELECT COUNT(*) n, SUM(malcanti) pzas FROM almmov WHERE tipcve = 1 AND malfech >= TODAY - 90"))
