import { taxLineFieldIds } from '../../canonical-model/src/document-tax.js';
import {
  billStagesOf,
  type BillStage,
  bindOpenItems,
  isOpenItemIssue,
  normalizeApplicationPackage,
  TAX_CODE_PATTERN,
  TIME_LINE_TEXT_MINIMUM,
  jobTimeEntities,
  VersionedNormalizedApplicationPackageSchema,
  type VersionedNormalizedApplicationPackage,
} from '@north-star/canonical-model';
import { z } from 'zod';

import { generationChoiceProblem } from './apply/document-generation.js';
import { isTenantId } from './apply/shared.js';
import { FIXED_MONEY_CURRENCIES } from './patch.js';
import { chosenStages } from './bill-stage-words.js';
import {
  DeclareDocumentGenerationSchema,
  type DeclareDocumentGeneration,
} from './document-generation.js';
import { postingRoleLabel } from './open-item-posting.js';
import { relationLabels } from './relation-labels.js';

/**
 * HOURS-TO-BILL-1: the catalog the Customize form and the AI drafter share
 * for the button that bills the time clocked on a record. It lists, per
 * record type with time entries and invoice type, the numbers that can be
 * the selling rate (of the record, of a record it links to, or of a rate
 * table you keep as records), the states time can be approved in, and the
 * text fields of the invoice line that can say what was billed. A pay rate is
 * no field, so it is never listed. The draft takes only listed choices, never
 * an amount; the shared binder gives the final sentence.
 */
type Def = Extract<
  VersionedNormalizedApplicationPackage,
  { languageVersion: 'v6' }
>;
type Field = Def['fields'][number];

export interface TimeBillingChoice {
  readonly id: string;
  readonly label: string;
}
export interface TimeBillingTarget {
  /** The record, the invoice, its customer link and its currency field. */
  readonly mapping: string;
  readonly description: string;
  readonly rates: readonly TimeBillingChoice[];
  readonly describe: readonly TimeBillingChoice[];
  /** States a new record does not start in: time can be approved in them. */
  readonly states: readonly TimeBillingChoice[];
  /** BILL-LINES-STAGE-1: every stage it can be billed in; absent without any. */
  readonly stages?: readonly BillStage[];
  /** Posting roles a line may choose; absent: one account for every line. */
  readonly roles?: readonly TimeBillingChoice[];
  readonly taxed: boolean;
}

export const TIME_ROUNDING_WORDS = {
  exact: 'Exactly as clocked',
  quarterHourUp: 'Each time entry up to the next quarter of an hour',
} as const;
export const TIME_DETAIL_WORDS = {
  entry: 'One line per time entry, with the person’s name',
  person: 'One line per person, with their name',
  total: 'One line for all the time, without names',
} as const;

const active = (x: { readonly lifecycle?: string }) =>
  x.lifecycle !== 'retired';
const rateKey = (rate: Readonly<Record<string, unknown>>) =>
  JSON.stringify(rate);
interface Mapping {
  readonly source: string;
  readonly document: string;
  readonly customer: string;
  /** The record's currency field, or one currency code for every record. */
  readonly currency: string;
}
/** EXT-FIELDS-1: a selling rate kept in one currency bills in that currency. */
const currencyOf = (currency: string) =>
  /^[A-Z]{3}$/u.test(currency) ? { code: currency } : { fieldId: currency };
const mappingKey = (m: Mapping) =>
  JSON.stringify([m.source, m.document, m.customer, m.currency]);

function definition(source: unknown): Def | undefined {
  const parsed = VersionedNormalizedApplicationPackageSchema.safeParse(source);
  const def = parsed.success
    ? parsed.data
    : normalizeApplicationPackage(source);
  return def.languageVersion === 'v6' ? (def as Def) : undefined;
}

function member(
  mapping: Mapping,
  label: string,
  // Parsed below: the member's own schema checks every choice.
  lines: Readonly<Record<string, unknown>>,
  states?: readonly string[],
): DeclareDocumentGeneration {
  return DeclareDocumentGenerationSchema.parse({
    kind: 'declareDocumentGeneration',
    schemaVersion: 'v6',
    label,
    source: mapping.source,
    ...(states && { gate: { states } }),
    target: {
      kind: 'bill',
      document: mapping.document,
      counterparty: mapping.customer,
      currency: currencyOf(mapping.currency),
      lines: { kind: 'time', ...lines },
      earned: { kind: 'worked' },
    },
  });
}

