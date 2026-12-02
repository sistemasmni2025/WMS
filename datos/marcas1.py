# Exploración (solo lectura): nombre de las claves de marca (almgru.grumar) en catmar y en los nombres de grupo, en todas las sucursales.
import sys, os, json
sys.path.insert(0, os.path.dirname(__file__))
from conexion import sucursal
from app import config
COD = ['VI', 'RO', 'FW', 'NB', 'CT', 'TY', 'AP', 'SL', 'CC', 'HN', 'TI', 'BK', 'V', 'WL', 'AS', 'TA', 'MO', 'LS']
res = {}
for c in [s[0] for s in config.SUCURSALES]:
    try:
        s = sucursal(c)
        if s.columnas('catmar'):
            for r in s.consultar('SELECT marcve, marnom FROM catmar'):
                k = (r['marcve'] or '').strip().upper()
                if k in COD: res.setdefault(k, set()).add('catmar: ' + (r['marnom'] or '').strip())
        for r in s.consultar('SELECT grumar, grunom FROM almgru'):
            k = (r['grumar'] or '').strip().upper()
            if k in COD: res.setdefault(k, set()).add('grupo: ' + (r['grunom'] or '').strip())
    except Exception as e:
        print(c, 'ERROR', str(e)[:80])
for k in COD:
    print(k, sorted(res.get(k, []))[:8])
