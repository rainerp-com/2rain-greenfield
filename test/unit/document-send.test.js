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
/** MARK-SENT-1: the derived actions, the design's own choice, and the words. */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const surface_runtime_js_1 = require("../../apps/web/src/surface-runtime.js");
const document_send_js_1 = require("../../packages/canonical-model/src/document-send.js");
const document_mark_action_js_1 = require("../../packages/postgres-provider/src/document-mark-action.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const open_item_js_1 = require("../../packages/canonical-model/src/open-item.js");
const index_js_2 = require("../../packages/compiler/src/index.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const document_send_operations_js_1 = require("../../packages/runtime/src/document-send-operations.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const open_item_fixture_js_1 = require("../helpers/open-item-fixture.js");
const read_right_fixture_js_1 = require("../helpers/read-right-fixture.js");
const without_line_numbers_js_1 = require("../helpers/without-line-numbers.js");
function catalog(compiled) {
    strict_1.default.ok(compiled.status === 'compiled', JSON.stringify(compiled.status === 'failed' && compiled.diagnostics));
    const payload = compiled.bundle.artifacts
        .map(({ canonicalBytes }) => JSON.parse(Buffer.from(canonicalBytes).toString('utf8')))
        .find((value) => value.kind === 'operationCatalogPayload');
    const rung = compiled.bundle.releaseManifest.projections.find((p) => p.familyId === index_js_2.PROJECTION_FAMILY_IDS.operationCatalog).requiredRuntimeCapability.minimumVersion;
    return { payload, rung, operations: (0, semantic_operation_gateway_js_1.parsePinnedOperationCatalog)(payload) };
}
/** The fee note's declaration with these keys changed, applied as a design. */
function designed(change) {
    const [declared] = open_item_fixture_js_1.rolePatches;
    const before = customization.applyCustomizationPatches(JSON.parse((0, node_fs_1.readFileSync)((0, node_path_1.resolve)('apps/web/release/app.authored.json'), 'utf8')), [...open_item_fixture_js_1.patches, { ...declared, ...change }].map((patch) => customization.CustomizationPatchSchema.parse(patch)));
    strict_1.default.ok(before.status === 'applied', JSON.stringify(before));
    return catalog(
    // The shipped stock lines name lots and serials, a later reader (155).
    (0, open_item_fixture_js_1.compileOpenItems)((0, without_line_numbers_js_1.withoutLineNumbers)(before.authored), before.permissionBindings));
}
(0, node_test_1.default)('every customer document that is issued has both actions under its own Issue’s right', () => {
    const { bindings, authored } = (0, open_item_fixture_js_1.openItemCustomized)();
    const { payload, operations } = catalog((0, open_item_fixture_js_1.compileOpenItems)(authored, bindings));
    for (const entity of [open_item_fixture_js_1.NOTE, open_item_fixture_js_1.RECEIPT, open_item_fixture_js_1.CREDIT]) {
        const sent = (0, document_send_operations_js_1.documentSendOf)(operations, entity);
        const undo = (0, document_send_operations_js_1.documentSendOf)(operations, entity, 'notSent');
        const issue = operations.find((op) => op.operationId === sent.documentSend.issueOperationId);
        strict_1.default.equal(issue.effect.kind === 'registeredCapabilityEffect' &&
            issue.effect.capability.targetId, open_item_js_1.OPEN_ITEM_ISSUE_CAPABILITY);
        for (const op of [sent, undo]) {
            strict_1.default.equal(op.permissionId, issue.permissionId);
            strict_1.default.equal(op.readBackQueryId, issue.readBackQueryId);
            strict_1.default.equal(op.confirmation, 'humanRequired');
        }
    }
    strict_1.default.ok(!JSON.stringify(payload).includes('mark_sent'));
});
(0, node_test_1.default)('a design may leave it out, or give it to a supplier document; silence changes no byte', () => {
    const plain = designed({});
    strict_1.default.ok((0, document_send_operations_js_1.documentSendOf)(plain.operations, open_item_fixture_js_1.NOTE));
    strict_1.default.ok(!JSON.stringify(plain.payload).includes('sending'));
    strict_1.default.ok(plain.rung < open_item_js_1.DOCUMENT_SENDING_OPERATION_READER);
    const left = designed({ sending: 'notMarked' });
    strict_1.default.equal((0, document_send_operations_js_1.documentSendOf)(left.operations, open_item_fixture_js_1.NOTE), null);
    strict_1.default.equal(left.rung, open_item_js_1.DOCUMENT_SENDING_OPERATION_READER);
    const payable = { direction: 'payable' };
    strict_1.default.equal((0, document_send_operations_js_1.documentSendOf)(designed(payable).operations, open_item_fixture_js_1.NOTE), null);
    strict_1.default.ok((0, document_send_operations_js_1.documentSendOf)(designed({ ...payable, sending: 'marked' }).operations, open_item_fixture_js_1.NOTE));
});
const SEND = {
    sendNo: 1,
    sentOn: '2026-06-03',
    way: 'byHand',
    sentTo: '<b>Ann</b>',
    recordedBy: null,
    recordedOn: '2026-06-04',
    withdrawn: null,
};
const panel = (over) => (0, surface_runtime_js_1.documentSendPanel)({
    state: 'issued',
    sending: { sends: [], carriedIn: false },
    may: { sent: true, notSent: true },
    print: null,
    ...over,
});
(0, node_test_1.default)('the page says what is known, offers only what is allowed, and escapes names', () => {
    strict_1.default.equal(panel({ state: 'draft' }), '');
    strict_1.default.equal(panel({ state: 'void' }), '');
    strict_1.default.match(panel({}), /Not sent yet\..*“Mark as sent”/u);
    const reader = panel({ may: { sent: false, notSent: false } });
    strict_1.default.match(reader, /Not sent yet/u);
    strict_1.default.ok(!reader.includes('<form'));
    strict_1.default.match(panel({ sending: null }), /cannot be shown now/u);
    const marked = { sends: [SEND], carriedIn: false };
    const sent = panel({ sending: marked });
    strict_1.default.match(sent, /Recorded by a person without a staff name on/u);
    strict_1.default.match(sent, /by hand, to &lt;b&gt;Ann&lt;\/b&gt;\./u);
    // BUTTON-ACTS-2: the panel tells, a button of the company does.
    strict_1.default.ok(!sent.includes('<form') && !panel({}).includes('<form'));
    // BATCH-257: the customer's name is withheld from this person.
    const hidden = panel({
        sending: { sends: [{ ...SEND, sentTo: null }], carriedIn: false },
    });
    strict_1.default.match(hidden, /by hand, to \(not shown to you\)\./u);
    strict_1.default.match(hidden, /so you cannot take it back/u);
    strict_1.default.ok(!hidden.includes('<form'));
    const print = { href: '/?print=document', label: 'Print' };
    strict_1.default.match(panel({ print }), /href="\/\?print=document">Print<\/a>/u);
    const after = panel({ state: 'void', sending: marked });
    strict_1.default.match(after, /voided after it was sent/u);
    strict_1.default.match(after, /Sent on 2026-06-03/u);
});
const RECORD = '00000000-0000-4000-8000-000000000001';
const FIRM = '00000000-0000-4000-8000-000000000002';
let issuedNote;
/** The engine over a compiled fee note, whose reads are said here. */
function marking(act, over = {}) {
    const view = (issuedNote ??= (0, read_right_fixture_js_1.pinnedViewOf)({
        applications: [(0, open_item_fixture_js_1.openItemApplication)({ posting: true }).application],
    }));
    const { documentSend } = (0, document_send_operations_js_1.documentSendOf)((0, semantic_operation_gateway_js_1.parsePinnedOperationCatalog)(view.projections.operation.payload), open_item_fixture_js_1.NOTE);
    const { states } = documentSend;
    const record = {
        recordId: RECORD,
        entityId: open_item_fixture_js_1.NOTE,
        revision: 4,
        archived: false,
        values: {
            [documentSend.stateFieldId]: over.state === 'draft' || over.state === 'void'
                ? states[over.state]
                : states.issued[0],
            ...(over.day && { [documentSend.documentDateFieldId]: over.day }),
        },
    };
    const calls = [];
    const engine = (0, document_mark_action_js_1.documentMarkEngine)(act, {
        operationGateway: {
            previewTaskEligibility: () => Promise.resolve('eligible'),
            invoke: (_view, request) => {
                calls.push(request);
                return Promise.resolve({ outcome: 'succeeded' });
            },
        },
        mediation: {
            issueOrdinaryGrant: (_view, _id, input) => `grant ${JSON.stringify(input)}`,
            issueInvocation: () => ({}),
        },
        queryGateway: {
            invoke: () => Promise.resolve({ outcome: 'exact', records: [record] }),
        },
        receipts: () => Promise.resolve(false),
        sends: () => Promise.resolve(new Map([[RECORD, { sends: over.sends ?? [], carriedIn: false }]])),
        companyCivilDays: () => over.today === null
            ? Promise.reject(new Error('no calendar'))
            : Promise.resolve(new Map([[0, { day: over.today ?? '2026-06-04' }]])),
    });
    const thing = {
        entityId: open_item_fixture_js_1.NOTE,
        company: FIRM,
        recordId: RECORD,
        rowId: null,
    };
    const read = async (answers) => engine.read(view, thing, answers ?? {}, {
        filled: answers !== null,
        search: {},
        proof: null,
    });
    return { read, calls };
}
const SAID = { sentOn: '2026-06-03', way: 'post', sentTo: ' Ann ' };
(0, node_test_1.default)('a yes names exactly what was typed, and nothing else goes through', async () => {
    const { read, calls } = marking('markSent');
    const seen = await read(SAID);
    strict_1.default.ok(seen.kind === 'review', JSON.stringify(seen));
    strict_1.default.match(JSON.stringify(seen.parts), /2026-06-03, by post, to Ann".*The app sends nothing itself/u);
    const done = await seen.run({
        proof: await seen.proof(),
        requestKey: RECORD,
    });
    strict_1.default.equal(done.kind, 'done');
    strict_1.default.deepEqual(calls[0].input, {
        recordId: RECORD,
        expectedRevision: 4,
        arguments: { sentOn: '2026-06-03', way: 'post', sentTo: 'Ann' },
    });
    // Without the yes that belongs to it, nothing is asked of the write.
    strict_1.default.equal((await seen.run({ proof: null, requestKey: RECORD })).kind, 'refused');
    strict_1.default.equal(calls.length, 1);
    for (const wrong of [
        { ...SAID, way: 'pigeon' },
        { ...SAID, sentTo: '' },
        { ...SAID, sentTo: 'A\u202eB' },
        { ...SAID, sentOn: '2026-02-31' },
    ]) {
        const asked = await read(wrong);
        strict_1.default.ok(asked.kind === 'ask' && asked.problem, JSON.stringify(wrong));
    }
    for (const [state, why] of [
        ['draft', /still a draft/u],
        ['void', /was voided/u],
    ]) {
        const refused = await marking('markSent', { state }).read(SAID);
        strict_1.default.ok(refused.kind === 'refused');
        strict_1.default.match(refused.sentence, why);
    }
    const twice = await marking('markSent', { sends: [SEND] }).read(SAID);
    strict_1.default.ok(twice.kind === 'refused');
    strict_1.default.match(twice.sentence, /already marked as sent/u);
});
(0, node_test_1.default)('taking back names one send, in the words the person confirms', async () => {
    const { read, calls } = marking('takeBackSent', { sends: [SEND] });
    const first = await read(null);
    strict_1.default.ok(first.kind === 'ask', JSON.stringify(first));
    strict_1.default.ok(JSON.stringify(first.parts).includes('Sent by hand on 2026-06-03 to <b>Ann</b>, recorded by a person without a staff name'));
    const seen = await read({ reason: 'Wrong address' });
    strict_1.default.ok(seen.kind === 'review', JSON.stringify(seen));
    strict_1.default.match(JSON.stringify(seen.parts), /Wrong address/u);
    await seen.run({ proof: await seen.proof(), requestKey: RECORD });
    const { arguments: said } = calls[0].input;
    strict_1.default.equal(said.sendNo, 1);
    strict_1.default.equal(said.sentTo, SEND.sentTo);
    strict_1.default.ok(document_send_js_1.DocumentNotSentArguments.safeParse(said).success);
    // Another send stands by now: what was agreed to is another thing.
    const other = await marking('takeBackSent', {
        sends: [{ ...SEND, sendNo: 2 }],
    }).read({ reason: 'Wrong address' });
    strict_1.default.ok(other.kind === 'review');
    strict_1.default.notDeepEqual(other.agreed, seen.agreed);
    // To whom it went is not theirs to see: nothing of it is told.
    const hidden = await marking('takeBackSent', {
        sends: [{ ...SEND, sentTo: null }],
    }).read({ reason: 'Wrong address' });
    strict_1.default.ok(hidden.kind === 'refused');
    strict_1.default.match(hidden.sentence, /so you cannot take it back/u);
    strict_1.default.ok(!JSON.stringify(hidden).includes('Ann'));
});
(0, node_test_1.default)('hidden characters are refused; joiners inside a name are not', () => {
    const says = (sentTo) => document_send_js_1.DocumentSentArguments.safeParse({
        sentOn: '2026-06-03',
        way: 'email',
        sentTo,
    }).success;
    for (const hidden of [
        '\u200b',
        '\u2060',
        '\u00ad',
        '\ufeff',
        '\u3164',
        '\u{e0041}',
        '\u202e',
        '\u0007',
    ]) {
        strict_1.default.ok(!says(hidden), 'alone: ' + JSON.stringify(hidden));
        strict_1.default.ok(!says(`A${hidden}B`), 'inside: ' + JSON.stringify(hidden));
    }
    strict_1.default.ok(!says('\u200d\u200c'));
    strict_1.default.ok(says('\u0645\u06cc\u200c\u062e\u0648\u0627\u0647\u0645'));
    strict_1.default.ok(says('Zoë & Söhne 👩\u200d🔧'));
});
(0, node_test_1.default)('a document taken over is not called unsent, on the page and in the list', () => {
    const carried = { sends: [], carriedIn: true };
    const page = panel({ sending: carried });
    strict_1.default.match(page, /Taken over from your old system; sending is not recorded here\./u);
    strict_1.default.ok(!page.includes('Not sent yet'));
    strict_1.default.match(page, /record that with “Mark as sent”/u);
    // The list says it in the same words, beside "Sent" and "Not sent yet".
    const figure = (0, index_js_1.engineCatalogue)((0, open_item_fixture_js_1.openItemCustomized)().authored).figures.get((0, index_js_1.paperFigureId)(open_item_fixture_js_1.NOTE));
    strict_1.default.ok(figure?.value.kind === 'choice');
    strict_1.default.deepEqual(figure.value.options.map(({ label }) => label), [
        'Not sent yet',
        'Sent',
        'Taken over from your old system; sending is not recorded here',
    ]);
});
(0, node_test_1.default)('a day is offered only when it is the company’s own, and never one before the document', async () => {
    const own = marking('markSent', { day: '2026-06-01' });
    const first = await own.read(null);
    strict_1.default.ok(first.kind === 'ask', JSON.stringify(first));
    strict_1.default.equal(first.starts.sentOn, '2026-06-04');
    strict_1.default.ok(!JSON.stringify(first.hints).includes('By UTC'));
    for (const [sentOn, why] of [
        ['2026-05-31', /before the document’s own date/u],
        ['2026-06-05', /later than today/u],
    ]) {
        const refused = await own.read({ ...SAID, sentOn });
        strict_1.default.ok(refused.kind === 'ask');
        strict_1.default.match(refused.problem, why);
    }
    const none = await marking('markSent', { today: null }).read(null);
    strict_1.default.ok(none.kind === 'ask');
    strict_1.default.equal(none.starts.sentOn, undefined);
    strict_1.default.match(JSON.stringify(none.hints), new RegExp(`By UTC it is ${new Date().toISOString().slice(0, 10)} now`, 'u'));
});
(0, node_test_1.default)('money held for a record is not sent to anybody unless the design says so', () => {
    const issue = catalog((0, open_item_fixture_js_1.compileOpenItems)((0, open_item_fixture_js_1.openItemAuthored)({ posting: true }).authored, (0, open_item_fixture_js_1.openItemAuthored)({ posting: true }).bindings)).operations.find((op) => 'openItem' in op &&
        op.openItem?.bindingVersion === 'openItem.issue/v2' &&
        op.openItem.item.entityId === open_item_fixture_js_1.RECEIPT);
    const { openItem } = issue;
    strict_1.default.ok(openItem?.bindingVersion === 'openItem.issue/v2');
    const held = {
        ...openItem.item,
        posting: {
            ...openItem.item.posting,
            counterRole: {
                ...openItem.item.posting.counterRole,
                allowedRoleIds: [open_item_js_1.HELD_MONEY_ROLE],
                defaultRoleId: open_item_js_1.HELD_MONEY_ROLE,
            },
        },
    };
    strict_1.default.ok(!(0, open_item_js_1.isHeldMoney)(openItem.item));
    strict_1.default.ok((0, open_item_js_1.isHeldMoney)(held));
    const offered = (item) => (0, document_send_operations_js_1.documentSendOperations)([{ ...issue, openItem: { ...openItem, item } }])
        .length;
    strict_1.default.equal(offered(openItem.item), 2);
    strict_1.default.equal(offered(held), 0);
    strict_1.default.equal(offered({ ...held, sending: 'marked' }), 2);
});
