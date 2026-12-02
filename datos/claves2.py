# Exploración (solo lectura): tabla sucursal del ERP y cómo cruza con PedTransfer, pedsuc y trabsuc.
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from conexion import bce

s = bce()
q = lambda sql, p=(): s.consultar(sql, p)
print('columnas sucursal:', sorted(s.columnas('sucursal')))
filas = q("SELECT * FROM sucursal")
print('filas:', len(filas))
for f in filas:
    # sin columnas que puedan traer contraseñas o hosts
    print({k: v for k, v in f.items() if not any(x in k.lower() for x in ('pass', 'pwd', 'clave_', 'host', 'ip'))})
print('pedsuc:', q("SELECT pedsuc, COUNT(*) n FROM almped GROUP BY 1 ORDER BY 2 DESC"))
print('trabsuc:', q("SELECT trabsuc, COUNT(*) n FROM almtra GROUP BY 1 ORDER BY 2 DESC"))
