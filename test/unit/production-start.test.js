"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const node_url_1 = require("node:url");
// SPEED-1 slice 6: the compiled start's resolve hook sends a workspace module
// that resolves to TypeScript to its compiled twin under dist/, looks up a
// bare package from a compiled module where the workspace's node_modules
// are, and leaves everything else alone.
const root = (0, node_url_1.pathToFileURL)(`${(0, node_path_1.resolve)('.')}/`).href;
const dist = `${root}dist/`;
(0, node_test_1.default)('SPEED-1 compiled start: workspace TypeScript resolves to dist; third-party and builtins do not', async () => {
    const { resolve } = (await import((0, node_url_1.pathToFileURL)((0, node_path_1.resolve)('scripts/production-resolve.mjs')).href));
    const seen = [];
    const next = (url) => async (specifier, context) => {
        seen.push({ parentURL: context.parentURL, specifier });
        return { url };
    };
    const compiledParent = `${dist}apps/api/src/composition-root.js`;
    const workspace = await resolve('@north-star/postgres-provider/request-work-meter', { parentURL: compiledParent }, next(`${root}packages/postgres-provider/src/request-work-meter.ts`));
    strict_1.default.deepEqual(workspace, {
        format: 'module',
        url: `${dist}packages/postgres-provider/src/request-work-meter.js`,
    });
    // The bare package was looked up from the source twin's directory.
    strict_1.default.equal(seen.at(-1)?.parentURL, `${root}apps/api/src/composition-root.js`);
    const relative = await resolve('./surface-runtime.js', { parentURL: `${dist}apps/web/src/app-server.js` }, next(`${dist}apps/web/src/surface-runtime.js`));
    strict_1.default.equal(relative.url, `${dist}apps/web/src/surface-runtime.js`);
    strict_1.default.equal(seen.at(-1)?.parentURL, `${dist}apps/web/src/app-server.js`);
    const thirdParty = `${root}node_modules/.pnpm/pg@8/node_modules/pg/lib/index.js`;
    strict_1.default.equal((await resolve('pg', { parentURL: compiledParent }, next(thirdParty))).url, thirdParty);
    strict_1.default.equal((await resolve('node:fs', { parentURL: compiledParent }, next('node:fs')))
        .url, 'node:fs');
    strict_1.default.equal(seen.at(-1)?.parentURL, compiledParent);
});
(0, node_test_1.default)('the compiled sandbox launcher resolves its fork and loader from the workspace', async (t) => {
    const { mkdtemp, mkdir, symlink, writeFile, rm, readFile } = await import('node:fs/promises');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const ts = await import('typescript');
    const temporary = await mkdtemp(join(tmpdir(), 'workflow-compiled-launch-'));
    t.after(() => rm(temporary, { recursive: true, force: true }));
    await symlink((0, node_path_1.resolve)('packages'), join(temporary, 'packages'));
    const out = join(temporary, 'dist/packages/customization/src');
    await mkdir(out, { recursive: true });
    await writeFile(join(temporary, 'dist/package.json'), '{"type":"module"}');
    const source = await readFile((0, node_path_1.resolve)('packages/customization/src/sandbox.ts'), 'utf8');
    await writeFile(join(out, 'sandbox.js'), ts.transpileModule(source, {
        compilerOptions: {
            target: ts.ScriptTarget.ES2022,
            module: ts.ModuleKind.ESNext,
        },
    }).outputText);
    const compiled = (await import((0, node_url_1.pathToFileURL)(join(out, 'sandbox.js')).href));
    for (const kind of ['verifyWorkflowDraft', 'compile']) {
        const marker = new Error('observed launch');
        await strict_1.default.rejects(() => compiled.runSandboxRequest(kind, {}, {
            launch: (path, argv) => {
                strict_1.default.ok(path.startsWith(join(temporary, 'packages/')));
                strict_1.default.ok(argv.includes((0, node_url_1.pathToFileURL)(join(temporary, 'packages/customization/src/sandbox-loader.mjs')).href));
                throw marker;
            },
        }, { heapLimitMegabytes: 512, wallClockLimitMilliseconds: 30000 }, (v) => v), marker);
    }
});
