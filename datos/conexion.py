# Conexión de SOLO LECTURA a las bases Informix con los candados de Inventarios_Nieto (solo SELECT, DIRTY READ).
# Elige sola por dónde salir: si el sistema llega directo al servidor (LAN, o Wi-Fi conectado a la red interna)
# se conecta normal; si no (Wi-Fi externo con prioridad sobre la LAN), prueba cada tarjeta de red y abre un
# puente local (127.0.0.1) que sale por la que sí llega. No toca rutas ni configuración. No imprime host ni claves.
# shortcut: solo para exploración desde una PC; en producción el WMS corre en el servidor, que ve todas las sucursales.
import socket, subprocess, sys, threading
sys.path.insert(0, r'C:\Users\SISTEMAS\Claude\Inventarios_Nieto\backend')
from app.informix import Sucursal
from app import config

PUERTO = 1525

# Bases que el WMS lee y que Inventarios_Nieto no tiene en su lista (se agregan aquí, sin tocar ese proyecto).
# Bodega Querétaro (SMNBQ): base mllnbq en el servidor de Renovado (mllnr), confirmado con una consulta de solo lectura el 2026-12-01.
EXTRA = [('BQRO', 'Bodega Querétaro', '172.16.73.205', 'mllnbq', 'mllnr', 0)]
for _c in EXTRA:
    config.POR_CLAVE.setdefault(_c[0], _c)
# Orden del WMS: primero las bodegas (lo principal), después las sucursales
BODEGAS = ['BCE', 'BQRO', 'LEO', 'MRT2', 'BALT']
_todas = list(config.SUCURSALES) + [c for c in EXTRA if c[0] not in {x[0] for x in config.SUCURSALES}]
SUCURSALES = sorted(_todas, key=lambda c: (c[0] not in BODEGAS, BODEGAS.index(c[0]) if c[0] in BODEGAS else _todas.index(c)))


def _llega(destino, origen=None):
    s = socket.socket(); s.settimeout(3)
    try:
        if origen:
            s.bind((origen, 0))
        s.connect(destino); return True
    except OSError:
        return False
    finally:
        s.close()


def _ips_locales():
    out = subprocess.run(['powershell', '-NoProfile', '-Command',
                          "Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*' } | ForEach-Object IPAddress"],
                         capture_output=True, text=True).stdout.split()
    return sorted(out, key=lambda ip: not ip.startswith('172.16.'))  # primero las de la red interna


def _puente(destino, origen):
    srv = socket.socket(); srv.bind(('127.0.0.1', 0)); srv.listen(8)

    def tubo(a, b):
        try:
            while (x := a.recv(65536)):
                b.sendall(x)
        except OSError:
            pass
        finally:
            for c in (a, b):
                try: c.close()
                except OSError: pass

    def aceptar():
        while True:
            cli, _ = srv.accept()
            rem = socket.socket(); rem.bind((origen, 0)); rem.connect(destino)
            threading.Thread(target=tubo, args=(cli, rem), daemon=True).start()
            threading.Thread(target=tubo, args=(rem, cli), daemon=True).start()

    threading.Thread(target=aceptar, daemon=True).start()
    return srv.getsockname()[1]


def sucursal(clave):
    c = config.POR_CLAVE[clave]
    destino = (c[2], PUERTO)
    if _llega(destino):
        print(f'[{clave}] conexión directa', file=sys.stderr)
        return Sucursal(*c)
    origen = next((ip for ip in _ips_locales() if _llega(destino, ip)), None)
    if not origen:
        raise ConnectionError(f'{clave}: el servidor no responde por ninguna tarjeta de red (¿conectado a la red interna?)')
    print(f'[{clave}] conexión por puente local (la ruta por defecto no llega al servidor)', file=sys.stderr)
    puerto = _puente(destino, origen)
    s = Sucursal(c[0], c[1], '127.0.0.1', c[3], c[4], c[5])
    s.url = s.url.replace(f'127.0.0.1:{PUERTO}', f'127.0.0.1:{puerto}')
    return s


bce = lambda: sucursal('BCE')
