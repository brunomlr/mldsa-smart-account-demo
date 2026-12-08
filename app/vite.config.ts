import { fileURLToPath } from 'node:url';
import mdx from '@mdx-js/rollup';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import remarkFrontmatter from 'remark-frontmatter';
import remarkGfm from 'remark-gfm';
import remarkMdxFrontmatter from 'remark-mdx-frontmatter';
import { defineConfig } from 'vite';

/** Copies a code block's `title="..."` meta (Docusaurus syntax) onto the <code> element as data-title. */
function remarkCodeTitle() {
  type Node = { type: string; meta?: string | null; data?: Record<string, unknown>; children?: Node[] };
  const walk = (node: Node) => {
    if (node.type === 'code' && node.meta) {
      const title = /title="([^"]*)"/.exec(node.meta)?.[1];
      if (title) node.data = { ...node.data, hProperties: { 'data-title': title } };
    }
    node.children?.forEach(walk);
  };
  return (tree: Node) => walk(tree);
}

// Static build: `npm run build -w app` writes app/dist, which any static host can serve.
// The app reads ../packages/core, ../contracts, ../scripts, ../docs and ../deployments at
// build time; the repo root is a workspace root, so Vite allows those paths without extra config.
// Two pages: the interactive demo (index.html) and the draft docs page (docs.html), which
// renders ../docs/mldsa-account.mdx, the page proposed for stellar-docs.
export default defineConfig({
  base: './',
  plugins: [
    { enforce: 'pre', ...mdx({ remarkPlugins: [remarkFrontmatter, remarkMdxFrontmatter, remarkGfm, remarkCodeTitle] }) },
    react(),
    tailwindcss(),
  ],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 2000,
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
        docs: fileURLToPath(new URL('./docs.html', import.meta.url)),
      },
    },
  },
});
