import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// O site é servido na raiz do domínio próprio (arquiztetura.xyz, via GitHub Pages).
export default defineConfig({
  base: "/",
  plugins: [react()],
});
