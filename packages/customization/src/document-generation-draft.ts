import {
  bindOpenItems,
  isOpenItemIssue,
  docgenLineNumberFieldId,
  documentGenerationCopyProblem,
  documentGenerationCurrencyCopy,
  documentGenerationUnfilled,
  normalizeApplicationPackage,
  VersionedNormalizedApplicationPackageSchema,
  type VersionedNormalizedApplicationPackage,
} from '@north-star/canonical-model';
import { z } from 'zod';

import { generationChoiceProblem } from './apply/document-generation.js';
import { isTenantId } from './apply/shared.js';
import {
  DeclareDocumentGenerationSchema,
  type DeclareDocumentGeneration,
} from './document-generation.js';
import { relationLabels } from './relation-labels.js';
import {
  CollectDraft,
  draftCollect,
  type CollectTarget,
} from './collect-draft.js';

/**
 * CUSTOMIZE-FORMS-2 (X5-DOCGEN §2.1, D13): the catalog the Customize screen
 * form and the AI drafter share for `declareDocumentGeneration`, the button
 * that creates one record from another (a project phase raising a work
 * order). It lists, with the binder's own rules
 * (`documentGenerationProblem`): pairs of company-owned record types you
 * built, the links on the new record that point back, the states the button
 * may be gated to, and for each field or link of the new record (and of a
 * line table) the fields or links it can be copied from on its own. A pair is
 * kept only when apply accepts its first choice. Billing has a separate catalog of eligible invoice mappings. The draft takes
 * only listed IDs, never `ids` and never an amount.
 */

type Row = Record<string, unknown>;
const rows = (source: unknown, key: string): Row[] => {
  const value = (source as Row | null)?.[key];
  return Array.isArray(value) ? (value as Row[]) : [];
};
const targetOf = (value: unknown): string | undefined =>
  value && typeof value === 'object'
    ? ((value as Row).targetId as string | undefined)
    : undefined;
const active = (row: Row | undefined): row is Row =>
  row !== undefined && row.lifecycle !== 'retired';

export interface GenerationChoice {
  readonly id: string;
  readonly label: string;
  /** An amount in a stored currency: that currency is copied as well. */
  readonly withCurrency?: { readonly from: string; readonly to: string };
}

/** One field or link of the new record and what it may be copied from. */
export interface GenerationCopy {
  readonly to: string;
  readonly toLabel: string;
  /** Required on the new record: the button must fill it. */
  readonly required: boolean;
  readonly from: readonly GenerationChoice[];
}

export interface DocumentGenerationTarget {
  readonly source: string;
  readonly sourceLabel: string;
  readonly entity: string;
  readonly entityLabel: string;
  readonly backLinks: readonly GenerationChoice[];
  /** The source's lifecycle states the button may be limited to. */
  readonly states: readonly GenerationChoice[];
  readonly header: readonly GenerationCopy[];
  readonly lineTables: readonly {
    readonly from: string;
    readonly fromLabel: string;
    readonly to: string;
    readonly toLabel: string;
    readonly copies: readonly GenerationCopy[];
  }[];
}

const id = z.string().min(1).max(200);
const pairs = z.array(z.strictObject({ from: id, to: id })).max(24);

/**
 * The drafted choice. Its keys are flat (`raiseFrom`, `creates`) because the
 * drafter's tool schema refuses a key that is an object in one kind and text
 * in another (`source`, `target`).
 */
export const DocumentGenerationDraft = z.strictObject({
  kind: z.literal('declareDocumentGeneration'),
  label: z.string().trim().min(1).max(60),
  raiseFrom: id,
  creates: id,
  // Empty reaches the draft's own sentence (Choose the link ...).
  backLink: z.string().max(200),
  whenStates: z.array(id).min(1).max(12).optional(),
  copy: pairs,
  copyLines: z.strictObject({ from: id, to: id, copy: pairs }).optional(),
  repeat: z.enum(['once', 'eachPress']).optional(),
});
export type DocumentGenerationChoice = z.infer<typeof DocumentGenerationDraft>;

