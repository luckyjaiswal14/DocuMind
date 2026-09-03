const fs = require('fs');

let content = fs.readFileSync('src/lib/supabase.ts', 'utf-8');

const replacement = `
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || import.meta.env.NEXT_PUBLIC_SUPABASE_URL || import.meta.env.SUPABASE_URL || '';
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || import.meta.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || import.meta.env.SUPABASE_ANON_KEY || '';
`;

content = content.replace(/const supabaseUrl[\s\S]*?as string;/m, replacement.trim());

fs.writeFileSync('src/lib/supabase.ts', content);
