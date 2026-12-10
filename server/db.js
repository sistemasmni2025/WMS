// Base propia del WMS. shortcut: SQLite en la PC de Sistemas para el piloto; en Multi2 pasa a MySQL `wms` (docs/03 sección 5).
import Database from 'better-sqlite3'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const AQUI = path.dirname(fileURLToPath(import.meta.url))
const ARCHIVO = process.env.WMS_DB || path.join(AQUI, 'datos', 'wms.db')
if (ARCHIVO !== ':memory:') fs.mkdirSync(path.dirname(ARCHIVO), { recursive: true })

export const db = new Database(ARCHIVO)
db.pragma('journal_mode = WAL')
db.pragma('foreign_keys = ON')
db.pragma('busy_timeout = 5000')

// Primera versión (ENTRADA/SALIDA): se rehace solo si no tiene movimientos
const viejo = db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'movimiento'").get() && !db.prepare("SELECT 1 FROM pragma_table_info('movimiento') WHERE name = 'origen'").get()
if (viejo) {
  if (db.prepare('SELECT COUNT(*) n FROM movimiento').get().n) throw new Error('La base tiene movimientos con el esquema anterior; respáldala y migra a mano')
  db.exec('DROP TABLE movimiento; DROP TABLE IF EXISTS existencia; DROP TABLE IF EXISTS documento')
}

// Segunda versión: se agregan EMBARCAR y AJUSTE; la tabla se reconstruye conservando los movimientos
const sqlMov = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'movimiento'").get()?.sql
if (sqlMov && sqlMov.includes("'DANADA'") && !sqlMov.includes("'EMBARCAR'"))
  db.exec('DROP TRIGGER IF EXISTS movimiento_sin_cambios; DROP TRIGGER IF EXISTS movimiento_sin_borrar; DROP INDEX IF EXISTS movimiento_doc; ALTER TABLE movimiento RENAME TO movimiento_v2')

db.exec(`
CREATE TABLE IF NOT EXISTS usuario (
  id INTEGER PRIMARY KEY, sucursal TEXT NOT NULL, usuario TEXT NOT NULL, nombre TEXT NOT NULL, pin TEXT NOT NULL,
  activo INTEGER NOT NULL DEFAULT 1, fallos INTEGER NOT NULL DEFAULT 0, bloqueado_hasta INTEGER NOT NULL DEFAULT 0,
  creado TEXT NOT NULL DEFAULT (datetime('now', 'localtime')), UNIQUE (sucursal, usuario));
CREATE TABLE IF NOT EXISTS sesion (
  token TEXT PRIMARY KEY, usuario_id INTEGER NOT NULL REFERENCES usuario(id), dispositivo TEXT,
  creado TEXT NOT NULL DEFAULT (datetime('now', 'localtime')), visto INTEGER NOT NULL);
-- Kardex del WMS: inmutable. Cada escaneo trae un uuid generado en la Zebra (idempotencia). Reglas: docs/10.
-- RECIBIR: documento -> zona muerta · ACOMODAR: zona muerta -> lote · SURTIR: lote -> embarque · DANADA: -> apartado de dañadas
-- EMBARCAR: embarque -> camión (sale de la bodega) · AJUSTE: diferencia de un conteo aprobada por el jefe
-- cantidad negativa = corrección ("Quitar 1"); nada se borra.
CREATE TABLE IF NOT EXISTS movimiento (
  uuid TEXT PRIMARY KEY, sucursal TEXT NOT NULL, tipo TEXT NOT NULL CHECK (tipo IN ('RECIBIR', 'ACOMODAR', 'SURTIR', 'DANADA', 'EMBARCAR', 'AJUSTE')),
  clave TEXT NOT NULL, cantidad INTEGER NOT NULL, origen TEXT, destino TEXT, folio TEXT, doc TEXT CHECK (doc IN ('ENTRADA', 'SALIDA')),
  motivo TEXT, fuera_doc INTEGER NOT NULL DEFAULT 0,
  usuario_id INTEGER NOT NULL REFERENCES usuario(id), dispositivo TEXT, creado TEXT NOT NULL DEFAULT (datetime('now', 'localtime')));
CREATE INDEX IF NOT EXISTS movimiento_doc ON movimiento (sucursal, doc, folio);
CREATE TRIGGER IF NOT EXISTS movimiento_sin_cambios BEFORE UPDATE ON movimiento BEGIN SELECT RAISE(ABORT, 'movimiento inmutable'); END;
CREATE TRIGGER IF NOT EXISTS movimiento_sin_borrar BEFORE DELETE ON movimiento BEGIN SELECT RAISE(ABORT, 'movimiento inmutable'); END;
-- Acumulado por ubicación (lotes, zona muerta, embarque, dañadas); se actualiza en la misma transacción que el movimiento.
CREATE TABLE IF NOT EXISTS existencia (
  sucursal TEXT NOT NULL, ubicacion TEXT NOT NULL, clave TEXT NOT NULL, cantidad INTEGER NOT NULL CHECK (cantidad >= 0),
  PRIMARY KEY (sucursal, ubicacion, clave));
CREATE TABLE IF NOT EXISTS documento (
  sucursal TEXT NOT NULL, tipo TEXT NOT NULL, folio TEXT NOT NULL, terminado_por INTEGER REFERENCES usuario(id),
  terminado_en TEXT, resultado TEXT, motivo TEXT, PRIMARY KEY (sucursal, tipo, folio));
-- Conteo cíclico por ubicación (docs/10): ciego; las diferencias esperan aprobación del jefe y entonces se ajusta
CREATE TABLE IF NOT EXISTS conteo (
  id INTEGER PRIMARY KEY, uuid TEXT UNIQUE NOT NULL, sucursal TEXT NOT NULL, ubicacion TEXT NOT NULL,
  estado TEXT NOT NULL CHECK (estado IN ('cuadra', 'por aprobar', 'aprobado', 'rechazado')),
  usuario_id INTEGER NOT NULL REFERENCES usuario(id), creado TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
  resuelto_por TEXT, resuelto_en TEXT, nota TEXT);
CREATE TABLE IF NOT EXISTS conteo_linea (conteo_id INTEGER NOT NULL REFERENCES conteo(id), clave TEXT NOT NULL, sistema INTEGER NOT NULL, contado INTEGER NOT NULL, PRIMARY KEY (conteo_id, clave));
-- Códigos de barras que el operador vinculó a un artículo (el ERP no guarda código de barras).
CREATE TABLE IF NOT EXISTS articulo_codigo (
  codigo TEXT PRIMARY KEY, clave TEXT NOT NULL, usuario_id INTEGER REFERENCES usuario(id),
  creado TEXT NOT NULL DEFAULT (datetime('now', 'localtime')));
CREATE TABLE IF NOT EXISTS layout (sucursal TEXT PRIMARY KEY, plano TEXT NOT NULL, actualizado TEXT NOT NULL DEFAULT (datetime('now', 'localtime')));
-- Cada versión del plano, para "Regresar a este momento" (pendiente comprometido, docs/03).
CREATE TABLE IF NOT EXISTS layout_historial (
  id INTEGER PRIMARY KEY, sucursal TEXT NOT NULL, plano TEXT NOT NULL, creado TEXT NOT NULL DEFAULT (datetime('now', 'localtime')));
CREATE INDEX IF NOT EXISTS layout_historial_suc ON layout_historial (sucursal, id);
`)

