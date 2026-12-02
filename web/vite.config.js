import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// base /wms/ = misma ruta que tendrá en Multi2 detrás de Apache
export default defineConfig({
  base: '/wms/',
  plugins: [react(), tailwindcss()],
  server: { port: 5180, proxy: { '/wms/api': 'http://127.0.0.1:4200' } }, // wms-api (WMS/server)
  build: { target: 'es2022' }, // data.js usa await de nivel superior para cargar solo la sucursal elegida
})
