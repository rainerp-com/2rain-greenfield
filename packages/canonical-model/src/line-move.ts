/**
 * LINES-MOVE-1: a button that moves chosen lines of a record to another open
 * record of the same type, or into a new one. This file says what holds
 * together in one (`lineMoveProblem`, asked by Customize and the compiler),
 * resolves it for the runtime (`boundLineMoves`) and says it in words. The
 * same line moves: its record changes and its ID stays, so whatever names the
 * line goes on naming it.
 */
import type {
  DocumentGenerationDeclaration,
  DocumentGenerationMoveLinesTarget,
} from './document-generation-schema.js';
import { listOr } from './bill-stages.js';
import { guardRefusesState } from './document-posting.js';
import { lineStockBindings } from './line-stock.js';
import { withArticle } from './record-follower.js';

/** Surface manifest reader rung of a release with such a button: a runtime
 * that cannot parse it refuses it. Provisional; renumbered at integration. */
export const LINE_MOVE_SURFACE_READER = 248;

/** What the confirmed input carries beside the record: the lines as chosen,
 * where they go (`NEW_RECORD`, `MOVE_BACK` or a record), and the digest that
 * binds the yes to what the person read. */
export const MOVED_LINES = 'lines';
export const MOVED_INTO = 'into';
export const MOVED_NAME = 'name';
export const MOVED_READ = 'read';
export const NEW_RECORD = 'new';
export const MOVE_BACK = 'back';
/** Lines one press moves, those that go along included. */
export const LINE_MOVE_CAP = 100;

/** How the history of both records keeps a move, and what it then says. */
export const LINES_MOVED = 'linesMoved';
export interface MovedLines {
  /** This record's part in it. */
  readonly side: 'from' | 'to';
  readonly other: string;
  /** What moved, by table and the number it had: no words of a line. */
  readonly names: readonly string[];
  readonly back?: true | undefined;
}
/** `named`: the other record, by the name this reader may read. */
export function linesMovedWords(
  kept: unknown,
  named: (recordId: string) => string,
): string {
  let one: Partial<MovedLines>;
  try {
    one = JSON.parse(String(kept)) as Partial<MovedLines>;
  } catch {
    one = {};
  }
  const names = Array.isArray(one.names) ? one.names.map(String) : [];
  const other =
    typeof one.other === 'string' ? named(one.other) : 'another record';
  const what = `${String(names.length)} ${names.length === 1 ? 'line' : 'lines'}`;
  return `${one.back ? 'Took back a move: ' : ''}${what} ${one.side === 'to' ? 'came from' : 'went to'} ${other}${names.length ? `: ${names.join(', ')}` : ''}`;
}

type Row = Readonly<Record<string, unknown>>;
const rows = (def: unknown, key: string): readonly Row[] => {
  const value = (def as Row | null)?.[key];
  return Array.isArray(value) ? (value as Row[]) : [];
};
const ref = (value: unknown): string =>
  String((value as { targetId?: unknown } | null | undefined)?.targetId ?? '');
const live = (row: Row) => row.lifecycle !== 'retired';
const labelOf = (def: unknown, entityId: string) =>
  String(
    rows(def, 'entities').find((e) => e.entityId === entityId)?.label ??
      entityId,
  );

export type LineMoveDeclaration = DocumentGenerationDeclaration & {
  readonly target: DocumentGenerationMoveLinesTarget;
};
export const isLineMove = (
  one: DocumentGenerationDeclaration,
): one is LineMoveDeclaration => one.target.kind === 'moveLines';

/** The line tables of a record type, in the design's order. */
export const lineTablesOf = (def: unknown, entityId: string) =>
  rows(def, 'relations')
    .filter(
      (r) =>
        live(r) &&
        r.ownership === 'parentScopedChild' &&
        ref(r.targetEntity) === entityId,
    )
    .map((r) => ({
      relationId: String(r.relationId),
      entityId: ref(r.sourceEntity),
      label: labelOf(def, ref(r.sourceEntity)),
    }));

const editOf = (def: unknown, entityId: string) =>
  rows(def, 'operations').find(
    (op) =>
      live(op) &&
      (op.effect as Row | undefined)?.kind === 'updateRecordEffect' &&
      ref((op.effect as Row).entity) === entityId,
  );
const createOf = (def: unknown, entityId: string) =>
  rows(def, 'operations').find(
    (op) =>
      live(op) &&
      (op.effect as Row | undefined)?.kind === 'createRecordEffect' &&
      ref((op.effect as Row).entity) === entityId,
  );

/** A link has no name of its own: its pages carry it, and whoever reads those
 * hands it in (`relationLabels` of Customize); else what it leads to. */
export type LinkNames = (relationId: string) => string;
const leadsTo =
  (def: unknown): LinkNames =>
  (relationId) =>
    labelOf(
      def,
      ref(
        rows(def, 'relations').find((r) => r.relationId === relationId)
          ?.targetEntity,
      ),
    );

