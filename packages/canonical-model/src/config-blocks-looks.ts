/**
 * KIND-2: kinds that are read when somebody looks. Each was followed from its
 * key to every place that reads it: nothing there writes, and no save or action
 * asks for it. What one of them can write is stated as an act of its own.
 */
import {
  effectOf,
  entityOfOp,
  fieldLabel,
  keptFields,
  labelOf,
  live,
  narrowings,
  person,
} from './config-blocks.js';
import {
  asksNothing,
  registerConfigBlock,
  type Act,
  type Nature,
  type Statement,
} from './config-contract.js';
import { mustBeGiven } from './older-may-lack.js';
import { rows, target, type Json } from './record-fact.js';

const shows = (by: string): Nature => ({
  ...{ money: false, stock: false, givesRight: false },
  changed: { by: [by] },
  takenOff: { by: [by] },
});
const text = (value: unknown) => String(value ?? '');

// `record-ordered-read.ts`, `bought-cost-read.ts`: a line without an amount, or
// in another stage, is left out; nothing is posted or stored.
asksNothing(
  'orderedCosts',
  'adds what is ordered to a cost that is shown; a line that says nothing is left out',
  `entityId relationId amountFieldId stateIds
    quantity(fieldId unitFieldId billed(fieldId unitFieldId))`,
  shows('declareOrderedCost'),
);
// `other-names-found.ts`, `record-by-name.ts`: read by a search. Two records
// with one name are both found, and no writer looks there.
asksNothing(
  'otherNames',
  'a record is found by these names too; two may have the same one',
  'entityId thingRelationId nameFieldId',
  shows('declareOtherNames'),
);
// `step-due-read.ts`: worked out when somebody looks; without a day it is not
// late.
asksNothing(
  'stepDeadlines',
  'says what is late, when somebody looks; without its day nothing is late',
  `schemaVersion=v6 entityId stateId
    by(kind=field|days|workingDays fieldId count weekdays
      closed(entityId fromFieldId toFieldId))`,
  shows('declareStepDeadline'),
);
// `ledger-budget-read.ts`: a row that lacks a part is left out and told.
asksNothing(
  'companyBudget',
  'a statement shows it beside what was posted; nothing waits for it',
  'entityId accountFieldId monthFieldId amountFieldId',
  shows('declareBudget'),
);
// `erasing.ts` of the provider: a rule counts only once it is signed on a page of
// its own, and this version has nothing that erases.
asksNothing(
  'erasings',
  'says how long words and files are kept; nothing goes by it, and no act asks',
  `schemaVersion=v6 erasingId entityId title days atLeast
    parts(kind=field|files|line|notes|workLog fieldId relationId noProof)
    after(kind=changed|date|made|stage stateId fieldId)
    stages(kind=every|named stateIds)`,
  shows('declareErasing'),
);
// `give-numbers.ts`: one from before gets its number when somebody presses for
// it. How many there were was told to whoever approved the change.
registerConfigBlock({
  block: 'numbers of earlier records',
  nature: shows('declareNumbering'),
  reads: {},
  quiet: {
    'a new one has its own; one from before gets it when somebody asks': {
      fields: 'numbering(earlier=inOrder notCounted)',
    },
  },
  states: () => ({}),
});

/**
 * What is worth a look (`odd-source-read.ts`) is a list. “It is right”
 * (`odd-right-action.ts`) makes one record of the type the rule names, with its
 * mark and its reason and nothing else, so nothing else may be a must there.
 */
registerConfigBlock({
  block: 'worth a look',
  nature: shows('declareOddRule'),
  reads: {
    oddRules: 'id label right(entityId markFieldId whyFieldId)',
    fields: `fieldId entity@ref label presence=optional|required defaultValue
      lifecycle=active|retired`,
    relations: `relationId sourceEntity@ref required lifecycle=active|retired
      targetEntity@ref`,
    operations: `operationId lifecycle=active|retired
      effect:createRecordEffect(entity@ref)`,
    formulaRules: 'boundOperationIds lifecycle',
    logicBlocks: 'uses(entityId)',
  },
  quiet: {
    'which rows are worth a look: it lists them, and changes none': {
      oddRules: `sourceId keep(currencies(by of) links(queryId relationId)
          where@condition) day figure months
        is(kind=month|round|side|together|twice same days first second least by
          must=above|below other amounts(per step from))`,
    },
  },
  states: (design): Statement => {
    const acts: Act[] = [];
    const open: NonNullable<Statement['open']>[number][] = [];
    const kept = keptFields(design);
    for (const rule of rows(design, 'oddRules')) {
      const right = rule.right as Json | undefined;
      if (!right) continue;
      const entityId = text(right.entityId);
      const subject = `${entityId} right ${text(rule.id)}`;
      const create = live(design, 'operations').find(
        (op) =>
          effectOf(op).kind === 'createRecordEffect' &&
          entityOfOp(design, op) === entityId,
      );
      if (!create) continue;
      const gives = [right.markFieldId, right.whyFieldId].map(text);
      const lacks = [
        ...live(design, 'fields')
          .filter(
            (one) =>
              target(one.entity) === entityId &&
              mustBeGiven(one) &&
              one.defaultValue === undefined &&
              !kept.has(text(one.fieldId)),
          )
          .map(({ fieldId }) => text(fieldId)),
        ...live(design, 'relations')
          .filter(
            (one) => target(one.sourceEntity) === entityId && mustBeGiven(one),
          )
          .map(({ relationId }) => text(relationId)),
      ].find((id) => !gives.includes(id));
      const checked =
        live(design, 'formulaRules').some((one) =>
          ((one.boundOperationIds as string[] | undefined) ?? []).includes(
            text(create.operationId),
          ),
        ) ||
        rows(design, 'logicBlocks').some((one) =>
          rows(one, 'uses').some((use) => use.entityId === entityId),
        );
      const label = `It is right (${text(rule.label)})`;
      if (lacks !== undefined)
        acts.push({
          ...{ actId: subject, block: 'worth a look', label, entityId },
          ...{ makes: true, shows: [], fills: [] },
          by: person(design, create, narrowings(design)),
          needs: [
            {
              ...{ block: 'worth a look', where: { at: 'own' } },
              says: `a new ${labelOf(design, entityId)} needs “${fieldLabel(design, lacks)}”`,
              want: {
                kind: 'never',
                why: `“It is right” fills in the mark and the reason, and nothing else.`,
              },
              otherwise: 'refuse',
              cure: `Let “${fieldLabel(design, lacks)}” stay empty on ${labelOf(design, entityId)}, or write it down on another type.`,
            },
          ],
        });
      else if (checked)
        open.push({
          ...{ block: 'worth a look', entityId, subject },
          why: `“${label}” makes a ${labelOf(design, entityId)} with a mark and a reason, and a check or a program of the company has a say in that; whether it lets one in is not followed.`,
        });
    }
    return { acts, open };
  },
});

// Kinds of a part that is stated elsewhere, each followed to whoever reads it.
registerConfigBlock({
  block: 'what is only looked at',
  nature: shows('declareDocumentGeneration'),
  reads: {},
  quiet: {
    // `unbilled-lines-read.ts` alone: a list of what can be billed now. The press
    // asks nothing of it (`document-generation.ts`, 1963).
    'in which stages a list says that it is ready; its button goes by others': {
      documentGenerations: 'readyStateIds',
    },
    // `source-report-sql.ts`: such a line has a place of its own in the sum.
    'a line of a statement that stands for itself': {
      surfaces: 'report(body(engine(rows(lines(apart)))))',
    },
  },
  states: () => ({}),
});
