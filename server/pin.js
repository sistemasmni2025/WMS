import crypto from 'node:crypto'

// PIN con sal y scrypt; nunca se guarda en claro
export function hashPin(pin) {
  const sal = crypto.randomBytes(16).toString('hex')
  return `${sal}:${crypto.scryptSync(pin, sal, 32).toString('hex')}`
}
export function verificarPin(pin, guardado) {
  const [sal, h] = String(guardado).split(':')
  if (!sal || !h) return false
  return crypto.timingSafeEqual(Buffer.from(h, 'hex'), crypto.scryptSync(pin, sal, 32))
}
