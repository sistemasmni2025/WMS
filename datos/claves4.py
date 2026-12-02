# Exploración (solo lectura): ¿las claves SMN que no son de nuestras 16 bases están como cliente (catcli) u otra tabla?
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from conexion import bce

s = bce()
q = lambda sql, p=(): s.consultar(sql, p)
cols = sorted(s.columnas('catcli'))
print('catcli:', cols)
# Columnas de texto de catcli donde podría estar la clave SMN del cliente interno
txt = [r['colname'] for r in q("SELECT c.colname FROM systables t, syscolumns c WHERE t.tabid = c.tabid AND t.tabname = 'catcli' AND MOD(c.coltype, 256) IN (0, 13, 15, 16)")]
nom = next((c for c in cols if c in ('clinom', 'clirazon', 'clinombre')), cols[0])
for c in txt:
    r = q(f"SELECT clicve, {nom} nom, {c} v FROM catcli WHERE {c} IN ('SMNBQ','SMN47','SMN27','SMWEB','SMN01','SMN18')")
    if r: print('catcli.' + c, r)
# Otras tablas con columna char(5) que contengan alguno de esos valores
for t, c in [('almmov', 'malgsuc'), ('almpas', 'passuc'), ('almpas', 'pasgsuc'), ('facmov', 'otsuc'), ('erclig1', 'cligsuc'), ('pedaut', 'pautsuc')]:
    try:
        print(t, c, q(f"SELECT {c} v, COUNT(*) n FROM {t} WHERE {c} IN ('SMNBQ','SMN47','SMN27','SMWEB') GROUP BY 1"))
    except Exception as e:
        print(t, c, 'error', str(e)[:80])
# Pedidos con esas claves: proveedor y fechas para ubicar de qué sucursal se trata
print(q("SELECT pedtransfer, MIN(pedfech) desde, MAX(pedfech) hasta, COUNT(*) n FROM almped WHERE pedtransfer IN ('SMNBQ','SMN47','SMN27','SMWEB') GROUP BY 1"))
