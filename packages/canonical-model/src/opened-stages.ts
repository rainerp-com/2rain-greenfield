/**
 * GREEN-TAG-1 (review B1): a record type with lines is edited in its first
 * stage only, unless its owner opened further stages (`editableIn`). What was
 * approved, posted, or signed or decided by a customer is never edited
 * afterwards, a line of the record as little as the record itself, so a type
 * with opened stages has none of the four, on itself or on its lines,
 * whichever was designed first. A stage the owner locked (BOOKED-STAGES-1) is
 * not opened either. Asked where a change is composed and by the compiler.
 */
import { guardRefusesState } from './document-posting.js';
import { lockedStatesOf } from './locked-stages.js';

type Json = Record<string, unknown>;
const rows = (source: unknown, key: string): Json[] => {
  const value = (source as Json | null)?.[key];
  return Array.isArray(value) ? (value as Json[]) : [];
};
const live = (row: Json) => row.lifecycle !== 'retired';
const target = (value: unknown) =>
  String((value as Json | undefined)?.targetId ?? '');

/** The stages past the first in which a type with lines can be edited. */
function openedStages(
  revision: unknown,
  entityId: string,
  machine: Json,
): string[] {
  const first = target(machine.initialState);
  // Normalizing writes the state field; a package being composed has only the
  // lifecycle it is derived from.
  const [namespace, local] = String(machine.machineId).split(':');
  const stateField = String(
    (machine.stateField as Json | undefined)?.fieldId ??
      `${namespace!}:derived_state_field.${local!}`,
  );
  const states = rows(machine, 'states').map((s) => String(s.stateId));
  const opened = new Set<string>();
  for (const surface of rows(revision, 'surfaces').filter(live)) {
    const editor = surface.documentEditor as Json | undefined;
    for (const state of rows(editor, 'editableStateIds').map(String))
      if (states.includes(state)) opened.add(state);
  }
  for (const operation of rows(revision, 'operations').filter(live)) {
    const effect = operation.effect as Json | undefined;
    if (
      effect?.kind !== 'updateRecordEffect' ||
      target(effect.entity) !== entityId
    )
      continue;
    // A guard that does not say no in a stage leaves that stage open.
    for (const state of states)
      if (!guardRefusesState(operation.precondition, stateField, state))
        opened.add(state);
  }
  return [...opened].filter((state) => state !== first);
}

const labelOf = (revision: unknown, entityId: string) =>
  String(
    rows(revision, 'entities').find((e) => e.entityId === entityId)?.label ??
      entityId,
  );

/** The line tables of a type, and the line tables of those. */
function linesOf(revision: unknown, entityId: string): string[] {
  const own = [entityId];
  const children = rows(revision, 'relations').filter(
    (r) => r.ownership === 'parentScopedChild',
  );
  for (const parent of own)
    for (const r of children) {
      const line = target(r.sourceEntity);
      if (target(r.targetEntity) === parent && !own.includes(line))
        own.push(line);
    }
  return own.slice(1);
}

/** What of a type is settled for good, named as its owner would take it away. */
function settledBy(
  revision: unknown,
  entityId: string,
  lines: readonly string[],
): string | null {
  const own = [entityId, ...lines];
  // A line is edited wherever its record is, so what was approved of a line is
  // settled as the record's own approval is, and named by its line table.
  const machines = rows(revision, 'stateMachines').filter(live);
  for (const type of own)
    for (const machine of machines.filter((m) => target(m.entity) === type)) {
      const approved = rows(machine, 'transitions').find((t) => t.approval);
      if (approved)
        return `the approval of “${String(approved.label)}”${type === entityId ? '' : ` on its ${labelOf(revision, type)}`}`;
    }
  const operations = rows(revision, 'operations').filter(live);
  for (const type of own)
    if (
      operations.some(
        (op) =>
          op.changeApproval &&
          target((op.effect as Json | undefined)?.entity) === type,
      )
    )
      return type === entityId
        ? 'the approval of its edits'
        : `the approval of edits of its ${labelOf(revision, type)}`;
  // An ended rule still stands for what it posted.
  if (
    operations.some((op) =>
      own.includes(
        String(
          ((op.documentPosting as Json | undefined)?.header as Json | undefined)
            ?.entity,
        ),
      ),
    ) ||
    rows(revision, 'postingRules').some((r) =>
      own.includes(String(r.sourceTypeId)),
    )
  )
    return 'its posting to the books or to stock';
  if (
    ['openItems', 'openItemPostings', 'openItemApplications'].some((key) =>
      rows(revision, key).some((r) =>
        own.includes(String(r.openItemEntityId ?? r.entityId)),
      ),
    )
  )
    return 'its open amount';
  const link = rows(revision, 'customerLinks').find(
    (l) =>
      live(l) &&
      own.includes(String(l.entityId)) &&
      ['sign', 'decide'].includes(
        String((l.purpose as Json | undefined)?.kind),
      ),
  );
  if (link) return `the customer link “${String(link.label)}”`;
  const slot = rows(revision, 'documentFields').find(
    (f) =>
      live(f) && f.type === 'signature' && own.includes(String(f.entityId)),
  );
  return slot ? `the customer signature “${String(slot.label)}”` : null;
}

/**
 * The first owner-built type with lines that is edited past its first stage
 * and also settled, in one sentence that names what to take away. `opening`
 * asks as if those stages of one type were open too: the form's question.
 */
export function openedStagesProblem(
  revision: unknown,
  opening?: { readonly entityId: string; readonly stateIds: readonly string[] },
): { readonly subject: string; readonly rule: string } | null {
  for (const machine of rows(revision, 'stateMachines').filter(live)) {
    const entityId = target(machine.entity);
    if (
      !/:entity\.custom_/u.test(entityId) ||
      (opening && opening.entityId !== entityId)
    )
      continue;
    const lines = linesOf(revision, entityId);
    if (!lines.length) continue;
    const opened = [
      ...new Set([
        ...openedStages(revision, entityId, machine),
        ...(opening?.stateIds ?? []),
      ]),
    ];
    const label = labelOf(revision, entityId);
    const named = (stateIds: readonly string[]) =>
      rows(machine, 'states')
        .filter((s) => stateIds.includes(String(s.stateId)))
        .map((s) => `“${String(s.label)}”`);
    const locked = lockedStatesOf(machine);
    const both = opened.filter((state) => locked.includes(state));
    if (both.length)
      return {
        subject: entityId,
        rule: `${label} is set to be never edited while it is ${named(both).join(' or ')}, so it cannot also be opened for editing there: take one of the two away.`,
      };
    const settled = opened.length && settledBy(revision, entityId, lines);
    if (!settled) continue;
    const stages = named(opened);
    return {
      subject: entityId,
      rule: `What was approved, posted, signed or decided is never edited afterwards, so ${label} cannot have both editing while it is ${stages.join(' or ')} and ${settled}: take one of the two away.`,
    };
  }
  return null;
}
