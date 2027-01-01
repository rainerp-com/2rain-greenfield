/**
 * KIND-2: acts that make a record beside the one that is pressed, by the ordinary
 * create of its type: a copy of a record. Whatever that save asks is asked of what
 * is put in (`Makes`), so nothing is said twice here.
 */
import {
  effectOf,
  entityOfOp,
  fieldLabel,
  labelOf,
  live,
  narrowings,
  needOf,
  person,
  rowOf,
  withRights,
} from './config-blocks.js';
import {
  registerConfigBlock,
  type Act,
  type Makes,
  type Nature,
  type Need,
  type Statement,
  type Want,
  type Where,
} from './config-contract.js';
import { operandsOf } from './config-condition.js';
import { linksKeptAfterArchive } from './kept-records.js';
import { mustBeGiven } from './older-may-lack.js';
import { rows, target, type Json } from './record-fact.js';

const makes = (by: string): Nature => ({
  ...{ money: false, stock: false, givesRight: true },
  changed: { by: [by] },
  takenOff: { by: [by] },
});
const text = (value: unknown) => String(value ?? '');
const maker = (design: unknown, entityId: string) =>
  live(design, 'operations').find(
    (op) =>
      effectOf(op).kind === 'createRecordEffect' &&
      entityOfOp(design, op) === entityId,
  );
/** The type a box or a link stands on, and whether it has to be filled in. */
const partOf = (design: unknown, id: string) => {
  const field = rowOf(design, 'fields', 'fieldId', id);
  const link = rowOf(design, 'relations', 'relationId', id);
  return {
    of: target(field?.entity ?? link?.sourceEntity),
    must: mustBeGiven(field ?? link),
    /** CHANGE-MUST: an older one may lack what a new one must have. */
    mayLack: (field ?? link)?.olderMayLack !== undefined,
  };
};

/**
 * A copy (`record-copy-action.ts` of the provider): the record and its lines by
 * the ordinary creates of their types, with the rights of whoever presses. What
 * goes along is chosen by name; a day, a number and what is worked out start
 * anew. What may be asked for is asked only of whoever presses.
 */
