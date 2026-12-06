import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { defineConfig, loadEnv } from 'vite';

function feedback(mode) {
  const addRoute = async server => {
    const { createFeedbackHandler, createPlanHandler } = await import('./server/feedback.js');
    const env = { ...loadEnv(mode, process.cwd(), ''), ...process.env };
    const handler = createFeedbackHandler({ env });
    server.middlewares.use('/api/feedback', (req, res) => handler(req, res));
    server.middlewares.use('/api/plan', createPlanHandler({ env }));
  };
  return {
    name: 'local-feedback',
    configureServer: addRoute,
    configurePreviewServer: addRoute,
  };
}

function offline() {
  return {
    name: 'offline-build',
    apply: 'build',
    async generateBundle(_, bundle) {
      const template = await readFile(new URL('./src/sw.js', import.meta.url), 'utf8');
      const publicAssets = ['manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'bank-template.json'];
      const assets = Object.keys(bundle).filter(file => !file.endsWith('.map')).sort();
      const hash = createHash('sha256').update(template);
      for (const file of publicAssets) {
        hash.update(await readFile(new URL('./public/' + file, import.meta.url)));
      }
      for (const file of assets) hash.update(bundle[file].code ?? bundle[file].source);
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: template
          .replace('__CACHE_VERSION__', hash.digest('hex').slice(0, 16))
          .replace('__PRECACHE__', JSON.stringify(['/', ...publicAssets, ...assets].map(file => file === '/' ? file : '/' + file))),
      });
    },
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [feedback(mode), offline()],
  build: { target: ['chrome107', 'safari16.4', 'ios16.4'] },
  worker: { format: 'es' },
}));
