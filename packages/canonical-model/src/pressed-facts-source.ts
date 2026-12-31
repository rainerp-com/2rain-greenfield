import { sourceOfOneRecord, toldColumns } from './engine-source-shape.js';
import { registerEngineSourceProvider } from './engine-sources.js';
import { JOURNAL_ENGINE } from './journal-engine.js';
import { mergedSteps, stepsOfMove } from './merged-steps.js';
import { isHeldMoney, type OpenItemTypeBinding } from './open-item.js';
import { active, rows, target, type Json } from './record-fact.js';

/** What presses left behind on a record, as others may list it: what an action
 * of another record did here and how to undo what this one posted (LINKED-STEP,
 * STEPS-2), what a void said (MONEY-ASKS-1, CREDIT-FREES-1), and the journals
 * of a company that still have to be reversed (SIGNIN-CARE-1). */
export const LINKED_STEPS_SOURCE = 'northstar.presses:source.linked_steps';
export const UNDO_SOURCE = 'northstar.presses:source.how_to_undo';
export const SAID_COLUMNS = toldColumns('northstar.presses', [
  ['said', 'In words'],
]);
export const BILLED_AGAIN_SOURCE = 'northstar.voids:source.billed_again';
export const HELD_ABOVE_SOURCE = 'northstar.voids:source.held_above';
export const NOT_BILLED_SOURCE = 'northstar.voids:source.not_billed';
export const VOID_SAID_COLUMNS = toldColumns('northstar.voids', [
  ['said', 'In words'],
]);
export const NOT_BILLED_COLUMNS = toldColumns('northstar.voids', [
  ['amount', 'Amount', 'money'],
  ['document', 'On'],
  ['said', 'In words'],
  ['currency', 'Currency'],
]);
export const REVERSALS_SOURCE = 'northstar.journals:source.to_reverse';
export const REVERSALS_COLUMNS = toldColumns('northstar.journals', [
  ['journal', 'Journal'],
  ['said', 'In words'],
]);

/** The one reversal a journal names, and the lines of a draft whose account is
 * still to be chosen. */
export const OWN_REVERSAL_SOURCE = 'northstar.journals:source.reversal';
export const OWN_REVERSAL_COLUMNS = toldColumns('northstar.journals', [
  ['said', 'In words'],
  ['entry', 'Journal entry'],
  ['reverse_on', 'Reverse on', 'date'],
]);
export const REVIEW_REVERSAL_WAY = 'northstar.journals:way.review_reversal';
export const ACCOUNTS_TO_CHOOSE_SOURCE =
  'northstar.journals:source.accounts_to_choose';
export const JOURNAL_SAID_COLUMNS = toldColumns('northstar.journals', [
  ['said', 'In words'],
]);

registerEngineSourceProvider({
  provider: 'northstar.presses',
  sources: (revision) => {
    const operationOf = new Map(
      rows(revision, 'operations')
        .filter(active)
        .map((one) => [String(one.operationId), one]),
    );
    const links = new Map(
      rows(revision, 'relations').map((one) => [
        String(one.relationId),
        target(one.targetEntity),
      ]),
    );
    const pressed: string[] = [];
    const acted: string[] = [];
    const design = mergedSteps(revision);
    for (const machine of rows(design, 'stateMachines').filter(active))
      for (const step of rows(machine, 'transitions').flatMap((move) =>
        stepsOfMove(design, move),
      )) {
        const own = target(machine.entity);
        pressed.push(own);
        const linked = links.get(String(step.relationId));
        if (linked && operationOf.has(String(step.operationId)))
          acted.push(linked);
      }
    return [
      ...sourceOfOneRecord(revision, {
        sourceId: LINKED_STEPS_SOURCE,
        label: 'Linked steps',
        row: 'One thing an action of another record did here.',
        columns: SAID_COLUMNS,
        typeIds: [...acted, ...pressed],
      }),
      ...sourceOfOneRecord(revision, {
        sourceId: UNDO_SOURCE,
        label: 'How to undo it',
        row: 'One action of this record that posted something, and the way back.',
        columns: SAID_COLUMNS,
        typeIds: pressed,
      }),
    ];
  },
});

