# Exploración (solo lectura): ¿a qué sucursal se reenviaron los pedidos cross-dock de cada clave PedTransfer?
# Cruza almped (pedtransfer) con el traspaso de salida (almtra trarec = 0) que lo menciona en traref.
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from conexion import bce

s = bce()
q = lambda sql, p=(): s.consultar(sql, p)
print('almtra:', sorted(s.columnas('almtra')))
for cve in ['SMNBQ', 'SMN47', 'SMN27', 'SMWEB', 'SMN01', 'SMN05']:
    peds = [r['pednum'] for r in q("SELECT FIRST 40 pednum, pedfech FROM almped WHERE pedtransfer = ? ORDER BY pedfech DESC", (cve,))]
    if not peds: continue
    lista = ','.join(str(int(p)) for p in peds)
    r = q(f"SELECT tradn, COUNT(*) n FROM almtra WHERE trarec = 0 AND traref IN ({lista}) GROUP BY 1 ORDER BY 2 DESC")
    print(cve, len(peds), r)
