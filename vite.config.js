import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const ICONS = fileURLToPath(new URL('./node_modules/@phosphor-icons/core/assets/', import.meta.url));

/** Inlines Phosphor icons at build time: `<i data-icon="truck"></i>` becomes the SVG itself. */
function phosphorInline() {
  return {
    name: 'phosphor-inline',
    transformIndexHtml(html) {
      return html.replace(/<i data-icon="([a-z0-9-]+)"(?: data-weight="([a-z]+)")?><\/i>/g, (_, name, weight = 'regular') => {
        const file = weight === 'regular' ? `${name}.svg` : `${name}-${weight}.svg`;
        const svg = readFileSync(`${ICONS}${weight}/${file}`, 'utf8');
        return svg.replace('<svg ', '<svg class="icon" aria-hidden="true" focusable="false" ');
      });
    },
  };
}

export default defineConfig({
  plugins: [phosphorInline()],
  server: { host: true, port: 5173, strictPort: true, allowedHosts: true },
  preview: { host: true, port: 5173, strictPort: true, allowedHosts: true },
  // The 3D worker (src/app/offthread.worker.js) loads the vehicle models on demand, which needs module workers.
  worker: { format: 'es' },
  build: {
    chunkSizeWarningLimit: 900,
    target: 'es2022',
    // The website, and the installable app at /app/.
    rollupOptions: { input: { main: 'index.html', app: 'app/index.html' } },
  },
});
