import {
  mergedSteps,
  stepsOfMove,
} from '../../canonical-model/src/merged-steps.js';
import { COMPILER_DIAGNOSTIC_COPY } from '../../compiler/src/diagnostics.js';

/**
 * PAIRS-FIX-1: what a person reads when a change is refused. The engines keep
 * their own rules word for word, for their tests and logs; where a rule is
 * written for whoever builds the platform, this file says it for whoever runs
 * the business: which two parts do not go together, and what to do.
 *
 * It names only the parts of the design the change is made in, by the names
 * the person gave them, and never an ID, an amount or a record.
 */
type Row = Readonly<Record<string, unknown>>;
const rows = (source: unknown, key: string): Row[] => {
  const value = (source as Row | null | undefined)?.[key];
  return Array.isArray(value) ? (value as Row[]) : [];
};
const ref = (value: unknown): string | undefined =>
  (value as { targetId?: string } | null | undefined)?.targetId;
const active = (row: Row | undefined): row is Row =>
  row !== undefined && row.lifecycle !== 'retired';

/** Where a refusal happened: the design, and what the engine points at. */
export interface RefusedAt {
  readonly definition?: unknown;
  readonly subject?: string | undefined;
}

interface Move {
  readonly operationId: string;
  readonly label: string;
  readonly entity: string;
  readonly from: string | undefined;
  readonly to: string | undefined;
  readonly transition: Row;
}

function design(stored: unknown) {
  // COMPANY-RULES-1: with the steps a company's rule may ask for.
  const definition = mergedSteps(stored);
  const label = (key: string, id: string, value: unknown) =>
    String(
      rows(definition, key).find((r) => r[id] === value)?.label ?? 'this part',
    );
  const type = (entityId: unknown) => label('entities', 'entityId', entityId);
  const moves: Move[] = rows(definition, 'stateMachines')
    .filter(active)
    .flatMap((machine) =>
      rows(machine, 'transitions').flatMap((transition) =>
        rows(definition, 'operations')
          .filter(
            (o) =>
              active(o) &&
              ref((o.effect as Row | undefined)?.transition) ===
                transition.transitionId,
          )
          .map((o) => ({
            operationId: String(o.operationId),
            label: String(transition.label),
            entity: String(ref(machine.entity)),
            from: ref(transition.fromState),
            to: ref(transition.toState),
            transition,
          })),
      ),
    );
  const stage = (stateId: string | undefined) =>
    String(
      rows(definition, 'stateMachines')
        .flatMap((m) => rows(m, 'states'))
        .find((s) => s.stateId === stateId)?.label ?? 'that stage',
    );
  /** The first action with a step that `is` holds for, and the pressed one. */
  const step = (is: (pressed: Move) => boolean) => {
    for (const by of moves)
      for (const one of stepsOfMove(definition, by.transition)) {
        const pressed = moves.find((m) => m.operationId === one.operationId);
        if (pressed && is(pressed)) return { by, pressed };
      }
    return undefined;
  };
  const linked = (entityId: string) =>
    rows(definition, 'customerLinks').filter((l) => l.entityId === entityId);
  const steps = (transition: Row) => stepsOfMove(definition, transition);
  return { label, type, moves, stage, step, steps, linked };
}

const STEP_OFF =
  'Take that step off and let a person press the action, or choose another step.';

