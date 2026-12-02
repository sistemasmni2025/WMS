# Exploración (solo lectura): columnas de existencia/apartado en almcat de BCE y un ejemplo con apartados.
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from conexion import bce
s = bce()
cols = sorted(s.columnas('almcat'))
print([c for c in cols if any(k in c for k in ('exi', 'res', 'apa', 'ped', 'ov', 'tra', 'pen', 'sur', 'pro', 'com'))])
print(len(cols), 'columnas')
