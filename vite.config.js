import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";
export default defineConfig({
  root: path.resolve("client"),
  plugins: [react()],
  server: { host: "127.0.0.1", proxy: { "/api": "http://127.0.0.1:4000", "/socket.io": { target: "http://127.0.0.1:4000", ws: true } } },
  build: { outDir: path.resolve("dist"), emptyOutDir: true }
});