/** Why one of a customer's two actions is more than a plain one. */
function decisionWords({ definition, subject }: RefusedAt): string | undefined {
  const { moves, type, steps } = design(definition);
  const link =
    rows(definition, 'customerLinks').find((l) => l.definitionId === subject) ??
    rows(definition, 'customerLinks').find(
      (l) => (l.purpose as Row | undefined)?.kind === 'decide',
    );
  if (!link) return undefined;
  const purpose = link.purpose as Row;
  const record = type(link.entityId);
  const how = `“${String(link.label)}” lets a customer decide on ${record}`;
  const instead = 'Choose another action for the customer, or take that off.';
  for (const id of [purpose.approveOperationId, purpose.declineOperationId]) {
    const move = moves.find((m) => m.operationId === id);
    if (!move) continue;
    const { transition: t, label } = move;
    if (t.approval)
      return `${how} with “${label}”, and “${label}” needs an approval by staff. A customer’s answer cannot stand in for it. ${instead}`;
    if (t.argumentFields)
      return `${how} with “${label}”, and “${label}” asks staff for values. A customer cannot enter them. ${instead}`;
    if (steps(t).length)
      return `${how} with “${label}”, and “${label}” also does steps on other records. Those are done only when staff press it. ${instead}`;
    if (t.conditions)
      return `${how} with “${label}”, and “${label}” waits for something else first. A customer cannot see to that. ${instead}`;
    const edits = rows(definition, 'operations').find((o) =>
      rows(o.changeApproval, 'whileIn').some((s) => ref(s) === move.to),
    );
    if (edits)
      return `${how} with “${label}”, and edits of ${record} in the stage it leads to need an approval. What a customer agreed to is not edited afterwards. Take the approval of edits off, or choose another action for the customer.`;
  }
  for (const id of [purpose.approveOperationId, purpose.declineOperationId]) {
    const move = moves.find((m) => m.operationId === id);
    if (!move) continue;
    const rule = rows(definition, 'formulaRules').find((r) =>
      (r.boundOperationIds as unknown[] | undefined)?.includes(id),
    );
    if (rule)
      return `${how} with “${move.label}”, and ${rule.label === undefined ? 'a rule of yours' : `your rule “${String(rule.label)}”`} checks “${move.label}” first. A customer cannot see to that. ${instead}`;
    // Only an automation that this very action would start.
    const started = rows(definition, 'workflows').find((w) => {
      const on = w.trigger as Row | undefined;
      return (
        on?.recordTypeId === link.entityId &&
        (on?.kind === 'conditionOnRecord' ||
          (on?.kind === 'recordTransitioned' &&
            on.toStateId === move.to &&
            (on.fromStateId === undefined || on.fromStateId === move.from)))
      );
    });
    if (started)
      return `${how} with “${move.label}”, and an automation starts from that. A customer’s answer starts no automation. Take one of the two away.`;
  }
  return `${how}, but the two actions are not two plain ones out of the same stage into two different stages where ${record} is no longer edited. Choose two such actions, one for yes and one for no.`;
}

