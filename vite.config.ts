import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import {createRequire} from 'module';
import path from 'path';
import {defineConfig, type Plugin} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

const pkg = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, 'package.json'), 'utf-8')
) as {version?: string};

const require = createRequire(import.meta.url);

/** Ships the OCR engine and language data with the app, so OCR works offline. */
function bundleOcr(): Plugin {
  const pkgFile = (name: string, file: string) =>
    path.join(path.dirname(require.resolve(`${name}/package.json`)), file);
  const files: Record<string, string> = {
    'ocr/worker.min.js': pkgFile('tesseract.js', 'dist/worker.min.js'),
    'ocr/tesseract-core-simd-lstm.wasm.js': pkgFile('tesseract.js-core', 'tesseract-core-simd-lstm.wasm.js'),
    'ocr/tesseract-core-lstm.wasm.js': pkgFile('tesseract.js-core', 'tesseract-core-lstm.wasm.js'),
    'ocr/eng.traineddata': pkgFile('@tesseract.js-data/eng', '4.0.0_best_int/eng.traineddata.gz'),
  };
  return {
    name: 'bundle-ocr',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const source = files[(req.url ?? '').split('?')[0].replace(/^\//, '')];
        if (!source) return next();
        if (source.endsWith('.js')) res.setHeader('Content-Type', 'text/javascript');
        fs.createReadStream(source).pipe(res);
      });
    },
    generateBundle() {
      for (const [fileName, source] of Object.entries(files)) {
        this.emitFile({type: 'asset', fileName, source: fs.readFileSync(source)});
      }
    },
  };
}

export default defineConfig(() => {
  const appVersion = process.env.VITE_APP_VERSION || pkg.version || '1.0.0';
  const appBuild = process.env.VITE_APP_BUILD || process.env.GITHUB_RUN_NUMBER || 'dev';
  const appBuildDate = process.env.VITE_APP_BUILD_DATE || new Date().toISOString();
  const appIsReleaseTag =
    process.env.VITE_APP_IS_TAG === 'true' ||
    Boolean(process.env.GITHUB_REF && process.env.GITHUB_REF.startsWith('refs/tags/v'));
  const rawBase = process.env.VITE_BASE_PATH || '/';
  const basePath = rawBase.endsWith('/') ? rawBase : `${rawBase}/`;

  return {
    base: basePath,
    define: {
      APP_VERSION: JSON.stringify(appVersion),
      APP_BUILD: JSON.stringify(appBuild),
      APP_BUILD_DATE: JSON.stringify(appBuildDate),
      APP_IS_RELEASE_TAG: JSON.stringify(appIsReleaseTag),
      // Same switch as in scripts/configure-android.mjs
      APP_IS_PLAY: JSON.stringify(process.env.KAUCJUSZ_PLAY === 'true'),
    },
    plugins: [
      react(),
      tailwindcss(),
      bundleOcr(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['icon.svg', 'apple-touch-icon.png', 'pwa-192x192.png', 'pwa-512x512.png', 'pwa-maskable-512x512.png'],
        manifest: {
          id: basePath,
          name: 'Kaucjusz — Skaner kuponów kaucyjnych',
          short_name: 'Kaucjusz',
          description: 'Skanuj i zapisuj kody kreskowe z automatów kaucyjnych oraz podsumowuj miesięczne zwroty kaucji.',
          theme_color: '#0D6E4F',
          background_color: '#F6F8F7',
          display: 'standalone',
          orientation: 'portrait',
          start_url: basePath,
          scope: basePath,
          lang: 'pl',
          icons: [
            {
              src: `${basePath}pwa-192x192.png`,
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: `${basePath}pwa-512x512.png`,
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: `${basePath}pwa-maskable-512x512.png`,
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          // The APK is a download and the privacy policy a page of its own
          navigateFallbackDenylist: [/\.apk$/, /prywatnosc\.html$/],
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2,wasm,bin}', 'ocr/eng.traineddata'],
          // The first is only for old browsers without SIMD and cached on first use below;
          // the other only for link previews
          globIgnores: ['ocr/tesseract-core-lstm.wasm.js', 'og.png'],
          maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
          runtimeCaching: [
            {
              urlPattern: /\/ocr\/tesseract-core-lstm\.wasm\.js$/,
              handler: 'CacheFirst',
              options: {
                cacheName: 'tesseract-ocr-runtime-cache',
                expiration: {
                  maxEntries: 15,
                  maxAgeSeconds: 60 * 60 * 24 * 180,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: true,
          type: 'module',
        },
      }),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    // Pre-bundle pre-installed React hook libraries at boot so lazy discovery
    // with HMR disabled cannot split React across mismatched .vite/deps hashes.
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'lucide-react'],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
