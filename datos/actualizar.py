# Renueva los datos reales del prototipo sin que la página vea nunca un archivo a medias.
# 1) copia web/public/reales a una carpeta de preparación, 2) corre extraer.py todas, complementos.py y viajes.py sobre esa copia
# (solo lectura en el ERP), 3) si todo terminó, reemplaza cada archivo publicado de golpe (os.replace).
# Lo corre la tarea programada "WMS - actualizar datos"; también se puede correr a mano:  python actualizar.py
# Bitácora: WMS/datos/actualizar.log
import os, sys, shutil, subprocess, time
from datetime import datetime

AQUI = os.path.dirname(os.path.abspath(__file__))
PUBLICO = os.path.join(AQUI, '..', 'web', 'public', 'reales')
PREPARA = os.path.join(AQUI, '_preparacion')
BACKEND = os.path.join(AQUI, '..', '..', 'Inventarios_Nieto', 'backend')  # ahí viven app.config y la conexión
CANDADO = os.path.join(AQUI, 'actualizar.lock')
BITACORA = os.path.join(AQUI, 'actualizar.log')
PYTHON = sys.executable.replace('pythonw.exe', 'python.exe')
SIN_VENTANA = getattr(subprocess, 'CREATE_NO_WINDOW', 0)


def log(t):
    with open(BITACORA, 'a', encoding='utf-8') as f:
        f.write(f"{datetime.now():%Y-%m-%d %H:%M:%S} {t}\n")


def correr(script, *args):
    p = subprocess.run([PYTHON, '-X', 'utf8', os.path.join(AQUI, script), *args], cwd=BACKEND, capture_output=True, text=True,
                       encoding='utf-8', errors='replace', env={**os.environ, 'WMS_REALES': PREPARA, 'PYTHONIOENCODING': 'utf-8'},
                       creationflags=SIN_VENTANA, timeout=40 * 60)
    for linea in (p.stdout + p.stderr).strip().splitlines()[-25:]:
        log(f'   {script}: {linea}')
    if p.returncode:
        raise RuntimeError(f'{script} terminó con código {p.returncode}')


def principal():
    # Otra corrida en curso (y no colgada) = no encimar.
    if os.path.exists(CANDADO) and time.time() - os.path.getmtime(CANDADO) < 45 * 60:
        log('omitida: otra actualización sigue corriendo'); return
    open(CANDADO, 'w').write(str(os.getpid()))
    t0 = time.time()
    try:
        shutil.rmtree(PREPARA, ignore_errors=True)
        shutil.copytree(PUBLICO, PREPARA)  # si una sucursal no responde, conserva su archivo anterior
        correr('extraer.py', 'todas')
        correr('complementos.py')
        correr('viajes.py')  # rutas reales entre sucursales para el carrusel
        correr('compras.py')  # promedio de ventas, pedidos y cobertura (si hay acceso a la base de compras)
        nuevos = sorted(f for f in os.listdir(PREPARA) if f.endswith('.json'))
        for f in sorted(nuevos, key=lambda f: f == 'indice.json'):  # el índice al final
            os.replace(os.path.join(PREPARA, f), os.path.join(PUBLICO, f))
        log(f'ok en {time.time() - t0:.0f} s, {len(nuevos)} archivos publicados')
    except Exception as e:
        log(f'FALLÓ, se quedan los datos anteriores: {e}')
    finally:
        shutil.rmtree(PREPARA, ignore_errors=True)
        os.remove(CANDADO)
    if os.path.getsize(BITACORA) > 2_000_000:  # que la bitácora no crezca sin fin
        os.replace(BITACORA, BITACORA + '.anterior')


if __name__ == '__main__':
    principal()
