/**
 * KIND-2: limits and rules over other records: where a record stands in a tree,
 * one code for one thing, a meter that only goes up, what is due again, and a
 * total that others may not take more of. What breaks one is refused by whoever
 * saves the record, and another value helps there and then.
 */
import {
  actsOfMove,
  effectOf,
  fieldLabel,
  labelOf,
  linkFrom,
  linkTo,
  live,
  machineOf,
  needOf,
  rowOf,
  stageNames,
  writersOf,
} from './config-blocks.js';
import { isGiven, keptTo } from './config-blocks-bills.js';
import {
  registerConfigBlock,
  type Need,
  type Statement,
  type Want,
} from './config-contract.js';
import { mustBeGiven } from './older-may-lack.js';
import { rows, target, type Json } from './record-fact.js';

const PLAIN = { money: false, stock: false, givesRight: false } as const;
const V6 = { schemaVersion: 'v6' } as const;
const SAME = (by: string) => ({
  changed: { by: [by] },
  takenOff: { by: [by] },
});
type Needs = NonNullable<Statement['needs']>[number][];
const text = (value: unknown) => String(value ?? '');
const KEPT: Want = { kind: 'limit', values: [] };
const required = (design: unknown, relationId: string) =>
  mustBeGiven(rowOf(design, 'relations', 'relationId', relationId));

/** Whoever makes, changes or brings back a record of this type. */
const savers = (design: unknown, entityId: string) =>
  writersOf(design, entityId, [
    'createRecordEffect',
    'updateRecordEffect',
    'restoreRecordEffect',
  ]);
/** Whoever changes one of these links of a saved record. */
const relinks = (design: unknown, ids: readonly string[]) =>
  live(design, 'operations')
    .filter((op) => {
      const { kind, relationId } = effectOf(op);
      return kind === 'setRelationEffect' && ids.includes(text(relationId));
    })
    .map(({ operationId }) => text(operationId));

/**
 * A tree of records (`record-tree-guard.ts` of the provider, `recordTreeRefused`):
 * asked after the row is written, by whoever makes one, links it or brings it
 * back. It stands in one place, never in itself, and at most twenty levels deep.
 * An edit writes no link, so it asks nothing of an edit.
 */
registerConfigBlock({
  block: 'record tree',
  nature: { ...PLAIN, ...SAME('declareRecordTree') },
  reads: {
    recordTrees: 'label links',
    relations: `relationId sourceEntity@ref targetEntity@ref required
      lifecycle=active|retired`,
    operations: `operationId lifecycle=active|retired
      effect:setRelationEffect(relationId)
      effect:createRecordEffect(entity@ref)
      effect:restoreRecordEffect(entity@ref)`,
    entities: 'entityId label',
  },
  quiet: { 'its own name': { recordTrees: 'treeId' } },
  states: (design): Statement => {
    const needs: Needs = [];
    for (const tree of rows(design, 'recordTrees')) {
      const links = tree.links as readonly string[];
      for (const entityId of new Set(links.map((id) => linkFrom(design, id)))) {
        const own = links.filter((id) => linkFrom(design, id) === entityId);
        const musts = own.filter((id) => required(design, id));
        const ask = (actIds: readonly string[], says: string, want: Want) => {
          const need: Need = needOf(
            'record tree',
            says,
            want,
            musts.length > 1
              ? 'Let only one of the links be a must, or take one of them out of the tree.'
              : 'Choose another place.',
          );
          for (const actId of actIds) needs.push({ actId, need });
        };
        const makes = writersOf(design, entityId, ['createRecordEffect']);
        const names = (ids: readonly string[]) =>
          ids
            .map((id) => `“${labelOf(design, linkTo(design, id))}”`)
            .join(' and ');
        if (musts.length > 1)
          ask(
            makes,
            `in “${text(tree.label)}” a record stands in one place at a time`,
            {
              kind: 'never',
              why: `${names(musts)} have to be filled in, and each is a place in “${text(tree.label)}”.`,
            },
          );
        ask(
          [
            ...(musts.length > 1 ? [] : makes),
            ...writersOf(design, entityId, ['restoreRecordEffect']),
            ...relinks(design, own),
          ],
          `in “${text(tree.label)}” a record stands in one place at a time, never in itself, and at most twenty levels deep`,
          KEPT,
        );
      }
    }
    return { needs };
  },
});

