import { isDeepStrictEqual } from 'node:util';
import { unprintableInPdf } from '../../canonical-model/src/documents.js';
import { applyCustomizationPatches } from './apply.js';
import { slug } from './apply/shared.js';
import { catalogDefinition } from './document-generation-draft.js';
import { DEFAULT_TEMPLATE_DATE_STYLE, templatePatchFromForm, } from './document-template-draft.js';
import { parseCustomizationPatch, } from './patch.js';
import { CONSENT_LOCALES, draftSignatureSlot, resolveSignatureSlot, } from './signature-slot-draft.js';
import { RECEIPT_NAMES } from './signed-terms.js';
import { documentOffers } from './targets.js';
/** What a contract is made of, in the order the members are drafted. */
export const CONTRACT_PARTS = [
    'addDocumentTemplateRevision',
    'addDocumentField',
    'declareCustomerLink',
    'guardMove',
];
export const CONTRACT_TEXT_LIMIT = 500;
/** With the heading and the text this fills the 24 blocks of a template. */
export const CONTRACT_FIELD_LIMIT = 22;
const NAME_LIMIT = 60;
/** How long the customer's link stays open once a person sends it. */
const LINK_HOURS = 8;
/** The currencies a template's own format can name. */
const TEMPLATE_CURRENCIES = ['CAD', 'USD', 'EUR', 'GBP'];
const sentence = (text) => {
    throw new Error(text);
};
const named = (value, what) => {
    const name = value.trim();
    if (!name || name.length > NAME_LIMIT || !/[\p{L}\p{N}]/u.test(name))
        return sentence(`Give ${what} a name of at most ${String(NAME_LIMIT)} characters.`);
    return name;
};
const same = (a, b) => a.trim().toLocaleLowerCase() === b.trim().toLocaleLowerCase();
/** The offers of a design not yet live: its catalog, as a release lists it. */
const targetsOf = (authored) => documentOffers(catalogDefinition(authored));
/** The document template, with IDs a rebuild derives again. */
function templateMember(definition, entityId, choice) {
    const target = targetsOf(definition).documentTemplateTargets?.find((t) => t.entityId === entityId);
    if (!target)
        return sentence('A contract needs a record type with its own page and a name to print.');
    const title = named(choice.title, 'the document');
    const text = choice.text.trim();
    // Refused here, not when somebody presses Generate PDF on a live record.
    const unprintable = unprintableInPdf(title) ?? unprintableInPdf(text);
    if (unprintable !== null)
        return sentence(`The printed document cannot show the character “${unprintable}”. Write it another way.`);
    if (text.length > CONTRACT_TEXT_LIMIT)
        return sentence(`The printed text can be at most ${String(CONTRACT_TEXT_LIMIT)} characters; it has ${String(text.length)}.`);
    if (!choice.fields.length || choice.fields.length > CONTRACT_FIELD_LIMIT)
        return sentence(`Choose 1 to ${String(CONTRACT_FIELD_LIMIT)} fields to print.`);
    // One query prints the whole document; the record's own page reads it.
    const query = target.queries[0];
    const listed = query.fields;
    const entity = definition.entities.find((e) => e.entityId === entityId);
    const amounts = (entity?.reportSource?.amounts ??
        []);
    const currencyOf = (fieldId) => amounts.find((a) => a.fieldId === fieldId)?.currency;
    // The renderer prints an exact amount as a bare number, so one in a fixed
    // currency carries that currency in its printed name.
    const fixedCode = (fieldId) => {
        const currency = currencyOf(fieldId);
        return currency?.kind === 'fixed' ? currency.currencyCode : undefined;
    };
    const printedName = (field) => {
        const code = fixedCode(field.fieldId);
        return code && !field.label.endsWith(`(${code})`)
            ? `${field.label} (${code})`
            : field.label;
    };
    const printed = choice.fields.map((label) => {
        // A saved change states the printed name, a form the field's own.
        const own = listed.filter((f) => same(f.label, label));
        const found = own.length
            ? own
            : listed.filter((f) => same(printedName(f), label));
        if (found.length !== 1)
            return sentence(found.length
                ? `${target.label} has more than one field named ${label.trim()}, so it cannot be chosen by name.`
                : `${target.label} has no field named ${label.trim()} to print. It has: ${listed.map((f) => f.label).join(', ')}.`);
        return found[0];
    });
    if (new Set(printed.map((f) => f.fieldId)).size !== printed.length)
        return sentence('Print each field once.');
    // An amount in the record's own currency prints as a bare number, so the
    // currency has to stand on the document too.
    for (const field of printed) {
        const currency = currencyOf(field.fieldId);
        if (currency?.kind !== 'stored' ||
            printed.some((f) => f.fieldId === currency.fieldId))
            continue;
        const label = listed.find((f) => f.fieldId === currency.fieldId)?.label;
        return sentence(`Print ${label ?? 'the currency'} too, so that ${field.label} says which currency it is in.`);
    }
    const fixed = printed.flatMap((f) => {
        const type = definition.fields.find((d) => d.fieldId === f.fieldId)?.fieldType;
        const code = type?.kind === 'moneyFieldType'
            ? type.currencyCode
            : fixedCode(f.fieldId);
        return TEMPLATE_CURRENCIES.some((c) => c === code) ? [String(code)] : [];
    });
    // A date-time saved with its own zone prints in it; one without would print
    // in a zone nobody chose.
    const zoned = (definition.dateTimeFields ?? []);
    const loose = printed.find((f) => f.kind === 'dateTimeFieldType' &&
        !zoned.some((d) => d.fieldId === f.fieldId));
    if (loose)
        return sentence(`${loose.label} is kept without a time zone, so it cannot be printed on a contract.`);
    const number = numberField(choice.number, printed);
    const at = (fieldId) => `${query.queryId}/${fieldId}`;
    const drafted = templatePatchFromForm({
        label: title,
        documentKind: 'contract',
        identity: at(number?.fieldId ?? ''),
        heading: title,
        body: text,
        ...Object.fromEntries(printed.map((f, i) => [`field_${String(i)}`, at(f.fieldId)])),
        locale: choice.locale ?? 'en-CA',
        timeZone: 'UTC',
        currency: fixed[0] ?? 'CAD',
        dateStyle: DEFAULT_TEMPLATE_DATE_STYLE,
        numberGrouping: 'on',
        pageSize: 'LETTER',
        pageNumbers: 'on',
    }, target);
    const [namespace, local] = entityId.split(':entity.');
    const stem = `custom_${local}_${slug(title)}`;
    const templateId = `${namespace}:template.${stem}`;
    // An ID keeps the first 40 characters of a name, so two names can share one.
    const taken = (definition.documentTemplateRevisions ?? []).filter((r) => r.templateId === templateId);
    if (taken.length)
        return sentence(taken.some((r) => same(String(r.label), title))
            ? `${target.label} already has a document named ${title}; choose another name.`
            : `${target.label} already has a document whose name starts like ${title}; choose a name that differs earlier.`);
    // The form gives a revision a random ID; a random ID cannot be rebuilt.
    return {
        ...drafted,
        layout: drafted.layout.map((block) => block.kind === 'field' ? { ...block, label: printedName(block) } : block),
        templateId,
        revisionId: `${namespace}:revision.${stem}_1`,
    };
}
/** The printed field that is the document's number, or null for none. It is
 * always one of the printed ones: the customer's link shows every field the
 * template reads, and the owner is told only of those it prints. */
