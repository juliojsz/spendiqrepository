// Baseline / release inventory: SHA-256 of every tracked source file, classified, plus dependency versions.
// Usage: node scripts/ga/inventory.mjs <git-ref|WORKTREE> <out.json>
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const [ref = 'WORKTREE', out] = process.argv.slice(2);
const git = (...a) => execFileSync('git', a, { cwd: root, maxBuffer: 256e6 });
const files = (ref === 'WORKTREE' ? git('ls-files', '-z').toString() : git('ls-tree', '-r', '-z', '--name-only', ref).toString()).split('\0').filter(Boolean);
const content = (f) => (ref === 'WORKTREE' ? readFileSync(path.join(root, f)) : git('show', `${ref}:${f}`));
const CATS = [
  [/^src\/engine\//, 'production: financial engine'], [/^src\/app\/governance\.js$/, 'production: decision governance'], [/^src\/app\/export\.js$/, 'production: export contract'],
  [/^src\/app\/(model|loader)\.js$/, 'production: model / loader'], [/^src\/app\/version\.js$/, 'production: version metadata'], [/^src\/parsers\//, 'production: input parsers'],
  [/^src\/(domain|util|xlsx)\//, 'production: domain / utilities / xlsx'], [/^src\/ui\//, 'production: user interface'], [/^scripts\//, 'build / release scripts'],
  [/^tests\//, 'tests'], [/^SpendIQ_(Synthetic|RC2)/, 'synthetic fixtures'], [/^package(-lock)?\.json$/, 'dependency manifest'], [/^dist\//, 'build output'], [/\.md$/, 'documentation'],
];
const cat = (f) => CATS.find(([re]) => re.test(f))?.[1] || 'other';
const inv = files.map((f) => ({ path: f, category: cat(f), sha256: createHash('sha256').update(content(f)).digest('hex') }));
const pkg = JSON.parse(content('package.json').toString()), lock = JSON.parse(content('package-lock.json').toString());
const deps = Object.entries(lock.packages || {}).filter(([k]) => k).map(([k, v]) => ({ name: k.replace(/^node_modules\//, ''), version: v.version, dev: !!v.dev, optional: !!v.optional }));
const res = { ref, commit: ref === 'WORKTREE' ? git('rev-parse', 'HEAD').toString().trim() + ' (+worktree)' : git('rev-parse', ref).toString().trim(), version: pkg.version, generatedUtc: new Date().toISOString(),
  runtimeDependencies: pkg.dependencies || {}, devDependencies: pkg.devDependencies || {}, lockfilePackages: deps, files: inv,
  productionLogic: inv.filter((x) => x.category.startsWith('production')).map(({ path: p, sha256 }) => ({ path: p, sha256 })) };
mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
writeFileSync(out, JSON.stringify(res, null, 1));
console.log(`${ref}: ${inv.length} files, ${res.productionLogic.length} production-logic files, ${deps.length} lockfile packages`);
