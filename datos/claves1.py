# Exploración (solo lectura): ¿qué son las claves de PedTransfer (SMN05, SMN19…)? Busca tablas/columnas candidatas.
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from conexion import bce

s = bce()
q = lambda sql, p=(): s.consultar(sql, p)

print('valores PedTransfer:', q("SELECT pedtransfer, COUNT(*) n FROM almped WHERE pedtransfer IS NOT NULL AND pedtransfer <> '' GROUP BY 1 ORDER BY 2 DESC"))
# Tablas de usuario con nombres que suenan a sucursal / almacén / cliente
print('tablas:', [r['tabname'] for r in q("SELECT tabname FROM systables WHERE tabid >= 100 AND tabtype = 'T' AND (tabname LIKE '%suc%' OR tabname LIKE '%alm%' OR tabname LIKE '%cli%' OR tabname LIKE '%bod%' OR tabname LIKE '%tra%' OR tabname LIKE '%emp%') ORDER BY tabname")])
# Columnas tipo carácter de 5 a 10 posiciones que podrían guardar esas claves
print('columnas:', q("SELECT t.tabname, c.colname, c.collength FROM systables t, syscolumns c WHERE t.tabid = c.tabid AND t.tabid >= 100 AND MOD(c.coltype, 256) IN (0, 13, 15, 16) AND c.collength BETWEEN 5 AND 10 AND (c.colname LIKE '%suc%' OR c.colname LIKE '%cve%' OR c.colname LIKE '%transf%' OR c.colname LIKE '%alm%') ORDER BY 1, 2"))