export function catalogDefinition(
  source: unknown,
): VersionedNormalizedApplicationPackage {
  const parsed = VersionedNormalizedApplicationPackageSchema.safeParse(source);
  if (parsed.success) return parsed.data;
  return normalizeApplicationPackage(
    source,
  ) as VersionedNormalizedApplicationPackage;
}

export function documentGenerationTargets(
  source: unknown,
): DocumentGenerationTarget[] {
  let def: VersionedNormalizedApplicationPackage;
  try {
    def = catalogDefinition(source);
  } catch {
    return [];
  }
  if (def.languageVersion !== 'v6') return [];
  const entities = new Map(
    rows(source, 'entities').map((e) => [String(e.entityId), e]),
  );
  const label = (entityId: string) =>
    String(entities.get(entityId)?.label ?? entityId);
  const relations = rows(source, 'relations').filter(active);
  const fields = rows(source, 'fields').filter(active);
  const linkLabel = relationLabels(source);
  const lineTablesOf = (headerId: string) =>
    relations.filter(
      (r) =>
        r.ownership === 'parentScopedChild' &&
        targetOf(r.targetEntity) === headerId,
    );
  const isLine = (entityId: string) =>
    relations.some(
      (r) =>
        r.ownership === 'parentScopedChild' &&
        targetOf(r.sourceEntity) === entityId,
    );
  const headers = [...entities.values()]
    .filter(
      (e) =>
        active(e) &&
        isTenantId(String(e.entityId)) &&
        /:entity\.custom_/u.test(String(e.entityId)) &&
        e.companyOwnership === 'entityOwned' &&
        !isLine(String(e.entityId)),
    )
    .map((e) => String(e.entityId));
  /** Every field and reference link of a holder, as a copy end. */
  const ends = (entityId: string): GenerationChoice[] => [
    ...fields
      .filter((f) => targetOf(f.entity) === entityId)
      .map((f) => ({ id: String(f.fieldId), label: String(f.label) })),
    ...relations
      .filter(
        (r) =>
          r.ownership === 'reference' && targetOf(r.sourceEntity) === entityId,
      )
      .map((r) => ({
        id: String(r.relationId),
        label: linkLabel(String(r.relationId)),
      })),
  ];
  /** The copies into `to` from `from`, each accepted on its own; undefined
   * when a required field or link of `to` can be filled from nothing. */
  const copiesOf = (
    from: string,
    to: string,
    skip: ReadonlySet<string>,
  ): GenerationCopy[] | undefined => {
    const holders = [
      { entityId: from, label: label(from) },
      { entityId: to, label: label(to) },
    ] as const;
    const unfilled = documentGenerationUnfilled(def, holders[1], skip);
    const required = new Set([...unfilled.fields, ...unfilled.links]);
    const copies = ends(to)
      .filter((end) => !skip.has(end.id))
      .map((end) => ({
        to: end.id,
        toLabel: end.label,
        required: required.has(end.id),
        from: ends(from).flatMap((candidate) => {
          const pair = { from: candidate.id, to: end.id };
          if (
            documentGenerationCopyProblem(
              def,
              pair,
              holders[0],
              holders[1],
              skip,
            ) !== null
          )
            return [];
          const currency = documentGenerationCurrencyCopy(
            def,
            pair,
            holders[0],
            holders[1],
          );
          // The currency copy must itself be a listed copy.
          if (
            currency &&
            documentGenerationCopyProblem(
              def,
              currency,
              holders[0],
              holders[1],
              skip,
            ) !== null
          )
            return [];
          return [
            { ...candidate, ...(currency && { withCurrency: currency }) },
          ];
        }),
      }))
      .filter((copy) => copy.from.length > 0);
    const offered = new Set(copies.map((c) => c.to));
    return [...required].every((r) => offered.has(r)) ? copies : undefined;
  };
  const machineStates = (entityId: string): GenerationChoice[] => {
    const machine = rows(source, 'stateMachines').find(
      (m) => active(m) && targetOf(m.entity) === entityId,
    );
    return rows(machine, 'states').map((s) => ({
      id: String(s.stateId),
      label: String(s.label ?? s.stateId),
    }));
  };
  const targets: DocumentGenerationTarget[] = [];
  for (const sourceId of headers)
    for (const entityId of headers) {
      if (sourceId === entityId) continue;
      const backLinks = relations
        .filter(
          (r) =>
            r.ownership === 'reference' &&
            targetOf(r.sourceEntity) === entityId &&
            targetOf(r.targetEntity) === sourceId,
        )
        .map((r) => ({
          id: String(r.relationId),
          label: linkLabel(String(r.relationId)),
        }));
      if (!backLinks.length) continue;
      // The back links are filled by the button itself.
      const header = copiesOf(
        sourceId,
        entityId,
        new Set(backLinks.map((b) => b.id)),
      );
      if (!header) continue;
      const lineTables = lineTablesOf(sourceId).flatMap((fromTable) =>
        lineTablesOf(entityId).flatMap((toTable) => {
          const fromLines = String(targetOf(fromTable.sourceEntity));
          const toLines = String(targetOf(toTable.sourceEntity));
          const copies = copiesOf(
            fromLines,
            toLines,
            new Set([
              String(toTable.relationId),
              docgenLineNumberFieldId(toLines),
            ]),
          );
          return copies?.length
            ? [
                {
                  from: String(fromTable.relationId),
                  fromLabel: label(fromLines),
                  to: String(toTable.relationId),
                  toLabel: label(toLines),
                  copies,
                },
              ]
            : [];
        }),
      );
      const target: DocumentGenerationTarget = {
        source: sourceId,
        sourceLabel: label(sourceId),
        entity: entityId,
        entityLabel: label(entityId),
        backLinks,
        states: machineStates(sourceId),
        header,
        lineTables,
      };
      // The record-level rules (create and update operations, grants, the
      // record page and its room, a button already there): apply must accept
      // the first choice.
      const trial = documentGenerationMember(target, {
        kind: 'declareDocumentGeneration',
        label: `Create ${target.entityLabel}`.slice(0, 60),
        raiseFrom: sourceId,
        creates: entityId,
        backLink: backLinks[0]!.id,
        copy: header
          .filter((c) => c.required)
          .map((c) => ({ from: c.from[0]!.id, to: c.to })),
      });
      if (generationChoiceProblem(def, trial) !== null) continue;
      targets.push(target);
    }
  return targets.sort((a, b) =>
    `${a.sourceLabel} ${a.entityLabel}`.localeCompare(
      `${b.sourceLabel} ${b.entityLabel}`,
    ),
  );
}

