"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-702 (estimate 100 s)
/**
 * SCAN-1 slice 7 on PostgreSQL, over the page's own forms: codes come in with
 * the rows of a file, by the import there is. The type is one a shop made up.
 * A row whose code is in use is not made, and the same file twice adds nothing.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const file_import_world_js_1 = require("../helpers/file-import-world.js");
const LIST = 'custom_part';
const release = () => (0, file_import_world_js_1.shopRelease)([
    { kind: 'declareRecordCodes', entity: file_import_world_js_1.PART, codes: 'add' },
    {
        kind: 'declareFileImport',
        entity: file_import_world_js_1.PART,
        take: true,
        step: file_import_world_js_1.PART.replace(':entity.', ':operation.') + '_update',
    },
]);
(0, node_test_1.default)('codes come in with the rows of a file, each once', async () => {
    await (0, file_import_world_js_1.withShop)(async (w) => {
        const { recordCodes } = w.f.app.runtime;
        const find = (code, company = w.f.scope) => w.as('manager', (view) => recordCodes.find(view, company, code));
        const FILE = 'Name,Code\nRed valve,RV 100\nBlue valve,5901234123457\n';
        const check = await w.press(LIST, 'check', FILE);
        strict_1.default.match((0, file_import_world_js_1.said)(check.html), /RV 100/u, (0, file_import_world_js_1.said)(check.html));
        strict_1.default.ok((0, file_import_world_js_1.hidden)(check.html, 'confirmToken'), (0, file_import_world_js_1.said)(check.html));
        // Reading it puts no code on anything.
        strict_1.default.deepEqual(await find('RV100'), []);
        strict_1.default.deepEqual(await find('RV 100'), []);
        const done = await w.bring(LIST, FILE);
        strict_1.default.match((0, file_import_world_js_1.said)(done.html), /Added 2 records/u, (0, file_import_world_js_1.said)(done.html));
        const parts = await w.live(file_import_world_js_1.PART);
        strict_1.default.equal(parts.length, 2);
        const [red] = await find('rv 100');
        strict_1.default.ok(parts.some((row) => Object.values(row).includes(red.recordId)));
        strict_1.default.equal((await find('5901234123457')).length, 1);
        // One code twice in the file, and one that is on another record already.
        const wrong = await w.press(LIST, 'check', 'Name,Code\nGreen valve,GV-1\nOther valve,GV-1\nOld valve,RV 100\n');
        const words = (0, file_import_world_js_1.said)(wrong.html);
        strict_1.default.match(words, /4 This code is on another record already/u, words);
        strict_1.default.match(words, /3 The same Code as row 2\. One of the two/u, words);
        strict_1.default.match(words, /Rows ready to add 1/u, words);
        const second = await w.secondCompany();
        strict_1.default.deepEqual(await find('RV 100', second), []);
        // The same words are free in the other company.
        const there = await w.bring(LIST, 'Name,Code\nTheir valve,RV 100\n', {}, {
            company: second,
        });
        strict_1.default.match((0, file_import_world_js_1.said)(there.html), /Added 1 record/u, (0, file_import_world_js_1.said)(there.html));
        strict_1.default.equal((await find('RV 100')).length, 1);
        strict_1.default.equal((await find('RV 100', second)).length, 1);
        // Who may add parts and not change them brings no codes.
        const buyer = await w.rolesFor('buyer');
        await buyer({ company: w.f.scope, without: ['custom_part_update'] });
        const page = await w.get(w.importPath(LIST), 'buyer');
        strict_1.default.notEqual(page.status, 200);
    }, release());
});
