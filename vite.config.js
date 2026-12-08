import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "path";
import { fileURLToPath } from "url";

// Resolve this file's folder in an ES module (where __dirname is not defined).
const rootDir = path.dirname(fileURLToPath(import.meta.url));

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      // "@/..." points at src/ so deep imports stay short.
      "@": path.resolve(rootDir, "./src"),
    },
  },
  // Sends API calls to the Express server in server/index.js, which npm run dev
  // starts next to Vite.
  server: {
    proxy: { "/api": "http://127.0.0.1:3001" },
  },
  build: {
    // Parse and Recharts are large, so raise the default 500 kB warning.
    chunkSizeWarningLimit: 1200,
  },
});
