# Catálogo (solo lectura): clave de unidad de negocio (sucursal.empbu, la que usa PedTransfer) de cada base.
# Uso desde Inventarios_Nieto/backend:  python ../../WMS/datos/claves3.py
import sys, os, json
sys.path.insert(0, os.path.dirname(__file__))
from conexion import sucursal
from app import config

res = []
for clave in config.POR_CLAVE:
    try:
        s = sucursal(clave)
        f = s.consultar("SELECT empbu, empnom, empsuc, empcve, empciu, empedo FROM sucursal")[0]
        res.append({'clave': clave, 'bu': f['empbu'].strip(), 'nombre': f['empnom'].strip(), 'empsuc': (f['empsuc'] or '').strip(),
                    'empcve': f['empcve'], 'ciudad': (f['empciu'] or '').strip(), 'estado': (f['empedo'] or '').strip()})
    except Exception as e:
        res.append({'clave': clave, 'error': str(e)[:120]})
    print(res[-1], file=sys.stderr)
print(json.dumps(res, ensure_ascii=False, indent=1))
