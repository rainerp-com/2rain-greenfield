/**
 * KIND-1: what may be there only once, and what stays as it was agreed.
 */
import {
  actsOfMove,
  effectOf,
  fieldLabel,
  labelOf,
  linkTo,
  live,
  machineOf,
  needOf,
  stageNames,
  writersOf,
} from './config-blocks.js';
import {
  registerConfigBlock,
  type Need,
  type Statement,
} from './config-contract.js';
import { heldFigures } from './kept-records.js';
import { mergedSteps, stepsOfMove } from './merged-steps.js';
import { rows, stateFieldIdOf, target, type Json } from './record-fact.js';

const PLAIN = { money: false, stock: false, givesRight: false } as const;
const NODE = { schemaVersion: 'v6' } as const;
type Needs = NonNullable<Statement['needs']>[number][];
const text = (value: unknown) => String(value ?? '');

/**
 * No two records may say the same (`module-runtime-interpreter.ts` 34027). It is
 * refused beside the box of whoever types it, on the form of a new record and
 * of an edit alike, and another value helps there and then.
 */
registerConfigBlock({
  block: 'only once',
  nature: {
    ...PLAIN,
    changed: { none: 'No change alters it on a live design.' },
    takenOff: { none: 'No change takes it off a live design.' },
  },
  reads: {
    fields: `fieldId entity@ref lifecycle=active|retired
      businessKey=none|tenantEnvironmentCaseInsensitiveUnique
      businessKey(scope=company|everywhere|parent)`,
    createOnlyFields: 'fieldId',
    documentGenerations: `operationId lifecycle
      target:create(header(to) lines(map(to)))`,
    lineFills: 'id map(to)',
  },
  states: (design): Statement => {
    const needs: Needs = [];
    const fixed = new Set(
      rows(design, 'createOnlyFields').map(({ fieldId }) => text(fieldId)),
    );
    const once = new Set<string>();
    for (const field of live(design, 'fields')) {
      const { businessKey: key } = field;
      if (key === undefined || key === 'none') continue;
      const id = text(field.fieldId);
      const entityId = target(field.entity);
      once.add(id);
      const scope = (key as Json).scope;
      const where =
        scope === 'parent'
          ? 'on the same record'
          : scope === 'company'
            ? 'of the company'
            : 'at all';
      const need = needOf(
        'only once',
        `no other ${labelOf(design, entityId)} ${where} may say the same in “${fieldLabel(design, id)}”`,
        { kind: 'limit', values: [id] },
        `Type another “${fieldLabel(design, id)}”.`,
      );
      for (const actId of writersOf(design, entityId, [
        'createRecordEffect',
        ...(fixed.has(id) ? [] : ['updateRecordEffect']),
      ]))
        needs.push({ actId, need });
      // An archived one does not count there, so somebody may have taken it.
      if (typeof key === 'object')
        for (const actId of writersOf(design, entityId, [
          'restoreRecordEffect',
        ]))
          needs.push({
            actId,
            need: { ...need, want: { kind: 'limit', values: [] } },
          });
    }
    // Written by an act, and nobody there can type another one.
    const written = (actId: string, id: string, how: string) => {
      const why = `${how} “${fieldLabel(design, id)}”, where no two may say the same; whether another one says it already is not followed.`;
      needs.push({
        actId,
        need: needOf(
          'only once',
          `no two may say the same in “${fieldLabel(design, id)}”`,
          { kind: 'open', why },
          `Let somebody type “${fieldLabel(design, id)}” themself.`,
        ),
      });
    };
    const copies = [
      ...live(design, 'documentGenerations').map(
        ({ operationId, target: goal }) =>
          [
            text(operationId),
            [...rows(goal, 'header'), ...rows((goal as Json).lines, 'map')],
          ] as const,
      ),
      ...live(design, 'lineFills').map(
        (fill) => [text(fill.id), rows(fill, 'map')] as const,
      ),
    ];
    for (const [actId, pairs] of copies)
      for (const { to } of pairs)
        if (once.has(text(to)))
          written(actId, text(to), 'It copies a value to');
    if (once.size) {
      const merged = mergedSteps(design);
      for (const machine of live(merged, 'stateMachines'))
        for (const move of rows(machine, 'transitions'))
          for (const { setField } of stepsOfMove(merged, move))
            if (setField && once.has(setField.fieldId))
              for (const actId of actsOfMove(design, text(move.transitionId)))
                written(actId, setField.fieldId, 'It writes a value into');
    }
    return { needs };
  },
});

