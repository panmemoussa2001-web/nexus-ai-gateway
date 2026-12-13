import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    server: {
      // Vercel Sandbox / v0 preview hosts must be explicitly allowed by Vite's host check.
      allowedHosts: [
        'sb-6cod56gb3rb4.vercel.run',
        '.vercel.run',
        '.v0.build',
        '.vusercontent.net',
        'localhost',
      ],
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      ws: process.env.DISABLE_HMR === 'true' ? (false as const) : undefined,
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
    preview: {
      allowedHosts: ['sb-6cod56gb3rb4.vercel.run', '.vercel.run', '.v0.build', '.vercel.app', 'localhost'],
    },
  };
});
