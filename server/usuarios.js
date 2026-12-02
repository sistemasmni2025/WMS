// Usuarios de la Zebra.
//   node usuarios.js alta BCE angel 1234 "Ángel Robles"
//   node usuarios.js lista [BCE]
//   node usuarios.js baja BCE angel
import { db } from './db.js'
import { hashPin } from './pin.js'
import { esSucursal } from './datos.js'

const [accion, suc, usuario, pin, nombre] = process.argv.slice(2)
const fin = (m, code = 0) => { console.log(m); process.exit(code) }

if (accion === 'alta') {
  if (!esSucursal(suc)) fin(`Sucursal desconocida: ${suc}`, 1)
  if (!/^[a-z0-9._]{2,30}$/i.test(usuario || '')) fin('Usuario: letras, números, punto o guion bajo', 1)
  if (!/^\d{4}$/.test(pin || '')) fin('El PIN es de 4 dígitos', 1)
  db.prepare(`INSERT INTO usuario (sucursal, usuario, nombre, pin) VALUES (?, ?, ?, ?)
              ON CONFLICT (sucursal, usuario) DO UPDATE SET nombre = excluded.nombre, pin = excluded.pin, activo = 1, fallos = 0, bloqueado_hasta = 0`)
    .run(suc, usuario.toLowerCase(), nombre || usuario, hashPin(pin))
  fin(`Listo: ${suc} / ${usuario.toLowerCase()}`)
} else if (accion === 'baja') {
  const r = db.prepare('UPDATE usuario SET activo = 0 WHERE sucursal = ? AND usuario = ?').run(suc, String(usuario).toLowerCase())
  db.prepare('DELETE FROM sesion WHERE usuario_id IN (SELECT id FROM usuario WHERE activo = 0)').run()
  fin(r.changes ? 'Usuario dado de baja' : 'No existe ese usuario', r.changes ? 0 : 1)
} else if (accion === 'lista') {
  console.table(db.prepare(`SELECT sucursal, usuario, nombre, CASE activo WHEN 1 THEN 'sí' ELSE 'no' END activo, creado FROM usuario ${suc ? 'WHERE sucursal = ?' : ''} ORDER BY sucursal, usuario`).all(...(suc ? [suc] : [])))
} else {
  fin('Uso: node usuarios.js alta|baja|lista ...', 1)
}