function numberField(number, printed) {
    if (number === null)
        return null;
    if (!number.trim())
        return sentence('Choose which printed field is the document’s number, or no number.');
    const found = printed.find((f) => same(f.label, number));
    if (!found)
        return sentence(`${number.trim()} is not among the fields to print. Add it, or choose another number for the document, or no number.`);
    if (found.kind !== 'textFieldType' && found.kind !== 'integerFieldType')
        return sentence(`${found.label} cannot be the document’s number. Choose a printed field that holds text or a whole number, or no number.`);
    return found;
}
/** Everything a contract is drafted from, over the design with its document. */
function prepared(definition, entityId, choice) {
    const template = templateMember(definition, entityId, choice);
    const parsed = parseCustomizationPatch(template);
    if (parsed.status !== 'parsed')
        return sentence(parsed.status === 'invalid' ? parsed.issues.join('; ') : parsed.message);
    const result = applyCustomizationPatches(definition, [parsed.patch], undefined, true);
    if (result.status !== 'applied')
        return sentence(result.message);
    const authored = result.authored;
    const targets = targetsOf(authored);
    const { consentTitle, consentText } = choice;
    // No default words: the owner says what the customer agrees to.
    if (!consentText.trim())
        return sentence('Write the words the customer agrees to when signing.');
    const signsAs = choice.signsAs.trim();
    if (!signsAs || signsAs.length > NAME_LIMIT)
        return sentence(`Say what the customer signs as, in at most ${String(NAME_LIMIT)} characters: such as “Customer” for a private person, or “Authorized representative” for a company.`);
    const slot = {
        kind: 'addSignatureSlot',
        entityId,
        revisionId: template.revisionId,
        label: named(choice.slotName, 'the signature'),
        consentTitle: named(consentTitle, 'the consent'),
        consentText: consentText.trim(),
        capacityLabel: signsAs,
        maximumLifetimeHours: LINK_HOURS,
    };
    if (!targets.signatureTargets?.some((t) => t.entityId === entityId))
        return sentence('Signing needs a link from this record type to the customer who signs.');
    return { template: parsed.patch, authored, targets, slot };
}
/** The consent whose next revision the caller asks the server for. */
export function contractConsentId(definition, entityId, choice) {
    const { authored, targets, slot } = prepared(definition, entityId, choice);
    return resolveSignatureSlot(authored, targets.signatureTargets ?? [], slot)
        .ids.consentId;
}
/**
 * The members of a contract on a record type of `definition`, which already
 * holds that type, its customer link and its stages (the change so far,
 * applied). Throws the sentence to show when it cannot be drafted.
 * `consentRevision` is the server's next one, never chosen here.
 */