/** Links by which one line table names a line of another of the same record. */
export const alongLinks = (
  def: unknown,
  entityId: string,
  linesRelationId: string,
  named: LinkNames = leadsTo(def),
) => {
  const tables = lineTablesOf(def, entityId);
  const moved = tables.find((one) => one.relationId === linesRelationId);
  if (!moved) return [];
  return tables.flatMap((table) =>
    table.entityId === moved.entityId
      ? []
      : rows(def, 'relations')
          .filter(
            (r) =>
              live(r) &&
              r.ownership === 'reference' &&
              ref(r.sourceEntity) === table.entityId &&
              ref(r.targetEntity) === moved.entityId,
          )
          .map((r) => ({
            relationId: table.relationId,
            byRelationId: String(r.relationId),
            entityId: table.entityId,
            label: table.label,
            byLabel: named(String(r.relationId)),
          })),
  );
};

/**
 * What two records must agree in, beside what the owner names: every customer
 * or supplier of theirs and every currency, always, and the place their lines
 * take stock from where that stands on the record.
 */
export function alwaysAgree(def: unknown, entityId: string): readonly string[] {
  const party = (id: string) => /:entity\.party$/u.test(id);
  const stock = lineStockBindings(def).flatMap(({ binding: { host } }) =>
    host.entity === entityId && host.location.on === 'header'
      ? [host.location.relation]
      : [],
  );
  return [
    ...rows(def, 'relations').flatMap((r) =>
      live(r) &&
      r.ownership === 'reference' &&
      ref(r.sourceEntity) === entityId &&
      (party(ref(r.targetEntity)) || stock.includes(String(r.relationId)))
        ? [String(r.relationId)]
        : [],
    ),
    ...rows(def, 'logicalFields').flatMap((f) =>
      f.entityId === entityId && f.logicalType === 'currencyCode'
        ? [String(f.fieldId)]
        : [],
    ),
  ];
}

/** The stages in which a record's lines can be edited, so also be moved. */
export function movableStages(
  def: unknown,
  entityId: string,
): readonly { readonly id: string; readonly label: string }[] {
  const machine = rows(def, 'stateMachines').find(
    (m) => live(m) && ref(m.entity) === entityId,
  );
  if (!machine) return [];
  const [namespace, local] = String(machine.machineId).split(':');
  const field = String(
    (machine.stateField as Row | undefined)?.fieldId ??
      `${namespace!}:derived_state_field.${local!}`,
  );
  const guard = editOf(def, entityId)?.precondition;
  return rows(machine, 'states').flatMap((state) =>
    guardRefusesState(guard, field, String(state.stateId))
      ? []
      : [
          {
            id: String(state.stateId),
            label: String(state.label ?? state.stateId),
          },
        ],
  );
}

class Unfit extends Error {}
const unfit = (sentence: string): never => {
  throw new Unfit(sentence);
};

function bindOne(def: unknown, one: LineMoveDeclaration, named?: LinkNames) {
  const { sourceEntityId, gateStateIds, target, label } = one;
  const source = labelOf(def, sourceEntityId);
  const tables = lineTablesOf(def, sourceEntityId);
  const moved = tables.find((t) => t.relationId === target.linesRelationId);
  if (!moved) return unfit(`Choose a line table of ${source} to move.`);
  const links = alongLinks(def, sourceEntityId, target.linesRelationId, named);
  const seen = new Set<string>();
  for (const along of target.along ?? []) {
    const link = links.find(
      (l) =>
        l.relationId === along.relationId &&
        l.byRelationId === along.byRelationId,
    );
    if (!link)
      return unfit(
        `Choose lines of ${source} that name a line of ${moved.label} by a link, so they can go with it.`,
      );
    if (seen.has(link.entityId))
      return unfit(
        `${link.label} can go along by one link only: choose the one that says which line of ${moved.label} they belong to.`,
      );
    seen.add(link.entityId);
  }
  // A line that names a moved one and stays behind would name a line of
  // another record without anybody having been told.
  const left = links.find((l) => !seen.has(l.entityId));
  if (left)
    return unfit(
      `${left.label} name a line of ${moved.label} by “${left.byLabel}”. Let them go along, so nothing is left behind.`,
    );
  for (const { entityId, label: table } of [moved, ...links])
    if (!editOf(def, entityId))
      return unfit(
        `Lines of ${table} cannot be edited, so they cannot be moved either.`,
      );
  if (!createOf(def, sourceEntityId) || !editOf(def, sourceEntityId))
    return unfit(`${source} has to be a record that people add and edit.`);
  const machine = rows(def, 'stateMachines').find(
    (m) => live(m) && ref(m.entity) === sourceEntityId,
  );
  const stages = rows(machine, 'states');
  // Which stages are open is the owner's to say; it is never guessed.
  if (machine && !gateStateIds?.length)
    return unfit(
      `Choose the stages of ${source} in which its lines may be moved. Both records have to be in one of them.`,
    );
  if (gateStateIds?.some((id) => !stages.some((s) => s.stateId === id)))
    return unfit(`Choose stages of ${source} itself.`);
  const movable = movableStages(def, sourceEntityId);
  const shut = stages.filter(
    (s) =>
      gateStateIds?.includes(String(s.stateId)) &&
      !movable.some((one) => one.id === s.stateId),
  );
  if (shut.length)
    return unfit(
      `The lines of ${source} cannot be edited in ${listOr(shut.map((s) => `“${String(s.label)}”`))}, so they cannot be moved there either. Open the stage for editing first, or leave it out.`,
    );
  const known = new Set([
    ...rows(def, 'relations').flatMap((r) =>
      live(r) &&
      r.ownership === 'reference' &&
      ref(r.sourceEntity) === sourceEntityId
        ? [String(r.relationId)]
        : [],
    ),
    ...rows(def, 'fields').flatMap((f) =>
      live(f) && ref(f.entity) === sourceEntityId ? [String(f.fieldId)] : [],
    ),
  ]);
  for (const id of [...(target.sameIds ?? []), ...(target.copyIds ?? [])])
    if (!known.has(id))
      return unfit(`Choose fields and links of ${source} itself.`);
  const twin = (
    rows(
      def,
      'documentGenerations',
    ) as unknown as readonly DocumentGenerationDeclaration[]
  ).filter(
    (g) =>
      isLineMove(g) &&
      g.sourceEntityId === sourceEntityId &&
      g.target.linesRelationId === target.linesRelationId,
  );
  if (twin.length > 1)
    return unfit(
      `${source} already has a button that moves ${moved.label}; “${label}” would be a second one.`,
    );
  return { moved, along: links, source, stages };
}

