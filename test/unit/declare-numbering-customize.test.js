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
 * NUMBER-OWN-1 in Customize: what "Number by itself" writes, what it refuses
 * and in which words, what the approver reads, that an app without it keeps
 * its bytes, that an older server refuses a release with it, and that the form
 * and the scripted AI drafter propose the same member.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const called_by_number_js_1 = require("../../packages/canonical-model/src/called-by-number.js");
const field_numbering_js_1 = require("../../packages/canonical-model/src/field-numbering.js");
const own_numbering_js_1 = require("../../packages/customization/src/own-numbering.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const index_js_2 = require("../../packages/customization/src/change-kinds/index.js");
const base = JSON.parse((0, node_fs_1.readFileSync)((0, node_path_1.resolve)('apps/web/release/app.authored.json'), 'utf8'));
const EXAMPLE = 'northstar.app:entity.custom_example';
const recordType = {
    kind: 'addRecordType',
    label: 'Example',
    companyOwnership: 'entityOwned',
    fields: [
        { label: 'Name', type: 'text', required: true },
        { label: 'Old number', type: 'text' },
    ],
};
const member = {
    kind: 'declareNumbering',
    entity: EXAMPLE,
    label: 'Example number',
    prefix: 'EX',
    start: '0101',
    earlier: 'inOrder',
    name: 'yes',
};
const parse = (input) => {
    const parsed = customization.parseCustomizationPatch(input);
    strict_1.default.equal(parsed.status, 'parsed', JSON.stringify(parsed));
    return parsed.patch;
};
const apply = (chain) => customization.applyCustomizationPatches(base, chain.map(parse));
function withExample() {
    const applied = apply([recordType]);
    strict_1.default.equal(applied.status, 'applied');
    return applied.authored;
}
const FIELD = 'northstar.app:field.custom_example_example_number';
const OLD = 'northstar.app:field.custom_example_old_number';
const authoredOf = (chain) => {
    const applied = apply(chain);
    strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied));
    return applied.authored;
};
const sentence = (chain) => {
    const refused = apply(chain);
    strict_1.default.equal(refused.status, 'refused', JSON.stringify(refused).slice(0, 300));
    strict_1.default.equal(refused.code, 'CUSTOMIZE_NUMBERING_INVALID');
    return refused.message;
};
const fieldOf = (authored, id) => authored.fields.find((f) => f.fieldId === id);
(0, node_test_1.default)('it numbers a new field, counted per company, that no form asks for', () => {
    const authored = authoredOf([recordType, member]);
    strict_1.default.deepEqual(fieldOf(authored, FIELD).numbering, {
        kind: 'documentSequence',
        sequenceId: 'northstar.app:sequence.custom_example_example_number',
        prefix: 'EX',
        minimumDigits: 4,
        start: 101,
        scope: 'legalEntity',
        earlier: 'inOrder',
    });
    strict_1.default.deepEqual(fieldOf(authored, FIELD).businessKey, { scope: 'company' });
    const form = authored.surfaces.find((s) => s.surfaceId === 'northstar.app:surface.custom_example_form');
    strict_1.default.doesNotMatch(JSON.stringify(form), /example_number/u);
    // Called by its number: the first name key, the first column of its list.
    strict_1.default.deepEqual((0, own_numbering_js_1.nameKeys)(authored, EXAMPLE), [
        FIELD,
        'northstar.app:field.custom_example_name',
    ]);
    const { columns } = authored.surfaces.find((s) => s.surfaceId === 'northstar.app:surface.custom_example_list').list;
    strict_1.default.deepEqual(columns.filter((c) => c.role === 'title').map((c) => c.field), [FIELD]);
    strict_1.default.equal(columns[0].field, FIELD);
});
(0, node_test_1.default)('no built-in type is called by a number because it is found by one', () => {
    for (const { entityId } of base.entities)
        strict_1.default.equal((0, called_by_number_js_1.calledByNumber)(base, entityId), undefined, entityId);
    strict_1.default.ok(base.queries.some((query) => (query.resolveMatchKeys ?? []).some((key) => String(key.matchKeyId).endsWith('_number'))), 'the application has a type found by its number');
    strict_1.default.equal((0, called_by_number_js_1.calledByNumber)(authoredOf([recordType]), EXAMPLE), undefined, 'a type nobody asked this for is called by a number');
    strict_1.default.deepEqual((0, called_by_number_js_1.calledByNumber)(authoredOf([recordType, member]), EXAMPLE), {
        numberFieldId: FIELD,
        nameFieldId: 'northstar.app:field.custom_example_name',
    });
});
(0, node_test_1.default)('a field people typed in keeps its shape, and a shared type has one series', () => {
    const typed = {
        kind: 'declareNumbering',
        entity: EXAMPLE,
        numberField: OLD,
        prefix: 'J',
        start: '1',
    };
    const authored = authoredOf([recordType, typed]);
    const { numbering, ...field } = fieldOf(authored, OLD);
    strict_1.default.deepEqual(field, fieldOf(authoredOf([recordType]), OLD));
    strict_1.default.equal(numbering.scope, 'legalEntity');
    strict_1.default.equal(numbering.earlier, undefined);
    const shared = authoredOf([
        { ...recordType, companyOwnership: 'tenantShared' },
        typed,
    ]);
    strict_1.default.equal(fieldOf(shared, OLD).numbering.scope, 'tenant');
});
(0, node_test_1.default)('taking it off gives the field back to people and keeps the name; an app without it keeps its bytes', () => {
    const off = authoredOf([
        recordType,
        member,
        { kind: 'declareNumbering', entity: EXAMPLE, remove: 'yes' },
    ]);
    strict_1.default.equal(fieldOf(off, FIELD).numbering, undefined);
    const plain = authoredOf([recordType]);
    strict_1.default.doesNotMatch((0, index_js_1.canonicalize)(plain), /"scope":"legalEntity"/u);
    strict_1.default.equal((0, field_numbering_js_1.declaresOwnNumbering)(plain), false);
    // The orders and receipts of the application number as they always did.
    strict_1.default.equal((0, field_numbering_js_1.declaresOwnNumbering)(base), false);
    strict_1.default.ok(!(0, index_js_1.postingOperationReaderFloors)((0, index_js_1.normalizeApplicationPackage)(plain)).includes(field_numbering_js_1.OWN_NUMBERING_OPERATION_READER));
    strict_1.default.ok((0, index_js_1.postingOperationReaderFloors)((0, index_js_1.normalizeApplicationPackage)(authoredOf([recordType, member]))).includes(field_numbering_js_1.OWN_NUMBERING_OPERATION_READER));
});
(0, node_test_1.default)('it refuses in words what it cannot do', () => {
    const one = (more) => sentence([recordType, { ...member, ...more }]);
    strict_1.default.match(one({ prefix: undefined }), /Give the letters the number starts with and the first number/u);
    strict_1.default.match(one({ start: '0000' }), /The first number is 1 or higher/u);
    strict_1.default.match(one({ numberField: OLD }), /or name a new one, not both/u);
    strict_1.default.match(one({
        label: undefined,
        numberField: 'northstar.app:field.custom_example_gone',
    }), /Choose one of the listed text fields of Example/u);
    strict_1.default.match(one({ label: 'Old number' }), /Example already has a field called “Old number”/u);
    strict_1.default.match(one({ earlier: 'keep' }), /the ones that are there already need one too/u);
    strict_1.default.match(sentence([
        recordType,
        { kind: 'declareNumbering', entity: EXAMPLE, remove: 'yes' },
    ]), /Example is not numbered by itself/u);
    strict_1.default.match(sentence([recordType, member, { ...member, name: undefined }]), /already numbered by itself from EX-0101/u);
    strict_1.default.match(sentence([
        recordType,
        member,
        { ...member, label: undefined, numberField: OLD },
    ]), /already numbered in “Example number”/u);
    for (const prefix of ['j', '1A', 'V', 'TOOLONGXX'])
        strict_1.default.equal(customization.parseCustomizationPatch({ ...member, prefix }).status, 'invalid', prefix);
});
(0, node_test_1.default)('lines and a field that a button fills are not numbered', () => {
    const lines = {
        kind: 'addLineTable',
        entity: EXAMPLE,
        label: 'Lines',
        fields: [{ label: 'Task', type: 'text', required: true }],
    };
    strict_1.default.match(sentence([recordType, lines, { ...member, entity: `${EXAMPLE}_lines` }]), /are lines of another record/u);
    const button = [
        { ...recordType, label: 'Source' },
        {
            kind: 'addLink',
            entity: EXAMPLE,
            target: 'northstar.app:entity.custom_source',
            label: 'Source',
            required: false,
        },
        {
            kind: 'declareDocumentGeneration',
            schemaVersion: 'v6',
            label: 'Make example',
            source: 'northstar.app:entity.custom_source',
            target: {
                kind: 'create',
                entity: EXAMPLE,
                backLink: 'northstar.app:relation.custom_example_source',
                header: [
                    {
                        from: 'northstar.app:field.custom_source_name',
                        to: 'northstar.app:field.custom_example_name',
                    },
                    {
                        from: 'northstar.app:field.custom_source_old_number',
                        to: OLD,
                    },
                ],
                repeat: 'once',
            },
        },
    ];
    strict_1.default.match(sentence([
        recordType,
        ...button,
        { ...member, label: undefined, name: undefined, numberField: OLD },
    ]), /“Make example” fills “Old number” or asks for it, so the number cannot stand there/u);
});
(0, node_test_1.default)('the approver reads which numbers come, what old records get, and what taking it off means', () => {
    const words = (before, after) => (0, own_numbering_js_1.numberingChangeSentences)(authoredOf(before), authoredOf(after)).join('\n');
    const added = words([recordType], [recordType, member]);
    strict_1.default.match(added, /the next record gets EX-0101, then EX-0102\./u);
    strict_1.default.match(added, /two companies may have the same one/u);
    strict_1.default.match(added, /keep none until somebody who may edit them presses “Give numbers” on their list, for one company at a time\./u);
    strict_1.default.match(added, /an older record can get a higher number than a newer/u);
    strict_1.default.match(added, /Bring in old Example records with their numbers/u);
    strict_1.default.match(added, /“Name” stays on the page, still finds them/u);
    const typed = words([recordType], [
        recordType,
        {
            ...member,
            label: undefined,
            name: undefined,
            earlier: 'keep',
            numberField: OLD,
        },
    ]);
    strict_1.default.match(typed, /stays as it is, also when two records have the same/u);
    strict_1.default.match(typed, /have no number stay without one/u);
    const off = words([recordType, member], [
        recordType,
        member,
        { kind: 'declareNumbering', entity: EXAMPLE, remove: 'yes' },
    ]);
    strict_1.default.match(off, /Every number already given stays in “Example number”/u);
    strict_1.default.match(off, /can be given a second time/u);
    // Nothing is said where nothing changes.
    strict_1.default.equal(words([recordType, member], [recordType, member]), '');
    strict_1.default.equal(words([], [recordType]), '');
});
(0, node_test_1.default)('a first number that is taken is refused, with the next free one', () => {
    const numbering = {
        kind: 'documentSequence',
        sequenceId: 'x',
        prefix: 'J',
        minimumDigits: 4,
        start: 101,
        scope: 'legalEntity',
    };
    strict_1.default.equal((0, own_numbering_js_1.startProblem)('No', numbering, []), null);
    strict_1.default.equal((0, own_numbering_js_1.startProblem)('No', numbering, [100n, 7n]), null);
    strict_1.default.match((0, own_numbering_js_1.startProblem)('No', numbering, [3n, 150n]), /J-0150 is already in “No”.*cannot start at J-0101\. Start at 0151 or higher/u);
    strict_1.default.match((0, own_numbering_js_1.startProblem)('No', numbering, [12345678901234567890n]), /no number can follow it\. Choose other letters than J/u);
    // Whoever drafts it may know one company and not the other.
    const several = (0, own_numbering_js_1.startProblem)('No', numbering, [3n, 150n], true);
    strict_1.default.match(several, /A number from J-0101 on is already in “No” in one of your companies.*Choose a higher first number or other letters than J\./u);
    strict_1.default.doesNotMatch(several, /15[01]/u, 'it tells another company’s number');
    strict_1.default.match((0, own_numbering_js_1.startProblem)('No', { ...numbering, scope: 'tenant' }, [150n], true), /J-0150 is already/u);
    // Given by an action and written over since: no record shows it any more.
    strict_1.default.match((0, own_numbering_js_1.startProblem)('No', numbering, [3n], false, [150n]), /J-0150 was given in “No” before, and no number is given a second time.*Start at 0151 or higher, or choose other letters\./u);
    strict_1.default.match((0, own_numbering_js_1.startProblem)('No', numbering, [160n], false, [150n]), /J-0160 is already in “No”/u);
    strict_1.default.match((0, own_numbering_js_1.startProblem)('No', numbering, [3n], true, [150n]), /^A number from J-0101 on was given in “No” in one of your companies/u);
});
(0, node_test_1.default)('the approver reads what does not count and what only the digits change', () => {
    const typed = {
        kind: 'declareNumbering',
        entity: EXAMPLE,
        numberField: OLD,
        prefix: 'J',
        start: '0101',
    };
    // Written by the service, at the member it belongs to; never by its author.
    const sent = { ...typed, notCounted: 99 };
    strict_1.default.deepEqual((0, own_numbering_js_1.withNotCounted)(sent, new Map()), typed);
    const set = { kind: 'changeSet', patches: [recordType, sent] };
    strict_1.default.deepEqual((0, own_numbering_js_1.withNotCounted)(set, new Map([[EXAMPLE, 12]])).patches, [
        recordType,
        { ...typed, notCounted: 12 },
    ]);
    strict_1.default.equal((0, own_numbering_js_1.withNotCounted)(recordType, new Map([[EXAMPLE, 12]])), recordType);
    const words = (before, after) => (0, own_numbering_js_1.numberingChangeSentences)(authoredOf(before), authoredOf(after)).join('\n');
    strict_1.default.match(words([recordType], [recordType, { ...typed, notCounted: 12 }]), /12 records have something else in “Old number” than J-, then digits \(for example J0101 or J 0101\)\. They stay as they are and do not count/u);
    strict_1.default.doesNotMatch(words([recordType], [recordType, typed]), /not count/u);
    strict_1.default.match(words([recordType, typed], [recordType, typed, { ...typed, start: '101' }]), /written with at least 3 digits from now on, for example J-101 and not J-0101\. The numbers already given stay/u);
    // Numbered alike with another count is not a change.
    strict_1.default.match(sentence([recordType, typed, { ...typed, notCounted: 3 }]), /already numbered by itself from J-0101/u);
});
(0, node_test_1.default)('another field is numbered later, and the type is called by that one', () => {
    const off = { kind: 'declareNumbering', entity: EXAMPLE, remove: 'yes' };
    const again = {
        ...member,
        label: 'New number',
        prefix: 'N',
    };
    const authored = authoredOf([recordType, member, off, again]);
    const next = 'northstar.app:field.custom_example_new_number';
    strict_1.default.deepEqual((0, own_numbering_js_1.nameKeys)(authored, EXAMPLE), [
        next,
        FIELD,
        'northstar.app:field.custom_example_name',
    ]);
    strict_1.default.deepEqual((0, called_by_number_js_1.calledByNumber)(authored, EXAMPLE), {
        numberFieldId: next,
        nameFieldId: 'northstar.app:field.custom_example_name',
    });
    // The whole design is read as a release reads it.
    (0, index_js_1.normalizeApplicationPackage)(authored);
    strict_1.default.match((0, own_numbering_js_1.numberingChangeSentences)(authoredOf([recordType, member, off]), authored).join('\n'), /called by their number from now on.*“Name” stays on the page/u);
});
(0, node_test_1.default)('a field a move asks for is not numbered', () => {
    const lifecycle = {
        kind: 'declareLifecycle',
        entity: EXAMPLE,
        initial: 'New',
        states: [{ label: 'New' }, { label: 'Accepted', role: 'success' }],
        transitions: [{ label: 'Accept', from: 'New', to: 'Accepted' }],
    };
    const approval = {
        kind: 'requireApproval',
        entity: EXAMPLE,
        action: 'Accept',
        argumentFields: [OLD],
    };
    const typed = {
        kind: 'declareNumbering',
        entity: EXAMPLE,
        numberField: OLD,
        prefix: 'J',
        start: '1',
    };
    strict_1.default.match(sentence([recordType, lifecycle, approval, typed]), /“Accept” fills “Old number” or asks for it, so the number cannot stand there/u);
    // The other way round the move is refused.
    const after = apply([recordType, lifecycle, typed, approval]);
    strict_1.default.equal(after.status, 'refused');
    strict_1.default.match(after.message, /“Old number” is numbered by itself, so “Accept” cannot ask for it\./u);
});
(0, node_test_1.default)('an older server refuses the release instead of counting two companies as one', () => {
    // What a runtime without this packet accepts in an assigned field.
    const known = [
        'classification',
        'fieldId',
        'kind',
        'minimumDigits',
        'prefix',
        'sequenceId',
        'start',
    ];
    const written = Object.keys(fieldOf(authoredOf([recordType, member]), FIELD).numbering);
    strict_1.default.ok(written.some((key) => !known.includes(key)));
});
(0, node_test_1.default)('declareNumbering refuses a record type the owner did not build', () => {
    const firstParty = String(base.entities.find((e) => !customization.isTenantId(String(e.entityId))).entityId);
    const refused = apply([{ ...member, entity: firstParty }]);
    strict_1.default.equal(refused.status, 'refused');
    strict_1.default.equal(refused.code, 'CUSTOMIZE_NUMBERING_INVALID');
});
(0, node_test_1.default)('declareNumbering: the builder form and the AI drafter propose the same member', async () => {
    const definition = (0, index_js_1.normalizeApplicationPackage)(withExample());
    const targets = customization.customizationTargets(definition);
    const offers = customization.changeKindOffers(index_js_2.numberingKind, targets);
    const index = offers.findIndex((o) => o.entityId === EXAMPLE);
    strict_1.default.ok(index >= 0, 'the builder offers the record type');
    const input = customization.changeKindFormInput(index_js_2.numberingKind, offers[index], {
        label: 'Example number',
        prefix: 'EX',
        start: '0101',
        earlier: 'inOrder',
        name: 'yes',
        numberField: '',
        remove: '',
    });
    // SMALL-GAPS-275: no action ticked, so its first save gives the number.
    strict_1.default.deepEqual(input, { ...member, onMoves: [] });
    const [built] = customization.changeKindMembers(index_js_2.numberingKind, input, targets);
    const seen = [];
    const answers = [
        {
            name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
            input: { kinds: ['declareNumbering'] },
        },
        { name: customization.DRAFT_CUSTOMIZATION_TOOL, input },
    ];
    const model = {
        modelId: 'declare-numbering',
        next(request) {
            seen.push(request);
            const answer = answers[seen.length - 1];
            return Promise.resolve({
                text: answer ? '' : 'no tool',
                toolCalls: answer ? [{ id: `c${String(seen.length)}`, ...answer }] : [],
            });
        },
    };
    const result = await customization.draftPatchFromRequest(model, 'Add an example number by itself', targets, { maximumRepairs: 0 });
    strict_1.default.ok('status' in result && result.status === 'parsed', JSON.stringify(result).slice(0, 400));
    strict_1.default.deepEqual(result.patch, built);
});
