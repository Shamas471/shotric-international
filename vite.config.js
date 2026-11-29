import { defineConfig } from "vite";

export default defineConfig({
  publicDir: "public",
  // JSX is used only by the 3D Design Studio (studio/*.jsx). No React plugin is needed.
  esbuild: { jsx: "automatic" },
  build: {
    rollupOptions: {
      input: {
        main:          "index.html",
        oem:           "oem.html",
        about:         "about.html",
        contact:       "contact.html",
        "how-to-order":"how-to-order.html",
        admin:         "admin.html",
        studio:        "studio.html",
        "studio-admin":"studio-admin.html",
      },
      output: {
        manualChunks(id) {
          if (id.includes("node_modules/three")) return "three";
          if (id.includes("node_modules/@react-three") || id.includes("node_modules/react") || id.includes("node_modules/scheduler") || id.includes("node_modules/zustand")) return "react-vendor";
        },
      },
    },
    minify: "esbuild",
    cssMinify: true,
    assetsInlineLimit: 4096,
    chunkSizeWarningLimit: 1000,
  }
});