if (db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'movimiento_v2'").get()) {
  db.exec('INSERT INTO movimiento SELECT * FROM movimiento_v2; DROP TABLE movimiento_v2')
}
// Embarque: cuándo y quién cerró la carga del camión
for (const [c, t] of [['embarcado_en', 'TEXT'], ['embarcado_por', 'INTEGER'], ['motivo_embarque', 'TEXT']])
  if (!db.prepare("SELECT 1 FROM pragma_table_info('documento') WHERE name = ?").get(c)) db.exec(`ALTER TABLE documento ADD COLUMN ${c} ${t}`)
// Levantamiento inicial (docs/10): cada lote se cuenta una vez y ese conteo carga el almacén virtual
if (!db.prepare("SELECT 1 FROM pragma_table_info('conteo') WHERE name = 'tipo'").get()) db.exec("ALTER TABLE conteo ADD COLUMN tipo TEXT NOT NULL DEFAULT 'reconteo'")
db.exec("CREATE TABLE IF NOT EXISTS lote_reabierto (sucursal TEXT NOT NULL, ubicacion TEXT NOT NULL, por TEXT, en TEXT NOT NULL DEFAULT (datetime('now', 'localtime')), PRIMARY KEY (sucursal, ubicacion))")
// Cierre del levantamiento: una vez cerrado, ya no se cuenta con la Zebra en esa sucursal
db.exec('CREATE TABLE IF NOT EXISTS levantamiento_cierre (sucursal TEXT PRIMARY KEY, cerrado_en TEXT NOT NULL, por TEXT, lotes INTEGER, levantados INTEGER, piezas INTEGER, piezas_erp INTEGER)')
// GPS de las unidades (preparado; aún no hay equipos): cada posición que manden, ligada al folio que llevan
db.exec("CREATE TABLE IF NOT EXISTS gps_posicion (id INTEGER PRIMARY KEY, unidad TEXT NOT NULL, sucursal TEXT, folio TEXT, lat REAL NOT NULL, lng REAL NOT NULL, velocidad REAL, rumbo REAL, ts TEXT NOT NULL, recibido TEXT NOT NULL DEFAULT (datetime('now', 'localtime')))")
db.exec('CREATE INDEX IF NOT EXISTS gps_folio ON gps_posicion (sucursal, folio, ts)')
db.exec('CREATE INDEX IF NOT EXISTS gps_unidad_ts ON gps_posicion (unidad, ts)')
