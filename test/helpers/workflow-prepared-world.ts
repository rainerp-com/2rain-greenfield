/**
 * STANDING-YES-1, slice 1: a company's own workflow over the fee notes of the
 * open-item fixture, a made-up type that is issued into the books. A nudge names
 * a fee note and what should be prepared on it.
 */
import { randomUUID } from 'node:crypto';

import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { emailTypes, noteEmail } from './document-email-fixture.js';
import {
  applicationFromFixture,
  ISSUE_NOTE,
  NOTE,
  openItemCustomized,
} from './open-item-fixture.js';
import { flowPage, pageOf } from './workflow-flow-pages.js';
import {
  companyOf,
  entity,
  field,
  query,
  type FlowMade,
} from './workflow-flow-world.js';

export const J = JSON.stringify;
export const ISSUE = ISSUE_NOTE;
export const MARK = 'northstar.steps:act.mark_sent';
export const UNMARK = 'northstar.steps:act.take_back_sent';
/** An address that the program chose and no record holds. */
export const STATED_ADDRESS = 'someone@else.test';
export const EMAIL = 'northstar.steps:act.email_paper';
/** A nudge says in its name what to prepare, and on which record. */
export const NUDGE = {
  kind: 'addRecordType',
  label: 'Nudge',
  companyOwnership: 'entityOwned',
  fields: [{ label: 'Name', type: 'text' }],
};
export function nudgeDesign(more: readonly unknown[] = []) {
  const made = openItemCustomized([
    ...emailTypes(),
    noteEmail(),
    NUDGE,
    ...more,
  ]);
  return { authored: made.authored, compiled: applicationFromFixture(made) };
}

const COMPANY = COMPOSED_APPLICATION_INVENTORY_SCOPE.legalEntityId;
const GET = query('nudge_get');
const NAME = field('nudge_name');
const SAYS = 'It is time.';
/** What a program may prepare: a word of a nudge, the act and, for an act of an
 * engine, the type of its record and what the program states. */
export interface Wish {
  readonly act: string;
  readonly of?: string;
  readonly answers?: Readonly<Record<string, string>>;
}
const inputOf = (wish: Wish, recordId: unknown) =>
  wish.of
    ? { recordTypeId: wish.of, recordId, answers: wish.answers ?? {} }
    : { recordId };
export function nudgesFor(wishes: Readonly<Record<string, Wish>>): FlowMade {
  const [recordId, target] = [randomUUID(), randomUUID()];
  const [[word, first]] = Object.entries(wishes) as [[string, Wish]];
  const proposes = [...new Set(Object.values(wishes).map(({ act }) => act))];
  const body = `
  const nudge = sdk.query(${J(GET)}, { recordId: event.recordId, ${J(companyOf('nudge_get'))}: event.legalEntityId }).records[0];
  const [what, target] = String(nudge?.values[${J(NAME)}] ?? '').split(' ');
  if (!what || !target) return;
${Object.entries(wishes)
  .map(
    ([key, wish]) =>
      `  if (what === ${J(key)}) sdk.waitFor([{ ticket: sdk.propose(${J(wish.act)}, ${J(inputOf(wish, '@')).replace('"@"', 'target')}, ${J(SAYS)}) }]);`,
  )
  .join('\n')}
`;
  return {
    workflowId: 'nudges',
    trigger: {
      kind: 'recordCreated',
      triggerVersion: 'v1',
      recordTypeId: entity('nudge'),
    },
    grants: { operations: [], queries: [GET], proposes },
    body,
    fixtures: [
      {
        event: {
          type: 'recordCreated',
          eventId: randomUUID(),
          recordTypeId: entity('nudge'),
          recordId,
          legalEntityId: COMPANY,
        },
        effects: [
          {
            call: {
              kind: 'query',
              id: GET,
              input: { recordId, [companyOf('nudge_get')]: COMPANY },
            },
            result: {
              outcome: 'exact',
              records: [
                {
                  recordId,
                  revision: 1,
                  values: { [NAME]: `${word} ${target}` },
                },
              ],
            },
          },
          {
            call: {
              kind: 'propose',
              act: first.act,
              input: inputOf(first, target),
              says: SAYS,
            },
            result: 1,
          },
          {
            call: { kind: 'waitFor', branches: [{ ticket: 1 }] },
            result: {
              branch: 0,
              tickets: [{ ticket: 1, answer: 'done', recordId: target }],
            },
          },
        ],
      },
    ],
  };
}
export const nudges = nudgesFor({
  issue: { act: ISSUE },
  mark: {
    act: MARK,
    of: NOTE,
    answers: { way: 'email', sentTo: 'ona@harbour.test' },
  },
  mail: { act: EMAIL, of: NOTE },
  unmark: { act: UNMARK, of: NOTE },
  mailto: { act: EMAIL, of: NOTE, answers: { address: STATED_ADDRESS } },
});

/** The list "Waits for you" with its yes, on the page of a type. */
export function sayYesOn(
  type: string,
  release: Parameters<typeof flowPage>[5] = nudgeDesign,
  made: FlowMade = nudges,
) {
  const changes = flowPage(
    {
      kind: 'saveWorkflow',
      workflow: {
        schemaVersion: 'v6',
        workflowId: made.workflowId,
        trigger: made.trigger,
        bodyDigest: 'a'.repeat(64),
        grants: made.grants,
      },
    },
    type,
    ['open'],
    { sayYes: 'Do it' },
    [],
    release,
  );
  const { actionId } = changes.at(-1) as { actionId: string };
  return { changes, actionId, page: pageOf(type) };
}
