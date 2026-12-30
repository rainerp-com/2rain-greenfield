"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.slug = exports.phone = void 0;
exports.buildBusiness = buildBusiness;
/**
 * AIM-0: a business in the corpus = its files (as data) + its gold answers.
 * `build.ts` turns every source into bytes and `<business>/gold.json`.
 */
const node_crypto_1 = require("node:crypto");
const gold_js_1 = require("./gold.js");
const writers_js_1 = require("./writers.js");
function buildBusiness(source) {
    const files = source.files.map((file) => ({
        file,
        bytes: (0, writers_js_1.writeFixture)(file.spec),
    }));
    const fileGold = files.map(({ file, bytes }) => ({
        path: file.path,
        format: file.spec.format,
        sha256: (0, node_crypto_1.createHash)('sha256').update(bytes).digest('hex'),
        bytes: bytes.length,
        company: file.company,
        note: file.note,
    }));
    return {
        dir: source.gold.business,
        files: files.map(({ file, bytes }) => ({ path: file.path, bytes })),
        gold: {
            schemaVersion: gold_js_1.GOLD_SCHEMA_VERSION,
            ...source.gold,
            files: fileGold,
        },
    };
}
/** A synthetic phone number in the reserved 555-01xx fictional range. */
const phone = (area, n) => `(${area}) 555-01${String(n % 100).padStart(2, '0')}`;
exports.phone = phone;
/** Lower-case slug for a reserved `.example` mail domain. */
const slug = (name) => name
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, '-')
    .replace(/^-|-$/gu, '');
exports.slug = slug;