function documentGenerationMember(
  target: DocumentGenerationTarget,
  choice: DocumentGenerationChoice,
): DeclareDocumentGeneration {
  return DeclareDocumentGenerationSchema.parse({
    kind: 'declareDocumentGeneration',
    schemaVersion: 'v6',
    label: choice.label,
    source: target.source,
    ...(choice.whenStates && { gate: { states: choice.whenStates } }),
    target: {
      kind: 'create',
      entity: target.entity,
      backLink: choice.backLink,
      header: choice.copy,
      ...(choice.copyLines && {
        lines: {
          from: choice.copyLines.from,
          to: choice.copyLines.to,
          map: choice.copyLines.copy,
        },
      }),
      repeat: choice.repeat ?? 'once',
    },
  });
}

/** Every copy listed, no field filled twice, every required one filled. */
function copiesProblem(
  copies: readonly GenerationCopy[],
  chosen: readonly { from: string; to: string }[],
  into: string,
): string | null {
  const seen = new Set<string>();
  const label = (id: string) => copies.find((c) => c.to === id)?.toLabel ?? id;
  for (const pair of chosen) {
    const copy = copies.find((c) => c.to === pair.to);
    if (!copy) return `Choose a listed field or link of ${into} to copy into.`;
    if (seen.has(pair.to))
      return `${into} has two values copied into ${copy.toLabel}.`;
    seen.add(pair.to);
    const from = copy.from.find((f) => f.id === pair.from);
    if (!from)
      return `${copy.toLabel} on ${into} can be copied only from ${copy.from.map((f) => f.label).join(', ')}.`;
    const currency = from.withCurrency;
    if (
      currency &&
      !chosen.some((p) => p.from === currency.from && p.to === currency.to)
    )
      return `Copy ${label(currency.to)} into ${into} as well: ${copy.toLabel} is an amount in that currency.`;
  }
  const missing = copies.filter((c) => c.required && !seen.has(c.to));
  return missing.length
    ? `Copy a value into ${missing.map((c) => c.toLabel).join(', ')}: required on ${into}.`
    : null;
}

