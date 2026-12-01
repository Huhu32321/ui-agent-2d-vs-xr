import { defineConfig } from "vite";
import { resolve } from "node:path";

export default defineConfig({
  base: "./",
  build: {
    target: "es2022",
    rollupOptions: {
      input: {
        index: resolve(__dirname, "index.html"),
        form2d: resolve(__dirname, "form2d.html"),
        formxr: resolve(__dirname, "formxr.html"),
      },
    },
  },
  server: { port: 5177, strictPort: true },
  preview: { port: 5178, strictPort: true },
});
