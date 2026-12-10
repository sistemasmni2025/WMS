import path from 'node:path'
import { fileURLToPath } from 'node:url'

// Claves del servidor (TOMTOM_KEY, WMS_GPS_CLAVE…) en server/.env, que nunca se sube a ningún repositorio
try { process.loadEnvFile(path.join(path.dirname(fileURLToPath(import.meta.url)), '.env')) } catch { /* sin .env: funciona sin esos servicios */ }

const { crearApp } = await import('./app.js')
const { iniciarAvisos } = await import('./erp.js')
const { iniciarAvitec } = await import('./avitec.js')
const PUERTO = Number(process.env.PORT || 4200)
crearApp().listen(PUERTO, '0.0.0.0', () => console.log(`wms-api escuchando en el puerto ${PUERTO}`))
iniciarAvisos() // resultados de check-in/check-out al web service del ERP (si WMS_ERP_AVISO_URL está en .env)
iniciarAvitec() // posiciones de las unidades cada 10 minutos (si AVITEC_USER y AVITEC_PASS están en .env)
