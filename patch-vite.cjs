const fs = require('fs');

let content = fs.readFileSync('vite.config.ts', 'utf-8');

content = content.replace('plugins: [react(), tailwindcss()],', "envPrefix: ['VITE_', 'NEXT_PUBLIC_', 'SUPABASE_'],\n    plugins: [react(), tailwindcss()],");

fs.writeFileSync('vite.config.ts', content);
