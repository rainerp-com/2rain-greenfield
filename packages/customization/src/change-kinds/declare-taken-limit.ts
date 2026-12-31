import { z } from 'zod';
import { guardableMachineIds } from '../../../compiler/src/workflows.js';
import {
  applyTakenLimit,
  takenDefaultMessage,
  takenLabel,
  takenLimitRule,
  takenLimitsIn,
  takenTotals,
} from '../apply/declare-taken-limit.js';
import { defineChangeKind } from './descriptor.js';
import { draftId } from './draft-ids.js';

/** A total of a record type, and what it could be kept under. */
export interface TakenLimitOffer {
  readonly entityId: string;
  readonly label: string;
  readonly total: string;
  readonly totalLabel: string;
  /** Its numbers and other totals of the same kind. */
  readonly choices: readonly { readonly id: string; readonly label: string }[];
  readonly atMost: string | null;
  readonly message: string | null;
}

/** The persisted member (and the drafter input: the model emits it as is). */
export const TakenLimitPatch = z.strictObject({
  kind: z.literal('declareTakenLimit'),
  entity: draftId,
  /** A total of the record type: what the records that name it take. */
  total: draftId,
  /** A number or another total of the same record. Left out: no limit. */
  atMost: draftId.optional(),
  message: z.string().trim().min(1).max(240).optional(),
});

type Row = Readonly<Record<string, unknown>>;
const rows = (definition: Row, key: string) =>
  (definition[key] ?? []) as readonly Row[];

export function takenLimitOffers(definition: Row): TakenLimitOffer[] {
  const totals = takenTotals(definition);
  if (!totals.length) return [];
  const guardable = guardableMachineIds(definition as never);
  const limits = takenLimitsIn(definition);
  const labels = new Map(
    rows(definition, 'entities')
      .filter(({ lifecycle }) => lifecycle !== 'retired')
      .map((one) => [String(one.entityId), String(one.label)]),
  );
  return totals
    .flatMap(({ entity, total }) => {
      const label = labels.get(entity);
      if (label === undefined) return [];
      const choices = [
        ...rows(definition, 'fields').flatMap((field) =>
          field.lifecycle === 'active' &&
          (field.entity as { targetId?: unknown } | undefined)?.targetId ===
            entity
            ? [String(field.fieldId)]
            : [],
        ),
        ...totals.flatMap((one) =>
          one.entity === entity && one.total !== total ? [one.total] : [],
        ),
      ]
        .filter(
          (atMost) =>
            takenLimitRule(
              definition,
              'limit',
              { entity, total, atMost },
              guardable,
            ).problem === null,
        )
        .map((id) => ({ id, label: takenLabel(definition, id) }));
      const now = limits.find(
        (one) => one.entity === entity && one.total === total,
      );
      return choices.length || now
        ? [
            {
              entityId: entity,
              label,
              total,
              totalLabel: takenLabel(definition, total),
              choices,
              atMost: now?.atMost ?? null,
              // Its own default moves with the names, so it is left empty.
              message:
                now &&
                now.message !==
                  takenDefaultMessage(
                    takenLabel(definition, total),
                    takenLabel(definition, now.atMost),
                  )
                  ? now.message
                  : null,
            },
          ]
        : [];
    })
    .sort(
      (a, b) =>
        a.label.localeCompare(b.label) ||
        a.totalLabel.localeCompare(b.totalLabel),
    );
}

