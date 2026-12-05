/// <reference types="vitest/config" />
import path from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

const host = process.env.TAURI_DEV_HOST;

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
    },
  },
  // Correcteur orthographique (chargé à la demande) : préparé dès le
  // démarrage, sinon Vite recharge la fenêtre à sa première utilisation.
  optimizeDeps: {
    include: ["hunspell-asm/dist/esm/lib/browser/hunspell.js"],
  },
  // Ne masque pas les erreurs Rust affichées par la CLI Tauri
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host ? { protocol: "ws", host, port: 1421 } : undefined,
    // Évite de recharger le frontend quand Rust recompile
    watch: { ignored: ["**/src-tauri/**"] },
  },
  // Tests unitaires : seulement `src`. Les fichiers de `tests/` sont pour
  // Playwright (vraie application), pas pour Vitest.
  test: {
    include: ["src/**/*.test.{ts,tsx}"],
  },
});
