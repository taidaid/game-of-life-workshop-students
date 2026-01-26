import { defineConfig } from 'vite';
import path from 'path';
import { fileURLToPath } from 'url';
import wasm from 'vite-plugin-wasm';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export default defineConfig({
  root: __dirname,
  publicDir: false,
  plugins: [wasm()],
  build: {
    outDir: path.resolve(__dirname, 'dist'),
    emptyOutDir: true,
  },
  server: {
    port: 8002,
    open: true,
  },
  optimizeDeps: {
    exclude: ['@automerge/automerge'],
  },
});
