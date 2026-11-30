import { defineConfig } from "vite";
import vue2 from "@vitejs/plugin-vue2";
import { resolve } from "node:path";
import { realpathSync } from 'node:fs';
const projectRoot=realpathSync(process.cwd());
export default defineConfig({
  root: projectRoot,
  plugins: [vue2(), {name:'community-index',configureServer(server){server.middlewares.use((request,_response,next)=>{const url=new URL(request.url||'/','http://localhost');if(/^\/community\/[^/]+\/$/.test(url.pathname))request.url=url.pathname+'index.html'+url.search;next();});}}, { name: "native-delivery", transformIndexHtml: html => html.replace("<head>", '<head><script src="/native-bootstrap.js"></script>') }],
  resolve: { preserveSymlinks: true, alias: { "@": resolve(projectRoot,"vendor/mindmap/src"), "vue": resolve(projectRoot,"node_modules/vue/dist/vue.esm.js") }, dedupe: ["vue"] },
  server: { headers: { "Cross-Origin-Opener-Policy": "same-origin", "Cross-Origin-Embedder-Policy": "require-corp" } },
  preview: { headers: { "Cross-Origin-Opener-Policy": "same-origin", "Cross-Origin-Embedder-Policy": "require-corp" } },
  build: {
    target: "es2022",
    rollupOptions: {
      input: {
        home: "index.html",
        files: "files/index.html",
        markdown: "tools/markdown/index.html",
        json: "tools/json/index.html",
        api: "tools/api/index.html",
        mindmap: "tools/mindmap/index.html",
        word: "tools/word/index.html",
        sheet: "tools/sheet/index.html",
        pdf: "tools/pdf/index.html",
        image: "tools/image/index.html",
        imageFull: "editors/image/index.html",
        mindmapFull: "editors/mindmap/index.html",
      },
    },
  },
});