/**
 * One code of one partner stands for one thing (`partner-code-guard.ts`): asked
 * of every writer of such a record. Both links are musts of the type, and a row
 * without a code asks nobody.
 */
registerConfigBlock({
  block: 'partner code',
  nature: { ...PLAIN, ...SAME('declarePartnerCodes') },
  reads: {
    partnerCodes: 'entityId partnerRelationId thingRelationId codeFieldId',
    relations: 'relationId targetEntity@ref',
    fields: 'fieldId label',
    entities: 'entityId label',
    operations: `operationId lifecycle=active|retired
      effect:setRelationEffect(relationId)
      effect:createRecordEffect(entity@ref)
      effect:updateRecordEffect(entity@ref)
      effect:restoreRecordEffect(entity@ref)`,
  },
  quiet: {
    'words that are found by: they may say the same': {
      partnerCodes: 'wordsFieldId',
    },
  },
  states: (design): Statement => ({
    needs: rows(design, 'partnerCodes').flatMap((one) => {
      const entityId = text(one.entityId);
      const code = text(one.codeFieldId);
      const [whose, thing] = [one.partnerRelationId, one.thingRelationId].map(
        text,
      ) as [string, string];
      const name = (id: string) => labelOf(design, linkTo(design, id));
      const need = needOf(
        'partner code',
        `one “${fieldLabel(design, code)}” of one ${name(whose)} stands for one ${name(thing)}`,
        keptTo(design, [code], { kind: 'limit', values: [code] }),
        'Use another code, or change the one that is there.',
      );
      return [
        ...writersOf(design, entityId).map((actId) => ({ actId, need })),
        // Nobody types another code there.
        ...[
          ...writersOf(design, entityId, ['restoreRecordEffect']),
          ...relinks(design, [whose, thing]),
        ].map((actId) => ({ actId, need: { ...need, want: KEPT } })),
      ];
    }),
  }),
});

const given = (fieldId: string) => isGiven(fieldId);
const linked = (relationId: string) => ({
  ...{ ...V6, kind: 'required' },
  operand: { ...V6, kind: 'link', relationId },
});
const not = (term: unknown) => ({ ...V6, kind: 'not', term });
/**
 * A reading of a meter (`meter-readings.ts`, `requireMeterReading`): with its
 * number and its meter it needs its day; the day has been, and the number is not
 * lower than the one before without a word. Asked of every writer, and of an
 * archive, which takes one out between two others.
 */
registerConfigBlock({
  block: 'meter reading',
  nature: {
    ...PLAIN,
    changed: { none: 'No change alters it on a live design.' },
    takenOff: { none: 'No change takes it off a live design.' },
  },
  reads: {
    meterReadings: `entityId relationId dayFieldId readingFieldId reasonFieldId
      newMeterFieldId meter`,
    fields: 'fieldId label',
    relations: 'relationId targetEntity@ref',
    operations: `operationId lifecycle=active|retired
      effect:setRelationEffect(relationId)
      effect:createRecordEffect(entity@ref)
      effect:updateRecordEffect(entity@ref)
      effect:archiveRecordEffect(entity@ref)
      effect:restoreRecordEffect(entity@ref)`,
  },
  quiet: { 'its own name': { meterReadings: 'id' } },
  states: (design): Statement => ({
    needs: rows(design, 'meterReadings').flatMap((one) => {
      const entityId = text(one.entityId);
      const [owner, day, value, reason] = [
        ...[one.relationId, one.dayFieldId],
        ...[one.readingFieldId, one.reasonFieldId],
      ].map(text) as [string, string, string, string];
      const boxes = [
        ...[day, value, reason],
        ...(one.newMeterFieldId === undefined
          ? []
          : [text(one.newMeterFieldId)]),
      ];
      const label = (id: string) => `“${fieldLabel(design, id)}”`;
      const withDay = needOf(
        'meter reading',
        `a reading counts from its day, so ${label(day)} has to be filled in with ${label(value)}`,
        {
          ...{ kind: 'holds', strict: false },
          predicate: {
            ...{ ...V6, kind: 'any' },
            terms: [given(day), not(given(value)), not(linked(owner))],
          },
        },
        `Make ${label(day)} a must, and show it on the form.`,
      );
      const inOrder = needOf(
        'meter reading',
        `${label(day)} is no day to come, and a reading of “${text(one.meter)}” that is lower than the one before says why in ${label(reason)}`,
        keptTo(design, boxes, { kind: 'limit', values: [] }),
        'Correct the reading or its day, or say why it is lower.',
      );
      return [
        ...[...writersOf(design, entityId), ...relinks(design, [owner])].map(
          (actId) => ({ actId, need: withDay }),
        ),
        ...[
          ...savers(design, entityId),
          ...writersOf(design, entityId, ['archiveRecordEffect']),
          ...relinks(design, [owner]),
        ].map((actId) => ({ actId, need: inOrder })),
      ];
    }),
  }),
});

