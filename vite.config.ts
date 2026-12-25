import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";

export default defineConfig({
  base: "/Clinica-emanuelle/",
  plugins: [react(), tailwind()],
  // fontes nunca viram data: (a CSP só permite arquivos do próprio site)
  build: { assetsInlineLimit: 0 },
});