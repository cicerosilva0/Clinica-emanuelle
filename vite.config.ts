import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwind()],
  // fontes nunca viram data: (a CSP só permite arquivos do próprio site)
  build: { assetsInlineLimit: 0 },
});
