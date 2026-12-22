import { isDeepStrictEqual } from 'node:util';

import { applyCustomizationPatches } from './apply.js';
import { slug } from './apply/shared.js';
import { catalogDefinition } from './document-generation-draft.js';
import {
  DEFAULT_TEMPLATE_DATE_STYLE,
  templatePatchFromForm,
} from './document-template-draft.js';
import {
  parseCustomizationPatch,
  type CustomizationPatch,
  type SingleCustomizationPatch,
} from './patch.js';
import {
  CONSENT_LOCALES,
  draftSignatureSlot,
  resolveSignatureSlot,
} from './signature-slot-draft.js';
import { customizationTargets } from './targets.js';

/**
 * CONTRACT-DRAFT-1: a printed document the customer signs, and the move that
 * waits for that signature, drafted as members of the change set that makes
 * (or changes) a record type. Nothing here is a new change kind: the template,
 * the signature slot, its sign link and the guard are the members Customize
 * and the AI drafter already have. No permission and no storage of its own.
 *
 * Every ID follows from the record type and the names the owner typed, so
 * `contractChoice` reads the choices back from a saved change and
 * `contractMembers` writes the same members again: that rebuild is how a saved
 * design is admitted (`matchesContract`).
 */
type Json = Record<string, unknown>;

export interface ContractChoice {
  /** The document's name and its heading, such as "Service agreement". */
  readonly title: string;
  /** Plain text printed under the heading; empty prints none. */
  readonly text: string;
  /** The labels of the record's own fields to print, in this order. */
  readonly fields: readonly string[];
  readonly consentTitle: string;
  readonly consentText: string;
  /** The name of the signature on the record, such as "Customer signature". */
  readonly slotName: string;
  /** The action that waits for the signature. */
  readonly action: string;
  /** The language numbers and the consent are written in; en-CA if omitted. */
  readonly locale?: (typeof CONSENT_LOCALES)[number];
}

/** What a contract is made of, in the order the members are drafted. */
export const CONTRACT_PARTS = [
  'addDocumentTemplateRevision',
  'addDocumentField',
  'declareCustomerLink',
  'guardMove',
] as const;

export const CONTRACT_TEXT_LIMIT = 500;
/** With the heading and the text this fills the 24 blocks of a template. */
export const CONTRACT_FIELD_LIMIT = 22;
const NAME_LIMIT = 60;

const sentence = (text: string): never => {
  throw new Error(text);
};
const named = (value: string, what: string) => {
  const name = value.trim();
  if (!name || name.length > NAME_LIMIT || !/[\p{L}\p{N}]/u.test(name))
    return sentence(
      `Give ${what} a name of at most ${String(NAME_LIMIT)} characters.`,
    );
  return name;
};
const same = (a: string, b: string) =>
  a.trim().toLocaleLowerCase() === b.trim().toLocaleLowerCase();
/** The offers of a design not yet live: its catalog, as a release lists it. */
const targetsOf = (authored: Json) =>
  customizationTargets(catalogDefinition(authored) as never);

