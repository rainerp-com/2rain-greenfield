"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.linksAgain = exports.LINKS_LIST = void 0;
/**
 * SMART-LIST-1: “Links to send again” as a company makes and reads it: one press
 * on its ready-made design in Customize, then the ordinary list.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const source_lists_js_1 = require("./source-lists.js");
exports.LINKS_LIST = 'northstar.app:surface.custom_links_to_send_again_list';
const linksAgain = (f, company) => ({
    make: async () => {
        const { lists } = await f.customize.service.targets();
        const ready = lists.find(({ surfaceId }) => surfaceId === index_js_1.LINKS_SOURCE)
            ?.ofSource?.ready?.[0];
        strict_1.default.ok(ready, 'Customize does not offer “Links to send again”');
        await f.live({ kind: 'changeSet', patches: ready.patches });
    },
    /** What stands there, of one view of the list or of all. */
    read: async (label = 'All', companyId = company) => (await f.app.runtime.entry.run({}, (view) => (0, source_lists_js_1.readSourceView)(f.app.runtime.queryGateway, view, exports.LINKS_LIST, label, companyId))).rows.map(({ recordId, values }) => {
        const at = values[index_js_1.LINKS.send];
        const version = typeof at === 'string'
            ? new URLSearchParams(at.split('#')[1]).get('version')
            : null;
        strict_1.default.equal(values[index_js_1.LINKS.state], version ? index_js_1.LINK_STATES.send : index_js_1.LINK_STATES.changed);
        return {
            recordId,
            record: values[index_js_1.LINKS.title],
            versionId: version,
            lapsed: values[index_js_1.LINKS.lapsed],
            again: values[index_js_1.LINKS.again],
        };
    }),
});
exports.linksAgain = linksAgain;
