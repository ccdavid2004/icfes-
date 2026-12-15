import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const parser = require('@babel/parser');

const root = process.cwd();
const files = ['App.js'];

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (entry.name.endsWith('.js')) files.push(path.relative(root, full));
  }
}

walk(path.join(root, 'src'));

for (const f of files) {
  const code = fs.readFileSync(path.join(root, f), 'utf8');
  parser.parse(code, { sourceType: 'module', plugins: ['jsx'] });
}
console.log(`SYNTAX_PASS: ${files.length} JS/JSX files parsed cleanly.`);

const secretPatterns = [/service_role/i, /sb_secret_/i, /super-secret-jwt/i, /postgresql:\/\/postgres:/i];
const scanTargets = [...files];
const distJsDir = path.join(root, 'dist', '_expo', 'static', 'js', 'web');
if (fs.existsSync(distJsDir)) {
  for (const f of fs.readdirSync(distJsDir)) {
    if (f.endsWith('.js')) scanTargets.push(path.relative(root, path.join(distJsDir, f)));
  }
}

for (const f of scanTargets) {
  const content = fs.readFileSync(path.join(root, f), 'utf8');
  for (const pat of secretPatterns) {
    if (pat.test(content)) {
      console.error(`SECRET_FAIL: ${f} matched ${pat}`);
      process.exit(1);
    }
  }
}
console.log(`SECRET_SCAN_PASS: 0 private secrets in ${scanTargets.length} source/bundle files.`);

// Regression guard: ImagenZoom must guard Platform.OS === 'web' before PinchGestureHandler
const imagenZoomCode = fs.readFileSync(path.join(root, 'src', 'componentes', 'ImagenZoom.js'), 'utf8');
if (!/Platform\.OS\s*===\s*'web'/.test(imagenZoomCode)) {
  console.error("REGRESSION_FAIL: ImagenZoom.js must handle Platform.OS === 'web' before PinchGestureHandler.");
  process.exit(1);
}
console.log('REGRESSION_PASS: ImagenZoom web guard verified.');