/**
 * The `declareDocumentGeneration` member for a listed choice, in the
 * member's own key order. Anything not listed is refused here, before apply.
 */
export function draftDocumentGeneration(
  targets: readonly DocumentGenerationTarget[],
  input: unknown,
): DeclareDocumentGeneration {
  const choice = DocumentGenerationDraft.parse(input);
  const target = targets.find(
    (t) => t.source === choice.raiseFrom && t.entity === choice.creates,
  );
  if (!target)
    throw new Error(
      'Choose a listed pair of company-owned record types you built, where the new record has a link back.',
    );
  if (!target.backLinks.some((b) => b.id === choice.backLink))
    throw new Error(
      `Choose the link on ${target.entityLabel} that points back to the ${target.sourceLabel}: ${target.backLinks.map((b) => b.label).join(', ')}.`,
    );
  if (
    choice.whenStates?.some((s) => !target.states.some((x) => x.id === s)) ||
    new Set(choice.whenStates).size !== (choice.whenStates?.length ?? 0)
  )
    throw new Error(
      target.states.length
        ? `Choose states of ${target.sourceLabel} for when the button can be used: ${target.states.map((s) => s.label).join(', ')}.`
        : `${target.sourceLabel} has no lifecycle: the button can always be used.`,
    );
  const header = copiesProblem(target.header, choice.copy, target.entityLabel);
  if (header) throw new Error(header);
  if (choice.copyLines) {
    const lines = target.lineTables.find(
      (l) => l.from === choice.copyLines!.from && l.to === choice.copyLines!.to,
    );
    if (!lines)
      throw new Error(
        target.lineTables.length
          ? `Choose listed line tables to copy: ${target.lineTables.map((l) => `${l.fromLabel} into ${l.toLabel}`).join(', ')}.`
          : `${target.sourceLabel} has no lines that can be copied into ${target.entityLabel}.`,
      );
    if (!choice.copyLines.copy.length)
      throw new Error(
        `Choose at least one value to copy into the ${lines.toLabel} lines, or choose No lines.`,
      );
    const problem = copiesProblem(
      lines.copies,
      choice.copyLines.copy,
      lines.toLabel,
    );
    if (problem) throw new Error(problem);
  }
  return documentGenerationMember(target, choice);
}

/** The sentence the form and the review show for a drafted button. */
export function documentGenerationSentence(
  target: DocumentGenerationTarget,
  member: DeclareDocumentGeneration,
): string {
  const t = member.target;
  if (t.kind !== 'create') return '';
  const copied = (
    copies: readonly GenerationCopy[],
    chosen: readonly { from: string; to: string }[],
  ) =>
    chosen.map((p) => {
      const copy = copies.find((c) => c.to === p.to);
      const from = copy?.from.find((f) => f.id === p.from)?.label ?? p.from;
      return `${from} into ${copy?.toLabel ?? p.to}`;
    });
  const lines =
    t.lines &&
    target.lineTables.find(
      (l) => l.from === t.lines!.from && l.to === t.lines!.to,
    );
  const parts = [
    ...copied(target.header, t.header),
    ...(lines
      ? [`each ${lines.fromLabel} line as a ${lines.toLabel} line`]
      : []),
  ];
  const states = member.gate?.states.map(
    (s) => target.states.find((x) => x.id === s)?.label ?? s,
  );
  return `“${member.label}” on a ${target.sourceLabel} creates a ${target.entityLabel} that links back${target.backLinks.length > 1 ? ` through ${target.backLinks.find((b) => b.id === t.backLink)?.label ?? 'its link'}` : ''}${parts.length ? `, copying ${parts.join(', ')}` : ''}${t.repeat === 'eachPress' ? '; every press creates another' : '; once per record'}${states ? `; only while ${states.join(' or ')}` : ''}.`;
}

