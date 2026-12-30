import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  // Solo desarrollo local: destino del proxy /v1 del dev server.
  // Vive en el proceso de Vite (no llega al navegador) y NO contiene
  // ninguna clave: la clave unificada la aporta el usuario en la app.
  const freellmapiTarget = env.FREELLMAPI_PROXY_TARGET || "http://localhost:3001";

  return {
    plugins: [react()],
    build: {
      // Code-splitting de vendors: Firebase y React/Router van en chunks
      // propios y estables (mejor caché entre despliegues; el chunk de la
      // app queda chico). Las rutas ya se cargan con lazy() en App.jsx.
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              {
                name: "firebase",
                test: /node_modules[\\/](firebase|@firebase)[\\/]/,
                priority: 20,
              },
              {
                name: "react",
                test: /node_modules[\\/](react|react-dom|react-router|react-router-dom)[\\/]/,
                priority: 10,
              },
            ],
          },
        },
      },
    },
    // Adaptación para Arena preview: escuchar en todas las interfaces
    // y aceptar el host de preview. No cambia el build de producción (Vercel).
    server: {
      host: "0.0.0.0",
      port: 5173,
      allowedHosts: true,
      // La app llama a "/v1" (relativo): en dev, Vite lo proxya hacia
      // FreeLLMAPI. Así el navegador nunca necesita localhost:3001 ni CORS.
      proxy: {
        "/v1": {
          target: freellmapiTarget,
          changeOrigin: true,
        },
      },
    },
    preview: {
      host: "0.0.0.0",
      port: 5173,
      allowedHosts: true,
      proxy: {
        "/v1": {
          target: freellmapiTarget,
          changeOrigin: true,
        },
      },
    },
  };
});