/** The document template, with IDs a rebuild derives again. */
function templateMember(
  definition: Json,
  entityId: string,
  choice: ContractChoice,
) {
  const target = targetsOf(definition).documentTemplateTargets?.find(
    (t) => t.entityId === entityId,
  );
  if (!target)
    return sentence(
      'A contract needs a record type with its own page and a name to print.',
    );
  const title = named(choice.title, 'the document');
  const text = choice.text.trim();
  if (text.length > CONTRACT_TEXT_LIMIT)
    return sentence(
      `The printed text can be at most ${String(CONTRACT_TEXT_LIMIT)} characters; it has ${String(text.length)}.`,
    );
  if (!choice.fields.length || choice.fields.length > CONTRACT_FIELD_LIMIT)
    return sentence(
      `Choose 1 to ${String(CONTRACT_FIELD_LIMIT)} fields to print.`,
    );
  // One query prints the whole document; the record's own page reads it.
  const query = target.queries[0]!;
  const listed = query.fields;
  const printed = choice.fields.map((label) => {
    const found = listed.filter((f) => same(f.label, label));
    if (found.length !== 1)
      return sentence(
        found.length
          ? `${target.label} has more than one field named ${label.trim()}, so it cannot be chosen by name.`
          : `${target.label} has no field named ${label.trim()} to print. It has: ${listed.map((f) => f.label).join(', ')}.`,
      );
    return found[0]!;
  });
  if (new Set(printed.map((f) => f.fieldId)).size !== printed.length)
    return sentence('Print each field once.');
  // An amount in the record's own currency prints as a bare number, so the
  // currency has to stand on the document too.
  const entity = (definition.entities as Json[]).find(
    (e) => e.entityId === entityId,
  );
  const amounts = ((entity?.reportSource as Json | undefined)?.amounts ??
    []) as { fieldId: string; currency?: { kind: string; fieldId?: string } }[];
  for (const field of printed) {
    const currency = amounts.find((a) => a.fieldId === field.fieldId)?.currency;
    if (
      currency?.kind !== 'stored' ||
      printed.some((f) => f.fieldId === currency.fieldId)
    )
      continue;
    const label = listed.find((f) => f.fieldId === currency.fieldId)?.label;
    return sentence(
      `Print ${label ?? 'the currency'} too, so that ${field.label} says which currency it is in.`,
    );
  }
  const fixed = printed.flatMap((f) => {
    const type = (definition.fields as Json[]).find(
      (d) => d.fieldId === f.fieldId,
    )?.fieldType as Json | undefined;
    return type?.kind === 'moneyFieldType' ? [String(type.currencyCode)] : [];
  });
  // A date-time saved with its own zone prints in it; one without would print
  // in a zone nobody chose.
  const zoned = (definition.dateTimeFields ?? []) as Json[];
  const loose = printed.find(
    (f) =>
      f.kind === 'dateTimeFieldType' &&
      !zoned.some((d) => d.fieldId === f.fieldId),
  );
  if (loose)
    return sentence(
      `${loose.label} is kept without a time zone, so it cannot be printed on a contract.`,
    );
  const identity = listed.find(
    (f) => f.kind === 'textFieldType' || f.kind === 'integerFieldType',
  )!;
  const at = (fieldId: string) => `${query.queryId}/${fieldId}`;
  const drafted = templatePatchFromForm(
    {
      label: title,
      documentKind: 'contract',
      identity: at(identity.fieldId),
      heading: title,
      body: text,
      ...Object.fromEntries(
        printed.map((f, i) => [`field_${String(i)}`, at(f.fieldId)]),
      ),
      locale: choice.locale ?? 'en-CA',
      timeZone: 'UTC',
      currency: fixed[0] ?? 'CAD',
      dateStyle: DEFAULT_TEMPLATE_DATE_STYLE,
      numberGrouping: 'on',
      pageSize: 'LETTER',
      pageNumbers: 'on',
    },
    target,
  );
  const [namespace, local] = entityId.split(':entity.') as [string, string];
  const stem = `custom_${local}_${slug(title)}`;
  const templateId = `${namespace}:template.${stem}`;
  if (
    ((definition.documentTemplateRevisions ?? []) as Json[]).some(
      (r) => r.templateId === templateId,
    )
  )
    return sentence(
      `${target.label} already has a document named ${title}; choose another name.`,
    );
  // The form gives a revision a random ID; a random ID cannot be rebuilt.
  return {
    ...drafted,
    templateId,
    revisionId: `${namespace}:revision.${stem}_1`,
  };
}

/** Everything a contract is drafted from, over the design with its document. */
function prepared(definition: Json, entityId: string, choice: ContractChoice) {
  const template = templateMember(definition, entityId, choice);
  const parsed = parseCustomizationPatch(template);
  if (parsed.status !== 'parsed')
    return sentence(
      parsed.status === 'invalid' ? parsed.issues.join('; ') : parsed.message,
    );
  const result = applyCustomizationPatches(
    definition,
    [parsed.patch],
    undefined,
    true,
  );
  if (result.status !== 'applied') return sentence(result.message);
  const authored = result.authored as Json;
  const targets = targetsOf(authored);
  const { consentTitle, consentText } = choice;
  // No default words: the owner says what the customer agrees to.
  if (!consentText.trim())
    return sentence('Write the words the customer agrees to when signing.');
  const slot = {
    kind: 'addSignatureSlot',
    entityId,
    revisionId: template.revisionId,
    label: named(choice.slotName, 'the signature'),
    consentTitle: named(consentTitle, 'the consent'),
    consentText: consentText.trim(),
  };
  if (!targets.signatureTargets?.some((t) => t.entityId === entityId))
    return sentence(
      'Signing needs a link from this record type to the customer who signs.',
    );
  return { template: parsed.patch, authored, targets, slot };
}

/** The consent whose next revision the caller asks the server for. */
export function contractConsentId(
  definition: unknown,
  entityId: string,
  choice: ContractChoice,
): string {
  const { authored, targets, slot } = prepared(
    definition as Json,
    entityId,
    choice,
  );
  return resolveSignatureSlot(authored, targets.signatureTargets ?? [], slot)
    .ids.consentId;
}