/** The whole rule, or a pattern of it, and the sentence a person reads. */
const WORDS: readonly (readonly [
  string | RegExp,
  (at: RefusedAt, found: RegExpExecArray | null) => string | undefined,
])[] = [
  [
    "Every transition on an approved transition's edge declares an approval too.",
    ({ definition, subject }) => {
      const { moves, type, stage } = design(definition);
      const asked = moves.find((m) => m.operationId === subject);
      const other = moves.find(
        (m) =>
          asked &&
          m.entity === asked.entity &&
          m.operationId !== asked.operationId &&
          m.from === asked.from &&
          m.to === asked.to &&
          !m.transition.approval,
      );
      return asked && other
        ? `“${asked.label}” on ${type(asked.entity)} needs an approval, and “${other.label}” does the same (${stage(asked.from)} to ${stage(asked.to)}) without one, so the approval could be walked around. Put an approval on both in one change, or let the new action start from or lead to another stage.`
        : undefined;
    },
  ],
  [/^A customer decision needs two different/u, decisionWords],
  [
    /^A customer link needs a unique ID/u,
    ({ definition, subject }) => {
      const link = rows(definition, 'customerLinks').find(
        (l) => l.definitionId === subject,
      );
      const { type } = design(definition);
      const contact = rows(definition, 'relations').find(
        (r) => r.relationId === link?.contactRelationId,
      );
      if (link && (!active(contact) || !contact.recipientScope))
        return `“${String(link.label)}” goes to a contact, and ${type(link.entityId)} has no link that names one any more. Add a link to the contact who receives it, or take the customer link off.`;
      return link
        ? `“${String(link.label)}” sends a paper to the customer, and that paper is no longer there or prints other fields now. Keep the paper, or take the customer link off in the same change.`
        : undefined;
    },
  ],
  [
    /^A linked step may not take a posting rule/u,
    ({ definition }) => {
      const { type, step } = design(definition);
      const rules = rows(definition, 'postingRules');
      const found = step((m) => rules.some((r) => r.sourceTypeId === m.entity));
      return found
        ? `“${found.by.label}” on ${type(found.by.entity)} also presses “${found.pressed.label}” on ${type(found.pressed.entity)}, and ${type(found.pressed.entity)} posts to the books there. Pressed by a step, the entry would be left out. ${STEP_OFF}`
        : undefined;
    },
  ],
  [
    /^A customer's Approve or Decline may not take a posting rule/u,
    ({ definition }) => {
      const { type } = design(definition);
      const rules = rows(definition, 'postingRules');
      const link = rows(definition, 'customerLinks').find(
        (l) =>
          (l.purpose as Row | undefined)?.kind === 'decide' &&
          rules.some((r) => r.sourceTypeId === l.entityId),
      );
      return link
        ? `“${String(link.label)}” lets a customer decide on ${type(link.entityId)}, and ${type(link.entityId)} posts to the books at that point. By a customer’s answer the entry would be left out. Choose another action for the customer, and let staff press the one that posts.`
        : undefined;
    },
  ],
  [
    /^Bind the guard to every action/u,
    ({ definition }) => {
      const { moves, type, stage } = design(definition);
      for (const rule of rows(definition, 'formulaRules')) {
        const bound = (
          (rule.boundOperations as unknown[] | undefined)?.map(ref) ??
          (rule.boundOperationIds as string[] | undefined) ??
          []
        ).filter((id) => id !== undefined);
        const waits = moves.filter((m) => bound.includes(m.operationId));
        const free = moves.find((m) =>
          waits.some(
            (w) =>
              w.entity === m.entity &&
              w.to === m.to &&
              !bound.includes(m.operationId),
          ),
        );
        if (free && waits[0])
          return `“${waits[0].label}” on ${type(free.entity)} waits for something before it leads to ${stage(free.to)}, and “${free.label}” would lead there without waiting. Let the new action lead to another stage, or make it before the rule: a rule covers every action there is when it is made.`;
      }
      return undefined;
    },
  ],
  [
    'A linked step cannot do a move that has a linked step itself.',
    ({ definition }) => {
      const { type, step, steps } = design(definition);
      const found = step((m) => steps(m.transition).length > 0);
      return found
        ? `“${found.by.label}” on ${type(found.by.entity)} also presses “${found.pressed.label}” on ${type(found.pressed.entity)}, and “${found.pressed.label}” does steps of its own. One press goes one record far. ${STEP_OFF}`
        : undefined;
    },
  ],
  [
    'A linked step cannot move a record type customers sign or decide on, yet.',
    ({ definition }) => {
      const { type, step, linked } = design(definition);
      const found = step((m) =>
        linked(m.entity).some((l) =>
          ['sign', 'decide'].includes(
            String((l.purpose as Row | undefined)?.kind),
          ),
        ),
      );
      return found
        ? `“${found.by.label}” on ${type(found.by.entity)} also presses “${found.pressed.label}” on ${type(found.pressed.entity)}, and customers sign or decide on ${type(found.pressed.entity)} by a link. The step would end a link that is still open. ${STEP_OFF}`
        : undefined;
    },
  ],
  [
    'A move a customer decides on a link cannot be a linked step.',
    ({ definition }) => {
      const { type, step, linked } = design(definition);
      const found = step((m) =>
        linked(m.entity).some((l) => {
          const purpose = l.purpose as Row | undefined;
          return [
            purpose?.approveOperationId,
            purpose?.declineOperationId,
          ].includes(m.operationId);
        }),
      );
      return found
        ? `“${found.by.label}” on ${type(found.by.entity)} also presses “${found.pressed.label}” on ${type(found.pressed.entity)}, and “${found.pressed.label}” is what the customer decides by a link. Staff would answer for the customer. ${STEP_OFF}`
        : undefined;
    },
  ],
  [
    'A linked step cannot do a step that opens another record.',
    ({ definition }) => {
      const { type, step } = design(definition);
      const opens = new Set(
        rows(definition, 'operations')
          .filter((o) => active(o) && o.opens)
          .map((o) => o.operationId),
      );
      const found = step((m) => opens.has(m.operationId));
      return found
        ? `“${found.by.label}” on ${type(found.by.entity)} also presses “${found.pressed.label}” on ${type(found.pressed.entity)}, and “${found.pressed.label}” opens a new record that a person must say yes to. ${STEP_OFF}`
        : undefined;
    },
  ],
  [
    'A move that needs an approval and asks for values cannot also do a linked step yet.',
    ({ definition, subject }) => {
      const { moves } = design(definition);
      const move = moves.find((m) =>
        [m.operationId, m.transition.transitionId].includes(subject),
      );
      return `${move ? `“${move.label}”` : 'This action'} needs an approval of values that are entered for it, and it also does a step. The approver would not see both. Take the values off the approval, or do the step from another action.`;
    },
  ],
  [
    /^Every role that hands this unit over moves its stock/u,
    () =>
      'This unit is kept in stock, so it moves in stock with every hand-over, and another booking role would hand it over without that. Let the other role only plan the unit, or make its stock move there too.',
  ],
  [
    'A unit whose stock moves cannot be a member of a class.',
    () =>
      'A unit that is kept in stock is handed over by itself, and a group hands out any of its units by quantity. Leave the unit out of the group, or take its link to stock off.',
  ],
  [
    /^Records cannot be edited while they are (“[^”]+”), but this design still allows it there/u,
    (_, found) =>
      `Records are never edited while they are ${found![1]!}, and an approval of edits, or lines that are edited on their own, would allow it there. Take that off, or choose another stage for it.`,
  ],
  [
    /every component names a posting role the document type allows/u,
    () =>
      'The lines of this bill choose their account. Say which account each price is posted to, among those the bill allows.',
  ],
  [
    /every component on a taxed document names a tax code/u,
    () =>
      'This bill has sales tax, and the price does not say which tax code its charges take. Name one for each price where you are asked, or bill it onto a record type without sales tax.',
  ],
  [
    /^(.+) is taxed; choose a tax code(?: for (.+))?\.$/u,
    ({ definition, subject }, found) => {
      const button = rows(definition, 'documentGenerations').find(
        (g) => g.operationId === subject,
      );
      const what = found![2]
        ? `what it collects from ${found![2]}`
        : 'the lines this button drafts';
      return `${found![1]!} has sales tax, and nothing says which tax code ${button ? `“${String(button.label)}” gives its lines` : `goes on ${what}`}. Name a tax code where the form asks for one. Where it does not, bill onto a record type without sales tax, or enter these lines on ${found![1]!} by hand.`;
    },
  ],
  [
    'Choose an invoice type: a receivable with lines.',
    ({ definition, subject }) => {
      const button = rows(definition, 'documentGenerations').find(
        (g) => g.operationId === subject,
      );
      const target = button?.target as Row | undefined;
      const { type } = design(definition);
      const taxed = rows(definition, 'documentTaxes').some(
        (t) => t.entityId === target?.documentEntityId,
      );
      const credits = rows(definition, 'documentGenerations').find(
        (g) => (g.target as Row | undefined)?.kind === 'credit',
      );
      return taxed && credits
        ? `${type(target!.documentEntityId)} would have sales tax, and “${String(credits.label)}” takes back single lines of it: how their tax is taken back is not decided. Keep ${type(target!.documentEntityId)} without sales tax, or take that button and its credit notes off first.`
        : undefined;
    },
  ],
  [
    /^Permission \S+ already exists\. (.+) already has a button that creates a (.+)\.$/u,
    (_, found) =>
      `${found![1]!} already has a button that makes ${found![2]!}. There is one such button for each kind of record, and what it does cannot be changed yet. Keep that one, or let the new button make another kind of record.`,
  ],
  [
    /^\S+:entity\.\S+ — This type already declares a posting\.$/u,
    () =>
      'This record type already posts to the books in one way, and it cannot post in a second. Keep that posting, or set up another record type for the other way.',
  ],
  [
    'This record type already has a lifecycle.',
    () =>
      'This record type already has stages. Add stages and actions to those it has, instead of a second set.',
  ],
  [
    /^Choose a tracked booking slot that (.+) owns, in (.+)\.$/u,
    (_, found) =>
      `This price is charged from hand-over to return, counted in ${found![2]!}, and that booking of ${found![1]!} records neither or counts in another unit. Choose one that records both, or a price by the agreed dates.`,
  ],
  [
    /^An invoice with sales tax cannot be credited line by line/u,
    () =>
      'These credit notes take back lines of a bill, and a bill with sales tax cannot be credited line by line: how its tax is taken back is not decided. Keep the bill without sales tax, or use credit notes that go against one account.',
  ],
  [
    /^“(.+)” waits for the signature “(.+)”, so it must lead to a state where the record can no longer be edited\.$/u,
    (_, found) =>
      `“${found![1]!}” waits for the signature “${found![2]!}”, and what was signed is not edited afterwards, not even with an approval. Take the editing in the stage it leads to off, or let another action wait for the signature.`,
  ],
  [
    /^(.+) is also reserved by quantity through a group it belongs to/u,
    (_, found) =>
      `${found![1]!} is also booked by quantity through a group, which would hand a unit over without its stock. Take it out of that group first, or leave its stock as it is.`,
  ],
  [
    /^The signature slot (“.+”) is retired, so its consent cannot change\.$/u,
    (_, found) =>
      `The signature ${found![1]!} was ended, so the words a customer agrees to in it stay as they were. Add a new signature with the words you want.`,
  ],
  [
    /^A move that holds or releases stock, or that waits for a parts slip, is pressed by staff; a customer decision cannot make it\.$/u,
    (_, found) =>
      `${found![0]} Choose other actions for the customer, or take the hold off the action.`,
  ],
  [
    'A list of steps hands over or takes back before it moves the same linked record.',
    () =>
      'A list of steps hands over or takes back first and moves the same linked record afterwards. Take the step that moves it off, add this one, and then add that one again.',
  ],
  [/^(.*\S) \([a-z][\w.]*:[\w.]+\)$/u, (_, found) => found![1]!],
];

