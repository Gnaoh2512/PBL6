import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  build: {
    outDir: process.env.VERCEL === "1" ? "dist" : "../BE/src/main/resources/static",
    emptyOutDir: true,
  },
  server: {
    port: 3000,
    proxy: {
      "/api": {
        target: process.env.BACKEND_DEV_URL || "http://localhost:8080",
        changeOrigin: true,
      },
    },
  },
});