export function timeBillingTargets(source: unknown): TimeBillingTarget[] {
  const timed = jobTimeEntities(source);
  if (!timed.size) return [];
  const def = definition(source);
  const bound = def && bindOpenItems(def);
  if (!def || bound?.status !== 'bound') return [];
  const linkLabel = relationLabels(source);
  const v6 = def as Def & {
    rollups?: readonly { fieldId: string }[];
    derivedTotals?: readonly { fieldId: string }[];
  };
  const unstored = new Set<string>([
    ...(v6.rollups ?? []).map((d) => d.fieldId),
    ...(v6.derivedTotals ?? []).map((d) => d.fieldId),
    ...def.stateMachines.map((m) => m.stateField.fieldId),
  ]);
  const fieldsOf = (entityId: string) =>
    def.fields.filter(
      (f) =>
        f.entity.targetId === entityId && active(f) && !unstored.has(f.fieldId),
    );
  const linksOf = (entityId: string) =>
    def.relations.filter(
      (r) =>
        r.ownership === 'reference' &&
        r.sourceEntity.targetId === entityId &&
        active(r),
    );
  const isLine = (entityId: string) =>
    def.relations.some(
      (r) =>
        r.ownership === 'parentScopedChild' &&
        r.sourceEntity.targetId === entityId &&
        active(r),
    );
  /** The currency of each amount: its field, or its one code. */
  const amountsOf = (entityId: string) =>
    new Map(
      (
        (
          def.entities.find((e) => e.entityId === entityId) as
            | {
                reportSource?: {
                  amounts?: readonly {
                    fieldId: string;
                    currency: {
                      kind: string;
                      fieldId?: string;
                      currencyCode?: string;
                    };
                  }[];
                };
              }
            | undefined
        )?.reportSource?.amounts ?? []
      ).map(
        (a) =>
          [
            a.fieldId,
            a.currency.fieldId ?? a.currency.currencyCode ?? '',
          ] as const,
      ),
    );
  const number = (f: Field) =>
    f.fieldType.kind === 'exactDecimalFieldType' ||
    f.fieldType.kind === 'integerFieldType';
  const plainNumbers = (entityId: string) => {
    const amounts = amountsOf(entityId);
    return fieldsOf(entityId).filter(
      (f) => number(f) && !amounts.has(f.fieldId),
    );
  };
  /** EXT-FIELDS-1: the amounts kept in `code` on every record. */
  const amountsIn = (code: string) => (entityId: string) => {
    const amounts = amountsOf(entityId);
    return fieldsOf(entityId).filter((f) => amounts.get(f.fieldId) === code);
  };
  const labelOf = (entityId: string) =>
    def.entities.find((e) => e.entityId === entityId)?.label ?? entityId;
  const people = new Set<string>(
    def.entities
      .filter((e) => 'accountLinkTarget' in e && e.accountLinkTarget)
      .map((e) => e.entityId),
  );
  const tables = def.entities.filter(
    (e) => active(e) && isTenantId(e.entityId) && !isLine(e.entityId),
  );

  const result: TimeBillingTarget[] = [];
  for (const operation of bound.binding.operations.values()) {
    if (!isOpenItemIssue(operation)) continue;
    const item = operation.item;
    if (
      item.direction !== 'receivable' ||
      item.side !== 'debit' ||
      !item.lines ||
      !isTenantId(item.entityId)
    )
      continue;
    const party = def.relations.find(
      (r) => r.relationId === item.counterpartyRelationId,
    )?.targetEntity.targetId;
    const roleFieldId = item.posting?.counterRole.lineRoleFieldId;
    const describe = fieldsOf(item.lines.entityId)
      .filter(
        (f) =>
          f.fieldType.kind === 'textFieldType' &&
          f.fieldType.maximumLength >= TIME_LINE_TEXT_MINIMUM &&
          f.fieldId !== roleFieldId &&
          f.fieldId !== item.posting?.counterRole.lineAccountFieldId &&
          !taxLineFieldIds(operation.tax).includes(f.fieldId),
      )
      .map((f) => ({ id: f.fieldId, label: f.label }));
    if (!describe.length) continue;
    for (const entity of def.entities) {
      const source = entity.entityId;
      if (!timed.has(source) || !active(entity) || source === item.entityId)
        continue;
      const texts = fieldsOf(source).filter(
        (f) => f.fieldType.kind === 'textFieldType',
      );
      const declared = new Set(
        [
          source,
          ...def.relations
            .filter(
              (r) =>
                r.ownership === 'parentScopedChild' &&
                r.targetEntity.targetId === source &&
                active(r),
            )
            .map((r) => r.sourceEntity.targetId),
        ].flatMap((id) => [...amountsOf(id).values()]),
      );
      const currencies = texts.filter((f) => declared.has(f.fieldId));
      const codes = texts.filter(
        (f) =>
          f.fieldType.kind === 'textFieldType' &&
          f.fieldType.maximumLength === 3,
      );
      const ratesOf = (
        valuesOf: (entityId: string) => readonly Field[],
      ): TimeBillingChoice[] => [
        ...valuesOf(source).map((f) => ({
          id: rateKey({ fieldId: f.fieldId }),
          label: `${f.label} of the ${entity.label}`,
        })),
        ...linksOf(source).flatMap((link) =>
          // A built-in number (a credit limit) is not a price of time.
          valuesOf(link.targetEntity.targetId)
            .filter((f) => /:field\.custom_/u.test(f.fieldId))
            .map((f) => ({
              id: rateKey({ via: link.relationId, fieldId: f.fieldId }),
              label: `${f.label} of its ${linkLabel(link.relationId)}`,
            })),
        ),
        ...tables
          .filter((t) => t.entityId !== source && t.entityId !== item.entityId)
          .flatMap((table) => {
            const persons = linksOf(table.entityId).filter((r) =>
              people.has(r.targetEntity.targetId),
            );
            // A row may also name one record the billed record links to.
            const shared = linksOf(table.entityId).flatMap((r) =>
              linksOf(source)
                .filter(
                  (own) =>
                    own.targetEntity.targetId === r.targetEntity.targetId,
                )
                .map((own) => ({
                  table: r.relationId,
                  record: own.relationId,
                })),
            );
            return valuesOf(table.entityId).flatMap((f) =>
              [undefined, ...persons].flatMap((person) =>
                [undefined, ...shared]
                  .filter(
                    (pair) =>
                      !pair || !person || pair.table !== person.relationId,
                  )
                  .map((pair) => ({
                    id: rateKey({
                      table: table.entityId,
                      value: f.fieldId,
                      ...(person && { person: person.relationId }),
                      ...(pair && { match: [pair] }),
                    }),
                    label:
                      person || pair
                        ? `${f.label} in ${table.label}, the row for ${[
                            ...(person
                              ? [
                                  `the person who clocked the time (${linkLabel(person.relationId)})`,
                                ]
                              : []),
                            ...(pair
                              ? [
                                  `its own ${linkLabel(pair.record)} (${linkLabel(pair.table)})`,
                                ]
                              : []),
                          ].join(' and ')}`
                        : `${f.label} in ${table.label}, its only row`,
                  })),
              ),
            );
          }),
      ];
      const rates = ratesOf(plainNumbers);
      // One currency for every record: a rate kept in it bills in it.
      const fixed = FIXED_MONEY_CURRENCIES.filter(
        (code) => ratesOf(amountsIn(code)).length > 0,
      );
      const stages = billStagesOf(def, source);
      const machine = def.stateMachines.find(
        (m) => m.entity.targetId === source && active(m),
      );
      for (const customer of linksOf(source).filter(
        (r) => r.targetEntity.targetId === party,
      ))
        for (const currency of [
          ...(currencies.length ? currencies : codes),
          ...fixed,
        ]) {
          const always = typeof currency === 'string';
          const kept = always ? currency : currency.fieldId;
          const mapping: Mapping = {
            source,
            document: item.entityId,
            customer: customer.relationId,
            currency: kept,
          };
          // An amount of the record bills only in the currency it is kept in.
          const own = [...(always ? [] : amountsOf(source))]
            .filter(([, field]) => field === kept)
            .map(([fieldId]) =>
              fieldsOf(source).find((f) => f.fieldId === fieldId),
            )
            .filter((f) => f !== undefined)
            .map((f) => ({
              id: rateKey({ fieldId: f.fieldId }),
              label: `${f.label} of the ${entity.label}`,
            }));
          const offered = always
            ? ratesOf(amountsIn(currency))
            : [...own, ...rates];
          const roles = roleFieldId
            ? (item.posting?.counterRole.allowedRoleIds ?? []).map((id) => ({
                id,
                label: postingRoleLabel(id),
              }))
            : undefined;
          if (
            !offered.length ||
            generationChoiceProblem(
              def,
              member(mapping, 'Bill time', {
                rate: JSON.parse(offered[0]!.id) as unknown,
                rounding: 'exact',
                detail: 'entry',
                describe: describe[0]!.id,
                ...(roles?.[0] && { role: { roleId: roles[0].id } }),
                ...(operation.tax && { taxCode: { code: 'TAX' } }),
              }),
            ) !== null
          )
            continue;
          result.push({
            mapping: mappingKey(mapping),
            description: `${entity.label} → ${labelOf(item.entityId)} · ${linkLabel(customer.relationId)} · ${always ? `always ${currency}` : currency.label}`,
            rates: offered,
            describe,
            states: (machine?.states ?? [])
              .filter((s) => s.stateId !== machine!.initialState.targetId)
              .map((s) => ({ id: s.stateId, label: s.label ?? s.stateId })),
            ...(stages.length && { stages }),
            ...(roles && { roles }),
            taxed: operation.tax !== undefined,
          });
        }
    }
  }
  return result;
}

