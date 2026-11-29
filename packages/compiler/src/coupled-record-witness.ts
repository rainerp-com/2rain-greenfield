import type { VersionedNormalizedApplicationPackage } from '../../canonical-model/src/schemas.js';
import {
  quantityEntries,
  quantityOutputs,
  type QuantityEntry,
} from '../../canonical-model/src/quantity-entry.js';

export type WitnessValue = string | null | { alias: string; fieldId: string };
export interface WitnessInput {
  values: Record<string, WitnessValue>;
  relations: Record<string, string>;
  omit?: string[];
}
export interface ArrangedRecord extends WitnessInput {
  alias: string;
  entityId: string;
  shared?: string;
}
export interface CoupledRecordWitness {
  observedFields: string[];
  defaults: {
    entityId: string;
    input: WitnessInput;
    arrange: ArrangedRecord[];
  }[];
  prerequisites: ArrangedRecord[];
  prerequisite: ArrangedRecord;
  entered: WitnessInput;
  base: WitnessInput;
  invalid: WitnessInput;
  clear: WitnessInput;
  expected: Record<string, WitnessValue>;
  product: { fieldId: string; operands: [string, string, string] };
  missingCode: string;
  invalidCode: string;
}
/** All domain decisions, including the shape of the negative examples, are
 * made here. The verifier only arranges named records and compares observations. */
export function coupledRecordWitness(b: QuantityEntry): CoupledRecordWitness {
  const u = b.unit,
    c = b.conversion,
    o = b.owner;
  const unit = (alias: string, fixed?: string): ArrangedRecord => ({
    entityId: u.entityId,
    alias,
    values: { [u.placesId]: '0', ...(fixed ? { [u.codeId]: fixed } : {}) },
    relations: {},
    ...(fixed ? { shared: JSON.stringify([u.entityId, u.codeId, fixed]) } : {}),
  });
  const base = unit('a', b.fixed?.code);
  const alt = unit('b');
  const baseCode = { alias: base.alias, fieldId: u.codeId };
  const altCode = { alias: alt.alias, fieldId: u.codeId };
  const owner: ArrangedRecord[] = o
    ? [
        {
          entityId: o.entityId,
          alias: 'c',
          values: { [o.baseCodeId]: baseCode },
          relations: {},
        },
      ]
    : [];
  const relations: Record<string, string> = o ? { [o.relationId]: 'c' } : {};
  const baseInput = {
    values: { [b.fieldId]: '3' },
    relations,
    omit: [b.enteredFieldId, b.enteredCodeId],
  };
  const entered = {
    values: { [b.enteredFieldId]: '2', [b.enteredCodeId]: altCode },
    relations,
    omit: [b.fieldId],
  };
  return {
    observedFields: [
      b.fieldId,
      b.enteredFieldId,
      b.enteredCodeId,
      ...quantityOutputs(b),
    ],
    defaults: [
      { entityId: b.entityId, arrange: [base, ...owner], input: baseInput },
      ...(o
        ? [
            {
              entityId: o.entityId,
              arrange: [base],
              input: { values: { [o.baseCodeId]: baseCode }, relations: {} },
            },
          ]
        : []),
      {
        entityId: u.entityId,
        arrange: [],
        input: { values: { [u.placesId]: '0' }, relations: {} },
      },
      {
        entityId: c.entityId,
        arrange: [],
        input: {
          values: { [c.numeratorId]: '3', [c.denominatorId]: '2' },
          relations: {},
        },
      },
    ],
    prerequisites: [base, alt, ...owner],
    prerequisite: {
      alias: 'd',
      entityId: c.entityId,
      values: { [c.numeratorId]: '3', [c.denominatorId]: '2' },
      relations: {
        [c.fromRelationId]: alt.alias,
        [c.toRelationId]: base.alias,
        ...(c.ownerRelationId ? { [c.ownerRelationId]: 'c' } : {}),
      },
    },
    entered,
    base: baseInput,
    invalid: {
      ...entered,
      values: { ...entered.values, [b.enteredFieldId]: '1' },
    },
    clear: {
      values: {
        [b.enteredFieldId]: null,
        [b.enteredCodeId]: null,
        [b.fieldId]: '3',
      },
      relations: {},
    },
    expected: {
      [b.enteredFieldId]: '2',
      [b.enteredCodeId]: altCode,
      [b.baseCodeId]: baseCode,
      [b.evidence.numerator]: '3',
      [b.evidence.denominator]: '2',
      [b.evidence.direction]: 'direct',
    },
    product: { fieldId: b.fieldId, operands: ['2', '3', '2'] },
    missingCode: 'UNIT_CONVERSION_UNAVAILABLE',
    invalidCode: 'UNIT_CONVERSION_NOT_EXACT',
  };
}

export function coupledScenarios(
  revision: VersionedNormalizedApplicationPackage,
) {
  return quantityEntries(revision).map((b) => ({
    entityId: b.entityId,
    subjectId: b.fieldId,
    kind: 'coupledRecord' as const,
    probePolarity: 'positiveAndNegative' as const,
    provider: 'realPostgresql' as const,
    witness: coupledRecordWitness(b),
  }));
}

/** Older artifacts lack source bytes. A coupled operation still needs its source witness. */
export function hasCoupledOperation(payload: unknown): boolean {
  const ops = (
    payload as {
      operations?: { inputContract?: { quantityEntries?: unknown } }[];
    } | null
  )?.operations;
  return (
    Array.isArray(ops) &&
    ops.some(
      (op) =>
        op.inputContract && Object.hasOwn(op.inputContract, 'quantityEntries'),
    )
  );
}
