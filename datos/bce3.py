# Paso 3 (solo lectura): proveedores, cross-dock, cotejo pedido contra surtido, traspasos y medidas.
import sys, os, json
sys.path.insert(0, os.path.dirname(__file__))
from conexion import bce

s = bce(); q = lambda sql, p=(): s.consultar(sql, p)
SAL = os.path.join(os.path.dirname(__file__), 'bce')
guardar = lambda n, d: json.dump(d, open(os.path.join(SAL, n + '.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1, default=str)
P90 = "p.pedfech >= TODAY - 90"
J = "l.pednum = p.pednum AND l.pedsuc = p.pedsuc"

print('cols catprov:', sorted(s.columnas('catprov'))[:25])
nomcol = next((c for c in ('provnom', 'provnombre', 'provrazon') if c in s.columnas('catprov')), None)
prov = q(f"""SELECT p.provcve, {('MAX(c.' + nomcol + ')') if nomcol else "''"} nombre, COUNT(DISTINCT p.pednum) pedidos, SUM(l.pedcant) pzas,
  SUM(CASE WHEN p.pedtransfer IS NULL OR p.pedtransfer = '' THEN 0 ELSE l.pedcant END) pzas_crossdock
  FROM almped p, almped1 l, OUTER catprov c WHERE {J} AND c.provcve = p.provcve AND {P90} GROUP BY 1 ORDER BY 4 DESC""")
print('proveedores:'); [print(' ', r) for r in prov[:12]]; guardar('proveedores', prov)

dest = q(f"""SELECT p.pedtransfer destino, COUNT(DISTINCT p.pednum) pedidos, SUM(l.pedcant) pzas FROM almped p, almped1 l
  WHERE {J} AND {P90} GROUP BY 1 ORDER BY 3 DESC""")
print('destino (pedtransfer):', dest[:15]); guardar('pedidos_destino', dest)

cot = q(f"""SELECT SUM(CASE WHEN l.pedsur = l.pedcant THEN 1 ELSE 0 END) cuadran, SUM(CASE WHEN l.pedsur < l.pedcant THEN 1 ELSE 0 END) faltan,
  SUM(CASE WHEN l.pedsur > l.pedcant THEN 1 ELSE 0 END) sobran, COUNT(*) partidas, SUM(l.pedcant) pedidas, SUM(l.pedsur) surtidas
  FROM almped p, almped1 l WHERE {J} AND {P90} AND p.pedestado = 'R'""")
print('cotejo pedido vs surtido:', cot)

esp = q(f"""SELECT p.pedfrec - p.pedcafechaf dias, COUNT(*) n FROM almped p WHERE {P90} AND p.pedcaut = 1 AND p.pedcafechaf > MDY(1,1,2000)
  GROUP BY 1 ORDER BY 1""")
print('días entre factura del proveedor y recepción:', esp[:25])

# Traspasos
print('estatus traspasos:', q("SELECT trastatus, trarec, traenv, COUNT(*) n FROM almtra WHERE trafech >= TODAY - 90 GROUP BY 1, 2, 3 ORDER BY 4 DESC"))
print('origen/destino top:', q("SELECT trao, trad, COUNT(*) n FROM almtra WHERE trafech >= TODAY - 90 GROUP BY 1, 2 ORDER BY 3 DESC")[:12])
tcot = q("""SELECT SUM(CASE WHEN l.recicantf = l.tracant THEN 1 ELSE 0 END) cuadran, SUM(CASE WHEN l.recicantf <> l.tracant THEN 1 ELSE 0 END) difieren,
  SUM(CASE WHEN l.recicant <> l.recicantf THEN 1 ELSE 0 END) teorico_vs_fisico, COUNT(*) partidas, SUM(l.tracant) pzas
  FROM almtra t, almtra1 l WHERE l.tranum = t.tranum AND t.trafech >= TODAY - 90""")
print('cotejo traspasos:', tcot)
print('traspaso reciente:', q("SELECT FIRST 3 tranum, trafech, trao, traon, trad, tradn, trastatus, trarec, trafsalida, trafllegada, tratransporte, traoperador FROM almtra ORDER BY trafech DESC, tranum DESC"))

# Medidas: qué tan completo está el catálogo de lo que se movió en BCE (compras 90 días)
med = q("""SELECT c.almancho, c.almserie, c.almrin, SUM(m.malcanti) pzas, COUNT(DISTINCT m.almcve) articulos
  FROM almmov m, almcat c WHERE c.almcve = m.almcve AND m.tipcve = 1 AND m.malfech >= TODAY - 90 GROUP BY 1, 2, 3 ORDER BY 4 DESC""")
tot = sum(r['pzas'] or 0 for r in med); sin = sum(r['pzas'] or 0 for r in med if not r['almrin'])
print(f'medidas distintas recibidas: {len(med)} | pzas {tot:.0f} | sin rin en catálogo: {sin:.0f}')
print('top medidas:', [(f"{r['almancho']:.0f}/{r['almserie']}R{r['almrin']:g}", r['pzas']) for r in med[:15]])
guardar('medidas_recibidas_90d', med)
rin = {}
for r in med: rin[r['almrin']] = rin.get(r['almrin'], 0) + (r['pzas'] or 0)
print('por rin:', sorted(rin.items(), key=lambda x: -x[1])[:15])
print('ejemplos sin rin:', q("""SELECT FIRST 8 c.almcve, c.almnom, c.grucve FROM almmov m, almcat c WHERE c.almcve = m.almcve AND m.tipcve = 1
  AND m.malfech >= TODAY - 90 AND (c.almrin IS NULL OR c.almrin = 0)"""))

# Existencia actual en BCE por medida (almuexi = unidades en existencia de esta base)
ex = q("""SELECT c.almrin, SUM(c.almuexi) pzas, COUNT(*) articulos FROM almcat c WHERE c.almuexi > 0 GROUP BY 1 ORDER BY 2 DESC""")
print('existencia BCE por rin:', ex[:15], '| total pzas', sum(r['pzas'] for r in ex)); guardar('existencia_por_rin', ex)
exm = q("""SELECT c.almancho, c.almserie, c.almrin, SUM(c.almuexi) pzas FROM almcat c WHERE c.almuexi > 0 GROUP BY 1, 2, 3 ORDER BY 4 DESC""")
print('medidas con existencia:', len(exm), '| top:', [(f"{r['almancho']:.0f}/{r['almserie']}R{r['almrin']:g}", r['pzas']) for r in exm[:10]])
guardar('existencia_por_medida', exm)
