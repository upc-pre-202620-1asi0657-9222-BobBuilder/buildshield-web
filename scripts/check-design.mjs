// Revisa que los estilos usen el sistema visual «Señal de Obra» (docs/style-guide.md).
// Falla si aparece un tamaño de letra fuera de la escala, un color hexadecimal fuera de :root
// o un radio que no sea un token. Uso: npm run lint:design
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const SRC = join(ROOT, 'src');
const files = [];
const walk = (dir) => {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(scss|css)$/.test(name) || (/\.component\.ts$/.test(name))) files.push(p);
  }
};
walk(SRC);

// Solo se revisa CSS: en los .ts, el bloque `styles: \`...\``.
const cssOf = (path, text) => {
  if (!path.endsWith('.ts')) return text;
  const m = text.match(/styles:\s*`([\s\S]*?)`/);
  return m ? m[1] : '';
};

const problems = [];
for (const file of files) {
  let css = cssOf(file, readFileSync(file, 'utf8'));
  const rel = relative(ROOT, file).replace(/\\/g, '/');
  // :root define los tokens: es el único lugar donde se escriben valores crudos.
  css = css.replace(/:root\s*\{[\s\S]*?\n\}/, (block) => block.replace(/[^\n]/g, ' '));
  const lines = css.split('\n');
  lines.forEach((line, i) => {
    const where = `${rel}:${i + 1}`;
    const code = line.replace(/\/\/.*$/, '');
    const fs = code.match(/font-size:\s*([^;]+);?/);
    if (fs) {
      const v = fs[1].trim();
      const ok = /^var\(--bs-fs-[a-z0-9-]+\)$/.test(v) || v.startsWith('clamp(') || /em$|pt$/.test(v) || v === 'inherit';
      if (!ok) problems.push(`${where} font-size fuera de la escala: ${v}`);
    }
    if (!/url\(/.test(code)) {
      const hex = code.match(/#[0-9a-fA-F]{3,8}\b/);
      if (hex) problems.push(`${where} color suelto ${hex[0]}: usa un token de :root`);
    }
    const br = code.match(/border-radius:\s*([^;]+);?/);
    if (br) {
      const v = br[1].trim();
      const ok = v.split(/\s+/).every((p) => /^var\(--bs-radius[a-z-]*\)$/.test(p) || ['0', '50%', '999px', '1px'].includes(p));
      if (!ok) problems.push(`${where} radio fuera de los tokens: ${v}`);
    }
  });
}

if (problems.length) {
  console.error(problems.join('\n'));
  console.error(`\n${problems.length} problema(s) de diseño.`);
  process.exit(1);
}
console.log(`Sistema visual en orden (${files.length} archivos revisados).`);