/**
 * The members of a contract on a record type of `definition`, which already
 * holds that type, its customer link and its stages (the change so far,
 * applied). Throws the sentence to show when it cannot be drafted.
 * `consentRevision` is the server's next one, never chosen here.
 */
export function contractMembers(
  definition: unknown,
  entityId: string,
  choice: ContractChoice,
  consentRevision: number,
): SingleCustomizationPatch[] {
  const { template, authored, targets, slot } = prepared(
    definition as Json,
    entityId,
    choice,
  );
  const signature = draftSignatureSlot(
    authored,
    targets.signatureTargets ?? [],
    targets.customerLinkTargets ?? [],
    slot,
    consentRevision,
  ) as Extract<CustomizationPatch, { kind: 'changeSet' }>;
  const field = (signature.patches[0] as unknown as Json).fieldId;
  return [
    template as SingleCustomizationPatch,
    ...signature.patches,
    {
      kind: 'guardMove',
      entity: entityId,
      action: named(choice.action, 'the action that waits'),
      requires: { kind: 'signed', field },
    } as unknown as SingleCustomizationPatch,
  ];
}

/** The contract's own members of a change, found by kind; null if one of the
 * four is missing or there are two of one. */
function contractParts(members: readonly unknown[]) {
  const all = members as readonly Json[];
  const one = (list: readonly Json[]) =>
    list.length === 1 ? list[0]! : undefined;
  const template = one(
    all.filter(
      (m) =>
        m.kind === 'addDocumentTemplateRevision' &&
        m.documentKind === 'contract',
    ),
  );
  const slot = one(
    all.filter((m) => m.kind === 'addDocumentField' && m.type === 'signature'),
  );
  const link = one(
    all.filter(
      (m) =>
        m.kind === 'declareCustomerLink' &&
        (m.purpose as Json | undefined)?.kind === 'sign',
    ),
  );
  const guard = one(
    all.filter(
      (m) =>
        m.kind === 'guardMove' &&
        (m.requires as Json | undefined)?.kind === 'signed',
    ),
  );
  return template && slot && link && guard
    ? { template, slot, link, guard }
    : null;
}

/** The choices a change's contract states, or null when it holds none. What is
 * read here is not trusted: the caller drafts it again and compares. */
export function contractChoice(
  members: readonly unknown[],
): ContractChoice | null {
  const parts = contractParts(members);
  if (!parts) return null;
  const { template, slot, guard } = parts;
  const layout = template.layout as Json[];
  const consent = slot.consent as Json;
  const locale = CONSENT_LOCALES.find(
    (l) => l === (template.format as Json).locale,
  );
  return {
    title: String(template.label),
    text: String(layout.find((b) => b.kind === 'text')?.text ?? ''),
    fields: layout.flatMap((b) =>
      b.kind === 'field' ? [String(b.label)] : [],
    ),
    consentTitle: String(consent.title),
    consentText: String(consent.text),
    slotName: String(slot.label),
    action: String(guard.action),
    ...(locale && locale !== 'en-CA' && { locale }),
  };
}

/** The consent revision a change's contract publishes, for its rebuild. */
export function contractConsentRevision(
  members: readonly unknown[],
): number | null {
  const consent = contractParts(members)?.slot.consent as Json | undefined;
  return typeof consent?.revision === 'number' ? consent.revision : null;
}

/**
 * Whether `members` are exactly the contract `choice` drafts on `entityId`:
 * the printed text and fields, the consent words, who signs and what waits.
 */
export function matchesContract(
  definition: unknown,
  entityId: string,
  members: readonly unknown[],
  choice: ContractChoice | null = contractChoice(members),
): boolean {
  const revision = contractConsentRevision(members);
  if (!choice || revision === null) return false;
  try {
    const expected = contractMembers(definition, entityId, choice, revision);
    return isDeepStrictEqual(expected, members);
  } catch {
    return false;
  }
}

/** What a contract does, in the words a person confirms and a reviewer reads. */
export function contractSentences(
  typeLabel: string,
  choice: ContractChoice,
): readonly string[] {
  const [title, action] = [choice.title.trim(), choice.action.trim()];
  return [
    `Each of the ${typeLabel} can be printed as ${title}. It prints: ${choice.fields.map((f) => f.trim()).join(', ')}.`,
    `The customer is asked to sign ${title}. When signing, they agree to “${choice.consentTitle.trim()}”: ${choice.consentText.trim()}`,
    `${action} is refused until ${choice.slotName.trim()} is signed on a document made from the record as it is then. A voided signature does not count.`,
    `The fields of the ${typeLabel} can be edited only in the first stage, so what was signed cannot change afterwards.`,
    'Amounts on the document are the ones a person typed on the record. They are not compared with the published prices that are billed.',
  ];
}