const key = z.string().min(1).max(2000);
export const TimeBillingDraft = z.strictObject({
  /** A listed mapping, copied exactly. */
  mapping: key,
  /** A listed selling rate, copied exactly. */
  rate: key,
  rounding: z.enum(['exact', 'quarterHourUp']),
  detail: z.enum(['entry', 'person', 'total']),
  /** Listed states: only time that ended before the record entered them. */
  approvedStates: z.array(key).min(1).max(12).optional(),
  describe: key.optional(),
  roleId: key.optional(),
  taxCode: z.string().regex(TAX_CODE_PATTERN).optional(),
});
export type TimeBillingDraftInput = z.infer<typeof TimeBillingDraft>;

export function draftTimeBilling(
  targets: readonly TimeBillingTarget[],
  label: string,
  input: unknown,
  whenStates?: readonly string[],
): DeclareDocumentGeneration {
  const parsed = TimeBillingDraft.safeParse(input);
  if (!parsed.success)
    throw new Error(
      'Choose the record and invoice, the selling rate, the rounding and how much each line says.',
    );
  const choice = parsed.data;
  const target = targets.find((t) => t.mapping === choice.mapping);
  if (!target)
    throw new Error(
      targets.length
        ? 'Choose a listed record, customer and invoice.'
        : 'No record type with time entries can bill onto an invoice yet: it needs a customer, a currency and an invoice line with a text field.',
    );
  const listed = (choices: readonly TimeBillingChoice[], id: string) =>
    choices.some((c) => c.id === id);
  if (!listed(target.rates, choice.rate))
    throw new Error('Choose a listed selling rate.');
  const describe =
    choice.describe ??
    (target.describe.length === 1 ? target.describe[0]!.id : '');
  if (!listed(target.describe, describe))
    throw new Error(
      `Choose where the invoice line says the time billed: ${target.describe.map((d) => d.label).join(', ')}.`,
    );
  if (choice.approvedStates?.some((s) => !listed(target.states, s)))
    throw new Error(
      `Choose listed states in which time is approved: ${target.states.map((s) => s.label).join(', ')}.`,
    );
  const stages = chosenStages(target.stages, whenStates);
  if (stages && choice.approvedStates)
    throw new Error(
      'Approved time is billed only in the stages it is approved in. Tick those, or the stages it is billed in, not both.',
    );
  if (target.roles && !listed(target.roles, choice.roleId ?? ''))
    throw new Error('Choose a listed posting role for the time.');
  const [source, document, customer, currency] = JSON.parse(target.mapping) as [
    string,
    string,
    string,
    string,
  ];
  return member(
    { source, document, customer, currency },
    label,
    {
      rate: JSON.parse(choice.rate) as unknown,
      rounding: choice.rounding,
      detail: choice.detail,
      ...(choice.approvedStates && {
        approved: { states: choice.approvedStates },
      }),
      describe,
      ...(choice.roleId && { role: { roleId: choice.roleId } }),
      ...(choice.taxCode && { taxCode: { code: choice.taxCode } }),
    },
    stages,
  );
}