export function contractMembers(definition, entityId, choice, consentRevision) {
    const { template, authored, targets, slot } = prepared(definition, entityId, choice);
    const signature = draftSignatureSlot(authored, targets.signatureTargets ?? [], targets.customerLinkTargets ?? [], slot, consentRevision);
    const field = signature.patches[0].fieldId;
    return [
        template,
        ...signature.patches,
        {
            kind: 'guardMove',
            entity: entityId,
            action: named(choice.action, 'the action that waits'),
            requires: { kind: 'signed', field },
        },
    ];
}
/** The contract's own members of a change, found by kind; null if one of the
 * four is missing or there are two of one. */
function contractParts(members) {
    const all = members;
    const one = (list) => list.length === 1 ? list[0] : undefined;
    const template = one(all.filter((m) => m.kind === 'addDocumentTemplateRevision' &&
        m.documentKind === 'contract'));
    const slot = one(all.filter((m) => m.kind === 'addDocumentField' && m.type === 'signature'));
    const link = one(all.filter((m) => m.kind === 'declareCustomerLink' &&
        m.purpose?.kind === 'sign'));
    const guard = one(all.filter((m) => m.kind === 'guardMove' &&
        m.requires?.kind === 'signed'));
    return template && slot && link && guard
        ? { template, slot, link, guard }
        : null;
}
/** The choices a change's contract states, or null when it holds none. What is
 * read here is not trusted: the caller drafts it again and compares. */
export function contractChoice(members) {
    const parts = contractParts(members);
    if (!parts)
        return null;
    const { template, slot, guard } = parts;
    const layout = template.layout;
    const consent = slot.consent;
    const signer = slot.signers[0];
    const printed = layout.filter((b) => b.kind === 'field');
    const number = template.identityFieldId;
    const locale = CONSENT_LOCALES.find((l) => l === template.format.locale);
    return {
        title: String(template.label),
        text: String(layout.find((b) => b.kind === 'text')?.text ?? ''),
        fields: printed.map((b) => String(b.label)),
        // One that is not printed has no name here and is never drafted again.
        number: number === null
            ? null
            : String(printed.find((b) => b.fieldId === number)?.label ?? number),
        signsAs: String(signer?.capacityLabel ?? ''),
        consentTitle: String(consent.title),
        consentText: String(consent.text),
        slotName: String(slot.label),
        action: String(guard.action),
        ...(locale && locale !== 'en-CA' && { locale }),
    };
}
/** The consent revision a change's contract publishes, for its rebuild. */
export function contractConsentRevision(members) {
    const consent = contractParts(members)?.slot.consent;
    return typeof consent?.revision === 'number' ? consent.revision : null;
}
/**
 * Whether `members` are exactly the contract `choice` drafts on `entityId`:
 * the printed text and fields, the consent words, who signs and what waits.
 */
export function matchesContract(definition, entityId, members, choice = contractChoice(members)) {
    const revision = contractConsentRevision(members);
    if (!choice || revision === null)
        return false;
    try {
        const expected = contractMembers(definition, entityId, choice, revision);
        return isDeepStrictEqual(expected, members);
    }
    catch {
        return false;
    }
}
/** What a contract does, in the words its author confirms. The approver reads
 * the compiled change instead (`renderReleaseDiff`). */
export function contractSentences(typeLabel, choice) {
    const [title, action] = [choice.title.trim(), choice.action.trim()];
    return [
        `Each of the ${typeLabel} can be printed as ${title}. It prints: ${choice.fields.map((f) => f.trim()).join(', ')}. ${choice.number === null ? 'It has no number.' : `${choice.number.trim()} also stands at the top, as its number.`}`,
        `${title} leaves your company: a person sends it from the record, and the customer reads all of it, with your company’s name, through a link that works from outside, for up to ${String(LINK_HOURS)} hours.`,
        `The customer signs as “${choice.signsAs.trim()}”. These words stay on the receipt. When signing, they agree to “${choice.consentTitle.trim()}”: ${choice.consentText.trim()}`,
        `${action} is refused until ${choice.slotName.trim()} is signed on a document made from the record as it is then. A voided signature does not count.`,
        `After signing, the customer can download a signed receipt. ${RECEIPT_NAMES}`,
        `Once ${action} is done, the fields of the ${typeLabel} can no longer be edited, unless a later action takes the record back to a stage before it or fills in fields itself. An edit made between signing and ${action} asks for a new signature.`,
        'Amounts on the document are the ones a person typed on the record. They are not compared with the published prices that are billed.',
    ];
}
