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
/**
 * SEND-MAIL-1 in Customize: what "Send by email" writes, what it refuses and
 * in which words, that a design without it keeps its bytes, that an older
 * runtime is refused, whose permission the action has, and that the form and
 * the scripted AI drafter propose the same change.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/compiler/src/index.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const index_js_3 = require("../../packages/customization/src/change-kinds/index.js");
const document_email_offers_js_1 = require("../../packages/customization/src/document-email-offers.js");
const document_email_operations_js_1 = require("../../packages/runtime/src/document-email-operations.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const build_eval_cases_js_1 = require("../agent/build-eval-cases.js");
const helpers_js_1 = require("../compiler/helpers.js");
const document_email_changes_js_1 = require("../helpers/document-email-changes.js");
const document_email_fixture_js_1 = require("../helpers/document-email-fixture.js");
const open_item_fixture_js_1 = require("../helpers/open-item-fixture.js");
const base = JSON.parse((0, node_fs_1.readFileSync)((0, node_path_1.resolve)('apps/web/release/app.authored.json'), 'utf8'));
const apply = (chain, over = base) => customization.applyCustomizationPatches(structuredClone(over), chain.map((input) => {
    const parsed = customization.parseCustomizationPatch(input);
    strict_1.default.equal(parsed.status, 'parsed', JSON.stringify(parsed));
    return parsed.patch;
}));
const plain = (0, open_item_fixture_js_1.openItemCustomized)((0, document_email_fixture_js_1.emailTypes)());
const live = (0, open_item_fixture_js_1.openItemCustomized)([
    ...(0, document_email_fixture_js_1.emailTypes)(),
    (0, document_email_fixture_js_1.noteEmail)(),
    (0, document_email_fixture_js_1.creditEmail)(),
    (0, document_email_changes_js_1.quoteEmail)(),
]);
const refusal = (member, over = plain.authored) => {
    const applied = apply([member], over);
    if (applied.status === 'applied')
        return null;
    const { code, message } = applied;
    strict_1.default.equal(code, 'CUSTOMIZE_DOCUMENT_EMAIL_INVALID');
    return message;
};
const compiled = ({ authored, bindings }) => {
    const result = (0, open_item_fixture_js_1.compileOpenItems)(authored, bindings);
    strict_1.default.ok(result.status === 'compiled', JSON.stringify(result.status === 'compiled' ? '' : result.diagnostics));
    return result;
};
(0, node_test_1.default)('it writes one block and gives nobody a permission', () => {
    for (const key of Object.keys(live.authored))
        if (key !== 'documentEmails')
            strict_1.default.equal((0, index_js_1.canonicalize)(live.authored[key]), (0, index_js_1.canonicalize)(plain.authored[key]), key);
    strict_1.default.deepEqual(live.bindings, plain.bindings);
    strict_1.default.equal(live.authored.documentEmails.length, 3);
});
(0, node_test_1.default)('a design without it keeps its bytes and its reader', () => {
    const off = [open_item_fixture_js_1.NOTE, live.authored.documentEmails[1].entityId, document_email_changes_js_1.EMAIL.quote].map((entity) => ({ kind: 'declareDocumentEmail', entity, remove: 'yes' }));
    const taken = apply(off, live.authored);
    strict_1.default.equal(taken.status, 'applied', JSON.stringify(taken));
    const authored = taken.authored;
    strict_1.default.ok(!('documentEmails' in authored), 'an empty list was left behind');
    strict_1.default.equal(compiled({ ...plain, authored: authored }).releaseRoot, compiled(plain).releaseRoot, 'taking it off does not give back the release of an app without it');
    strict_1.default.ok(!(0, index_js_1.postingOperationReaderFloors)(plain.authored).includes(index_js_1.DOCUMENT_EMAIL_OPERATION_READER));
    strict_1.default.ok(!('documentEmails' in (0, index_js_1.normalizeApplicationPackage)(base)));
});
(0, node_test_1.default)('a design with it asks for a runtime that knows it, and only its catalog says so', () => {
    strict_1.default.deepEqual((0, index_js_1.postingOperationReaderFloors)(live.authored), [
        index_js_1.DOCUMENT_EMAIL_OPERATION_READER,
    ]);
    const payloads = (release) => new Map(release.bundle.releaseManifest.projections.map((p) => [
        String(p.familyId),
        p.artifactRoot,
    ]));
    const [with_, without] = [
        payloads(compiled(live)),
        payloads(compiled(plain)),
    ];
    // No screen, query, stored column or permission of the design differs.
    strict_1.default.deepEqual([...with_]
        .filter(([key, root]) => without.get(key) !== root)
        .map(([key]) => key.split('.').at(-1)), ['agent-discovery', 'operation-catalog', 'storage-transition']);
    const family = index_js_2.PROJECTION_FAMILY_IDS.operationCatalog;
    const { documentEmails, ...rest } = (0, helpers_js_1.projectionPayload)(compiled(live), family);
    strict_1.default.equal(documentEmails.length, 3);
    strict_1.default.equal((0, index_js_1.canonicalize)(rest), (0, index_js_1.canonicalize)((0, helpers_js_1.projectionPayload)(compiled(plain), family)));
});
(0, node_test_1.default)('the action carries the permission of the Issue, or of the action that makes it final', () => {
    const payload = (0, helpers_js_1.projectionPayload)(compiled(live), index_js_2.PROJECTION_FAMILY_IDS.operationCatalog);
    const operations = (0, semantic_operation_gateway_js_1.parsePinnedOperationCatalog)(payload);
    const by = (id) => operations.find((o) => o.operationId === id);
    for (const [entity, gate] of [
        [open_item_fixture_js_1.NOTE, open_item_fixture_js_1.ISSUE_NOTE],
        [document_email_changes_js_1.EMAIL.quote, document_email_changes_js_1.EMAIL.quoteFinal],
    ]) {
        const send = (0, document_email_operations_js_1.documentEmailOf)(operations, entity);
        strict_1.default.equal(send.operationId, `${gate}.send_email`);
        strict_1.default.equal(send.permissionId, by(gate).permissionId);
        strict_1.default.equal(send.confirmation, 'humanRequired');
        strict_1.default.deepEqual(send.excludedRoleKeys, by(gate).excludedRoleKeys);
    }
    strict_1.default.equal((0, document_email_operations_js_1.documentEmailOf)(operations, open_item_fixture_js_1.RECEIPT), null);
    const [, , quote] = [...(0, index_js_1.documentEmailBindings)(payload)].sort((a, b) => a.entityId.localeCompare(b.entityId));
    strict_1.default.equal(quote.issued, false);
    strict_1.default.deepEqual(quote.stateIds, [document_email_changes_js_1.EMAIL.quoteState('offered')]);
});
(0, node_test_1.default)('what does not hold together is refused in words', () => {
    for (const [over, words] of [
        [{ template: undefined }, /Choose the PDF/u],
        [
            { template: document_email_changes_js_1.EMAIL.quoteTemplate },
            /PDF layout of Fee note that is in use/u,
        ],
        [{ address: (0, open_item_fixture_js_1.note)('name') }, /never of the document/u],
        [{ customer: document_email_changes_js_1.EMAIL.quoteClient }, /link from Fee note to the customer/u],
        [
            {
                finalAction: open_item_fixture_js_1.ISSUE_NOTE,
                stages: ['northstar.app:state.custom_fee_note_draft'],
            },
            /has its own Issue/u,
        ],
        [{ subject: 'Fee note {password}' }, /not \{password\}/u],
        [{ words: 'Due {due}' }, /does not say the date it is due/u],
    ])
        strict_1.default.match(String(refusal((0, document_email_fixture_js_1.noteEmail)(over))), words);
    for (const [over, words] of [
        [{ finalAction: undefined, stages: undefined }, /has no Issue/u],
        [{ stages: [document_email_changes_js_1.EMAIL.quoteState('draft')] }, /a new one and a cancelled one/u],
        [{ stages: [] }, /Choose both the action/u],
        [{ finalAction: open_item_fixture_js_1.ISSUE_NOTE }, /action of Quote that makes it final/u],
    ])
        strict_1.default.match(String(refusal((0, document_email_changes_js_1.quoteEmail)(over))), words);
    strict_1.default.match(String(refusal((0, document_email_changes_js_1.quoteEmail)({ entity: 'northstar.app:entity.sales_order' }))), /record type you built/u);
    const hidden = customization.parseCustomizationPatch((0, document_email_fixture_js_1.noteEmail)({ subject: 'Fee note\r\nBcc: x@example.test' }));
    strict_1.default.equal(hidden.status, 'invalid', 'a subject may bring a header');
});
(0, node_test_1.default)('a PDF layout that is taken away takes the sending with it, in words', () => {
    const retired = structuredClone(live.authored);
    retired.documentTemplatePointers.find((p) => p.templateId === document_email_changes_js_1.EMAIL.quoteTemplate).activeRevisionId = null;
    const result = (0, open_item_fixture_js_1.compileOpenItems)(retired, live.bindings);
    strict_1.default.equal(result.status, 'failed');
    strict_1.default.match(JSON.stringify(result), /PDF layout of Quote that is in use/u);
});
(0, node_test_1.default)('the approver reads what leaves the company, to whom, and who may send', () => {
    const words = (0, document_email_offers_js_1.documentEmailChangeSentences)(plain.authored, live.authored).join('\n');
    strict_1.default.match(words, /Adds “Send by email” on Fee note: the PDF “Fee note PDF” leaves the company/u);
    strict_1.default.match(words, /The address comes from “Email” of the Account/u);
    strict_1.default.match(words, /Whoever may issue it may send it, while it is Open or Partially settled or Settled/u);
    strict_1.default.match(words, /Whoever may do “Offer” may send it, while it is Offered/u);
    strict_1.default.match(words, /Nothing is sent without that yes/u);
    strict_1.default.match((0, document_email_offers_js_1.documentEmailChangeSentences)(live.authored, plain.authored).join('\n'), /Takes “Send by email” off Quote/u);
    strict_1.default.deepEqual((0, document_email_offers_js_1.documentEmailChangeSentences)(live.authored, live.authored), []);
});
(0, node_test_1.default)('one address, one subject line, and values that are not read as names', () => {
    for (const good of ['a@b.co', "o'neil+bills@mail.example-shop.test"])
        strict_1.default.ok((0, index_js_1.isEmailAddress)(good), good);
    for (const bad of [
        'a@b',
        'a b@c.test',
        'a@b.test,c@d.test',
        'a@b.test;c@d.test',
        'Ann <a@b.test>',
        'a@b.test\nBcc: c@d.test',
        'a@b.test ',
        '"a b"@c.test',
        'a..b@c.test',
        '@c.test',
        `${'a'.repeat(200)}@c.test`,
    ])
        strict_1.default.ok(!(0, index_js_1.isEmailAddress)(bad), `accepted as one address: ${bad}`);
    const said = {
        to: 'a@b.test',
        toFieldId: document_email_fixture_js_1.ACCOUNT_EMAIL,
        subject: 'Fee note',
        words: 'Hello\n\nBye',
        versionId: '74000000-0000-4000-8000-000000000001',
        digest: 'a'.repeat(64),
        earlier: 0,
        earlierGone: 0,
        standingSend: 0,
        reminder: null,
        owed: null,
        sender: 'noMailService',
    };
    strict_1.default.ok(index_js_1.DocumentEmailArguments.safeParse(said).success);
    for (const over of [
        { subject: 'a\nb' },
        { subject: 'a\u202eb' },
        { words: 'a\u200bb' },
        { words: 'a\rb' },
        { words: ' \n' },
        { bcc: 'c@d.test' },
    ])
        strict_1.default.ok(!index_js_1.DocumentEmailArguments.safeParse({ ...said, ...over }).success, JSON.stringify(over));
    // A customer called "{total}" stays that, and brings nothing else in.
    strict_1.default.equal((0, index_js_1.fillEmailNames)('Hello {customer}: {total}', {
        customer: '{total}',
        total: '40.00',
    }), 'Hello {total}: 40.00');
    strict_1.default.deepEqual((0, index_js_1.emailNamesIn)('{due} {x}'), {
        names: ['due'],
        unknown: ['x'],
    });
});
(0, node_test_1.default)('the builder form and the AI drafter propose the same change', async () => {
    const applied = apply([{ kind: 'changeSet', patches: (0, document_email_changes_js_1.quoteTypes)() }]);
    strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied));
    const targets = customization.customizationTargets((0, index_js_1.normalizeApplicationPackage)(applied.authored));
    const offers = customization.changeKindOffers(index_js_3.documentEmailKind, targets);
    strict_1.default.equal(offers.length, 1, 'a type without a PDF or a customer is offered');
    const member = (0, document_email_changes_js_1.quoteEmail)();
    const input = customization.changeKindFormInput(index_js_3.documentEmailKind, offers[0], {
        template: member.template,
        customer: member.customer,
        address: member.address,
        finalAction: member.finalAction,
        [`stages:${document_email_changes_js_1.EMAIL.quoteState('offered')}`]: 'yes',
        subject: member.subject,
        words: member.words.replaceAll('\n', '\r\n'),
        remove: '',
    });
    strict_1.default.deepEqual(input, member);
    const [built] = customization.changeKindMembers(index_js_3.documentEmailKind, input, targets);
    const scored = build_eval_cases_js_1.BUILD_CASES.find((c) => c.id === 'EM01');
    let step = 0;
    const answers = [
        {
            name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
            input: { kinds: ['declareDocumentEmail'] },
        },
        { name: customization.DRAFT_CUSTOMIZATION_TOOL, input },
    ];
    const model = {
        modelId: 'scripted',
        next() {
            const answer = answers[step++];
            return Promise.resolve({
                text: answer ? '' : 'no tool',
                toolCalls: answer ? [{ id: `c${String(step)}`, ...answer }] : [],
            });
        },
    };
    const result = await customization.draftPatchFromRequest(model, scored.request, targets, { maximumRepairs: 0 });
    strict_1.default.ok('status' in result && result.status === 'parsed', JSON.stringify(result).slice(0, 400));
    strict_1.default.deepEqual(result.patch, built);
    strict_1.default.ok(scored.expect.outcome === 'documentEmail');
    strict_1.default.equal((0, build_eval_cases_js_1.dueDraftProblem)(scored.expect, result.patch), null);
    strict_1.default.notEqual((0, build_eval_cases_js_1.dueDraftProblem)(scored.expect, { ...member, address: undefined }), null);
});
(0, node_test_1.default)('the resolved entry names what the database reads', () => {
    const [entry] = (0, index_js_1.bindDocumentEmails)(live.authored).filter((e) => e.entityId === open_item_fixture_js_1.NOTE);
    strict_1.default.deepEqual(entry.names, {
        number: (0, open_item_fixture_js_1.note)('number'),
        total: (0, open_item_fixture_js_1.note)('total'),
        owed: (0, open_item_fixture_js_1.note)('balance'),
    });
    strict_1.default.equal(entry.currencyFieldId, (0, open_item_fixture_js_1.note)('currency'));
    strict_1.default.equal(entry.issued, true);
});
(0, node_test_1.default)('no product code can choose another sender than the one that sends nothing', () => {
    const sources = (0, node_fs_1.globSync)('{apps,packages}/*/src/**/*.ts').map((file) => [file, (0, node_fs_1.readFileSync)(file, 'utf8')]);
    const found = (pattern) => sources.flatMap(([file, text]) => [...text.matchAll(pattern)].map(([, what]) => `${file.replaceAll('\\', '/')}: ${what.trim()}`));
    // The one sender there is, and it answers "not sent" whatever it gets.
    strict_1.default.deepEqual(found(/(\w+): MailSender = /gu), [
        'packages/runtime/src/mail-sender.ts: NO_MAIL_SERVICE',
    ]);
    strict_1.default.deepEqual(found(/(implements MailSender|as MailSender)/gu), []);
    strict_1.default.deepEqual(found(/(?<!readonly )outcome: ('sent')/gu), []);
    // Each place that names a sender names that one, in code.
    strict_1.default.deepEqual(found(/registerDocumentEmailWork\(\s*([^)\n]*)/gu)
        .filter((at) => !at.startsWith('packages/postgres-provider/'))
        .sort(), [
        'apps/api/src/composition-root.ts: NO_MAIL_SERVICE',
        'apps/api/src/staff-sweeps.ts: NO_MAIL_SERVICE',
    ]);
    strict_1.default.deepEqual(found(/\bsender: ([A-Z_]{4,}|\w+\()/gu).sort(), [
        'apps/api/src/composition-root.ts: NO_MAIL_SERVICE',
        'apps/api/src/pilot-composition-root.ts: NO_MAIL_SERVICE',
        // TICK-ACT-1: reminders of ticked rows, behind the same yes.
        'packages/postgres-provider/src/serving-gateways.ts: NO_MAIL_SERVICE',
    ]);
});
