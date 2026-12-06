import esbuild from 'esbuild';
import { existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const srcExtDir = path.join(rootDir, 'extensions');
const outExtDir = path.join(rootDir, 'extensions-dist');

if (existsSync(outExtDir)) {
    rmSync(outExtDir, { recursive: true, force: true });
}
mkdirSync(outExtDir, { recursive: true });

const bridgePlugin: esbuild.Plugin = {
    name: 'puter-extension-bridge',
    setup(build) {
        build.onResolve({ filter: /^@heyputer\/backend\// }, (args) => ({
            path: args.path,
            namespace: 'puter-bridge',
        }));
        build.onLoad({ filter: /.*/, namespace: 'puter-bridge' }, (args) => ({
            contents: `module.exports = globalThis.__puterExtensionBridge[${JSON.stringify(args.path)}] || {};`,
            loader: 'js',
        }));
    },
};

const entries: Array<{ inPath: string; outPath: string }> = [];

for (const dirent of readdirSync(srcExtDir, { withFileTypes: true })) {
    if (dirent.isFile()) {
        const name = dirent.name;
        if (
            !name.endsWith('.ts') ||
            name.endsWith('.test.ts') ||
            name.endsWith('.d.ts') ||
            name === 'devWatcher.ts'
        ) {
            continue;
        }
        entries.push({
            inPath: path.join(srcExtDir, name),
            outPath: path.join(outExtDir, name.replace(/\.ts$/, '.js')),
        });
    } else if (dirent.isDirectory()) {
        const idxTs = path.join(srcExtDir, dirent.name, 'index.ts');
        if (existsSync(idxTs)) {
            const subOutDir = path.join(outExtDir, dirent.name);
            mkdirSync(subOutDir, { recursive: true });
            entries.push({
                inPath: idxTs,
                outPath: path.join(subOutDir, 'index.js'),
            });
        }
    }
}

await Promise.all(
    entries.map(({ inPath, outPath }) =>
        esbuild.build({
            entryPoints: [inPath],
            outfile: outPath,
            bundle: true,
            platform: 'node',
            format: 'esm',
            target: 'node22',
            banner: {
                js: 'import { createRequire as __createRequire } from "node:module"; const require = __createRequire(import.meta.url);',
            },
            plugins: [bridgePlugin],
            external: ['node:*', 'sharp'],
        }),
    ),
);

console.log(`Built ${entries.length} extensions into ${outExtDir}`);
