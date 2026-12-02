# Exploración (solo lectura): columnas de las partidas de pedido y traspaso, para ver si traen algo por pieza (serie, DOT, lote).
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from conexion import bce
s = bce()
for t in ('almped1', 'almtra1'):
    print(t, s.columnas(t))
print('tablas con serie/dot/lote:', s.consultar("SELECT DISTINCT t.tabname FROM systables t, syscolumns c WHERE c.tabid = t.tabid AND t.tabid > 99 AND (c.colname LIKE '%dot%' OR c.colname LIKE '%seri%' OR c.colname LIKE '%lote%')"))
