"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const surface_contract_js_1 = require("../../apps/web/src/surface-contract.js");
const record_labels_js_1 = require("../../packages/postgres-provider/src/record-labels.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
// UI-GAPS-1 item 1: the stock review names linked records by their declared
// title and code, read as the person; never by id, never a name they may not see.
const ITEM = 'northstar.app:entity.item';
const NAME = 'northstar.app:field.item_name';
const CODE = 'northstar.app:field.item_code';
const row = (values, withheld) => ({
    archived: false,
    entityId: ITEM,
    recordId: 'r',
    revision: 1,
    values,
    ...(withheld ? { withheldFieldIds: withheld } : {}),
});
const fields = { title: NAME, code: CODE };
(0, node_test_1.default)('a record is named by its title with its code, or what the person may see', () => {
    strict_1.default.equal((0, record_labels_js_1.recordLabel)(row({ [NAME]: 'Field notebook', [CODE]: 'OFF-100' }), fields), 'Field notebook (OFF-100)');
    strict_1.default.equal((0, record_labels_js_1.recordLabel)(row({ [NAME]: 'Field notebook' }), fields), 'Field notebook');
    strict_1.default.equal((0, record_labels_js_1.recordLabel)(row({ [CODE]: 'OFF-100' }), fields), 'OFF-100');
    strict_1.default.equal((0, record_labels_js_1.recordLabel)(row({ [NAME]: 'Same', [CODE]: 'Same' }), fields), 'Same');
    strict_1.default.equal((0, record_labels_js_1.recordLabel)(row({ [NAME]: '  ' }), fields), record_labels_js_1.UNTITLED_RECORD);
    strict_1.default.equal((0, record_labels_js_1.recordLabel)(row({}, [NAME, CODE]), fields), record_labels_js_1.UNOPENABLE_RECORD);
    strict_1.default.equal((0, record_labels_js_1.recordLabel)(row({ [NAME]: 'Secret', [CODE]: 'S-1' }, [NAME, CODE]), fields), record_labels_js_1.UNOPENABLE_RECORD);
    strict_1.default.equal((0, record_labels_js_1.recordLabel)(undefined, fields), record_labels_js_1.UNOPENABLE_RECORD);
});
const view = (queries) => ({
    projections: { query: { payload: { queries } } },
});
const resolve = {
    queryId: 'northstar.app:query.item_resolve',
    queryType: 'resolve',
    lifecycle: 'active',
    sourceEntityId: ITEM,
    resolveMatchKeys: [
        { authority: 'identifier', fieldId: CODE, matchKeyId: 'k1', orderKey: 20 },
        { authority: 'advisory', fieldId: NAME, matchKeyId: 'k2', orderKey: 10 },
    ],
    selections: [],
};
(0, node_test_1.default)('a label read the gateway refuses names "a record you cannot open", never the id', async () => {
    const id = '3f0c2d1e-0000-4000-8000-000000000001';
    const query = {
        queryId: 'northstar.app:query.item_get',
    };
    const refusing = {
        invoke: () => {
            throw new semantic_query_gateway_js_1.SemanticQueryPolicyDeniedError('northstar.app:query.item_get', view([]));
        },
    };
    strict_1.default.equal(await (0, record_labels_js_1.readRecordLabel)(refusing, view([]), query, fields, id, 'c'), record_labels_js_1.UNOPENABLE_RECORD);
    const answering = {
        invoke: async () => ({
            outcome: 'exact',
            records: [
                {
                    ...row({ [NAME]: 'Field notebook', [CODE]: 'OFF-100' }),
                    recordId: id,
                },
            ],
        }),
    };
    strict_1.default.equal(await (0, record_labels_js_1.readRecordLabel)(answering, view([]), query, fields, id, 'c'), 'Field notebook (OFF-100)');
    const absent = {
        invoke: async () => ({ outcome: 'not-found', records: [] }),
    };
    strict_1.default.equal(await (0, record_labels_js_1.readRecordLabel)(absent, view([]), query, fields, id, 'c'), record_labels_js_1.UNOPENABLE_RECORD);
});
// AI-BASE-1: what a person checks a record by before their yes. The type is
// made up, its declared name is not what its field is called.
(0, node_test_1.default)('before a yes a record is named by number and name, as far as they are shown', () => {
    const KILN = 'northstar.app:entity.custom_kiln';
    const TAG = 'northstar.app:field.custom_kiln_plate';
    const CALLED = 'northstar.app:field.custom_kiln_called';
    const kiln = (values, withheld) => ({
        ...row(values, withheld),
        entityId: KILN,
    });
    const declared = { title: CALLED, code: TAG };
    const both = { [TAG]: 'K-7', [CALLED]: 'North kiln' };
    strict_1.default.equal((0, record_labels_js_1.recordNumberAndName)(kiln(both), declared), 'K-7 · North kiln');
    // Hidden from this person: only the other one, also where the row has it.
    strict_1.default.equal((0, record_labels_js_1.recordNumberAndName)(kiln(both, [CALLED]), declared), 'K-7');
    strict_1.default.equal((0, record_labels_js_1.recordNumberAndName)(kiln(both, [TAG]), declared), 'North kiln');
    strict_1.default.equal((0, record_labels_js_1.recordNumberAndName)(kiln(both, [TAG, CALLED]), declared), null);
    strict_1.default.equal((0, record_labels_js_1.recordNumberAndName)(kiln({}), declared), null);
    strict_1.default.equal((0, record_labels_js_1.recordNumberAndName)(kiln({ [TAG]: 'K-7', [CALLED]: 'K-7' }), declared), 'K-7');
    // Declared nowhere: by what the fields are called, and hidden all the same.
    const none = { title: undefined, code: undefined };
    const NO = 'northstar.app:field.custom_kiln_number';
    const NAMED = 'northstar.app:field.custom_kiln_name';
    const ends = { [NAMED]: 'North kiln', [NO]: '7' };
    strict_1.default.equal((0, record_labels_js_1.recordNumberAndName)(kiln(ends), none), '7 · North kiln');
    strict_1.default.equal((0, record_labels_js_1.recordNumberAndName)(kiln(ends, [NAMED]), none), '7');
});
(0, node_test_1.default)("the title and code come from the type's one resolve query", () => {
    strict_1.default.deepEqual((0, record_labels_js_1.recordLabelFields)(view([resolve]), ITEM), fields);
    strict_1.default.deepEqual((0, record_labels_js_1.recordLabelFields)(view([resolve, resolve]), ITEM), {
        title: undefined,
        code: undefined,
    });
});
// UI-GAPS-1 item 3: Issue is offered from the status its binding leaves.
(0, node_test_1.default)("a capability Issue is guarded by its binding's draft status", () => {
    const issue = {
        effect: { kind: 'registeredCapabilityEffect' },
        openItem: {
            bindingVersion: 'openItem.issue/v2',
            item: {
                stateFieldId: 'f.state',
                states: { draft: 's.draft', open: 's.open' },
            },
        },
    };
    strict_1.default.deepEqual((0, surface_contract_js_1.capabilityStateGuard)(issue), {
        stateGuard: { stateFieldId: 'f.state', fromStateId: 's.draft' },
    });
    const voided = {
        effect: { kind: 'registeredCapabilityEffect' },
        openItem: { bindingVersion: 'openItem.void/v1' },
    };
    strict_1.default.deepEqual((0, surface_contract_js_1.capabilityStateGuard)(voided), {});
    const stock = {
        effect: { kind: 'registeredCapabilityEffect' },
        documentPosting: {
            state: { field: 'f.s', from: 's.ready', to: 's.posted' },
        },
    };
    strict_1.default.deepEqual((0, surface_contract_js_1.capabilityStateGuard)(stock), {
        stateGuard: { stateFieldId: 'f.s', fromStateId: 's.ready' },
    });
});