/** The lines of a record, and the lines of those, each by its links upwards. */
const linesOf = (design: unknown, entityId: string) => {
  const found: { entityId: string; up: readonly string[] }[] = [
    { entityId, up: [] },
  ];
  for (const { entityId: parent, up } of found)
    for (const link of live(design, 'relations')) {
      const line = target(link.sourceEntity);
      if (
        link.ownership === 'parentScopedChild' &&
        target(link.targetEntity) === parent &&
        !found.some((one) => one.entityId === line)
      )
        found.push({ entityId: line, up: [text(link.relationId), ...up] });
    }
  return found.slice(1);
};
/** The parts of a design that ask for a value of a record, or take it over. */
const ASKING = [
  ...['stateMachines', 'documentGenerations', 'lineFills', 'progressLinks'],
  'recordCopies',
] as const;
/** Every value that these figures are worked out from, at any depth. */
const worksOutFrom = (design: unknown, ids: readonly string[]) => {
  const reads = new Map<string, Set<string>>();
  const visit = (value: unknown, into: Set<string>): void => {
    if (typeof value === 'string') into.add(value);
    else if (value && typeof value === 'object')
      for (const one of Object.values(value)) visit(one, into);
  };
  for (const section of ['rollups', 'derivedDecimals', 'derivedTotals'])
    for (const row of live(design, section)) {
      const of = reads.get(text(row.fieldId)) ?? new Set<string>();
      reads.set(text(row.fieldId), of);
      visit(row, of);
    }
  const all = new Set(ids);
  for (const id of all) for (const one of reads.get(id) ?? []) all.add(one);
  return all;
};
/**
 * What is held with a record while the one it links to stands so
 * (`kept-records.ts` of the provider): no line is written, and an action that
 * is not named may change none of the figures that were agreed.
 */
