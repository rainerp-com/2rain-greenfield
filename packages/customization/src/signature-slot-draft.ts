import { rulesWaitingFor, waitingMoveLabels } from './signed-terms.js';
import { z } from 'zod';

import { slug } from './apply/shared.js';
import { draftCustomerLink, type CustomerLinkTarget } from './customer-link.js';
import type { CustomizationPatch } from './patch.js';
import {
  consentAmendMembers,
  type ConsentRevisionPlan,
} from './signature-consent.js';

/**
 * SIGN-SLOT-CUSTOMIZE S3 (design note sections 3.1, 5.1 and 5.5): a
 * signature slot and its sign link, drafted together in one change set from
 * choices over listed targets, so the owner (or the assistant) never names an
 * ID and never a revision number. A person publishes it.
 */

type Json = Record<string, unknown>;

/** The template locales a consent may be written in (format.locale). */
/** What a signer signs as when nobody chose the words. */
export const DEFAULT_SIGNS_AS = 'Authorized representative';

export const CONSENT_LOCALES = ['en-CA', 'en-US', 'fr-CA'] as const;

/**
 * A record type a published slot can be signed on: every template here
 * passes the customer-link conditions (company-scoped header query, active
 * revision, a stored contact link), so Request signature can reach it.
 */
export interface SignatureTarget {
  readonly entityId: string;
  readonly label: string;
  readonly templates: readonly {
    readonly templateId: string;
    readonly revisionId: string;
    readonly label: string;
    readonly locale: string;
  }[];
  /**
   * The record type's stored contact links. `label` is the link's own name
   * ("Guarantor"), `contactLabel` the record type it points at ("Contact"):
   * two links to the same record type are told apart by their own names.
   */
  readonly signers: readonly {
    relationId: string;
    label: string;
    contactLabel: string;
  }[];
}

/** Each Json object under `value`, depth first. */
function* objects(value: unknown): Generator<Json> {
  if (Array.isArray(value)) for (const item of value) yield* objects(item);
  else if (value && typeof value === 'object') {
    yield value as Json;
    for (const item of Object.values(value)) yield* objects(item);
  }
}

/** The name beside every field and link the pages show, the first one of each;
 * PAPER-NAMES-1 asks for every link, so the pages are walked once. */
const linkNames = new WeakMap<object, ReadonlyMap<string, string>>();
function linkNamesOf(surfaces: readonly Json[]): ReadonlyMap<string, string> {
  const known = linkNames.get(surfaces);
  if (known) return known;
  const names = new Map<string, string>();
  for (const o of objects(surfaces)) {
    const label = o.label as unknown;
    const text =
      typeof label === 'string' && label.trim()
        ? label
        : (label as Json | null | undefined)?.text;
    if (typeof text !== 'string' || !text.trim()) continue;
    for (const id of [o.field, o.fieldId])
      if (typeof id === 'string' && !names.has(id)) names.set(id, text);
  }
  linkNames.set(surfaces, names);
  return names;
}

/**
 * A link's own name, as addLink stored it on the record type's pages and
 * lists (the column or field that shows the link carries it). The relation
 * itself has no label; when no page shows the link, its ID's words.
 */