/**
 * What is due again is worked out when somebody looks. It asks two things of an
 * act: the day something was last done has been (`requireFirstDay`), and a
 * button that makes the next one waits until the last is finished
 * (`docgen-capability-executor.ts`, `openFollowUp`), cancelled ones apart.
 */
registerConfigBlock({
  block: 'due again',
  nature: { ...PLAIN, ...SAME('declareDue') },
  reads: {
    dueRules: `entityId label start(dayFieldId)
      done(relationId stateIds)`,
    documentGenerations: `operationId lifecycle sourceEntityId
      target:create(entityId backLinkRelationId)`,
    relations: 'relationId sourceEntity@ref',
    stateMachines: `entity@ref lifecycle=active|retired states(stateId label)
      transitions(fromState@ref toState@ref meaning=cancels)`,
    fields: 'fieldId label',
    operations: `operationId lifecycle=active|retired
      effect:createRecordEffect(entity@ref)
      effect:updateRecordEffect(entity@ref)`,
  },
  quiet: {
    'when it is due: an empty one is told as not known, and stops nobody': {
      dueRules: `id aboutRelationId time(unit=day|month count countFieldId soonDays)
        use(meter amount amountFieldId soon) start(readingFieldId)
        done(dayFieldId)`,
    },
  },
  states: (design): Statement => {
    const needs: Needs = [];
    for (const rule of rows(design, 'dueRules')) {
      const { start, done } = rule as { start?: Json; done: Json };
      const day = text(start?.dayFieldId);
      if (start)
        for (const actId of writersOf(design, text(rule.entityId)))
          needs.push({
            actId,
            need: needOf(
              'due again',
              `“${fieldLabel(design, day)}” says when it was last done, so it is no day to come`,
              keptTo(design, [day], { kind: 'limit', values: [day] }),
              'Type the day it was last done.',
            ),
          });
      const back = text(done.relationId);
      const next = linkFrom(design, back);
      const machine = machineOf(design, next);
      const moves = rows(machine, 'transitions');
      const open = rows(machine, 'states')
        .map(({ stateId }) => text(stateId))
        .filter((id) => {
          const into = moves.filter((t) => target(t.toState) === id);
          return (
            moves.some((t) => target(t.fromState) === id) &&
            !(done.stateIds as string[]).includes(id) &&
            !(into.length && into.every(({ meaning }) => meaning === 'cancels'))
          );
        });
      const over = rows(machine, 'states')
        .map(({ stateId }) => text(stateId))
        .filter((id) => !open.includes(id));
      for (const button of live(design, 'documentGenerations')) {
        const goal = button.target as Json;
        if (
          goal.kind === 'create' &&
          goal.entityId === next &&
          goal.backLinkRelationId === back
        )
          needs.push({
            actId: text(button.operationId),
            need: needOf(
              'due again',
              `the last ${labelOf(design, next)} has to be finished before the next one is made: ${stageNames(design, over)}`,
              { kind: 'stage', stateIds: over },
              'Finish the last one, or call it off.',
              { at: 'here', relationId: back, none: 'meets' },
            ),
          });
      }
    }
    return { needs };
  },
});

