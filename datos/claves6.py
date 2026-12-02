# Exploración (solo lectura): destinos y orígenes de traspaso escritos en BCE en el último año, para ubicar sucursales fuera de las 16.
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from conexion import bce

s = bce()
q = lambda sql, p=(): s.consultar(sql, p)
print('salen a:', q("SELECT tradn, COUNT(*) n, MAX(trafech) ult FROM almtra WHERE trarec = 0 AND trafech >= TODAY - 365 GROUP BY 1 ORDER BY 2 DESC"))
print('llegan de:', q("SELECT traon, COUNT(*) n, MAX(trafech) ult FROM almtra WHERE trarec = 1 AND trafech >= TODAY - 365 GROUP BY 1 ORDER BY 2 DESC"))
