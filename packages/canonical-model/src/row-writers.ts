/**
 * PARTS-1: the engines that store a record by an INSERT of their own, past the
 * one wall every act of a person passes (`parseMutationInput`). The closed list: a
 * test reads the program for such statements and is red for one that is not ruled
 * on (`test/unit/parts-away-places.test.ts`).
 *
 * Until a writer asks what is not there (`absentInputs`), no box and no answer of
 * a type it writes can be put away: a draft bill in another currency would stand
 * there, and nobody would see the currency.
 *
 * Which types those are is read from the design, never named: an engine says so by
 * its acts. An engine that is not known here is held to write what it acts on.
 */
import { lineStockMintedEntities } from './line-stock.js';
import { active, rows, target } from './record-fact.js';
import { isCompanyEntity } from './role-choices.js';

export type RowWriterKey =
  'engineActs' | 'madeFromARecord' | 'openAmounts' | 'theProgram';
export interface RowWriter {
  /** What an owner calls it, at the start of a sentence. */
  readonly says: string;
  /** The record types of this design it writes. */
  readonly types: (design: unknown) => ReadonlySet<string>;
  /** Whether each of its statements holds what it writes to `absentInputs`. */
  readonly asks: boolean;
}

/** The engines whose acts store no record, or only through the wall, by the name
 * space of what they can do. */
const THROUGH_THE_WALL: ReadonlySet<string> = new Set([
  'northstar.billing',
  'northstar.booking',
  'northstar.docgen',
  'northstar.documents',
  'northstar.ledger',
  'northstar.time',
  'northstar.worklog',
]);

/** Types with the types of their lines. */
const withLines = (
  design: unknown,
  types: Iterable<string>,
): ReadonlySet<string> => {
  const of = new Set(types);
  return new Set([
    ...of,
    ...rows(design, 'relations').flatMap((relation) =>
      relation.ownership === 'parentScopedChild' &&
      of.has(target(relation.targetEntity))
        ? [target(relation.sourceEntity)]
        : [],
    ),
  ]);
};
const effectOf = (operation: unknown) =>
  (operation as { readonly effect?: Record<string, unknown> }).effect ?? {};

export const ROW_WRITERS: Readonly<Record<RowWriterKey, RowWriter>> = {
  engineActs: {
    says: 'An engine that posts or holds such records',
    // What its acts read back, with the lines.
    types: (design) => {
      const typeOf = new Map(
        rows(design, 'queries').map((one) => [
          String(one.queryId),
          target(one.sourceEntity),
        ]),
      );
      return withLines(
        design,
        rows(design, 'operations').flatMap((operation) => {
          const { kind, capability } = effectOf(operation);
          const type = typeOf.get(target(operation.readBack));
          return active(operation) &&
            kind === 'registeredCapabilityEffect' &&
            type &&
            !THROUGH_THE_WALL.has(target(capability).split(':')[0]!)
            ? [type]
            : [];
        }),
      );
    },
    asks: false,
  },
  madeFromARecord: {
    says: 'A button that makes such a record from another one',
    types: (design) => withLines(design, lineStockMintedEntities(design)),
    asks: false,
  },
  openAmounts: {
    says: 'A button that makes a bill or uses a payment',
    types: (design) =>
      withLines(
        design,
        ['openItems', 'openItemApplications'].flatMap((section) =>
          rows(design, section).map(({ entityId }) => String(entityId)),
        ),
      ),
    asks: false,
  },
  theProgram: {
    says: 'The program itself',
    // The first company, and what nobody has an act to make: sums, balances and
    // movements. Nobody was ever asked for a box of these.
    types: (design) => {
      const made = new Set(
        rows(design, 'operations').flatMap((operation) => {
          const { kind, entity } = effectOf(operation);
          return active(operation) && kind === 'createRecordEffect'
            ? [target(entity)]
            : [];
        }),
      );
      return new Set(
        rows(design, 'entities').flatMap(({ entityId }) =>
          !made.has(String(entityId)) || isCompanyEntity(String(entityId))
            ? [String(entityId)]
            : [],
        ),
      );
    },
    asks: false,
  },
};

/** Who writes records of this type without asking what is not there. */
export const writersOf = (design: unknown, entityId: string): string[] =>
  Object.values(ROW_WRITERS).flatMap(({ says, types, asks }) =>
    !asks && types(design).has(entityId) ? [says] : [],
  );
