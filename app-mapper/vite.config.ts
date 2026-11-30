import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  base: "./",
  plugins: [react()],
  build: {
    outDir: "../mapper",
    emptyOutDir: true,
    target: "esnext",
    rollupOptions: {
      output: {
        manualChunks: {
          leaflet: ["leaflet", "react-leaflet"],
          archive: ["jszip"],
          geotiff: ["geotiff"],
          supabase: ["@supabase/supabase-js"],
        },
      },
    },
  },
  worker: {
    format: "es",
  },
});