// A confirmed bill button uses the source line's declared currency, never a
// price or currency provided by the browser. Omit mappings that need tax or
// account choices until the form can collect them.
export interface LineBillingTarget {
  readonly source: string;
  readonly document: string;
  readonly customer: string;
  readonly lines: string;
  readonly amount: string;
  readonly currency: { fieldId: string } | { code: string };
  readonly description: string;
}

function lineBillingMember(t: LineBillingTarget, label: string) {
  return DeclareDocumentGenerationSchema.parse({
    kind: 'declareDocumentGeneration',
    schemaVersion: 'v6',
    label,
    source: t.source,
    target: {
      kind: 'bill',
      document: t.document,
      counterparty: t.customer,
      currency: t.currency,
      lines: { kind: 'relation', relation: t.lines, amount: t.amount },
      earned: { kind: 'pressDay' },
    },
  });
}

export function lineBillingTargets(source: unknown): LineBillingTarget[] {
  const entities = rows(source, 'entities').filter(active);
  const tables = entities.filter((e) => rows(e.reportSource, 'amounts').length);
  if (!tables.length) return [];
  const def = catalogDefinition(source);
  if (def.languageVersion !== 'v6') return [];
  const bound = bindOpenItems(def);
  if (bound.status !== 'bound') return [];
  const links = rows(source, 'relations').filter(active);
  const fields = rows(source, 'fields').filter(active);
  const linkLabel = relationLabels(source);
  const result: LineBillingTarget[] = [];
  for (const operation of bound.binding.operations.values()) {
    if (!isOpenItemIssue(operation)) continue;
    const invoice = operation.item;
    if (
      invoice.direction !== 'receivable' ||
      invoice.side !== 'debit' ||
      !invoice.lines ||
      invoice.scale < 2 ||
      invoice.posting?.counterRole.lineRoleFieldId ||
      operation.tax?.lineTaxCodeFieldId
    )
      continue;
    const doc = entities.find((e) => e.entityId === invoice.entityId);
    const party = targetOf(
      links.find((r) => r.relationId === invoice.counterpartyRelationId)
        ?.targetEntity,
    );
    if (!doc || !party || !isTenantId(invoice.entityId)) continue;
    for (const table of tables) {
      const parent = links.find(
        (r) =>
          r.ownership === 'parentScopedChild' &&
          targetOf(r.sourceEntity) === table.entityId,
      );
      if (!parent) continue;
      const header = entities.find(
        (e) => e.entityId === targetOf(parent.targetEntity),
      );
      if (
        !header ||
        header.companyOwnership !== 'entityOwned' ||
        !isTenantId(String(header.entityId)) ||
        header === doc
      )
        continue;
      const customers = links.filter(
        (r) =>
          r.ownership === 'reference' &&
          targetOf(r.sourceEntity) === header.entityId &&
          targetOf(r.targetEntity) === party,
      );
      for (const entry of rows(table.reportSource, 'amounts')) {
        const amount = fields.find(
          (f) =>
            f.fieldId === entry.fieldId &&
            targetOf(f.entity) === table.entityId,
        );
        const currency = entry.currency as Row | undefined;
        if (!amount || currency?.kind !== 'stored') continue;
        const code = fields.find(
          (f) =>
            f.fieldId === currency.fieldId &&
            targetOf(f.entity) === header.entityId,
        );
        if (!code) continue;
        for (const customer of customers) {
          const choice: LineBillingTarget = {
            source: String(header.entityId),
            document: invoice.entityId,
            customer: String(customer.relationId),
            lines: String(parent.relationId),
            amount: String(amount.fieldId),
            currency: { fieldId: String(code.fieldId) },
            description: `${String(header.label)} → ${String(doc.label)} · ${String(table.label)} / ${String(amount.label)} · ${linkLabel(String(customer.relationId))} · ${String(code.label)}`,
          };
          if (
            generationChoiceProblem(
              def,
              lineBillingMember(choice, 'Bill lines'),
            ) === null
          )
            result.push(choice);
        }
      }
    }
  }
  // Neither the choice nor the resulting approval can depend on list order.
  // Withhold indistinguishable mappings instead of guessing which one to bill.
  const seen = new Set<string>();
  const ambiguous = new Set<string>();
  const key = (value: string) =>
    value.normalize('NFC').trim().replace(/\s+/gu, ' ').toLowerCase();
  for (const item of result) {
    const display = key(item.description);
    if (seen.has(display)) ambiguous.add(display);
    seen.add(display);
  }
  return result.filter((item) => !ambiguous.has(key(item.description)));
}

