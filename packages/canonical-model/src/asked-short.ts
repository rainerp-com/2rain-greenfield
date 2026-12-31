import { z } from 'zod';

import { moneyOf, type CreditCurrency } from './credit-limit.js';
import { listedTypes } from './engine-listed-types.js';
import { lineStockBindings } from './line-stock.js';
import { active, rows, target, type Json } from './record-fact.js';

/**
 * ASKED-SHORT-1: the record types of which a company keeps what was asked for
 * and was not to be had. An engine that refuses says what was short
 * (`packages/runtime/src/asked-short.ts`); which types are kept, for whom an ask
 * is and what it would have been worth is this choice alone. A design without it
 * compiles to the bytes it had, and nothing is kept.
 */

/** A lower runtime does not know the key and would keep nothing. */
export const ASKED_SHORT_OPERATION_READER = 420;
export const MAX_ASKED_SHORT = 64;

export const askedShortSchemas = (id: z.ZodType<string>) => ({
  askedShort: z
    .array(
      z.strictObject({
        entityId: id,
        /** The link that says for whom, on the type or on what it is a line of. */
        relationId: id.optional(),
        /** The amount an ask would have been worth: on the type itself, or on
         * its lines where they take stock. */
        worthFieldId: id.optional(),
      }),
    )
    .min(1)
    .max(MAX_ASKED_SHORT)
    .refine(
      (all) => new Set(all.map((one) => one.entityId)).size === all.length,
      'askedShort: one entry per record type',
    )
    .optional(),
});

export interface AskedShortChoice {
  readonly entityId: string;
  readonly relationId?: string;
  readonly worthFieldId?: string;
}
/** A choice with all that keeping an ask needs to know. */
export interface BoundAskedShort {
  readonly entityId: string;
  /** The links up to the record that says for whom; empty: the record itself. */
  readonly above?: readonly string[];
  readonly forWhom?: { readonly relationId: string; readonly entityId: string };
  readonly worth?: {
    readonly fieldId: string;
    readonly currency: CreditCurrency;
    /** The amount stands on the line that takes the thing, not on the record. */
    readonly line?: AskedLine;
    /** The currency stands on the record it is a line of, by this link. */
    readonly currencyAbove?: string;
  };
}

export const askedShortIn = (def: unknown): readonly AskedShortChoice[] =>
  rows(def, 'askedShort').map((row) => ({
    entityId: String(row.entityId),
    ...(typeof row.relationId === 'string' && { relationId: row.relationId }),
    ...(typeof row.worthFieldId === 'string' && {
      worthFieldId: row.worthFieldId,
    }),
  }));
export const declaresAskedShort = (def: unknown): boolean =>
  askedShortIn(def).length > 0;

const booked = (def: unknown) =>
  rows(def, 'operations').flatMap((op) => {
    const booking = op.booking as Json | undefined;
    return active(op) &&
      booking?.operation === 'hold' &&
      typeof booking.ownerEntity === 'string' &&
      typeof booking.resourceEntity === 'string'
      ? [{ asks: booking.ownerEntity, thing: booking.resourceEntity }]
      : [];
  });
const stocked = (def: unknown) =>
  lineStockBindings({ operations: rows(def, 'operations') }).map(
    ({ binding }) => {
      const to = (relationId: string) =>
        target(
          rows(def, 'relations').find((one) => one.relationId === relationId)
            ?.targetEntity,
        );
      return {
        asks: binding.host.entity,
        thing: to(binding.host.item),
        place: to(binding.host.location.relation),
      };
    },
  );

/** The types that ask for a thing, a kind or an amount, by what the design
 * books and takes from stock: none is named here. */
export const askingTypes = (def: unknown): readonly string[] => {
  const all = new Set(
    [...booked(def), ...stocked(def)].map(({ asks }) => asks),
  );
  return listedTypes(def, all).map(({ entityId }) => entityId);
};
/** What can be asked for, and where, on these types. */
export const askedThings = (
  def: unknown,
  asking: ReadonlySet<string>,
): {
  readonly things: readonly string[];
  readonly places: readonly string[];
  /** Whether one of them books: then an ask is for hours. */
  readonly books: boolean;
} => ({
  books: booked(def).some(({ asks }) => asking.has(asks)),
  things: [
    ...new Set(
      [...booked(def), ...stocked(def)].flatMap(({ asks, thing }) =>
        asking.has(asks) ? [thing] : [],
      ),
    ),
  ].sort(),
  places: [
    ...new Set(
      stocked(def).flatMap(({ asks, place }) =>
        asking.has(asks) ? [place] : [],
      ),
    ),
  ].sort(),
});

/** The type and what it is a line of, up to the top, with the links between. */
function upwards(def: unknown, entityId: string) {
  const all: { entityId: string; above: readonly string[] }[] = [
    { entityId, above: [] },
  ];
  for (let at = all[0]; at;) {
    const from = at;
    const up = rows(def, 'relations').find(
      (one) =>
        active(one) &&
        one.ownership === 'parentScopedChild' &&
        target(one.sourceEntity) === from.entityId,
    );
    const next = up && target(up.targetEntity);
    at =
      next === undefined || all.some((one) => one.entityId === next)
        ? undefined
        : { entityId: next, above: [...from.above, String(up!.relationId)] };
    if (at) all.push(at);
  }
  return all;
}