/** Why the button does not hold together, in the owner's words; or null. */
export function lineMoveProblem(
  def: unknown,
  one: LineMoveDeclaration,
  named?: LinkNames,
): string | null {
  if (one.target.agreeIds !== undefined)
    return 'What two records must agree in is worked out by the program and not declared.';
  try {
    bindOne(def, one, named);
    return null;
  } catch (error) {
    if (error instanceof Unfit) return error.message;
    throw error;
  }
}

/** The declarations as the release stores them. */
export const boundLineMoves = (
  def: unknown,
  all: readonly DocumentGenerationDeclaration[],
): readonly DocumentGenerationDeclaration[] =>
  all.map((one) =>
    isLineMove(one)
      ? {
          ...one,
          target: {
            ...one.target,
            agreeIds: [
              ...new Set([
                ...alwaysAgree(def, one.sourceEntityId),
                ...(one.target.sameIds ?? []),
              ]),
            ],
          },
        }
      : one,
  );

/** What it does, the same to the author and the approver. */
export function lineMoveSentence(
  def: unknown,
  one: LineMoveDeclaration,
  named: LinkNames = leadsTo(def),
): string {
  const { moved, along, source, stages } = bindOne(def, one, named);
  const nameOf = (id: string) =>
    String(
      rows(def, 'fields').find((x) => x.fieldId === id)?.label ??
        rows(def, 'logicalFields').find((x) => x.fieldId === id)?.label ??
        named(id),
    );
  const same = [
    ...new Set([
      ...alwaysAgree(def, one.sourceEntityId),
      ...(one.target.sameIds ?? []),
    ]),
  ].map(nameOf);
  const where = (one.gateStateIds ?? []).map(
    (id) => `“${String(stages.find((s) => s.stateId === id)?.label ?? id)}”`,
  );
  return [
    `“${one.label}” on “${source}” moves the lines a person ticks in ${moved.label} to another ${source}, or into a new one.`,
    ...(along.length
      ? [
          `${along.map((l) => `Its ${l.label}, by “${l.byLabel}”,`).join(' ')} go along with each line.`,
        ]
      : []),
    ...(where.length ? [`Both have to be in ${listOr(where)}.`] : []),
    `Both belong to the same company${same.length ? ` and have the same ${same.join(', ')}` : ''}; a new one copies ${same.length ? 'these' : 'what it needs'}${one.target.copyIds?.length ? ` and ${one.target.copyIds.map(nameOf).join(', ')}` : ''}.`,
    'What a line still plans, the stock held for it and the hours clocked on it go with it. A line of which something was taken from stock stays where it was booked, and so does its cost. A line with a running clock, on a bill or a draft of one, signed for by a customer, booked or waiting for a slip does not move; the page says so by name.',
    `A person reads all of it first and says yes. The history of both says what went where, and the same button takes the last move back while nothing has happened since.`,
    `It takes the right to edit the lines, to edit both records and, for a new one, to add ${withArticle(source)}. Nobody gets a new right.`,
  ].join(' ');
}
