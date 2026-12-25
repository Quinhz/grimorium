import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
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
      {
        name: 'netlify-dist-hygiene',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const walkRemoveMaps = (dir: string) => {
            if (!fs.existsSync(dir)) return;
            for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
              const full = path.join(dir, entry.name);
              if (entry.isDirectory()) {
                walkRemoveMaps(full);
              } else if (entry.isFile() && entry.name.endsWith('.map')) {
                fs.rmSync(full, { force: true });
              }
            }
          };
          walkRemoveMaps(distDir);

          const distAiStudioDir = path.resolve(distDir, 'assets', 'aistudio');
          if (fs.existsSync(distAiStudioDir)) {
            const collectSourceText = (dir: string): string => {
              if (!fs.existsSync(dir)) return '';
              let acc = '';
              for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
                const full = path.join(dir, entry.name);
                if (entry.isDirectory()) {
                  acc += collectSourceText(full);
                } else if (/\.(ts|tsx|js|jsx|html|css|json)$/.test(entry.name)) {
                  acc += '\n' + fs.readFileSync(full, 'utf8');
                }
              }
              return acc;
            };
            const indexHtmlPath = path.resolve(__dirname, 'index.html');
            const sourceText =
              collectSourceText(path.resolve(__dirname, 'src')) +
              '\n' +
              (fs.existsSync(indexHtmlPath) ? fs.readFileSync(indexHtmlPath, 'utf8') : '');
            let kept = 0;
            for (const file of fs.readdirSync(distAiStudioDir)) {
              if (sourceText.includes(file)) {
                kept += 1;
              } else {
                fs.rmSync(path.join(distAiStudioDir, file), { force: true, recursive: true });
              }
            }
            if (kept === 0) {
              fs.rmSync(distAiStudioDir, { force: true, recursive: true });
            }
          }
        },
      },
    ],
    build: {
      sourcemap: false,
    },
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
