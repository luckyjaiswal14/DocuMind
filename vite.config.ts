import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';

// Only the public Supabase pair may cross the build boundary.
function publicConfig(mode: string) {
  const env = loadEnv(mode, process.cwd(), ['VITE_SUPABASE_', 'SUPABASE_', 'NEXT_PUBLIC_SUPABASE_']);
  const url = (env.VITE_SUPABASE_URL || env.SUPABASE_URL || env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
  const key = (env.VITE_SUPABASE_ANON_KEY || env.SUPABASE_ANON_KEY || env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '').trim();
  if (url) {
    const parsed = new URL(url);
    if (parsed.username || parsed.password || parsed.search || parsed.hash || parsed.pathname !== '/' ||
        !['http:', 'https:'].includes(parsed.protocol)) throw Error('Invalid public Supabase project URL');
  }
  if (key && !/^sb_publishable_[A-Za-z0-9_-]+$/.test(key) && !(url === 'https://fixture.invalid' && key === 'synthetic')) {
    let role;
    try { role = JSON.parse(Buffer.from(key.split('.')[1], 'base64url').toString()).role; } catch {}
    if (role !== 'anon') throw Error('Expected a Supabase publishable or legacy anon key');
  }
  if (process.env.VERCEL_ENV === 'production' && (!key || !url)) throw Error('Missing public Supabase configuration');
  return {
    'import.meta.env.VITE_SUPABASE_URL': JSON.stringify(url),
    'import.meta.env.VITE_SUPABASE_ANON_KEY': JSON.stringify(key),
  };
}

export default defineConfig(({ mode }) => ({
  define: publicConfig(mode),
  plugins: [react(), tailwindcss(), {
    name: 'documind-public-shell',
    apply: 'build',
    writeBundle(output) {
      const dir = output.dir || 'dist';
      const html = readFileSync(path.join(dir, 'index.html'), 'utf8');
      const files = Array.from(html.matchAll(/(?:href|src)="(\/assets\/[a-zA-Z0-9_-]+\.(?:js|css))"/g), m=>m[1]);
      if (!files.length) throw Error('Missing startup assets');
      const template = readFileSync(path.join(__dirname, 'build/shell-worker.js'), 'utf8');
      const release = createHash('sha256').update(html).update(template).digest('hex').slice(0,16);
      writeFileSync(path.join(dir,'shell-worker.js'), template
        .replace('__PUBLIC_FILES__', JSON.stringify(files)).replace('__RELEASE__', release));
    },
  }],
  resolve: { alias: { '@': path.resolve(__dirname, '.') } },
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          react: ['react', 'react-dom'],
          vendor: ['motion', 'lucide-react', '@supabase/supabase-js'],
        },
      },
    },
  },
  test: { environment: 'node', include: ['tests/**/*.test.{ts,tsx}'] },
}));