/** What the approver reads for each limit that is set, changed or gone. */
export function takenLimitSentences(from: Row, to: Row): string[] {
  const label = (definition: Row, id: string) =>
    String(
      rows(definition, 'entities').find((one) => one.entityId === id)?.label ??
        id,
    );
  const [before, after] = [takenLimitsIn(from), takenLimitsIn(to)];
  return [
    ...after.flatMap((limit) => {
      const was = before.find(({ ruleId }) => ruleId === limit.ruleId);
      if (
        was?.atMost === limit.atMost &&
        was.message === limit.message &&
        was.total === limit.total
      )
        return [];
      const total = takenLabel(to, limit.total);
      const most = takenLabel(to, limit.atMost);
      return [
        `“${total}” of ${label(to, limit.entity)} may not go above “${most}”${was && was.atMost !== limit.atMost ? `; before, not above “${takenLabel(from, was.atMost)}”` : ''}. It is asked whenever a record that counts in “${total}” is saved, moved to another stage, linked or brought back, by a person, a button, an import, an automation or the assistant, and when “${most}” changes. Two people at once cannot both take the last of it. The refusal says “${limit.message}”, and what is left to a person who may read it. A record that is over already stays as it is and can only come down. A record without “${most}” has no limit.${addsAtMost(to, limit.total, 'adds')}`,
      ];
    }),
    ...before.flatMap((limit) =>
      after.some(({ ruleId }) => ruleId === limit.ruleId)
        ? []
        : [
            `“${takenLabel(from, limit.total)}” of ${label(from, limit.entity)} may go above “${takenLabel(from, limit.atMost)}” again: the limit “${limit.message}” is taken off.${addsAtMost(to, limit.total, 'still adds')}`,
          ],
    ),
  ];
}

/** TOTALS-FREE-1: only a record's own lines have a most; how many other records
 * count in a total is no reason to refuse a save. */
const addsAtMost = (
  definition: Row,
  total: string,
  adds: 'adds' | 'still adds',
): string => {
  const rollup = rows(definition, 'rollups').find(
    ({ fieldId }) => fieldId === total,
  );
  const relation = rows(definition, 'relations').find(
    ({ relationId }) => relationId === rollup?.relationId,
  );
  return relation?.ownership === 'parentScopedChild'
    ? ` “${takenLabel(definition, total)}” ${adds} up at most ${Number(rollup!.maximumLines).toLocaleString('en-US')} lines of each${adds === 'adds' ? '' : ': that number stays'}.`
    : '';
};

const offered = (offer: unknown) => offer as TakenLimitOffer;

/** TOTALS-RULE-1 descriptor: one schema for the form and the drafter. */
export const takenLimitKind = defineChangeKind({
  kind: 'declareTakenLimit',
  upgrade: true,
  takenOff: { holds: ['check'] },
  refusal: {
    code: 'CUSTOMIZE_TAKEN_LIMIT_INVALID',
    repairable: true,
    rules: [
      'declareTakenLimit names a listed total and, as atMost, one of its listed choices; without atMost the limit comes off. It is refused when it changes nothing.',
    ],
  },
  replayEntity: (patch) => patch.entity,
  targets: { key: 'takenLimitOffers', offers: takenLimitOffers },
  apply: applyTakenLimit,
  drafter: {
    input: TakenLimitPatch,
    guidance:
      'Stops other records from taking more than a record has: “orders against a frame may not go above its quantity”. The total of those records comes first (addDerivedValue).',
    examples: [
      {
        kind: 'declareTakenLimit',
        entity: 'northstar.app:entity.custom_example',
        total: 'northstar.app:field.custom_example_taken',
        atMost: 'northstar.app:field.custom_example_quantity',
      },
    ],
  },
  builder: {
    // The Customize page asks for the heading without a name.
    reviewLabel: (label) =>
      label
        ? `Limit on what other records take: “${label}”`
        : 'Limit on what other records take',
    fields: [
      {
        name: 'atMost',
        label: 'May not go above (choose nothing: no limit)',
        control: 'select',
        options: (offer) =>
          offered(offer).choices.map(({ id, label }) => ({ value: id, label })),
        now: (offer) => offered(offer).atMost ?? '',
      },
      {
        name: 'message',
        label: 'Your sentence when it is too much (optional)',
        control: 'text',
        maxLength: 240,
        now: (offer) => offered(offer).message ?? '',
      },
    ],
    offerInput: (offer) => {
      const { entityId, total } = offered(offer);
      return { entity: entityId, total };
    },
    offerLabel: (offer) => {
      const { atMost, choices, label, totalLabel } = offered(offer);
      const now = choices.find(({ id }) => id === atMost)?.label;
      return `${label}: ${totalLabel}${now ? ` (not above ${now})` : ''}`;
    },
    listed: true,
  },
});
