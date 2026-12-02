// Reproducible build: bundles src/ui/app.js with esbuild and inlines JS + CSS into dist/SpendIQ.html.
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = await build({ entryPoints: [path.join(root, 'src/ui/app.js')], bundle: true, format: 'iife', target: ['chrome110', 'edge110'], write: false, minify: false, legalComments: 'none', charset: 'utf8' });
const js = out.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const css = readFileSync(path.join(root, 'src/ui/styles.css'), 'utf8');
const tpl = readFileSync(path.join(root, 'src/ui/index.html'), 'utf8');
const html = tpl.replace('/*__CSS__*/', () => css).replace('/*__JS__*/', () => js);
if (/<script[^>]+src=|<link[^>]+href=["']https?:/i.test(html)) throw new Error('Build must be self-contained: external reference found');
mkdirSync(path.join(root, 'dist'), { recursive: true });
writeFileSync(path.join(root, 'dist/SpendIQ.html'), html);
const sha = createHash('sha256').update(html).digest('hex');
writeFileSync(path.join(root, 'dist/SpendIQ.html.sha256'), `${sha}  SpendIQ.html\n`);
console.log(`dist/SpendIQ.html ${(html.length / 1024).toFixed(1)} KB sha256 ${sha.slice(0, 16)}…`);
