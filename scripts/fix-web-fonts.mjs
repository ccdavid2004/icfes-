import fs from 'node:fs';
import path from 'node:path';

const distDir = path.join(process.cwd(), 'dist');
const assetsDir = path.join(distDir, 'assets');

function renameNodeModules(dir) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const full = path.join(dir, entry.name);
    renameNodeModules(full);
    if (entry.name === 'node_modules') {
      const target = path.join(dir, 'vendor');
      if (fs.existsSync(target)) fs.rmSync(target, { recursive: true, force: true });
      fs.renameSync(full, target);
    }
  }
}

renameNodeModules(assetsDir);

const jsDir = path.join(distDir, '_expo', 'static', 'js', 'web');
if (fs.existsSync(jsDir)) {
  for (const f of fs.readdirSync(jsDir)) {
    if (f.endsWith('.js')) {
      const fp = path.join(jsDir, f);
      const content = fs.readFileSync(fp, 'utf8');
      const updated = content.replaceAll('/node_modules/', '/vendor/');
      if (updated !== content) {
        fs.writeFileSync(fp, updated, 'utf8');
        console.log(`FIXED_ALL_VENDOR_PATHS: ${f}`);
      }
    }
  }
}