export function relationLinkLabel(
  definition: {
    readonly surfaces?: readonly Json[] | undefined;
    readonly relations?: readonly Json[] | undefined;
  },
  relationId: string,
): string {
  const shown = linkNamesOf(definition.surfaces ?? []).get(relationId);
  if (shown !== undefined) return shown;
  const relation = (definition.relations ?? []).find(
    (r) => r.relationId === relationId,
  );
  const source = String(
    (relation?.sourceEntity as Json | undefined)?.targetId ?? '',
  ).split(':entity.')[1];
  let words = relationId.split(':relation.')[1] ?? relationId;
  if (source && words.startsWith(source + '_'))
    words = words.slice(source.length + 1);
  words = words.replaceAll('_', ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function signatureTargets(
  definition: {
    readonly documentTemplateRevisions?: readonly Json[] | undefined;
    readonly surfaces?: readonly Json[] | undefined;
    readonly relations?: readonly Json[] | undefined;
  },
  linkTargets: readonly CustomerLinkTarget[],
): SignatureTarget[] {
  const byEntity = new Map<string, SignatureTarget>();
  for (const t of linkTargets) {
    const revision = (definition.documentTemplateRevisions ?? []).find(
      (r) => r.revisionId === t.revisionId,
    );
    const locale = String(
      (revision?.format as Json | undefined)?.locale ?? 'en-CA',
    );
    const template = {
      templateId: t.templateId,
      revisionId: t.revisionId,
      label: t.publication,
      locale,
    };
    const seen = byEntity.get(t.entityId);
    byEntity.set(t.entityId, {
      entityId: t.entityId,
      label: t.label,
      templates: [...(seen?.templates ?? []), template],
      signers:
        seen?.signers ??
        t.recipients.map((r) => ({
          relationId: r.relationId,
          label: relationLinkLabel(definition, r.relationId),
          contactLabel: r.label,
        })),
    });
  }
  return [...byEntity.values()].sort((a, b) => a.label.localeCompare(b.label));
}

/** An active signature slot with its current consent (§5.2). */
export interface ActiveSignatureSlot {
  readonly entityId: string;
  /** The record type's name, so two slots of one name are told apart. */
  readonly entityLabel: string;
  readonly fieldId: string;
  readonly label: string;
  readonly consentId: string;
  readonly consentTitle: string;
  /** The current words, so Change consent wording starts from them (§5.2). */
  readonly consentText: string;
  readonly revision: number;
  readonly locale: string;
  /** SIGNED-MOVE-1: the rules that wait for it, and the actions they hold. */
  readonly waiting?: {
    readonly ruleIds: readonly string[];
    readonly actions: readonly string[];
  };
}

export function activeSignatureSlots(definition: {
  readonly documentFields?: readonly Json[] | undefined;
  readonly entities?: readonly Json[] | undefined;
  readonly formulaRules?: readonly unknown[] | undefined;
  readonly operations?: readonly unknown[] | undefined;
  readonly stateMachines?: readonly unknown[] | undefined;
}): { signatureSlots?: ActiveSignatureSlot[] } {
  const slots = (definition.documentFields ?? []).flatMap((f) => {
    if (f.type !== 'signature' || f.lifecycle === 'retired') return [];
    const consent = (f.consent ?? {}) as Json;
    const source = { ...definition, entities: definition.entities ?? [] };
    const rules = rulesWaitingFor(
      source,
      String(f.entityId),
      String(f.fieldId),
    );
    return [
      {
        entityId: String(f.entityId),
        entityLabel: String(
          (definition.entities ?? []).find((e) => e.entityId === f.entityId)
            ?.label ?? f.entityId,
        ),
        fieldId: String(f.fieldId),
        label: String(f.label),
        consentId: String(consent.consentId),
        consentTitle: String(consent.title),
        consentText: String(consent.text),
        revision: Number(consent.revision),
        locale: String(consent.locale),
        ...(rules.length
          ? {
              waiting: {
                ruleIds: rules.map((rule) => String(rule.ruleId)),
                actions: waitingMoveLabels(source, String(f.entityId), rules),
              },
            }
          : {}),
      },
    ];
  });
  return slots.length ? { signatureSlots: slots } : {};
}

const text = (max: number) => z.string().trim().min(1).max(max);

/**
 * The consent words as the server stores and counts them: NFC, counted in
 * code points (ConsentTextSchema, as PostgreSQL's length() counts them), so
 * the form's sentence names the same number the schema checks.
 */
export function consentWords(typed: string): string {
  const words = typed.normalize('NFC');
  const count = [...words].length;
  if (count < 20 || count > 4000)
    throw new Error(
      `The consent text must be 20 to 4000 characters; it has ${String(count)}.`,
    );
  return words;
}

/**
 * A listed slot by its field ID, or by its name within a record type. A
 * name two record types share is refused rather than guessed (fix round 1
 * P1): the drafter names the record type then.
 */
export function findSignatureSlot(
  slots: readonly ActiveSignatureSlot[],
  slot: unknown,
  entityId?: unknown,
): ActiveSignatureSlot | undefined {
  const byId = slots.find((s) => s.fieldId === slot);
  if (byId) return byId;
  if (typeof slot !== 'string') return undefined;
  const wanted = slot.trim().toLocaleLowerCase();
  const named = slots.filter(
    (s) =>
      s.label.trim().toLocaleLowerCase() === wanted &&
      (entityId === undefined || s.entityId === entityId),
  );
  if (named.length > 1)
    throw new Error(
      `More than one record type has a signature slot named “${slot}” (${named.map((s) => s.entityLabel).join(', ')}); name the record type.`,
    );
  return named[0];
}

/** The New signature slot choices (§5.1); omitted ones take the defaults. */
export const SignatureSlotChoice = z.strictObject({
  kind: z.literal('addSignatureSlot'),
  entityId: z.string().min(1).max(180),
  /** A listed template revision of that record type; the only one if omitted. */
  revisionId: z.string().min(1).max(180).optional(),
  /** A listed contact link of that record type; the only one if omitted. */
  contactRelationId: z.string().min(1).max(180).optional(),
  label: text(80).optional(),
  signerLabel: text(80).optional(),
  capacityLabel: text(80).optional(),
  consentTitle: z.string().max(120).optional(),
  consentText: z.string(),
  locale: z.enum(CONSENT_LOCALES).optional(),
  linkLabel: text(80).optional(),
  maximumLifetimeHours: z.number().int().min(1).max(24).optional(),
});
export type SignatureSlotChoice = z.infer<typeof SignatureSlotChoice>;

/**
 * The slot's IDs, in the record type's own namespace. A retired slot keeps
 * its stem forever, so a new slot of the same name gets `_2`, `_3`, … on
 * every ID (A10); an active slot of the same name is C11 at apply.
 */
export function signatureSlotIds(
  definition: { readonly documentFields?: readonly Json[] | undefined },
  entityId: string,
  slotName: string,
  signerLabel: string,
) {
  const [namespace, local] = entityId.split(':entity.');
  if (!namespace || !local) throw new Error('Choose a record type.');
  const stem = `custom_${local}_${slug(slotName)}`;
  const taken = new Set(
    (definition.documentFields ?? [])
      .filter((f) => f.type === 'signature' && f.lifecycle === 'retired')
      .map((f) => String(f.fieldId)),
  );
  let suffix = '';
  for (let n = 2; taken.has(`${namespace}:field.${stem}${suffix}`); n += 1)
    suffix = `_${String(n)}`;
  return {
    fieldId: `${namespace}:field.${stem}${suffix}`,
    consentId: `${namespace}:consent.${stem}${suffix}`,
    roleId: `${namespace}:signer.custom_${local}_${slug(signerLabel)}${suffix}`,
  };
}

/**
 * The default sign link name: "Send for signature", or with the slot's name
 * when the record type already has a link of that name (a second slot).
 */
function freeLinkLabel(
  definition: { readonly customerLinks?: readonly Json[] | undefined },
  target: SignatureTarget,
  slotName: string,
): string {
  const [namespace, local] = target.entityId.split(':entity.');
  const taken = new Set(
    (definition.customerLinks ?? []).map((l) => String(l.definitionId)),
  );
  const free = (label: string) =>
    !taken.has(
      `${String(namespace)}:link.custom_${String(local)}_${slug(label)}`,
    );
  for (const label of [
    'Send for signature',
    `Send for signature (${slotName})`,
  ])
    if (free(label)) return label;
  for (let n = 2; ; n += 1) {
    const label = `Send for signature (${slotName} ${String(n)})`;
    if (free(label)) return label;
  }
}

/** The choices resolved against the targets, with every default filled. */
export function resolveSignatureSlot(
  definition: {
    readonly documentFields?: readonly Json[] | undefined;
    readonly customerLinks?: readonly Json[] | undefined;
  },
  targets: readonly SignatureTarget[],
  value: unknown,
) {
  const choice = SignatureSlotChoice.parse(value);
  const target = targets.find((t) => t.entityId === choice.entityId);
  if (!target)
    throw new Error(
      'Signing needs a record type with a document template and a link to a contact. Add a document template first.',
    );
  const pick = <T>(
    list: readonly T[],
    wanted: string | undefined,
    key: (item: T) => string,
    what: string,
  ): T => {
    const found = wanted
      ? list.find((item) => key(item) === wanted)
      : list.length === 1
        ? list[0]
        : undefined;
    if (!found)
      throw new Error(
        wanted
          ? `Choose a listed ${what} of ${target.label}.`
          : `${target.label} has more than one ${what}; choose one.`,
      );
    return found;
  };
  const template = pick(
    target.templates,
    choice.revisionId,
    (t) => t.revisionId,
    'document',
  );
  const signer = pick(
    target.signers,
    choice.contactRelationId,
    (s) => s.relationId,
    'contact link',
  );
  const label = choice.label ?? 'Signature';
  const signerLabel = choice.signerLabel ?? signer.label;
  // The server stores the NFC form of what the owner typed (one-way door 5).
  const consentText = consentWords(choice.consentText);
  const consentTitle = (
    choice.consentTitle?.trim() || `${template.label} consent`
  ).normalize('NFC');
  return {
    target,
    template,
    signer,
    label,
    signerLabel,
    capacityLabel: choice.capacityLabel ?? DEFAULT_SIGNS_AS,
    consentTitle,
    consentText,
    locale: choice.locale ?? template.locale,
    linkLabel: choice.linkLabel ?? freeLinkLabel(definition, target, label),
    maximumLifetimeHours: choice.maximumLifetimeHours ?? 8,
    ids: signatureSlotIds(definition, target.entityId, label, signerLabel),
  };
}

/**
 * The slot and its sign link on the template's active revision, one change
 * set (A3): the link names the minted fieldId, so the owner can request a
 * signature as soon as it is live. `revision` is the server's next consent
 * revision (§4.3), never chosen here.
 */
export function draftSignatureSlot(
  definition: {
    readonly documentFields?: readonly Json[] | undefined;
    readonly customerLinks?: readonly Json[] | undefined;
  },
  targets: readonly SignatureTarget[],
  linkTargets: readonly CustomerLinkTarget[],
  value: unknown,
  revision: number,
): CustomizationPatch {
  const r = resolveSignatureSlot(definition, targets, value);
  const slot = {
    kind: 'addDocumentField',
    schemaVersion: 'northstar.document-field/v1',
    type: 'signature',
    entityId: r.target.entityId,
    fieldId: r.ids.fieldId,
    label: r.label,
    source: { kind: 'template', templateId: r.template.templateId },
    consent: {
      consentId: r.ids.consentId,
      revision,
      locale: r.locale,
      title: r.consentTitle,
      text: r.consentText,
    },
    order: 'sequential',
    signers: [
      {
        position: 1,
        roleId: r.ids.roleId,
        label: r.signerLabel,
        party: { kind: 'contact', relationId: r.signer.relationId },
        capacityLabel: r.capacityLabel,
      },
    ],
    completion: { kind: 'none' },
  };
  const linkTarget = linkTargets.find(
    (t) => t.revisionId === r.template.revisionId,
  );
  if (!linkTarget) throw new Error('Choose a current document to sign.');
  const link = draftCustomerLink(
    [
      {
        ...linkTarget,
        signatureSlots: [{ fieldId: r.ids.fieldId, label: r.label }],
      },
    ],
    {
      kind: 'declareCustomerLink',
      revisionId: r.template.revisionId,
      label: r.linkLabel,
      contactRelationId: r.signer.relationId,
      maximumLifetimeHours: r.maximumLifetimeHours,
      signatureFieldId: r.ids.fieldId,
    },
  );
  return {
    kind: 'changeSet',
    patches: [slot, link],
  } as unknown as CustomizationPatch;
}

/** The Change consent wording choices (§5.2); omitted ones keep the current. */
export const ConsentChangeChoice = z.strictObject({
  kind: z.literal('amendSignatureConsent'),
  fieldId: z.string().min(1).max(180),
  /** The revision the form was opened at (C6 refuses a stale form). */
  fromRevision: z.number().int().min(1),
  consentTitle: z.string().max(120).optional(),
  consentText: z.string(),
  locale: z.enum(CONSENT_LOCALES).optional(),
});

/**
 * The amend member(s) for a consent change at the server's plan; the
 * words are stored as NFC. The slot's current revision is the form's
 * `fromRevision`, so a form opened before another change is refused (C6).
 */
export function draftConsentChange(
  slots: readonly ActiveSignatureSlot[],
  value: unknown,
  plan: ConsentRevisionPlan,
): CustomizationPatch {
  const choice = ConsentChangeChoice.parse(value);
  const slot = slots.find((s) => s.fieldId === choice.fieldId);
  if (!slot) throw new Error('There is no such signature slot to change.');
  const members = consentAmendMembers(slot.fieldId, choice.fromRevision, plan, {
    locale: choice.locale ?? slot.locale,
    title: (choice.consentTitle?.trim() || slot.consentTitle).normalize('NFC'),
    text: consentWords(choice.consentText),
  });
  return (members.length === 1
    ? members[0]
    : { kind: 'changeSet', patches: members }) as unknown as CustomizationPatch;
}

/**
 * §5.3 Retire signature slot: the slot stays in the package (L4) with its
 * receipts; the sign links that ask for it are retired in the same change,
 * and so are the rules on an action that wait for it (SIGNED-MOVE-1).
 */
export function draftSlotRetire(
  definition: { readonly customerLinks?: readonly Json[] | undefined },
  slots: readonly ActiveSignatureSlot[],
  fieldId: string,
): CustomizationPatch {
  const slot = slots.find((s) => s.fieldId === fieldId);
  if (!slot) throw new Error('There is no such signature slot to retire.');
  const links = (definition.customerLinks ?? [])
    .filter((l) => (l.purpose as Json | undefined)?.fieldId === fieldId)
    .map((l) => String(l.definitionId));
  return {
    kind: 'retireSignatureSlot',
    schemaVersion: 'northstar.signature-slot-retire/v1',
    fieldId,
    ...(links.length ? { retireCustomerLinks: links } : {}),
    ...(slot.waiting ? { retireRules: slot.waiting.ruleIds } : {}),
  } as unknown as CustomizationPatch;
}