registerConfigBlock({
  block: 'kept lines',
  nature: {
    ...PLAIN,
    changed: { by: ['declareKeptWhile'] },
    takenOff: { by: ['declareKeptWhile'] },
  },
  reads: {
    operations: `effect:archiveRecordEffect(entity@ref keeps(whileLinked(
      relationId linkedStateIds stateIds transitionIds)))`,
    stateMachines: `entity@ref stateField(fieldId)
      transitions(transitionId label fromState@ref toState@ref
        argumentFields@ref)`,
    logicBlocks: 'uses(entityId sets(fieldId))',
  },
  states: (design): Statement => {
    const needs: Needs = [];
    const open: NonNullable<Statement['open']>[number][] = [];
    const merged = mergedSteps(design);
    /** What asks for a value somewhere, but the save of the line itself. */
    const asks = (entityId: string) => {
      const own = new Set(
        live(design, 'operations')
          .filter((op) => target(effectOf(op).entity) === entityId)
          .map(({ operationId }) => operationId),
      );
      return JSON.stringify([
        ...ASKING.map((section) => live(design, section)),
        ...rows(design, 'logicBlocks').flatMap((one) =>
          rows(one, 'uses').filter((use) => use.entityId !== entityId),
        ),
        ...live(design, 'formulaRules')
          .filter((rule) =>
            ((rule.boundOperationIds as string[] | undefined) ?? []).some(
              (id) => !own.has(id),
            ),
          )
          .map(({ predicate }) => predicate),
      ]);
    };
    for (const op of live(design, 'operations'))
      for (const kept of rows(effectOf(op).keeps, 'whileLinked')) {
        const entityId = target(effectOf(op).entity);
        const relationId = text(kept.relationId);
        const linked = linkTo(design, relationId);
        const [head, other] = [
          machineOf(design, entityId),
          machineOf(design, linked),
        ];
        if (!head || !other) continue;
        const inside = kept.stateIds as string[];
        const named = (kept.transitionIds as string[] | undefined) ?? [];
        const stands = `while the linked ${labelOf(design, linked)} is ${stageNames(design, kept.linkedStateIds as string[])}`;
        const outside = (
          machine: Json,
          up: readonly string[],
          states: readonly string[],
        ) =>
          states.map((state) => ({
            ...NODE,
            kind: 'comparison',
            operator: 'notEqual',
            left: {
              ...NODE,
              kind: 'path',
              relationIds: up,
              fieldId: stateFieldIdOf(machine),
              select: 'value',
            },
            right: {
              ...NODE,
              kind: 'literal',
              scalar: { kind: 'text', value: state },
            },
          }));
        const all = (terms: readonly unknown[]) =>
          terms.length === 1 ? terms[0] : { ...NODE, kind: 'all', terms };
        const lines = linesOf(design, entityId);
        for (const line of lines) {
          // The walk asks of a box in which stages it is open, and of nothing
          // else (`config-walk.ts`, #open): it would take one of these for open
          // where it is held.
          const said = asks(line.entityId);
          if (
            [
              ...live(design, 'fields')
                .filter((one) => target(one.entity) === line.entityId)
                .map(({ fieldId }) => text(fieldId)),
              ...live(design, 'relations')
                .filter((one) => target(one.sourceEntity) === line.entityId)
                .map(({ relationId }) => text(relationId))
                .filter((id) => id !== line.up[0]),
            ].some((id) => said.includes(`"${id}"`))
          )
            open.push({
              block: 'kept lines',
              entityId: line.entityId,
              subject: `${line.entityId} ${relationId}`,
              why: `The lines of ${labelOf(design, entityId)} stay as they are ${stands}, and something asks for a value on them; whether it can still be changed by then is not followed.`,
            });
          const need: Need = needOf(
            'kept lines',
            `the lines of ${labelOf(design, entityId)} stay as they are ${stands}, once it is ${stageNames(design, inside)}`,
            {
              kind: 'holds',
              strict: false,
              predicate: {
                ...NODE,
                kind: 'any',
                terms: [
                  all(outside(head, line.up, inside)),
                  all(
                    outside(
                      other,
                      [...line.up, relationId],
                      kept.linkedStateIds as string[],
                    ),
                  ),
                ],
              },
            },
            'Change the lines before, or take the record out of that stage first.',
          );
          for (const one of live(design, 'operations')) {
            const { kind, later, entity } = effectOf(one);
            if (
              target(entity) === line.entityId &&
              ([
                'createRecordEffect',
                'updateRecordEffect',
                'archiveRecordEffect',
                'restoreRecordEffect',
              ].includes(text(kind)) ||
                (kind === 'setRelationEffect' && later === true))
            )
              needs.push({ actId: text(one.operationId), need });
          }
        }
        const held = heldFigures(design, entityId, {
          relationId,
          linkedEntityId: linked,
        });
        const figures = [...held.given, ...held.totals, ...held.values];
        const reads = worksOutFrom(
          design,
          figures.map(({ id }) => id),
        );
        if (!figures.length) continue;
        for (const of of [entityId, ...lines.map((one) => one.entityId)]) {
          const machine = machineOf(design, of);
          for (const move of rows(machine, 'transitions')) {
            const id = text(move.transitionId);
            const [from, to] = [target(move.fromState), target(move.toState)];
            // Into or out of those stages it is asked by “kept while”.
            if (
              of === entityId &&
              (named.includes(id) ||
                !inside.includes(from) ||
                !inside.includes(to))
            )
              continue;
            const changes = [
              stateFieldIdOf(machine!),
              ...rows(move, 'argumentFields').map(target),
              ...stepsOfMove(
                merged,
                live(merged, 'stateMachines')
                  .flatMap((one) => rows(one, 'transitions'))
                  .find((one) => one.transitionId === id),
              ).flatMap(({ setField }) => (setField ? [setField.fieldId] : [])),
              ...rows(design, 'logicBlocks')
                .flatMap((one) => rows(one, 'uses'))
                .filter((use) => use.entityId === of)
                .flatMap((use) => rows(use, 'sets'))
                .map(({ fieldId }) => text(fieldId)),
            ].filter((one) => reads.has(one));
            if (!changes.length) continue;
            const why = `“${text(move.label)}” may change ${figures.map(({ label }) => `“${label}”`).join(' or ')}, which stays as it was agreed ${stands}; whether it does is not followed.`;
            for (const actId of actsOfMove(design, id))
              needs.push({
                actId,
                need: needOf(
                  'kept lines',
                  `what was agreed stays ${stands}`,
                  { kind: 'open', why },
                  'Name the action as one that may change it there.',
                ),
              });
          }
        }
      }
    return { needs, open };
  },
});

/** Said on the page of a person's account (0123), never on the record: no act of
 * the record asks for it, and its archive does not ask either (0257). */
registerConfigBlock({
  block: 'login of a record',
  nature: {
    ...PLAIN,
    givesRight: true,
    changed: { none: 'It is written with the type, by no change of its own.' },
    takenOff: { none: 'It is written with the type, by no change of its own.' },
  },
  reads: {},
  quiet: {
    'which records an account may be tied to, on a page of its own': {
      entities:
        'accountLinkTarget(eligibility(relationId filters(fieldId value)))',
    },
  },
  states: () => ({}),
});
