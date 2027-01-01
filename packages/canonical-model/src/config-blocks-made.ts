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
  person,
  rowOf,
  withRights,
} from './config-blocks.js';
import {
  registerConfigBlock,
  type Act,
  type Makes,
  type Nature,
  type Statement,
} from './config-contract.js';
import { rows, target } from './record-fact.js';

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
    must: field?.presence === 'required' || link?.required === true,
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
      lifecycle=active|retired ownership=parentScopedChild|reference`,
    operations: `operationId lifecycle=active|retired permission@ref
      effect:createRecordEffect(entity@ref)`,
  },
  quiet: {
    'whether what starts by itself starts as today, or stays as it was': {
      recordCopies: 'starts=asTheyWere|asToday',
    },
  },
  states: (design): Statement => {
    const acts: Act[] = [];
    for (const copy of rows(design, 'recordCopies')) {
      const entityId = text(copy.entityId);
      const op = maker(design, entityId);
      // Nobody can add one any more: the button is idle, and is not shown.
      if (!op) continue;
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
      const own: Makes = {
        entityId,
        copies: of(entityId),
        gives: [copy.backLink, ...asked]
          .filter((id) => id !== undefined)
          .map((id) => ({ to: text(id) })),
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
      acts.push({
        actId: `copy ${text(copy.id)}`,
        block: 'record copy',
        label: `${text(copy.label)} (a copy of ${labelOf(design, entityId)})`,
        entityId,
        by: withRights(
          person(design, op, narrowings(design)),
          [],
          lines.map((one) => target(maker(design, one.entityId)?.permission)),
        ),
        shows: asked.map((value) => ({
          value,
          must: partOf(design, value).must,
          // It goes into the new record, and not into this one.
          usedBy: `the copy, as “${fieldLabel(design, value)}”`,
        })),
        ...{ fills: [], needs: [] },
        alsoMakes: [own, ...lines],
      });
    }
    return { acts };
  },
});