registerConfigBlock({
  block: 'record copy',
  nature: makes('declareRecordCopy'),
  reads: {
    recordCopies: 'id entityId label along backLink asksLink asksField',
    entities: 'entityId label lifecycle=active|retired',
    fields: `fieldId entity@ref label presence=optional|required
      lifecycle=active|retired`,
    relations: `relationId sourceEntity@ref targetEntity@ref required
      lifecycle=active|retired ownership=parentScopedChild|reference
      archiveBehavior=restrict|retainReference`,
    operations: `operationId lifecycle=active|retired permission@ref
      effect:createRecordEffect(entity@ref)
      effect:archiveRecordEffect(keeps(afterArchive))`,
    formulaRules:
      'message boundOperationIds predicate@condition askedWhen lifecycle',
    logicBlocks: 'label uses(entityId)',
    surfaces: `dataSource@ref lifecycle=active|retired
      popupActions(status=active|retired target:engineAction(action))`,
    queries: 'queryId sourceEntity@ref',
    resolvedValues: 'kind=start entityId fieldId lifecycle',
  },
  quiet: {
    'whether what starts by itself starts as today, or stays as it was': {
      recordCopies: 'starts=asTheyWere|asToday',
    },
  },
  states: (design): Statement => {
    const acts: Act[] = [];
    const stay = linksKeptAfterArchive(design);
    const offered = new Set(
      live(design, 'surfaces').flatMap((surface) =>
        rows(surface, 'popupActions').some(
          (one) =>
            one.status === 'active' &&
            (one.target as Json).action === 'copyRecord',
        )
          ? [
              target(
                rowOf(design, 'queries', 'queryId', target(surface.dataSource))
                  ?.sourceEntity,
              ),
            ]
          : [],
      ),
    );
    for (const copy of rows(design, 'recordCopies')) {
      const entityId = text(copy.entityId);
      const op = maker(design, entityId);
      // Nobody can add one any more: the button is idle, and is not shown. Nor
      // can anybody press what has no button on a page of its type.
      if (!op || !offered.has(entityId)) continue;
      const along = (copy.along as readonly string[]).map(
        (id) => [id, partOf(design, id)] as const,
      );
      const of = (type: string) =>
        along
          .filter(([, one]) => one.of === type)
          .map(([id]) => ({ to: id, from: id }));
      const asked = [copy.asksLink, copy.asksField]
        .filter((id) => id !== undefined)
        .map(text);
      /** What starts by itself there, or does not, is said with all that is made
       * with no form open (`config-blocks-alone.ts`). */
      const starts = (type: string) =>
        live(design, 'resolvedValues')
          .filter((one) => one.kind === 'start' && one.entityId === type)
          .map(({ fieldId }) => ({ to: text(fieldId) }));
      const own: Makes = {
        entityId,
        copies: of(entityId),
        gives: [
          ...[copy.backLink, ...asked]
            .filter((id) => id !== undefined)
            .map((id) => ({ to: text(id) })),
          ...starts(entityId),
        ],
      };
      const lines = live(design, 'relations').flatMap((link): Makes[] => {
        const type = target(link.sourceEntity);
        const copies = of(type);
        return link.ownership === 'parentScopedChild' &&
          target(link.targetEntity) === entityId &&
          copies.length
          ? [
              {
                ...{ entityId: type, copies, each: text(link.relationId) },
                gives: [
                  { to: text(link.relationId) },
                  ...starts(type),
                  ...live(design, 'fields')
                    .filter(
                      ({ entity, fieldId }) =>
                        target(entity) === type &&
                        text(fieldId).endsWith('_line_number'),
                    )
                    .map(({ fieldId }) => ({ to: text(fieldId) })),
                ],
              },
            ]
          : [];
      });
      const needs: Need[] = [];
      const ask = (says: string, want: Want, cure: string, where?: Where) =>
        needs.push(needOf('record copy', says, want, cure, where));
      // A must of a saved line is filled in there, and the same box of the new one
      // takes it over: its box has to be there, and no more.
      for (const { each, copies = [] } of [own, ...lines])
        for (const { from } of copies)
          if (partOf(design, from).mayLack)
            ask(
              `each new one needs “${fieldLabel(design, from)}”, and it is copied from one that may lack it`,
              {
                kind: 'open',
                why: `“${fieldLabel(design, from)}” may be empty on an older one, and the copy is refused then; which of them lack it is not followed.`,
              },
              `Fill in “${fieldLabel(design, from)}” there first, or leave it out of the copy.`,
            );
          else if (each !== undefined && partOf(design, from).must)
            ask(
              `each new line needs “${fieldLabel(design, from)}”, as the line it is copied from has it`,
              { kind: 'filled', value: from, asked: false },
              `Show “${fieldLabel(design, from)}” on the lines.`,
              { at: 'here', relationId: each, none: 'meets' },
            );
      // `RECORD_WITH_LINES_LIMITS`.
      if (lines.length)
        ask(
          'a record is copied with 500 lines at the most',
          { kind: 'limit', values: [] },
          'Copy it without its lines, or divide it first.',
        );
      // The saves of the new ones ask their own checks; what starts anew, or is
      // said by whoever presses, is not as it was.
      const taken = new Set(along.map(([id]) => id));
      const made = [own, ...lines].map((one) => one.entityId);
      const creates = made.map((of) => text(maker(design, of)?.operationId));
      const anew = live(design, 'formulaRules').find(
        (rule) =>
          (
            (rule.boundOperationIds as readonly string[] | undefined) ?? []
          ).some((id) => creates.includes(id)) &&
          (rule.askedWhen !== undefined ||
            operandsOf(rule.predicate).some((one) => {
              const id = one.fieldId ?? one.relationId;
              return (
                typeof id !== 'string' || !taken.has(id) || asked.includes(id)
              );
            })),
      );
      const program = rows(design, 'logicBlocks').find((block) =>
        rows(block, 'uses').some((use) => made.includes(text(use.entityId))),
      );
      for (const why of [
        anew &&
          `The check “${text(anew.message)}” is asked of the copy too, and looks at something that starts anew there.`,
        program &&
          `The program “${text(program.label)}” is asked of the copy too, and what it answers there is not followed.`,
      ])
        if (why)
          ask(
            `the copy has to pass what every new ${labelOf(design, entityId)} and its lines pass`,
            { kind: 'open', why },
            'Let what the check looks at go along.',
          );
      // One that must be filled goes along though it was put away since, and the
      // save refuses it. Only a link that stays lets that happen.
      for (const [id] of along) {
        const link = rowOf(design, 'relations', 'relationId', id);
        if (
          link &&
          mustBeGiven(link) &&
          (stay.has(id) || link.archiveBehavior !== 'restrict')
        )
          ask(
            `the ${labelOf(design, target(link.targetEntity))} it names may not be put away`,
            {
              kind: 'open',
              why: `“${fieldLabel(design, id)}” stays when that record is put away, and a new one may not name it then.`,
            },
            'Bring that record back, or leave the link out of the copy.',
          );
      }
      acts.push({
        actId: `copy ${text(copy.id)}`,
        block: 'record copy',
        label: `${text(copy.label)} (a copy of ${labelOf(design, entityId)})`,
        entityId,
        by: withRights(
          person(design, op, narrowings(design)),
          lines.map((one) => target(maker(design, one.entityId)?.permission)),
          'inside',
        ),
        shows: asked.map((value) => ({
          value,
          must: partOf(design, value).must,
          // It goes into the new record, and not into this one.
          usedBy: `the copy, as “${fieldLabel(design, value)}”`,
        })),
        ...{ fills: [], needs },
        alsoMakes: [own, ...lines],
      });
    }
    return { acts };
  },
});
