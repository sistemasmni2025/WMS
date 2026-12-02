# Exploración (solo lectura): valores de las columnas candidatas a "apartado" en almcat de BCE.
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from conexion import bce
s = bce()
C = ['almres', 'almreservado', 'almudsov', 'almudstra', 'almuexiv']
print(s.consultar('SELECT ' + ', '.join(f'SUM({c}) {c}' for c in C) + ', SUM(almuexi) almuexi FROM almcat'))
print(s.consultar('SELECT FIRST 8 almcve, almuexi, ' + ', '.join(C) + ' FROM almcat WHERE almreservado <> 0 OR almudsov <> 0 OR almudstra <> 0 OR almres <> 0 ORDER BY almuexi DESC'))
