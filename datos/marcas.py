# Claves de marca del ERP (almgru.grumar) que no vienen en catmar, con su nombre real.
# Fuente: nombres de grupo (almgru.grunom) de las 16 sucursales, consulta de solo lectura WMS/datos/marcas1.py (2026-11-24).
MARCAS = {
    'UN': 'UNIROYAL', 'OM': 'OTRAS MARCAS', 'VA': 'VARIOS', 'BF': 'BFGOODRICH', 'MI': 'MICHELIN',
    'VI': 'VITALIZADO', 'RO': 'ROVELO', 'FW': 'FRONWAY', 'TY': 'TOYO', 'NB': 'NOBHEX', 'CT': 'CONTINENTAL',
    'AP': 'APLUS', 'SL': 'SAILUN', 'CC': 'CASCOS', 'HN': 'HANKOOK', 'TI': 'TIGAR', 'BK': 'BLACKSTONE',
    'V': 'VARIOS', 'WL': 'WESTLAKE', 'AS': 'ASOCIADOS', 'TA': 'TAURUS', 'MO': 'MOMO', 'LS': 'LANDSAIL',
}
# Nombres de catmar mal escritos o con acentos perdidos
CORRIGE = {'Turpike': 'Turnpike', 'Bfgoodrich': 'BFGoodrich', 'Jk Tornel': 'JK Tornel'}


def marca_real(marca, desc):
    """Nombre de marca final. En algunas sucursales los Toyo están en el grupo de Fronway: manda la descripción."""
    m = CORRIGE.get(marca, marca)
    if m in ('Fronway', 'Toyo') and 'TOYO' in (desc or '').upper():
        return 'Toyo'
    if m.startswith('Off Road Peque'):
        return 'Off Road Pequeñas'
    return m


assert marca_real('Fronway', '185/65R14 TOYO VIMODE') == 'Toyo' and marca_real('Turpike', '') == 'Turnpike' and marca_real('Off Road Peque�as', '') == 'Off Road Pequeñas'