// Submit a stable reference to the entire mapping, not its position in a
// possibly changed list. A stale or fabricated choice never drafts.
export const lineBillingKey = (t: LineBillingTarget) =>
  JSON.stringify([
    t.source,
    t.document,
    t.customer,
    t.lines,
    t.amount,
    t.currency,
  ]);
export function draftLineBilling(
  targets: readonly LineBillingTarget[],
  key: string,
  label: string,
) {
  const target = targets.find((t) => lineBillingKey(t) === key);
  if (!target)
    throw new Error('Choose a listed source, customer and invoice mapping.');
  return {
    member: lineBillingMember(target, label),
    description: target.description,
  };
}

/**
 * AI-BUILDER-PARITY-1: what the AI drafter accepts for a button, the union of
 * the two Customize forms' choices: a create-from button (DocumentGenerationDraft)
 * or the billing button (a listed line billing key, `lineBillingKey`, and the
 * button name). The drafter reads this only as its tool description;
 * draftDocumentGenerationFromInput hands the choice to the very builder the
 * screen calls, by the screen's own rule (a billing key named means billing).
 */
export const DocumentGenerationDrafterInput = z.strictObject({
  kind: z.literal('declareDocumentGeneration'),
  label: z.string().trim().min(1).max(60),
  raiseFrom: id.optional(),
  creates: id.optional(),
  backLink: z.string().max(200).optional(),
  whenStates: z.array(id).min(1).max(12).optional(),
  copy: pairs.optional(),
  copyLines: z.strictObject({ from: id, to: id, copy: pairs }).optional(),
  repeat: z.enum(['once', 'eachPress']).optional(),
  billMapping: z.string().min(1).max(2000).optional(),
  // RATED-SOURCES-1: the Customize screen's collect form (collect-draft.ts).
  collect: CollectDraft.optional(),
});

const CollectButtonDraft = z.strictObject({
  kind: z.literal('declareDocumentGeneration'),
  label: z.string().trim().min(1).max(60),
  collect: CollectDraft,
});

// The label is passed as the screen passes it to draftLineBilling (untrimmed).
const BillingDraft = z.strictObject({
  kind: z.literal('declareDocumentGeneration'),
  label: z.string().min(1).max(60),
  billMapping: z.string().min(1).max(2000),
});

export function draftDocumentGenerationFromInput(
  targets: {
    readonly documentGenerations?: readonly DocumentGenerationTarget[];
    readonly lineBilling?: readonly LineBillingTarget[];
    readonly collect?: readonly CollectTarget[];
  },
  input: unknown,
): DeclareDocumentGeneration {
  // RATED-SOURCES-1: a collect choice names only kind, label and collect.
  if (
    input &&
    typeof input === 'object' &&
    (input as { collect?: unknown }).collect !== undefined
  ) {
    const parsed = CollectButtonDraft.safeParse(input);
    if (!parsed.success)
      throw new Error(
        'A collect button has only kind, label and collect (an invoice, its period and the record types it collects, all listed).',
      );
    return draftCollect(
      targets.collect ?? [],
      parsed.data.label,
      parsed.data.collect,
    );
  }
  if (
    !input ||
    typeof input !== 'object' ||
    (input as { billMapping?: unknown }).billMapping === undefined
  )
    return draftDocumentGeneration(targets.documentGenerations ?? [], input);
  const parsed = BillingDraft.safeParse(input);
  if (!parsed.success)
    throw new Error(
      'A billing button has only kind, label and billMapping (a listed billing key, copied exactly).',
    );
  return draftLineBilling(
    targets.lineBilling ?? [],
    parsed.data.billMapping,
    parsed.data.label,
  ).member;
}
