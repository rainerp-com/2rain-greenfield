/**
 * SAY-FLOW-CURE: what the company's own checks (`formulaRules`) and the condition
 * of a button mean for a statement: who has to be able to read what a check goes
 * over, and which boxes are never empty when an act asks for them. Each was
 * pressed on PostgreSQL (`config-flow-cure.proof.ts`).
 */
import { operandsOf, neededValues } from './config-condition.js';
import { met } from './config-contract.js';
import type { Need, Want } from './config-contract.js';
import { active, rows, target, type Json } from './record-fact.js';
import { isUnitOfItem } from './shared-names.js';

const live = (design: unknown, section: string) =>
  rows(design, section).filter(active);
const linkOf = (design: unknown, id: unknown) =>
  live(design, 'relations').find(({ relationId }) => relationId === id);
const effectOf = (op: Json | undefined) => (op?.effect ?? {}) as Json;
const readOf = (design: unknown, entityId: string) =>
  live(design, 'queries').find(
    (one) =>
      one.queryType === 'get' &&
      one.tier === 'q0' &&
      !one.readModel &&
      target(one.sourceEntity) === entityId,
  );
const boundTo = (rule: Json) =>
  (rule.boundOperationIds as readonly string[] | undefined) ?? [];

/** Every field that an expression reads, however deep. */
const fieldsIn = (term: unknown): readonly string[] =>
  !term || typeof term !== 'object'
    ? []
    : [
        ...(typeof (term as Json).fieldId === 'string'
          ? [String((term as Json).fieldId)]
          : []),
        ...Object.values(term).flatMap(fieldsIn),
      ];

/** The types of other records that a check looks at: over a link, or in a total
 * of the records that link here. That a link is filled in asks for no read. */
function typesOf(design: unknown, predicate: unknown): readonly string[] {
  const totals = new Set<string>();
  const seen = new Set<string>();
  const follow = (fieldId: string) => {
    if (seen.has(fieldId)) return;
    seen.add(fieldId);
    for (const one of live(design, 'rollups'))
      if (one.fieldId === fieldId)
        totals.add(target(linkOf(design, one.relationId)?.sourceEntity));
    for (const one of live(design, 'derivedTotals'))
      if (one.fieldId === fieldId) fieldsIn(one.expression).forEach(follow);
  };
  const linked = operandsOf(predicate).flatMap((one) => {
    if (one.kind === 'path')
      return (
        (one.relationIds as readonly string[])
          .map((id) => target(linkOf(design, id)?.targetEntity))
          // The unit of a ware is read for whoever writes the line (`mayReadForRule`).
          .filter((id) => !isUnitOfItem(id, String(one.fieldId)))
      );
    if (typeof one.fieldId === 'string') follow(one.fieldId);
    return [];
  });
  return [...new Set([...linked, ...totals])].filter(Boolean);
}

/** What whoever does this act has to be able to read for its checks:
 * `MODULE_VALIDATION_OPERAND_UNREADABLE` at a save, and before an action
 * `MODULE_TRANSITION_GUARD_REFUSED`, also where the link is empty. */
export function readForChecks(
  design: unknown,
  ...operationIds: readonly unknown[]
): readonly string[] {
  return typesFor(design, operationIds).filter(
    (id) => readOf(design, id)?.legalEntityScope,
  );
}
const typesFor = (design: unknown, operationIds: readonly unknown[]) => [
  ...new Set(
    live(design, 'formulaRules')
      .filter((rule) => boundTo(rule).some((id) => operationIds.includes(id)))
      .flatMap((rule) => typesOf(design, rule.predicate)),
  ),
];
/** The operation that makes a record of this type by its form. */
export const makerOf = (design: unknown, entityId: string) =>
  live(design, 'operations').find(
    (op) =>
      effectOf(op).kind === 'createRecordEffect' &&
      target(effectOf(op).entity) === entityId,
  );

/** What no right of an act says of its checks: an edit asks for the read only
 * where it changes a value that the check compares, and what every company
 * shares a role sees by a tick of its own. */