/** The sentence a person reads for one refusal; the engine's own otherwise. */
export function plainWords(message: string, at: RefusedAt = {}): string {
  const own = message.replace(/^BILLING_DRAFT_TARGET_INVALID: /u, '');
  for (const [rule, words] of WORDS) {
    const found = typeof rule === 'string' ? null : rule.exec(own);
    if (typeof rule === 'string' ? own !== rule : !found) continue;
    return words(at, found) ?? own;
  }
  return own;
}

/**
 * What the compiler or the model refused, in words. Undefined when the
 * diagnostics say nothing of their own (the general rule of a code is written
 * for whoever reads the log), so the caller keeps its own words. The
 * diagnostics themselves stay as they are.
 */
export function refusedWords(
  diagnostics: readonly unknown[],
  definition?: unknown,
): string | undefined {
  const general = new Set<string>(
    Object.values(COMPILER_DIAGNOSTIC_COPY).map(({ rule }) => rule),
  );
  const said = diagnostics.flatMap((one) => {
    const { rule, acceptedAlternative, subjectId, objectId } = (one ??
      {}) as Row;
    if (typeof rule !== 'string' || general.has(rule)) return [];
    // A bare code, such as `lineStock.approval`: its words are beside it.
    const words = /^[\w.:]+$/u.test(rule) ? acceptedAlternative : rule;
    return typeof words === 'string' && /\s/u.test(words)
      ? [
          plainWords(words, {
            definition,
            subject: String(subjectId ?? objectId ?? ''),
          }),
        ]
      : [];
  });
  return said.length ? [...new Set(said)].slice(0, 2).join(' ') : undefined;
}
