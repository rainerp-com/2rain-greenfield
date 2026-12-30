"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * CONTRACT-DRAFT-1: a printed document the customer signs and the move that
 * waits for it, drafted as members of the one change set that also makes the
 * record type. The record type, its stages and its names are test cases only.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const unbound_permission_acknowledgement_js_1 = require("../../apps/web/scripts/unbound-permission-acknowledgement.js");
const staff_contract_fields_js_1 = require("../../apps/web/src/staff-contract-fields.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const document_templates_js_1 = require("../../packages/compiler/src/document-templates.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const at = (local) => `northstar.app:${local}`;
const authoredPath = (0, node_path_1.resolve)('apps/web/release/app.authored.json');
const base = JSON.parse((0, node_fs_1.readFileSync)(authoredPath, 'utf8'));
const JOB = at('entity.custom_field_jobs');
const set = (patches) => ({ kind: 'changeSet', patches });
function authored(patches) {
    const parsed = (0, index_js_2.parseCustomizationPatch)(set(patches));
    strict_1.default.equal(parsed.status, 'parsed', JSON.stringify(parsed).slice(0, 600));
    const result = (0, index_js_2.applyCustomizationPatches)(base, [parsed.patch], undefined, true);
    strict_1.default.ok(result.status === 'applied', JSON.stringify(result).slice(0, 600));
    return result.authored;
}
/** A record type with an amount, a customer and stages, not yet live. */
const type = [
    {
        kind: 'addRecordType',
        label: 'Field jobs',
        companyOwnership: 'entityOwned',
        fields: [
            { label: 'Name', type: 'text', required: true },
            { label: 'Currency', type: 'currency', required: true },
            {
                label: 'Agreed price',
                type: 'money',
                currency: { kind: 'stored', fieldLabel: 'Currency' },
            },
        ],
    },
    {
        kind: 'addLink',
        entity: JOB,
        target: at('entity.party'),
        label: 'Customer',
        recipientScope: 'tenantShared',
        required: true,
    },
    {
        kind: 'declareLifecycle',
        entity: JOB,
        initial: 'Draft',
        states: [{ label: 'Draft' }, { label: 'Ready' }, { label: 'Agreed' }],
        transitions: [
            { label: 'Prepare', from: 'Draft', to: 'Ready' },
            { label: 'Rework', from: 'Ready', to: 'Draft' },
            { label: 'Agree', from: 'Ready', to: 'Agreed' },
        ],
    },
];
const choice = {
    title: 'Service agreement',
    text: 'We do the work named here for the price named here.',
    fields: ['Name', 'Agreed price', 'Currency'],
    number: 'Name',
    signsAs: 'Customer',
    consentTitle: 'Service agreement consent',
    consentText: 'I agree to the terms of this service agreement.',
    slotName: 'Customer signature',
    action: 'Agree',
};
const definition = authored(type);
const contract = (0, index_js_2.contractMembers)(definition, JOB, choice, 1);
const edited = (edit) => {
    const copy = structuredClone(contract);
    edit(copy);
    return copy;
};
const why = (over, on = definition) => {
    try {
        (0, index_js_2.contractMembers)(on, JOB, { ...choice, ...over }, 1);
    }
    catch (error) {
        return error.message;
    }
    return 'drafted';
};
async function compiledAlone(patches) {
    const parsed = (0, index_js_2.parseCustomizationPatch)(set(patches));
    strict_1.default.equal(parsed.status, 'parsed', JSON.stringify(parsed).slice(0, 600));
    const tip = (0, composed_application_runtime_js_1.parseCompiledApplication)((0, compiled_release_files_js_1.readCompiledRelease)((0, node_path_1.resolve)('apps/web/release/app.compiled'))).application;
    const compiled = await (0, index_js_2.compileInSandbox)({
        acknowledgement: (0, unbound_permission_acknowledgement_js_1.readUnboundPermissionAcknowledgementFor)(authoredPath, 'northstar.app:package.application'),
        base,
        chain: [
            (0, index_js_2.preparePatchForRecording)(parsed.patch),
        ],
        tip: (0, index_js_2.serializeRelease)(tip),
    });
    strict_1.default.equal(compiled.status, 'compiled', JSON.stringify(compiled).slice(0, 800));
}
(0, node_test_1.default)('a record type, its document, signature, sign link and guard compile in one change set', async () => {
    strict_1.default.deepEqual(contract.map((m) => m.kind), index_js_2.CONTRACT_PARTS, 'the contract lacks a part');
    await compiledAlone([...type, ...contract]);
});
(0, node_test_1.default)('the same contract compiles in one change set with a record that books a period', async () => {
    const booked = (0, index_js_2.draftBookedRecord)(base, {
        label: 'Field jobs',
        customer: { target: at('entity.party'), label: 'Customer' },
        booked: { newLabel: 'Vehicles' },
    });
    const members = [
        ...booked.patches.map((m) => m.kind === 'addLink' && m.entity === JOB
            ? { ...m, recipientScope: 'tenantShared' }
            : m),
        type[2],
    ];
    const dated = {
        ...choice,
        // No name and no number: neither is ever chosen for the owner.
        fields: ['Currency', 'Starts at', 'Ends at'],
        number: null,
    };
    const drafted = (0, index_js_2.contractMembers)(authored(members), JOB, dated, 1);
    strict_1.default.ok((0, index_js_2.contractChoice)(drafted), 'nothing waits for the signature');
    strict_1.default.deepEqual((0, index_js_2.contractChoice)([...members, ...drafted]), dated);
    strict_1.default.ok((0, index_js_2.matchesContract)(authored(members), JOB, drafted));
    await compiledAlone([...members, ...drafted]);
});
(0, node_test_1.default)('a contract design always guards the action it names', () => {
    const slot = contract[1];
    strict_1.default.ok((0, index_js_2.contractChoice)(contract), 'nothing waits for the signature');
    strict_1.default.deepEqual(contract.at(-1), {
        kind: 'guardMove',
        entity: JOB,
        action: 'Agree',
        requires: { kind: 'signed', field: slot.fieldId },
    });
    const whole = authored([...type, ...contract]);
    const rules = whole.formulaRules.filter((r) => r.targetId === JOB);
    strict_1.default.deepEqual(rules.map((r) => r.boundOperationIds), [[at('operation.custom_field_jobs_action_agree')]]);
    strict_1.default.match(why({ action: 'Sign off' }) === 'drafted'
        ? refusedWhole({ action: 'Sign off' })
        : why({ action: 'Sign off' }), /Sign off/u);
});
/** An action the stages do not have is refused when the change is applied. */
function refusedWhole(over) {
    const members = (0, index_js_2.contractMembers)(definition, JOB, { ...choice, ...over }, 1);
    const parsed = (0, index_js_2.parseCustomizationPatch)(set([...type, ...members]));
    strict_1.default.ok(parsed.status === 'parsed');
    const result = (0, index_js_2.applyCustomizationPatches)(base, [parsed.patch]);
    strict_1.default.ok(result.status === 'refused');
    return result.message;
}
(0, node_test_1.default)('the choices read back from the change draft the same members again', () => {
    strict_1.default.ok((0, index_js_2.contractChoice)(contract), 'nothing waits for the signature');
    strict_1.default.deepEqual((0, index_js_2.contractChoice)([...type, ...contract]), choice);
    strict_1.default.equal((0, index_js_2.contractConsentRevision)(contract), 1);
    strict_1.default.ok((0, index_js_2.matchesContract)(definition, JOB, contract));
    // Drafted twice, the same bytes: no random ID.
    strict_1.default.equal(JSON.stringify((0, index_js_2.contractMembers)(definition, JOB, choice, 1)), JSON.stringify(contract));
    strict_1.default.equal((0, index_js_2.contractConsentId)(definition, JOB, choice), contract[1].consent.consentId);
    const french = { ...choice, text: '', locale: 'fr-CA' };
    const other = (0, index_js_2.contractMembers)(definition, JOB, french, 7);
    strict_1.default.deepEqual((0, index_js_2.contractChoice)(other), french);
    strict_1.default.equal((0, index_js_2.contractConsentRevision)(other), 7);
    strict_1.default.ok((0, index_js_2.matchesContract)(definition, JOB, other));
    // A change without all four parts holds no contract.
    strict_1.default.equal((0, index_js_2.contractChoice)(type), null);
    for (let at = 0; at < contract.length; at += 1)
        strict_1.default.equal((0, index_js_2.contractChoice)(contract.filter((_, i) => i !== at)), null);
});
(0, node_test_1.default)('other consent words are not admitted', () => {
    const words = edited((m) => {
        m[1].consent.text =
            'I agree to the terms and to any later change of them.';
    });
    strict_1.default.equal((0, index_js_2.matchesContract)(definition, JOB, words, choice), false, 'other consent words');
    const title = edited((m) => {
        m[1].consent.title = 'Something else';
    });
    strict_1.default.equal((0, index_js_2.matchesContract)(definition, JOB, title, choice), false);
});
(0, node_test_1.default)('a contract changed after it was drafted is not admitted', () => {
    strict_1.default.ok((0, index_js_2.contractChoice)(contract), 'nothing waits for the signature');
    const edits = {
        'a field the reviewer is not told about': (m) => {
            m[2].purpose.disclosedFieldIds = [
                at('field.custom_field_jobs_name'),
            ];
        },
        'a longer invitation': (m) => {
            m[2].maximumLifetimeHours = 24;
        },
        'another label for a printed field': (m) => {
            const layout = m[0].layout;
            layout.find((b) => b.kind === 'field').label = 'Reference';
        },
        'a sentence of its own on the guard': (m) => {
            m[3].message = 'Ask the office.';
        },
        'another signer capacity': (m) => {
            m[1].signers[0].capacityLabel = 'Witness';
        },
        'another field as its number': (m) => {
            m[0].identityFieldId = at('field.custom_field_jobs_currency');
        },
    };
    for (const [name, edit] of Object.entries(edits))
        strict_1.default.equal((0, index_js_2.matchesContract)(definition, JOB, edited(edit), choice), false, name);
});
(0, node_test_1.default)('each refusal is one sentence', () => {
    strict_1.default.match(why({ fields: ['Name', 'Colour'] }), /^Field jobs has no field named Colour to print\. It has: .*Name.*\.$/u);
    strict_1.default.equal(why({ fields: ['Name', 'name'] }), 'Print each field once.');
    strict_1.default.match(why({ fields: [] }), /^Choose 1 to 22 fields to print\.$/u);
    strict_1.default.match(why({ title: ' ' }), /^Give the document a name/u);
    strict_1.default.match(why({ text: 'x'.repeat(501) }), /at most 500 characters/u);
    strict_1.default.equal(why({ consentText: ' ' }), 'Write the words the customer agrees to when signing.');
    strict_1.default.match(why({ consentText: 'I agree.' }), /20 to 4000 characters/u);
    strict_1.default.equal(why({}, authored([type[0], type[2]])), 'Signing needs a link from this record type to the customer who signs.');
    strict_1.default.equal(why({}, authored([...type, ...contract])), 'Field jobs already has a document named Service agreement; choose another name.');
});
(0, node_test_1.default)('an amount never prints without its currency, nor a time without its zone', () => {
    strict_1.default.equal(why({ fields: ['Name', 'Agreed price'] }), 'Print Currency too, so that Agreed price says which currency it is in.', 'bare amount');
    let refused = 'zoneless time printed';
    try {
        (0, index_js_2.contractMembers)(base, at('entity.purchase_order'), { ...choice, fields: ['Expected date'] }, 1);
    }
    catch (error) {
        refused = error.message;
    }
    strict_1.default.equal(refused, 'Expected date is kept without a time zone, so it cannot be printed on a contract.', 'zoneless time');
});
/** The fields the customer's link shows, by label. */
const disclosed = (members, on) => {
    const link = members.find((m) => m.kind === 'declareCustomerLink');
    return link.purpose.disclosedFieldIds
        .map((id) => on.fields.find((f) => f.fieldId === id).label)
        .sort();
};
(0, node_test_1.default)('the customer is shown only the fields the owner chose', () => {
    const fields = ['Agreed price', 'Currency'];
    const nameless = (0, index_js_2.contractMembers)(definition, JOB, { ...choice, fields, number: null }, 1);
    strict_1.default.deepEqual(disclosed(nameless, definition), fields, 'a field nobody chose is shown');
    strict_1.default.equal(nameless[0].identityFieldId, null);
    // A number is one of the printed fields, so the list a person confirms is
    // all the customer reads.
    strict_1.default.equal(why({ fields, number: 'Name' }), 'Name is not among the fields to print. Add it, or choose another number for the document, or no number.');
    strict_1.default.equal(why({ number: 'Agreed price' }), 'Agreed price cannot be the document’s number. Choose a printed field that holds text or a whole number, or no number.');
    strict_1.default.equal(why({ number: '' }), 'Choose which printed field is the document’s number, or no number.');
    strict_1.default.deepEqual(disclosed(contract, definition), [
        'Agreed price',
        'Currency',
        'Name',
    ]);
});
(0, node_test_1.default)('only a contract may go without a number', () => {
    const whole = authored([
        ...type,
        ...(0, index_js_2.contractMembers)(definition, JOB, { ...choice, number: null }, 1),
    ]);
    const refusal = (edit) => {
        const copy = structuredClone(whole);
        edit(copy.documentTemplateRevisions.find((r) => String(r.templateId).endsWith('_service_agreement')));
        return (0, document_templates_js_1.compileDocumentTemplates)((0, index_js_1.normalizeApplicationPackage)(copy))
            .message;
    };
    strict_1.default.equal(refusal(() => { }), undefined);
    strict_1.default.equal(refusal((r) => {
        r.documentKind = 'invoice';
    }), 'The issued identity must bind to a selected text or integer field.', 'an invoice without a number');
});
(0, node_test_1.default)('what the customer signs as is chosen, told and read back', () => {
    strict_1.default.ok((0, index_js_2.contractChoice)(contract), 'nothing waits for the signature');
    const signer = (members) => members[1].signers[0].capacityLabel;
    strict_1.default.equal(signer(contract), 'Customer', 'signs as words nobody chose');
    const company = { ...choice, signsAs: 'Authorized representative' };
    const other = (0, index_js_2.contractMembers)(definition, JOB, company, 1);
    strict_1.default.equal(signer(other), 'Authorized representative');
    strict_1.default.deepEqual((0, index_js_2.contractChoice)(other), company);
    strict_1.default.ok((0, index_js_2.matchesContract)(definition, JOB, other));
    strict_1.default.equal(why({ signsAs: ' ' }), 'Say what the customer signs as, in at most 60 characters: such as “Customer” for a private person, or “Authorized representative” for a company.');
    strict_1.default.match((0, index_js_2.contractSentences)('Field jobs', choice).join('\n'), /The customer signs as “Customer”\./u, 'the author is not told what the customer signs as');
});
/** A record type with amounts whose currency is fixed, and one of its own. */
const fixedType = [
    {
        ...type[0],
        fields: [
            ...type[0].fields,
            {
                label: 'Security deposit',
                type: 'money',
                currency: { kind: 'fixed', code: 'USD' },
            },
        ],
    },
    ...type.slice(1),
];
const fixedChoice = { ...choice, fields: ['Name', 'Security deposit'] };
(0, node_test_1.default)('an amount in a fixed currency prints with that currency', () => {
    const on = authored(fixedType);
    const members = (0, index_js_2.contractMembers)(on, JOB, fixedChoice, 1);
    strict_1.default.ok((0, index_js_2.contractChoice)(members), 'nothing waits for the signature');
    const template = members[0];
    strict_1.default.deepEqual(template.layout
        .filter((b) => b.kind === 'field')
        .map((b) => b.label), ['Name', 'Security deposit (USD)'], 'bare fixed amount');
    strict_1.default.equal(template.format.currency, 'USD');
    // Read back with its currency, and still the same bytes.
    strict_1.default.deepEqual((0, index_js_2.contractChoice)(members)?.fields, [
        'Name',
        'Security deposit (USD)',
    ]);
    strict_1.default.ok((0, index_js_2.matchesContract)(on, JOB, members));
});
(0, node_test_1.default)('the approver’s text names all a contract does', () => {
    const members = (0, index_js_2.contractMembers)(authored(fixedType), JOB, fixedChoice, 1);
    const { text } = (0, index_js_2.renderReleaseDiff)({
        diff: { changes: [] },
        from: (0, index_js_1.normalizeApplicationPackage)(structuredClone(base)),
        storage: [],
        to: (0, index_js_1.normalizeApplicationPackage)(authored([...fixedType, ...members])),
    });
    for (const words of [
        'for up to 8 hours.',
        'The PDF shows the company name and Name, Security deposit.',
        'Prints “Name” at the top as the document’s number.',
        'Shows “Security deposit (USD)” from',
        choice.consentText,
        'signs, shown as “Customer”, and signs as “Customer”.',
        'Agree on Field jobs will be refused until “Customer signature” is signed by the customer',
        'Field jobs cannot be edited while it is “Agreed”.',
    ])
        strict_1.default.ok(text.includes(words), `${words} not in:\n${text}`);
    strict_1.default.ok(text.includes(RECEIPT_WORDS), 'the approver is not told what the receipt names');
});
/** What the signed receipt gives the customer besides the chosen fields. */
const RECEIPT_WORDS = 'After signing, the customer can download a signed receipt. The receipt names your company, the kind of record, the customer as your staff wrote them in the record, and the name typed at signing. It names the record by its title only if that field is one the customer is shown, and by its ID otherwise. If the signature is voided, the customer can read who voided it and why.';
(0, node_test_1.default)('a printed field name the PDF cannot show is refused at the draft', () => {
    const on = authored([
        {
            ...type[0],
            fields: [
                ...type[0].fields,
                { label: 'Miejsce us\u0142ugi', type: 'text' },
            ],
        },
        ...type.slice(1),
    ]);
    strict_1.default.equal(why({ fields: ['Name', 'Miejsce us\u0142ugi'] }, on), 'The printed document cannot show the character “\u0142” in “Miejsce us\u0142ugi”. Rename it, or leave it out.', 'an unprintable field name is saved');
    // Only a printed name matters.
    strict_1.default.equal(why({}, on), 'drafted');
});
(0, node_test_1.default)('a name or text the PDF cannot print, or that makes no name of its own, is refused at the draft', () => {
    strict_1.default.equal(why({ text: 'Za\u017c\u00f3\u0142\u0107' }), 'The printed document cannot show the character “\u017c”. Write it another way.');
    strict_1.default.match(why({ title: '\u0414\u043e\u0433\u043e\u0432\u043e\u0440' }), /cannot show the character/u);
    const long = 'Agreement for the work we do at your place';
    strict_1.default.equal(why({ title: `${long} two` }, authored([
        ...type,
        ...(0, index_js_2.contractMembers)(definition, JOB, { ...choice, title: `${long} one` }, 1),
    ])), `Field jobs already has a document whose name starts like ${long} two; choose a name that differs earlier.`);
});
(0, node_test_1.default)('the words a person confirms name the document, the consent, the wait and the typed amounts', () => {
    const words = (0, index_js_2.contractSentences)('Field jobs', choice).join('\n');
    strict_1.default.match(words, /leaves your company.* through a link that works from outside, for up to 8 hours/u, 'the author is not told the document leaves the company');
    strict_1.default.match(words, /It prints: Name, Agreed price, Currency\. Name also stands at the top, as its number\./u);
    strict_1.default.match((0, index_js_2.contractSentences)('Field jobs', { ...choice, number: null }).join('\n'), /It has no number\./u);
    strict_1.default.match(words, /printed as Service agreement/u);
    strict_1.default.ok(words.includes(choice.consentText));
    strict_1.default.match(words, /Agree is refused until Customer signature is signed/u);
    strict_1.default.match(words, /not compared with the published prices/u);
    strict_1.default.ok(words.includes(RECEIPT_WORDS), 'the author is not told what the receipt names');
    strict_1.default.match(words, /Once Agree is done, the fields of the Field jobs can no longer be edited, unless a later action takes the record back to a stage before it or fills in fields itself\./u);
    strict_1.default.ok(!words.includes('only in the first stage'), 'the older limit');
});
(0, node_test_1.default)('the form fragment posts the choice, posts it again unchanged, and has no consent words of its own', () => {
    const blank = (0, staff_contract_fields_js_1.contractFields)('Agree', ['Name', 'Currency'], {});
    strict_1.default.deepEqual([...blank.matchAll(/ name="([^"]+)"/gu)].map((m) => m[1]).sort(), [...staff_contract_fields_js_1.CONTRACT_CONTROLS].sort());
    strict_1.default.match(blank, /<textarea name="designContractConsent"[^>]*><\/textarea>/u, 'the owner writes the consent words');
    strict_1.default.match(blank, /not compared with the published prices/u);
    // No silent default for the number or for what the customer signs as.
    strict_1.default.match(blank, /<option value="" selected>Choose<\/option>/u);
    strict_1.default.match(blank, /<input name="designContractSignsAs"[^>]* value="">/u);
    const none = { ...choice, number: null };
    strict_1.default.deepEqual((0, staff_contract_fields_js_1.staffContractChoice)(Object.fromEntries((0, staff_contract_fields_js_1.staffContractControls)(none)), 'Agree'), none);
    const posted = Object.fromEntries((0, staff_contract_fields_js_1.staffContractControls)(choice));
    strict_1.default.deepEqual((0, staff_contract_fields_js_1.staffContractChoice)(posted, 'Agree'), choice);
    // A browser ends each line of a text box with CRLF.
    strict_1.default.deepEqual((0, staff_contract_fields_js_1.staffContractChoice)({
        ...posted,
        designContractFields: 'Name\r\n\r\nAgreed price\r\nCurrency\r\n',
    }, 'Agree'), choice);
    strict_1.default.equal((0, staff_contract_fields_js_1.staffContractChoice)({}, 'Agree'), null);
    strict_1.default.equal((0, staff_contract_fields_js_1.staffContractChoice)({ ...posted, designContract: '' }, 'Agree'), null);
    strict_1.default.equal((0, staff_contract_fields_js_1.staffContractChoice)({ ...posted, designContract: 'no' }, 'Agree'), 'invalid');
    strict_1.default.equal((0, staff_contract_fields_js_1.staffContractChoice)({ ...posted, designContractTitle: 'x'.repeat(61) }, 'Agree'), 'invalid');
    const drawn = (0, staff_contract_fields_js_1.contractFields)('Agree', ['Name'], {
        ...posted,
        designContractTitle: '"><script>',
    });
    strict_1.default.ok(!drawn.includes('<script>'));
    strict_1.default.ok(drawn.includes(choice.consentText));
});
