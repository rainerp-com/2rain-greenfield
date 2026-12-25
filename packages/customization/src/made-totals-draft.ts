import {
  bindLineTotals,
  currencyBindingOf,
} from '../../canonical-model/src/line-totals.js';
import {
  madeBy,
  typesMadeBy,
  stagesOfType,
} from '../../canonical-model/src/made-totals.js';
import type { VersionedNormalizedApplicationPackage } from '../../canonical-model/src/index.js';
import { TOTAL_PLACES } from './derived-value.js';

/**
 * MADE-PLAN-1, part 3: "Total of what its button made" in Customize: what a
 * record's buttons make, the numbers of it that can be added, and the record's
 * own amounts something can be left of.
 */
export interface MadeTotalOffer {
  readonly entityId: string;
  readonly label: string;
  readonly makes: {
    readonly entityId: string;
    readonly label: string;
    /** Invoices to a customer: their amounts are added by themselves. */
    readonly billed: boolean;
    /** Numbers and amounts of a raised record. */
    readonly fields: readonly { readonly id: string; readonly label: string }[];
    /** Amounts of the record in the currency it is billed in. */
    readonly leftOf: readonly {
      readonly label: string;
      /** Absent for a total, which is named by its label. */
      readonly fieldId?: string;
      readonly scale: number;
    }[];
    /** Stages that do not count, in words. */
    readonly leftOut: readonly string[];
  }[];
}

type Def = Extract<
  VersionedNormalizedApplicationPackage,
  { languageVersion: 'v6' }
>;
const NUMBERS = new Set([
  'integerFieldType',
  'exactDecimalFieldType',
  'moneyFieldType',
  'quantityFieldType',
]);

export function madeTotalOffers(definition: unknown): MadeTotalOffer[] {
  const def = definition as Def;
  if (def.languageVersion !== 'v6') return [];
  const bound = bindLineTotals(def);
  const typed = bound.status === 'bound' ? bound.binding.totalTypes : null;
  const extra = def as Def & {
    readonly rollups?: readonly {
      readonly fieldId: string;
      readonly entityId: string;
      readonly label: string;
    }[];
    readonly derivedTotals?: Def['fields'] extends never
      ? never
      : readonly {
          readonly fieldId: string;
          readonly entityId: string;
          readonly label: string;
        }[];
    readonly derivedDecimals?: readonly { readonly fieldId: string }[];
  };
  const derived = new Set((extra.derivedDecimals ?? []).map((d) => d.fieldId));
  return def.entities.flatMap((entity) => {
    const makes = typesMadeBy(def, entity.entityId).flatMap(
      ({ entityId, billed }) => {
        const made = def.entities.find((e) => e.entityId === entityId);
        if (!made || entity.lifecycle !== 'active') return [];
        const currencies = new Set(
          madeBy(def, entity.entityId, entityId).flatMap(({ target }) =>
            target.kind === 'bill'
              ? [
                  'code' in target.currency
                    ? `fixed:${target.currency.code}`
                    : `stored:${target.currency.fieldId}`,
                ]
              : [],
          ),
        );
        if (billed && currencies.size !== 1) return [];
        const [currency] = currencies;
        const own = def.fields.filter(
          (f) =>
            f.lifecycle === 'active' && f.entity.targetId === entity.entityId,
        );
        const stages = billed ? null : stagesOfType(def, entityId);
        const stageLabel = (id: string) =>
          String(
            def.stateMachines
              .flatMap((m) => m.states)
              .find((s) => s.stateId === id)?.label ?? id,
          );
        return [
          {
            entityId,
            label: made.label,
            billed,
            fields: billed
              ? []
              : def.fields
                  .filter(
                    (f) =>
                      f.lifecycle === 'active' &&
                      f.entity.targetId === entityId &&
                      NUMBERS.has(f.fieldType.kind) &&
                      (f.presence === 'required' || derived.has(f.fieldId)) &&
                      !currencyBindingOf(def, f)?.startsWith('stored:'),
                  )
                  .map((f) => ({ id: f.fieldId, label: f.label })),
            leftOf: billed
              ? [
                  ...own
                    .filter((f) => currencyBindingOf(def, f) === currency)
                    .map((f) => ({
                      label: f.label,
                      fieldId: f.fieldId,
                      scale: 'scale' in f.fieldType ? f.fieldType.scale : 2,
                    })),
                  ...[...(extra.rollups ?? []), ...(extra.derivedTotals ?? [])]
                    .filter(
                      (t) =>
                        t.entityId === entity.entityId &&
                        typed?.get(t.fieldId)?.currency === currency,
                    )
                    .map((t) => ({
                      label: t.label,
                      scale: typed!.get(t.fieldId)!.scale,
                    })),
                ]
              : [],
            leftOut: (stages?.cancelled ?? []).map(stageLabel),
          },
        ];
      },
    );
    return makes.length
      ? [{ entityId: entity.entityId, label: entity.label, makes }]
      : [];
  });
}

export interface MadeTotalChoice {
  readonly entityId: string;
  readonly madeEntityId: string;
  /** `amount` for invoices, `count`, or a number of a raised record. */
  readonly measure: string;
  readonly label: string;
  /** Also show what is left of this amount of the record, by its label. */
  readonly leftOf?: string;
  readonly leftLabel?: string;
  readonly showOn?: readonly ('page' | 'list')[];
}
/** The change a person's choices make; null when one is not offered. */
export function draftMadeTotal(
  offers: readonly MadeTotalOffer[],
  choice: MadeTotalChoice,
): unknown {
  const offer = offers.find((o) => o.entityId === choice.entityId);
  const made = offer?.makes.find((m) => m.entityId === choice.madeEntityId);
  const label = choice.label.trim();
  if (!offer || !made || !label) return null;
  const count = choice.measure === 'count';
  const field = made.fields.find((f) => f.id === choice.measure);
  if (!count && !(made.billed ? choice.measure === 'amount' : field))
    return null;
  const showOn = { showOn: choice.showOn ?? [...TOTAL_PLACES] };
  const total = {
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: offer.entityId,
    value: {
      kind: 'total',
      label,
      source: { kind: 'made', entityId: made.entityId },
      ...(count ? { operator: 'count' } : {}),
      ...(field && !count ? { aggregandFieldId: field.id } : {}),
      ...showOn,
    },
  };
  if (!choice.leftOf) return total;
  const of = made.leftOf.find((l) => l.label === choice.leftOf);
  const leftLabel = choice.leftLabel?.trim();
  if (!of || count || !leftLabel || leftLabel === label) return null;
  return {
    kind: 'changeSet',
    patches: [
      total,
      {
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity: offer.entityId,
        value: {
          kind: 'derivedTotal',
          label: leftLabel,
          expression: {
            kind: 'arithmetic',
            operator: 'subtract',
            left:
              of.fieldId === undefined
                ? { kind: 'value', label: of.label }
                : { kind: 'field', fieldId: of.fieldId },
            right: { kind: 'value', label },
          },
          scale: of.scale,
          ...showOn,
        },
      },
    ],
  };
}

/** What such a total counts, as the approver and the form say it. */
export const madeTotalWords = (made: {
  readonly label: string;
  readonly billed: boolean;
  readonly leftOut: readonly string[];
}) =>
  made.billed
    ? `the “${made.label}” records its own buttons drafted, once they are issued: a draft counts nothing, a voided one no longer counts, and an issued credit note takes off what it gives back until it is voided. It is before tax`
    : `the live “${made.label}” records its own buttons made${made.leftOut.length ? `, without those in ${made.leftOut.map((s) => `“${s}”`).join(', ')}` : ''}`;