registerEngineSourceProvider({
  provider: 'northstar.voids',
  sources: (revision) => {
    const items = rows(revision, 'operations').flatMap((operation) => {
      const binding = operation.openItem as
        | { readonly bindingVersion?: string; readonly item?: unknown }
        | undefined;
      return active(operation) && binding?.bindingVersion === 'openItem.void/v1'
        ? [binding.item as OpenItemTypeBinding]
        : [];
    });
    const quotes = new Map(
      rows(revision, 'queries').map((query) => [
        String(query.queryId),
        target(query.sourceEntity),
      ]),
    );
    const billed = items.length
      ? [
          ...rows(revision, 'documentGenerations').flatMap((button) => {
            const to = button.target as Json | undefined;
            return to?.kind === 'bill'
              ? [String(button.sourceEntityId)]
              : to?.kind === 'collect'
                ? rows(to, 'sources').map((one) => String(one.entityId))
                : [];
          }),
          ...rows(revision, 'billingPlans').flatMap(
            (plan) =>
              quotes.get(
                String((plan.bindings as Json | undefined)?.quoteQueryId),
              ) ?? [],
          ),
        ]
      : [];
    return [
      ...sourceOfOneRecord(revision, {
        sourceId: HELD_ABOVE_SOURCE,
        label: 'Held above the price',
        row: 'What was said when more was held than the record billed.',
        columns: VOID_SAID_COLUMNS,
        typeIds: items.filter(isHeldMoney).map(({ entityId }) => entityId),
      }),
      ...sourceOfOneRecord(revision, {
        sourceId: BILLED_AGAIN_SOURCE,
        label: 'Billed again',
        row: 'That the lines this credit takes back are due to be billed again.',
        columns: VOID_SAID_COLUMNS,
        typeIds: items
          .filter(({ credits }) => credits)
          .map(({ entityId }) => entityId),
      }),
      ...sourceOfOneRecord(revision, {
        sourceId: NOT_BILLED_SOURCE,
        label: 'Not to be billed',
        row: 'Work of this record that a void left as not to be billed.',
        columns: NOT_BILLED_COLUMNS,
        typeIds: billed,
      }),
    ];
  },
});

registerEngineSourceProvider({
  provider: 'northstar.journals',
  sources: (revision) => [
    ...sourceOfOneRecord(revision, {
      sourceId: OWN_REVERSAL_SOURCE,
      label: 'Reversal of this journal',
      row: 'When this journal is reversed, by whom, or what stops it.',
      columns: OWN_REVERSAL_COLUMNS,
      ways: [{ wayId: REVIEW_REVERSAL_WAY, label: 'Review the reversal' }],
      typeIds: rows(revision, 'operations').flatMap((operation) => {
        const posting = operation.documentPosting as Json | undefined;
        return active(operation) && posting?.engine === JOURNAL_ENGINE
          ? [String((posting.header as Json | undefined)?.entity)]
          : [];
      }),
    }),
    ...sourceOfOneRecord(revision, {
      sourceId: ACCOUNTS_TO_CHOOSE_SOURCE,
      label: 'Choose the account first',
      row: 'Which lines of this draft say no account, and between which ones a person chooses.',
      columns: JOURNAL_SAID_COLUMNS,
      typeIds: rows(revision, 'openItems').flatMap((item) => {
        const role = (item.posting as Json | undefined)?.counterRole as
          Json | undefined;
        return role?.lineAccountFieldId || role?.lineRoleFieldId
          ? [String(item.entityId)]
          : [];
      }),
    }),
    ...sourceOfOneRecord(revision, {
      sourceId: REVERSALS_SOURCE,
      label: 'Journals still to be reversed',
      row: 'One journal of this company whose day to be reversed has come.',
      columns: REVERSALS_COLUMNS,
      typeIds: rows(revision, 'entities').flatMap(({ entityId }) =>
        String(entityId).endsWith(':entity.legal_entity')
          ? [String(entityId)]
          : [],
      ),
    }),
  ],
});