/** Lines that take stock: what an amount of one of them is of. */
export interface AskedLine {
  readonly entityId: string;
  /** The links to the record, to the thing, and to the place if it has one. */
  readonly parent: string;
  readonly thing: string;
  readonly place?: string;
  /** How many of the thing the amount is for, in the unit it is counted in. */
  readonly quantityFieldId: string;
}

export interface AskedShortOption {
  readonly id: string;
  readonly label: string;
}
const labelOf = (def: unknown, entityId: string) =>
  String(
    rows(def, 'entities').find((one) => one.entityId === entityId)?.label ??
      entityId,
  );
/** The links that can say for whom somebody asks. */
export function askedForLinks(
  def: unknown,
  entityId: string,
): readonly (AskedShortOption & {
  readonly above: readonly string[];
  readonly entityId: string;
})[] {
  const { things, places } = askedThings(def, new Set([entityId]));
  return upwards(def, entityId).flatMap((at) =>
    rows(def, 'relations').flatMap((one) => {
      const to = target(one.targetEntity);
      return active(one) &&
        one.ownership !== 'parentScopedChild' &&
        target(one.sourceEntity) === at.entityId &&
        !things.includes(to) &&
        !places.includes(to)
        ? [
            {
              id: String(one.relationId),
              label: `${labelOf(def, to)}${at.above.length ? ` of the ${labelOf(def, at.entityId)}` : ''}`,
              above: at.above,
              entityId: to,
            },
          ]
        : [];
    }),
  );
}
/** The amounts that can say what an ask was worth, each with its currency:
 * always the same, on the record, or on the one it is a line of. Where the lines
 * of the type take stock, what is short is one line of it: then an amount of such
 * a line is offered, and never one of the whole record. */
export function askedWorths(
  def: unknown,
  entityId: string,
): readonly (AskedShortOption & {
  readonly currency: CreditCurrency;
  readonly currencyAbove?: string;
  readonly line?: AskedLine;
})[] {
  const taking = lineStockBindings({
    operations: rows(def, 'operations'),
  }).flatMap(({ binding: { host } }) =>
    host.entity === entityId ? [host] : [],
  );
  if (taking.length) {
    const seen = new Set<string>();
    return taking.flatMap((host) => {
      if (seen.has(host.lineEntity)) return [];
      seen.add(host.lineEntity);
      return amountsOf(def, host.lineEntity, host.entity, host.lines).map(
        (one) => ({
          ...one,
          label: `${labelOf(def, host.lineEntity)}: ${one.label}`,
          line: {
            entityId: host.lineEntity,
            parent: host.lines,
            thing: host.item,
            ...(host.location.on === 'line' && {
              place: host.location.relation,
            }),
            quantityFieldId: host.quantity,
          },
        }),
      );
    });
  }
  const above = upwards(def, entityId)[1];
  return amountsOf(def, entityId, above?.entityId, above?.above[0]);
}
/** The amounts of a type; `up` leads to the record its lines stand on. */
function amountsOf(
  def: unknown,
  entityId: string,
  above: string | undefined,
  up: string | undefined,
) {
  const own = moneyOf(def, entityId);
  return [
    ...own.map((one) => ({ ...one, currencyAbove: undefined })),
    ...(above ? moneyOf(def, entityId, above) : [])
      .filter((one) => !own.some(({ fieldId }) => fieldId === one.fieldId))
      .map((one) => ({ ...one, currencyAbove: up })),
  ].map(({ fieldId, label, currency, currencyAbove }) => ({
    id: fieldId,
    label,
    currency,
    ...('fieldId' in currency && currencyAbove && { currencyAbove }),
  }));
}

/** What does not hold together, in words, or null. */
export function askedShortProblem(
  def: unknown,
): { readonly entityId: string; readonly message: string } | null {
  const asking = askingTypes(def);
  for (const { entityId, relationId, worthFieldId } of askedShortIn(def)) {
    const message = !asking.includes(entityId)
      ? 'What was asked for and not to be had can be kept only of a record type that is in use, has a list, and books something or takes stock for its lines.'
      : relationId !== undefined &&
          !askedForLinks(def, entityId).some(({ id }) => id === relationId)
        ? 'The link that says for whom something was asked stands on the record type or on the record it is a line of, and does not lead to the thing itself.'
        : worthFieldId !== undefined &&
            !askedWorths(def, entityId).some(({ id }) => id === worthFieldId)
          ? 'What an ask would have been worth is an amount of money on the record type itself; where its lines take stock, it is an amount of such a line.'
          : null;
    if (message) return { entityId, message };
  }
  return null;
}

export const bindAskedShort = (def: unknown): readonly BoundAskedShort[] =>
  askedShortIn(def).map(({ entityId, relationId, worthFieldId }) => {
    const link = askedForLinks(def, entityId).find(
      ({ id }) => id === relationId,
    );
    const worth = askedWorths(def, entityId).find(
      ({ id }) => id === worthFieldId,
    );
    return {
      entityId,
      ...(link && {
        ...(link.above.length && { above: link.above }),
        forWhom: { relationId: link.id, entityId: link.entityId },
      }),
      ...(worth && {
        worth: {
          fieldId: worth.id,
          currency: worth.currency,
          ...(worth.currencyAbove && { currencyAbove: worth.currencyAbove }),
          ...(worth.line && { line: worth.line }),
        },
      }),
    };
  });
/** The choices of a pinned surface payload. */
export const boundAskedShort = (
  surfacePayload: unknown,
): readonly BoundAskedShort[] =>
  (
    surfacePayload as {
      readonly askedShort?: readonly BoundAskedShort[];
    } | null
  )?.askedShort ?? [];
