import { z } from 'zod';
import type { VersionedNormalizedApplicationPackage } from './schemas.js';
import { hasLabourRates, labourRateRead } from './time-clock.js';
import { rateAsksOf } from './rate-asks.js';

/**
 * MADE-COST-1: which costs beside its parts and bills go into what a record
 * type makes, and wait on an account of the company's own while it is made.
 *
 * The finish of the type (`gathers.lines`) names the lines; two operations of
 * the record carry the acts: `choose` (which lines this company uses, on which
 * accounts, from which day) and `wait` (what a record cost so far goes to its
 * waiting account, or back). The ledger works out and checks everything
 * (migration 0406): no line is known here by a trade or a type.
 */
export const GATHERED_COST_VERSION = 'gatheredCost/v1' as const;
export const GATHERED_COST_ACTS = ['choose', 'wait'] as const;
export type GatheredCostAct = (typeof GATHERED_COST_ACTS)[number];
export const GATHERED_COST_CAPABILITIES: Readonly<
  Record<GatheredCostAct, string>
> = Object.freeze({
  choose: 'northstar.ledger:capability.ledger_gathered_cost_choose',
  wait: 'northstar.ledger:capability.ledger_gathered_cost_wait',
});
/** The text arguments of each act. */
export const GATHERED_COST_ARGUMENTS: Readonly<
  Record<GatheredCostAct, readonly string[]>
> = Object.freeze({
  choose: ['from', 'lines'],
  wait: ['act', 'day', 'much', 'digest'],
});
/** Operation family: an older runtime would leave these costs out of a finish
 * without a word. */
export const GATHERED_COST_OPERATION_READER = 286;
/** The line every finish has: parts taken and supplier bills. */
export const PARTS_LINE = 'parts';
export const MOST_COST_LINES = 8;

