import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    proxy: { '/api': { target: process.env.VITE_API_PROXY ?? 'http://localhost:8000', changeOrigin: true } },
  },
  build: {
    sourcemap: false,
    // el unico fragmento mayor es MapLibre (~1 MB, 273 kB comprimido), que se carga aparte y solo en el mapa 3D
    chunkSizeWarningLimit: 1100,
    rolldownOptions: {
      output: {
        // MapLibre en su propio fragmento: solo lo pide el mapa 3D y el navegador lo conserva entre despliegues
        codeSplitting: { groups: [{ name: 'maplibre', test: /node_modules[\\/]maplibre-gl[\\/]/ }] },
      },
    },
  },
})
