import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import preact from '@preact/preset-vite';

/** Emits dist/sw.js with a precache list of every built file, versioned by content hash. */
function serviceWorker(): Plugin {
  const publicFiles = [
    '/manifest.webmanifest',
    '/icons/icon.svg',
    '/icons/apple-touch-icon.png',
    '/icons/icon-192.png',
    '/icons/icon-512.png',
  ];
  return {
    name: 'mindlog-service-worker',
    apply: 'build',
    generateBundle(_options, bundle) {
      const hash = createHash('sha256');
      const files: string[] = [];
      for (const [name, item] of Object.entries(bundle)) {
        if (name.endsWith('.map')) continue;
        hash.update(name).update(item.type === 'chunk' ? item.code : item.source);
        if (name !== 'index.html') files.push(`/${name}`);
      }
      const assets = ['/', ...files, ...publicFiles];
      const source = readFileSync(new URL('./web/sw.template.js', import.meta.url), 'utf8')
        .replace('__VERSION__', hash.digest('hex').slice(0, 12))
        .replace('__ASSETS__', JSON.stringify(assets));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    },
  };
}

export default defineConfig(({ mode }) => {
  const demo = mode === 'demo';
  return {
    root: 'web',
    envDir: '..',
    base: demo ? './' : '/',
    plugins: [preact(), ...(demo ? [] : [serviceWorker()])],
    build: {
      outDir: demo ? '../dist-demo' : '../dist',
      emptyOutDir: true,
      target: 'es2022',
      assetsInlineLimit: demo ? 100_000 : 4096,
      // The demo is shipped as one HTML file, so screens that normally load on demand are built in.
      rollupOptions: demo ? { output: { inlineDynamicImports: true } } : undefined,
    },
    server: {
      host: true,
      proxy: { '/api': 'http://127.0.0.1:8787' },
    },
  };
});
