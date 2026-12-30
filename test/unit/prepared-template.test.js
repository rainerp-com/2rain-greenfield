"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * CI-SPEED-1: the key of a prepared template database
 * (test/helpers/prepared-template.ts). A changed migration or a different
 * compiled application must never reuse a template made from the old bytes.
 * The PostgreSQL half (isolation, fresh install, a tampered template refused)
 * is test/postgres/prepared-world-template.test.ts.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_os_1 = require("node:os");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const prepared_template_js_1 = require("../helpers/prepared-template.js");
(0, node_test_1.default)('a changed migration gives a different template key', () => {
    const copy = (0, node_fs_1.mkdtempSync)((0, node_path_1.join)((0, node_os_1.tmpdir)(), 'prepared-template-'));
    try {
        (0, node_fs_1.cpSync)('db/migrations', copy, { recursive: true });
        const before = (0, prepared_template_js_1.migrationsDigest)(copy);
        strict_1.default.equal(before, (0, prepared_template_js_1.migrationsDigest)('db/migrations'));
        const last = (0, node_fs_1.readdirSync)(copy).sort().at(-1);
        (0, node_fs_1.appendFileSync)((0, node_path_1.join)(copy, last), '\n-- one changed byte\n');
        const after = (0, prepared_template_js_1.migrationsDigest)(copy);
        strict_1.default.notEqual(after, before, 'a changed migration kept its digest');
        const application = (0, prepared_template_js_1.plainJsonDigest)({ release: 1 });
        strict_1.default.notEqual((0, prepared_template_js_1.preparedTemplateKey)(application, after), (0, prepared_template_js_1.preparedTemplateKey)(application, before), 'a changed migration reused the template key');
    }
    finally {
        (0, node_fs_1.rmSync)(copy, { recursive: true, force: true });
    }
});
(0, node_test_1.default)('a different compiled application, even in key order only, gives a different key', () => {
    const migrations = (0, prepared_template_js_1.migrationsDigest)('db/migrations');
    const key = (value) => (0, prepared_template_js_1.preparedTemplateKey)((0, prepared_template_js_1.plainJsonDigest)(value), migrations);
    strict_1.default.equal(key({ a: 1, b: [2, 'x'] }), key({ a: 1, b: [2, 'x'] }));
    const shared = 'two different applications shared a template key';
    strict_1.default.notEqual(key({ a: 1, b: 2 }), key({ b: 2, a: 1 }), shared);
    strict_1.default.notEqual(key({ a: '1' }), key({ a: 1 }), shared);
    strict_1.default.notEqual(key([1, [2]]), key([[1], 2]), shared);
});
(0, node_test_1.default)('a value that is not plain JSON is never keyed, so its world opens the real way', () => {
    for (const value of [
        new Map([['a', 1]]),
        { a: new Uint8Array([1]) },
        { a: undefined },
        [Number.NaN],
        { a: () => 1 },
        // A hole in an array.
        new Array(2),
    ])
        strict_1.default.equal((0, prepared_template_js_1.plainJsonDigest)(value), undefined);
});