/** The link that is counted over, and what is added up there. */
const totalOf = (design: unknown, fieldId: string) =>
  live(design, 'rollups').find((one) => one.fieldId === fieldId);
/**
 * A total that other records may not take more of (`taken-limits.ts`): asked on
 * both sides, of whoever writes a record that is counted and of whoever writes
 * the one that is taken from, over what stands there after the press. Nobody is
 * stopped who takes no more than before, and without a number there is no limit.
 */
registerConfigBlock({
  block: 'taken limit',
  nature: { ...PLAIN, ...SAME('declareTakenLimit') },
  reads: {
    formulaRules: `message taken predicate@condition lifecycle`,
    rollups: `fieldId entityId label lifecycle relationId aggregandFieldId filter@condition
      source`,
    relations: 'relationId sourceEntity@ref targetEntity@ref',
    fields: 'fieldId label',
    stateMachines: `entity@ref lifecycle=active|retired
      transitions(transitionId)`,
    operations: `operationId lifecycle=active|retired
      effect:setRelationEffect(relationId)
      effect:createRecordEffect(entity@ref)
      effect:updateRecordEffect(entity@ref)
      effect:archiveRecordEffect(entity@ref)
      effect:restoreRecordEffect(entity@ref)`,
  },
  states: (design): Statement => {
    const needs: Needs = [];
    const open: NonNullable<Statement['open']>[number][] = [];
    // What the limit itself compares is no say of somebody else.
    const others = {
      ...(design as Json),
      formulaRules: rows(design, 'formulaRules').filter((one) => !one.taken),
    };
    for (const rule of live(design, 'formulaRules')) {
      if (!rule.taken) continue;
      const sides = rule.predicate as Record<string, Json>;
      const [total, limit] = [sides.left, sides.right].map((one) =>
        text(one?.fieldId),
      ) as [string, string];
      const entityId = text(totalOf(design, total)?.entityId);
      // A total stands in no form, and has a name of its own.
      const name = (id: string) =>
        text(totalOf(design, id)?.label) || fieldLabel(design, id);
      const counted = [total, limit].flatMap((id) => {
        const one = totalOf(design, id);
        return one ? [[id, one] as const] : [];
      });
      if (counted.some(([, one]) => one.source !== undefined)) {
        open.push({
          block: 'taken limit',
          entityId,
          subject: text(rule.ruleId),
          why: `“${text(rule.message)}” counts what an engine keeps; who is stopped by it is not followed.`,
        });
        continue;
      }
      const boxes = [
        ...counted.flatMap(([, one]) =>
          one.aggregandFieldId === undefined
            ? []
            : [text(one.aggregandFieldId)],
        ),
        ...(totalOf(design, limit) ? [] : [limit]),
      ];
      const need = needOf(
        'taken limit',
        `“${name(total)}” of a ${labelOf(design, entityId)} may not go above its “${name(limit)}”`,
        keptTo(others, boxes, { kind: 'limit', values: [] }),
        'Take less, or let there be more to take.',
      );
      const asked = new Set(
        writersOf(design, entityId, ['updateRecordEffect']),
      );
      for (const [, one] of counted) {
        const relationId = text(one.relationId);
        const from = linkFrom(design, relationId);
        for (const actId of [
          ...savers(design, from),
          ...writersOf(design, from, ['archiveRecordEffect']),
          ...relinks(design, [relationId]),
          // Only some of them count: then a stage may decide which.
          ...(one.filter
            ? rows(machineOf(design, from), 'transitions').flatMap((t) =>
                actsOfMove(design, text(t.transitionId)),
              )
            : []),
        ])
          asked.add(actId);
      }
      for (const actId of asked) needs.push({ actId, need });
    }
    return { needs, open };
  },
});
