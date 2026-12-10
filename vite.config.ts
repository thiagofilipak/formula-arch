import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// GitHub Pages serve o site em /formula-arch/.
export default defineConfig({
  base: "/formula-arch/",
  plugins: [react()],
});