export function hintsForChecks(
  design: unknown,
): readonly { readonly actId: string; readonly need: Need }[] {
  const labelOf = (entityId: string) =>
    String(
      live(design, 'entities').find((one) => one.entityId === entityId)
        ?.label ?? entityId,
    );
  return live(design, 'operations').flatMap((op) => {
    const { kind } = effectOf(op);
    const edits = kind === 'updateRecordEffect';
    if (
      !edits &&
      kind !== 'createRecordEffect' &&
      kind !== 'transitionStateEffect'
    )
      return [];
    return typesFor(design, [op.operationId])
      .filter((id) => edits || !readOf(design, id)?.legalEntityScope)
      .map((id) => ({
        actId: String(op.operationId),
        need: {
          block: 'read by a check',
          says: `whoever ${edits ? 'changes what a check of the company compares' : 'does this'} has to be able to see a ${labelOf(id)}, because the check looks at one`,
          where: { at: 'own' },
          want: { kind: 'limit', values: [] },
          otherwise: 'refuse',
          refusal:
            kind === 'transitionStateEffect'
              ? 'MODULE_TRANSITION_GUARD_REFUSED'
              : 'MODULE_VALIDATION_OPERAND_UNREADABLE',
          cure: `Give the role the tick that shows a ${labelOf(id)}.`,
        } satisfies Need,
      }));
  });
}

/** Boxes and links of its record that are filled in wherever this button is
 * there: its own condition says so, and an empty one asks nobody. */
export const filledWhileThere = (button: Json): ReadonlySet<string> =>
  new Set(
    rows(button.gateWhen, 'facts')
      .filter(
        ({ kind, is }) =>
          kind === 'choice' || kind === 'yes' || is === 'filled',
      )
      .map((fact) => String(fact.field ?? fact.link)),
  );

/**
 * What an act asks of a box on other records, that every one of them has to have
 * filled in. The walk asks the checks of a save of the record itself alone, so a
 * check that keeps this box filled is read here: always, and then the box is
 * asked for no more than to be there; or only beside some other answers, and then
 * nobody can say.
 */
export function filledOnEach(design: unknown, value: string): Want {
  const filled = { kind: 'filled', value } as const;
  const known =
    live(design, 'fields').find(({ fieldId }) => fieldId === value) ??
    linkOf(design, value);
  const entityId = target(known?.entity ?? known?.sourceEntity);
  /** Whatever writes this box: a check that one of them passes by keeps nothing. */
  const writers = live(design, 'operations')
    .filter(
      (op) =>
        target(effectOf(op).entity) === entityId &&
        (effectOf(op).kind === 'createRecordEffect' ||
          (effectOf(op).kind === 'updateRecordEffect' &&
            known?.entity !== undefined)),
    )
    .map(({ operationId }) => String(operationId));
  const isMust = (id: string) =>
    live(design, 'fields').find(({ fieldId }) => fieldId === id)?.presence ===
      'required' || linkOf(design, id)?.required === true;
  let sometimes = false;
  for (const rule of live(design, 'formulaRules')) {
    if (
      rule.effect !== 'refuse' ||
      !writers.length ||
      !writers.every((id) => boundTo(rule).includes(id)) ||
      !operandsOf(rule.predicate).some(
        (one) =>
          one.kind !== 'path' && (one.fieldId ?? one.relationId) === value,
      )
    )
      continue;
    const found = neededValues(
      { predicate: rule.predicate, strict: false },
      (operand) => ({
        empty:
          operand.kind === 'path' ||
          !isMust(String(operand.fieldId ?? operand.relationId)),
        filled: met('box'),
      }),
    );
    const own = found?.find(({ key }) => key === value);
    if (own?.always) return { ...filled, asked: false };
    if (own || !found) sometimes = true;
  }
  return sometimes
    ? {
        kind: 'open',
        why: 'A check of the company asks for it beside some answers and not beside others; which of them stand there is not followed.',
      }
    : filled;
}
/** Whether a check keeps this box filled on every record of its type. */
export const alwaysFilled = (design: unknown, value: string): boolean => {
  const want = filledOnEach(design, value);
  return want.kind === 'filled' && want.asked === false;
};
