"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_child_process_1 = __importStar(require("node:child_process"));
const node_fs_1 = require("node:fs");
const node_http_1 = require("node:http");
const node_module_1 = require("node:module");
const node_test_1 = __importDefault(require("node:test"));
const document_http_js_1 = require("../../apps/web/src/document-http.js");
(0, node_test_1.default)('the file transport caps reads and uploads independently before handing off bytes', { timeout: 10_000 }, async () => {
    const entry = {
        run(_request, handler) {
            return handler({});
        },
    };
    const metadata = {
        linkId: 'link',
        versionId: 'version',
        fieldId: null,
        categoryId: null,
        fileName: 'file.png',
        contentType: 'image/png',
        byteLength: 1,
    };
    const gate = Promise.withResolvers();
    const twoReads = Promise.withResolvers();
    const twoWrites = Promise.withResolvers();
    let reads = 0;
    let writes = 0;
    const gateway = {
        scannerLabel: 'test',
        async list() {
            return [];
        },
        async upload() {
            if (++writes === 2)
                twoWrites.resolve();
            await gate.promise;
            return metadata;
        },
        async read(_view, _target, _link, _version, deliver) {
            if (++reads === 2)
                twoReads.resolve();
            await gate.promise;
            deliver(metadata, Buffer.of(1));
        },
    };
    const handle = (0, document_http_js_1.mountDocumentHttp)(entry, gateway);
    const server = (0, node_http_1.createServer)((request, response) => {
        void handle(request, response, new URL(request.url, 'http://localhost'), true);
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const origin = `http://127.0.0.1:${server.address().port}`;
    const read = () => fetch(origin + '/?mode=preview');
    const upload = () => fetch(origin + '/?mode=upload', { method: 'POST' });
    const requests = [read(), read(), upload(), upload()];
    try {
        await Promise.all([twoReads.promise, twoWrites.promise]);
        strict_1.default.equal((await read()).status, 429);
        strict_1.default.equal((await upload()).status, 429);
        strict_1.default.deepEqual({ reads, writes }, { reads: 2, writes: 2 });
    }
    finally {
        gate.resolve();
        const responses = await Promise.all(requests);
        strict_1.default.deepEqual(responses.map(({ status }) => status), [200, 200, 201, 201]);
        await Promise.all(responses.map((response) => response.arrayBuffer()));
        await new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
    }
});
(0, node_test_1.default)('FILE-OFF-1: a file is taken off by a press of the same site only, with the reason in the body', async () => {
    const entry = {
        run(_request, handler) {
            return handler({});
        },
    };
    const turns = [];
    let open = true;
    const gateway = {
        scannerLabel: null,
        list: () => Promise.resolve([]),
        read: () => Promise.reject(new Error('unused')),
        upload: () => Promise.reject(new Error('unused')),
        fileChanges: () => Promise.resolve(open
            ? {
                mayTakeOff: [],
                older: false,
                zone: 'America/Edmonton',
                files: [
                    {
                        linkId: 'link',
                        versionId: 'version',
                        fileName: 'plate.png',
                        contentType: 'image/png',
                        off: true,
                        may: false,
                        seen: 1,
                        turns: [
                            {
                                off: true,
                                at: '2026-12-15T20:05:00.000Z',
                                by: null,
                                elsewhere: true,
                                reason: 'wrong machine',
                            },
                        ],
                    },
                ],
            }
            : null),
        takesFilesOff: () => Promise.resolve(open),
        turnFile: (_view, _target, turn) => {
            turns.push(turn);
            return Promise.resolve();
        },
    };
    let same = true;
    const handle = (0, document_http_js_1.mountDocumentHttp)(entry, gateway);
    const server = (0, node_http_1.createServer)((request, response) => {
        void handle(request, response, new URL(request.url, 'http://localhost'), same);
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const origin = `http://127.0.0.1:${server.address().port}`;
    const press = (mode, body) => fetch(`${origin}/?mode=${mode}&link=link&seen=1`, { method: 'POST', body });
    try {
        strict_1.default.equal((await press('take-off', 'wrong “machine”')).status, 200);
        strict_1.default.equal((await press('put-back', '')).status, 200);
        const wanted = [
            { linkId: 'link', off: true, seen: 1, reason: 'wrong “machine”' },
            { linkId: 'link', off: false, seen: 1, reason: '' },
        ];
        strict_1.default.deepEqual(turns, wanted);
        strict_1.default.equal((await press('take-off', 'x'.repeat(8_001))).status, 422);
        strict_1.default.equal((await fetch(`${origin}/?mode=take-off&link=link&seen=1`)).status, 405);
        same = false;
        strict_1.default.equal((await press('take-off', 'from elsewhere')).status, 403);
        strict_1.default.deepEqual(turns, wanted, 'a refused press reached the record');
        const told = await fetch(`${origin}/?mode=changes`);
        const [file] = (await told.json()).files;
        strict_1.default.deepEqual(file.turns, [
            {
                off: true,
                reason: 'wrong machine',
                when: file.turns[0].when,
                who: 'somebody at another company',
            },
        ]);
        strict_1.default.match(String(file.turns[0].when), /Dec 15, 2026/u);
        // The list of files says whether the part is open; a page asks nothing.
        const list = async () => (await fetch(`${origin}/?mode=list`)).headers.get('x-files-off');
        strict_1.default.equal(await list(), '1');
        open = false;
        strict_1.default.equal(await list(), null);
        strict_1.default.equal((await fetch(`${origin}/?mode=changes`)).status, 404);
    }
    finally {
        await new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
    }
});
function pdfWithPageTree(depth, nesting = 0) {
    const objects = ['<< /Type /Catalog /Pages 2 0 R >>'];
    for (let index = 0; index < depth; index++)
        objects.push(`<< /Type /Pages /Count 1 /Kids [${index + 3} 0 R] >>`);
    objects.push(`<< /Type /Page /Parent ${depth + 1} 0 R /MediaBox [0 0 32 32] >>`);
    if (nesting)
        objects.push('<< /Fixture ' + '['.repeat(nesting) + '0' + ']'.repeat(nesting) + ' >>');
    let source = '%PDF-1.4\n';
    const offsets = ['0000000000 65535 f '];
    for (const [index, object] of objects.entries()) {
        offsets.push(String(source.length).padStart(10, '0') + ' 00000 n ');
        source += `${index + 1} 0 obj\n${object}\nendobj\n`;
    }
    const xref = source.length;
    return Buffer.from(source +
        `xref\n0 ${offsets.length}\n${offsets.join('\n')}\ntrailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
}
(0, node_test_1.default)('classic PDFs are accepted up to the parser page-tree depth limit', async (t) => {
    const { validateDocumentContent } = await import('../../packages/postgres-provider/src/document-content.js');
    strict_1.default.equal(await validateDocumentContent(pdfWithPageTree(64), 'application/pdf'), 'application/pdf');
    await strict_1.default.rejects(validateDocumentContent(pdfWithPageTree(65), 'application/pdf'), { status: 415 });
    const entry = './dist/packages/postgres-provider/src/document-content.js';
    await t.test('the compiled provider runs the bounded PDF worker', { skip: (0, node_fs_1.existsSync)(entry) ? false : 'requires the production build' }, () => {
        const probe = `
        import { register } from 'node:module';
        import { readFileSync } from 'node:fs';
        register('./scripts/production-resolve.mjs', import.meta.url);
        const { validateDocumentContent } = await import(process.argv[1]);
        process.stdout.write(await validateDocumentContent(readFileSync(0), 'application/pdf'));
      `;
        strict_1.default.equal((0, node_child_process_1.execFileSync)(process.execPath, ['--input-type=module', '-e', probe, entry], {
            input: pdfWithPageTree(1),
            encoding: 'utf8',
        }), 'application/pdf');
    });
});
(0, node_test_1.default)('parse-time nesting is checked outside the page tree', async () => {
    const { validateDocumentContent } = await import('../../packages/postgres-provider/src/document-content.js');
    strict_1.default.equal(await validateDocumentContent(pdfWithPageTree(1, 10), 'application/pdf'), 'application/pdf');
    await strict_1.default.rejects(validateDocumentContent(pdfWithPageTree(1, 65), 'application/pdf'), { status: 415 });
});
(0, node_test_1.default)('the PDF subprocess inherits the OS resource limits', async (t) => {
    const { validateDocumentContent } = await import('../../packages/postgres-provider/src/document-content.js');
    const spawn = node_child_process_1.default.spawn;
    t.mock.method(node_child_process_1.default, 'spawn', (command, args, options) => {
        const probe = `
      import { readFileSync } from 'node:fs';
      const limits = readFileSync('/proc/self/limits', 'utf8');
      if (!/^Max address space\\s+1073741824\\s+1073741824/m.test(limits) ||
          !/^Max cpu time\\s+4\\s+4/m.test(limits) ||
          !/^Max core file size\\s+0\\s+0/m.test(limits)) process.exitCode = 1;
      for await (const chunk of process.stdin) { void chunk; }
    `;
        return spawn(command, [...args.slice(0, -1), '--input-type=module', '-e', probe], options);
    });
    (0, node_module_1.syncBuiltinESMExports)();
    try {
        strict_1.default.equal(await validateDocumentContent(pdfWithPageTree(1), 'application/pdf'), 'application/pdf');
    }
    finally {
        t.mock.restoreAll();
        (0, node_module_1.syncBuiltinESMExports)();
    }
});
(0, node_test_1.default)('the API entry point refuses the demo scanner with an external database URL', () => {
    const started = (0, node_child_process_1.spawnSync)(process.execPath, ['--import', 'tsx', 'apps/api/src/main.ts'], {
        env: {
            ...process.env,
            DATABASE_URL: 'invalid-external-database-url',
            NORTH_STAR_DOCUMENT_DEMO_SCANNER: '1',
            NORTH_STAR_DEV_DATABASE_CONTAINER: 'dev-composed-app-postgres-docs-1-test',
            PORT: '0',
        },
        encoding: 'utf8',
        timeout: 90_000,
    });
    strict_1.default.ifError(started.error);
    strict_1.default.equal(started.status, 1, started.stderr);
    strict_1.default.match(started.stderr, /The demo scanner requires a managed local demo database\./u);
});
