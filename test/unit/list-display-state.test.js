"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * SCREENS-UPGRADE-1: how a person looks at a list: grouped by a column, with
 * the columns they chose, one row open for typing. All of it stands in the
 * address, and the server sorts the groups: nothing is grouped over one page.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const list_declaration_js_1 = require("../../apps/web/src/list-declaration.js");
const { surfaces } = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
const list = surfaces
    .flatMap((surface) => (surface.list ? [surface.list] : []))
    .find((one) => (0, list_declaration_js_1.groupableColumns)((0, list_declaration_js_1.orderedColumns)(one, null)).length > 0 &&
    (0, list_declaration_js_1.orderedColumns)(one, null).length > 4);
const columns = (0, list_declaration_js_1.orderedColumns)(list, null);
const group = (0, list_declaration_js_1.groupableColumns)(columns)[0];
const title = columns.find((column) => column.role === 'title');
const state = (query) => (0, list_declaration_js_1.readDeclaredListState)(list, new URL(`http://x/?view=all&${query}`));
const enc = encodeURIComponent;
(0, node_test_1.default)('a group is the first thing the server sorts by, and a page keeps its own order after it', () => {
    const other = columns.find((column) => column.sortable && column.columnId !== group.columnId);
    const grouped = state(`group=${enc(group.columnId)}&sort=${enc(other.columnId)}&dir=desc`);
    strict_1.default.equal(grouped.group, group.columnId);
    const { list: asked } = (0, list_declaration_js_1.declaredListArguments)(list, grouped, {
        mode: 'page',
        now: new Date('2026-12-25T12:00:00Z'),
        queryId: 'q',
        scopeArguments: {},
    });
    strict_1.default.equal(asked.sort.length, 2);
    strict_1.default.deepEqual(asked.sort.map((sort) => sort.direction), ['ascending', 'descending']);
});
(0, node_test_1.default)('what cannot be a group, a column or a row is left out, not trusted', () => {
    strict_1.default.equal(state(`group=${enc(title.columnId)}`).group, undefined);
    strict_1.default.equal(state('group=nothing').group, undefined);
    strict_1.default.equal(state('column=nothing').shown, undefined);
    strict_1.default.equal(state('typing=drop%20table').typing, undefined);
    // Every column chosen is no choice.
    strict_1.default.equal(state(columns.map((c) => `column=${enc(c.columnId)}`).join('&')).shown, undefined);
});
(0, node_test_1.default)('the title always stays, and the address gives the same state back', () => {
    const chosen = state(`column=${enc(group.columnId)}`);
    strict_1.default.deepEqual([...chosen.shown].sort(), [title.columnId, group.columnId].sort());
    const again = (0, list_declaration_js_1.readDeclaredListState)(list, new URL(`http://x/?${(0, list_declaration_js_1.declaredListParameters)({ ...chosen, group: group.columnId }, new URLSearchParams()).toString()}`));
    strict_1.default.deepEqual(again.shown, chosen.shown);
    strict_1.default.equal(again.group, group.columnId);
});
(0, node_test_1.default)('an open row is not carried to another page of the list', () => {
    const row = '74000000-0000-4000-8000-000000000001';
    const open = state(`typing=${row}`);
    strict_1.default.equal(open.typing, row);
    strict_1.default.equal((0, list_declaration_js_1.declaredListParameters)(open, new URLSearchParams(), { page: 2 }).get('typing'), 'on');
});