// The language schemas import this file, so it declares its own ID shape.
const id = z
  .string()
  .max(180)
  .regex(
    /^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+:[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/u,
  );
const line = { line: id, label: z.string().trim().min(1).max(80) };
/** One cost line of a finish. */
export const GatheredLine = z.discriminatedUnion('kind', [
  /** The hours clocked on the record, at the cost rate of their work. */
  z.strictObject({ ...line, kind: z.literal('hours') }),
  /** So much for each of those hours; the company says how much, from a day. */
  z.strictObject({ ...line, kind: z.literal('perHour') }),
  /** A percentage of other lines, never of another percentage. */
  z.strictObject({
    ...line,
    kind: z.literal('percent'),
    of: z
      .array(z.union([id, z.literal(PARTS_LINE)]))
      .min(1)
      .max(8),
  }),
  /** A number of the record: typed, or worked out by a rule of the company. */
  z.strictObject({ ...line, kind: z.literal('field'), fieldId: id }),
]);
export type GatheredLine = z.infer<typeof GatheredLine>;
export const GatheredLines = z.array(GatheredLine).min(1).max(MOST_COST_LINES);

export const GatheredCostBinding = z.strictObject({
  bindingVersion: z.literal(GATHERED_COST_VERSION),
  act: z.enum(GATHERED_COST_ACTS),
  /** The record type whose cost it is. */
  entityId: id,
  /** The operation that puts what it makes into stock. */
  finish: id,
  /** What this operation's own permission is given on. */
  resource: id,
});
export type GatheredCostBinding = z.infer<typeof GatheredCostBinding>;

type Row = Record<string, unknown>;
const record = (value: unknown): value is Row =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const rows = (value: unknown, key: string): Row[] =>
  record(value) && Array.isArray(value[key]) ? value[key].filter(record) : [];
const active = (row: Row) => row.lifecycle !== 'retired';
const target = (value: unknown) =>
  record(value) ? String(value.targetId) : '';

/** The finish of a record type, by its design: the operation and its block. */
export function finishOf(
  definition: unknown,
  entityId: string,
): { readonly operation: Row; readonly gathers: Row } | null {
  for (const operation of rows(definition, 'operations')) {
    const block = operation.documentPosting;
    if (!active(operation) || !record(block) || !record(block.gathers))
      continue;
    const link = record(block.roles) ? block.roles.costObject : undefined;
    const named = rows(definition, 'relations').find(
      ({ relationId }) => relationId === link,
    );
    if (target(named?.targetEntity) === entityId)
      return { operation, gathers: block.gathers };
  }
  return null;
}
/** The cost lines a type's finish names; none is parts and bills alone. */
export const gatheredLinesOf = (
  definition: unknown,
  entityId: string,
): readonly GatheredLine[] =>
  (finishOf(definition, entityId)?.gathers.lines ??
    []) as readonly GatheredLine[];

/** Every number of a record that a finish of the design counts as a cost, of
 * whatever type, with the words of its cost line. */
export const costLineFields = (
  definition: unknown,
): readonly { readonly fieldId: string; readonly label: string }[] =>
  rows(definition, 'operations').flatMap((operation) => {
    const block = operation.documentPosting;
    if (!active(operation) || !record(block)) return [];
    return rows(block.gathers, 'lines')
      .filter(({ kind }) => kind === 'field')
      .map(({ fieldId, label }) => ({
        fieldId: String(fieldId),
        label: String(label),
      }));
  });

export const hasGatheredCost = (definition: unknown): boolean =>
  rows(definition, 'operations').some(
    (operation) => operation.gatheredCost !== undefined,
  );

/** The operation of a type that carries an act. */
export function gatheredCostOperation(
  definition: unknown,
  entityId: string | null,
  act: GatheredCostAct,
): Row | undefined {
  return rows(definition, 'operations').find(
    (operation) =>
      active(operation) &&
      record(operation.gatheredCost) &&
      operation.gatheredCost.act === act &&
      operation.gatheredCost.entityId === entityId,
  );
}

/** The numbers of a type that can be a cost line: what a person or a rule
 * writes there is an amount in the currency the company names for it. */
export const costFields = (
  definition: unknown,
  entityId: string,
): readonly { readonly id: string; readonly label: string }[] =>
  rows(definition, 'fields')
    .filter(
      (field) =>
        active(field) &&
        target(field.entity) === entityId &&
        record(field.fieldType) &&
        ['exactDecimalFieldType', 'integerFieldType'].includes(
          String(field.fieldType.kind),
        ) &&
        !String(field.fieldId).endsWith('_line_number'),
    )
    .map(({ fieldId, label }) => ({
      id: String(fieldId),
      label: String(label),
    }));

export const GATHERED_COST_SENTENCES = {
  lines:
    'Each cost line has a name of its own, and there is one line of hours at most.',
  hours:
    'Hours go into what is made only where people clock on the record and a cost rate may be for work. Set that under “Pay rates and labour cost” first.',
  percent:
    'A percentage is taken of parts and bills, hours, an amount an hour or a number of the record, never of another percentage.',
  field: 'A cost line reads a number of the record itself.',
  operation:
    'The cost of what a record type makes is chosen and put aside by two operations of that type, beside its own finish.',
} as const;

/** Why these lines cannot stand on this type, or null. */
export function gatheredLinesProblem(
  definition: unknown,
  entityId: string,
  lines: readonly GatheredLine[],
): string | null {
  const ids = lines.map(({ line }) => line);
  const labels = lines.map(({ label }) => label.toLowerCase());
  if (
    new Set(ids).size !== ids.length ||
    new Set(labels).size !== labels.length ||
    lines.filter(({ kind }) => kind === 'hours').length > 1
  )
    return GATHERED_COST_SENTENCES.lines;
  if (
    lines.some(({ kind }) => kind === 'hours' || kind === 'perHour') &&
    (!hasLabourRates(definition) ||
      rateAsksOf(definition, entityId) === null ||
      !labourRateRead(definition as { operations: unknown[] }, entityId))
  )
    return GATHERED_COST_SENTENCES.hours;
  const numbers = new Set(costFields(definition, entityId).map(({ id }) => id));
  for (const one of lines) {
    if (one.kind === 'field' && !numbers.has(one.fieldId))
      return GATHERED_COST_SENTENCES.field;
    if (
      one.kind === 'percent' &&
      (new Set(one.of).size !== one.of.length ||
        one.of.some(
          (id) =>
            id !== PARTS_LINE &&
            !lines.some(({ line, kind }) => line === id && kind !== 'percent'),
        ))
    )
      return GATHERED_COST_SENTENCES.percent;
  }
  return null;
}

/** The declaration check the compiler runs; null when it is sound or absent. */
export function gatheredCostDeclarationProblem(
  pkg: VersionedNormalizedApplicationPackage,
): { readonly subject: string; readonly rule: string } | null {
  if (pkg.languageVersion !== 'v6') return null;
  const capabilities = new Set(Object.values(GATHERED_COST_CAPABILITIES));
  const seen = new Set<string>();
  for (const operation of rows(pkg, 'operations')) {
    const subject = String(operation.operationId);
    const block = operation.documentPosting;
    if (
      active(operation) &&
      record(block) &&
      record(block.gathers) &&
      block.gathers.lines !== undefined
    ) {
      const link = record(block.roles) ? block.roles.costObject : undefined;
      const owner = target(
        rows(pkg, 'relations').find(({ relationId }) => relationId === link)
          ?.targetEntity,
      );
      const lines = GatheredLines.safeParse(block.gathers.lines);
      const rule = lines.success
        ? gatheredLinesProblem(pkg, owner, lines.data)
        : GATHERED_COST_SENTENCES.lines;
      if (rule) return { subject, rule };
    }
    const effect = operation.effect as Row;
    const capability =
      effect.kind === 'registeredCapabilityEffect'
        ? target(effect.capability)
        : '';
    if (
      operation.gatheredCost === undefined &&
      !capabilities.has(capability as never)
    )
      continue;
    const { data } = GatheredCostBinding.safeParse(operation.gatheredCost);
    const finish = data && finishOf(pkg, data.entityId);
    const permission =
      data &&
      rows(pkg, 'permissions').find(
        ({ permissionId }) => permissionId === target(operation.permission),
      );
    if (
      !data ||
      !finish ||
      finish.operation.operationId !== data.finish ||
      finish.gathers.lines === undefined ||
      capability !== GATHERED_COST_CAPABILITIES[data.act] ||
      operation.confirmation !== 'humanRequired' ||
      operation.tier !== 'o1' ||
      target(permission?.resource) !== data.resource ||
      seen.has(`${data.entityId} ${data.act}`)
    )
      return { subject, rule: GATHERED_COST_SENTENCES.operation };
    seen.add(`${data.entityId} ${data.act}`);
  }
  return null;
}
