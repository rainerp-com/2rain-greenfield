// postgres-suite: postgres-209 (estimate 135 s)
/**
 * WAIT-DAY-1 on PostgreSQL: a run that waits for a day, in a company that has no
 * calendar. Nobody can say which day it is there, so it stops, says so, and goes
 * on once there is one. A run that waits for something else too is never stopped:
 * that can still come. Two companies side by side, on a made-up type.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  RUN_ENDS,
  runEnd,
} from '../../packages/canonical-model/src/run-ends.js';
import { stopWords } from '../../packages/postgres-provider/src/workflow-acts.js';
import { NO_CALENDAR } from '../../packages/postgres-provider/src/workflow-execution.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { flowDesk, type FlowMade } from '../helpers/workflow-flow-desk.js';
import { DAY, J } from '../helpers/workflow-flow-text.js';
import {
  companyOf,
  entity,
  field,
  operation,
  query,
} from '../helpers/workflow-flow-world.js';

const SAYS = 'It is too hot.';
const COOL = operation('kettle_action_heat_off');
const design = [
  {
    kind: 'addRecordType',
    label: 'Kettle',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text' },
      { label: 'Waits for', type: 'text' },
      { label: 'Descale on', type: 'date' },
    ],
  },
  {
    kind: 'declareLifecycle',
    entity: entity('kettle'),
    initial: 'Hot',
    states: [{ label: 'Hot' }, { label: 'Cold' }],
    transitions: [{ from: 'Hot', to: 'Cold', label: 'Heat off' }],
  },
];
const created = {
  kind: 'recordCreated',
  triggerVersion: 'v1',
  recordTypeId: entity('kettle'),
};
const onItsDay = {
  kind: 'scheduledOnField',
  triggerVersion: 'v1',
  recordTypeId: entity('kettle'),
  fieldId: field('kettle_descale_on'),
  fieldContract: { logicalType: 'date', zoneSource: 'companyBusinessCalendar' },
  offset: { direction: 'at', amount: 0, unit: 'civilDays' },
};
type Branch = Readonly<Record<string, unknown>>;
const GET = query('kettle_get');
const WAITS_FOR = field('kettle_waits_for');

/** One workflow for every wait here: the kettle itself says what is waited for.
 * Where that is an answer, it is asked first (the call after the read). */
const waitsAsWritten = (): FlowMade => {
  const recordId = randomUUID();
  const branches: readonly Branch[] = [{ ticket: 1 }, { day: '2026-01-02' }];
  return {
    workflowId: 'waits-as-written',
    trigger: created,
    grants: { operations: [], queries: [GET], proposes: [COOL] },
    body: `
  const kettle = sdk.query(${J(GET)}, { recordId: event.recordId, ${J(companyOf('kettle_get'))}: event.legalEntityId }).records[0];
  if (!kettle) return;
  const written = String(kettle.values[${J(WAITS_FOR)}]);
  if (written.includes('ticket')) sdk.propose(${J(COOL)}, { recordId: event.recordId }, ${J(SAYS)});
  sdk.waitFor(JSON.parse(written));
`,
    fixtures: [
      {
        event: {
          type: 'recordCreated',
          eventId: randomUUID(),
          recordTypeId: entity('kettle'),
          recordId,
          legalEntityId: COMPANY,
        },
        effects: [
          {
            call: {
              kind: 'query',
              id: GET,
              input: { recordId, [companyOf('kettle_get')]: COMPANY },
            },
            result: {
              outcome: 'exact',
              records: [
                { recordId, revision: 1, values: { [WAITS_FOR]: J(branches) } },
              ],
            },
          },
          {
            call: {
              kind: 'propose',
              act: COOL,
              input: { recordId },
              says: SAYS,
            },
            result: 1,
          },
          {
            call: { kind: 'waitFor', branches },
            result: {
              branch: 0,
              tickets: [{ ticket: 1, answer: 'done', recordId }],
            },
          },
        ],
      },
    ],
  } as never;
};
/** Starts on the day a kettle names, and does nothing more. */
const startsOnItsDay = (): FlowMade =>
  ({
    workflowId: 'on-its-day',
    trigger: onItsDay,
    grants: { operations: [], queries: [GET] },
    body: 'sdk.now();',
    fixtures: [
      {
        event: {
          type: 'scheduledOnField',
          eventId: randomUUID(),
          recordTypeId: entity('kettle'),
          recordId: randomUUID(),
          fieldId: field('kettle_descale_on'),
          anchor: '2026-01-02',
          dueAt: '2026-01-02T00:00:00.000Z',
          legalEntityId: COMPANY,
        },
        effects: [
          { call: { kind: 'now' }, result: '2026-01-02T00:00:00.000Z' },
        ],
      },
    ],
  }) as never;

test(
  'a run that waits for a day, where nobody can say which day it is',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'workflow-wait-day',
      async ({ connection, pool }) => {
        const desk = await flowDesk(
          connection,
          pool,
          'kettles',
          ['kettle'],
          design,
        );
        try {
          const day = (days: number) =>
            new Date(desk.now() + days * DAY).toISOString().slice(0, 10);
          const THAT_DAY = day(5);
          /** What each kettle waits for, by its name. */
          const WAITS: Readonly<Record<string, readonly Branch[]>> = {
            'a day': [{ day: THAT_DAY }],
            'day or later day': [{ day: THAT_DAY }, { day: day(9) }],
            'answer or day': [{ ticket: 1 }, { day: THAT_DAY }],
            'time or day': [{ milliseconds: 2 * DAY }, { day: THAT_DAY }],
            'now or day': [{ milliseconds: 0 }, { day: THAT_DAY }],
            'two days': [{ milliseconds: 2 * DAY }],
            'an answer': [{ ticket: 1 }],
            // Of the kettle itself, after it was made.
            'a change': [{ recordTypeId: entity('kettle'), after: 1 }],
          };
          await desk.automate(waitsAsWritten());
          await desk.automate(startsOnItsDay());

          /** Of one company, or, without it, of all that have none of their own. */
          const declare = (company: string | null) =>
            pool.query(
              "SELECT north_star_internal.business_calendar_put($1,$2,$3,'-infinity','America/Edmonton','00:00',1::smallint,1::smallint)",
              [desk.tenantId, company && desk.environmentId, company],
            );
          const other = randomUUID();
          // Before the company is made with its stock: from then on a calendar
          // of its own begins on a coming day only.
          await declare(other);
          const made = await desk.world.invoke('legal_entity_create', {
            recordId: other,
            relations: {},
            values: {
              'northstar.app:field.legal_entity_name': 'Second',
              'northstar.app:field.legal_entity_code': 'SECOND',
              'northstar.app:field.legal_entity_is_default': false,
              'northstar.app:field.legal_entity_status':
                'northstar.app:option.legal_entity_status_active',
            },
          });
          assert.equal(made.outcome, 'succeeded', J(made));
          const client = await pool.connect();
          try {
            // As a company stands that never declared one: only an installer does.
            await client.query('BEGIN');
            await client.query(
              "SET LOCAL session_replication_role = 'replica'",
            );
            await client.query(
              'DELETE FROM platform.business_calendar_versions WHERE calendar_id IN (SELECT calendar_id FROM platform.business_calendars WHERE company_id IS NULL)',
            );
            await client.query(
              'DELETE FROM platform.business_calendars WHERE company_id IS NULL',
            );
            await client.query('COMMIT');
          } finally {
            client.release();
          }

          const kettles = async (company: string) => {
            const made: Record<string, string> = {};
            for (const [name, branches] of Object.entries(WAITS)) {
              const recordId = randomUUID();
              const done = await desk.world.invoke('custom_kettle_create', {
                recordId,
                legalEntityId: company,
                values: {
                  [field('kettle_name')]: name,
                  [WAITS_FOR]: J(
                    branches.map((one) =>
                      'after' in one ? { ...one, recordId } : one,
                    ),
                  ),
                  [field('kettle_descale_on')]: day(1),
                },
              });
              assert.equal(done.outcome, 'succeeded', J(done));
              made[name] = recordId;
            }
            return made;
          };
          const without = await kettles(COMPANY);
          const beside = await kettles(other);
          await desk.work();
          const run = async (record: string) =>
            (await desk.runs(record, 'waits-as-written'))[0]!;
          const stands = async (record: string) => {
            const { status, reason } = await run(record);
            return [status, reason];
          };
          const failed = () =>
            desk.approver((answers, view) =>
              answers.runs(view, { failed: true }),
            );
          const goOn = async (name: string) => {
            const { run_id } = await run(without[name]!);
            return desk.approver((answers, view) =>
              answers.tryAgain(view, run_id),
            );
          };
          await t.test(
            'without a calendar it stops at once, and is told among what failed',
            async () => {
              assert.deepEqual(await stands(without['a day']!), [
                'SUSPENDED',
                NO_CALENDAR,
              ]);
              assert.deepEqual(await stands(without['day or later day']!), [
                'SUSPENDED',
                NO_CALENDAR,
              ]);
              const told = await failed();
              assert.deepEqual(
                told.runs
                  .map(({ record, mayGoOn }) => [record?.recordId, mayGoOn])
                  .sort(),
                ['a day', 'day or later day']
                  .map((name) => [without[name], true])
                  .sort(),
              );
              for (const one of told.runs) {
                assert.equal(one.waitsDay, THAT_DAY);
                assert.match(
                  stopWords(one.reason)!,
                  /waited for a day while this company had no calendar/u,
                );
              }
            },
          );

          await t.test(
            'what needs no day waits, or goes on, as before',
            async () => {
              assert.deepEqual(await stands(without['two days']!), [
                'WAITING',
                null,
              ]);
              const changing = without['a change']!;
              assert.deepEqual(await stands(changing), ['WAITING', null]);
              const changed = await desk.world.invoke('custom_kettle_update', {
                recordId: changing,
                expectedRevision: 1,
                patch: { [field('kettle_name')]: 'changed' },
              });
              assert.equal(changed.outcome, 'succeeded', J(changed));
              await desk.work();
              assert.deepEqual(await stands(changing), ['COMPLETED', null]);
              assert.deepEqual(await stands(without['an answer']!), [
                'WAITING',
                null,
              ]);
              // Something is met already: the day is asked by nobody.
              assert.deepEqual(await stands(without['now or day']!), [
                'COMPLETED',
                null,
              ]);
            },
          );

          await t.test('a company that has one waits for its day', async () => {
            for (const name of ['a day', 'answer or day'])
              assert.deepEqual(await stands(beside[name]!), ['WAITING', null]);
          });

          await t.test(
            'let go on without a calendar it stops again, with the same words',
            async () => {
              for (const name of ['a day', 'day or later day'])
                assert.equal(await goOn(name), true);
              await desk.work();
              for (const name of ['a day', 'day or later day'])
                assert.deepEqual(await stands(without[name]!), [
                  'SUSPENDED',
                  NO_CALENDAR,
                ]);
            },
          );

          await t.test(
            'without a calendar an answer, or time, still ends a wait that names a day too',
            async () => {
              for (const name of ['answer or day', 'time or day'])
                assert.deepEqual(await stands(without[name]!), [
                  'WAITING',
                  null,
                ]);
              const [asked] = (
                await desk.as('manager', (answers, view) =>
                  answers.open(view, { record: without['answer or day']! }),
                )
              ).rows;
              assert.ok(asked);
              const read = await desk.as('manager', (answers, view) =>
                answers.read(view, asked.proposalId),
              );
              assert.ok(read?.status === 'review', J(read));
              const yes = await desk.as('manager', (answers, view) =>
                answers.yes(view, asked.proposalId, read.digest),
              );
              assert.ok(
                yes?.status === 'answered' && yes.answer === 'done',
                J(yes),
              );
              await desk.work();
              const answered = await run(without['answer or day']!);
              assert.deepEqual(
                [answered.status, answered.journal.at(-1)!.result],
                [
                  'COMPLETED',
                  {
                    branch: 0,
                    tickets: [
                      {
                        ticket: 1,
                        answer: 'done',
                        recordId: without['answer or day'],
                      },
                    ],
                  },
                ],
              );
              desk.later(3 * DAY);
              await desk.work();
              for (const name of ['time or day', 'two days'])
                assert.deepEqual(await stands(without[name]!), [
                  'COMPLETED',
                  null,
                ]);
              assert.deepEqual(await stands(without['a day']!), [
                'SUSPENDED',
                NO_CALENDAR,
              ]);
            },
          );

          const starts = async () =>
            (
              await pool.query<{ status: string; reason: string | null }>(
                'SELECT DISTINCT status, reason FROM platform.workflow_date_registrations WHERE record_id = ANY($1::uuid[])',
                [Object.values(without)],
              )
            ).rows;
          await t.test(
            'a START on a day is kept without a calendar, and nobody is told',
            async () => {
              assert.deepEqual(await starts(), [
                { status: 'unarmed', reason: 'calendar.undeclared' },
              ]);
              // As it is today, and not as it should stay: neither of the two
              // lists of a company's workflows names it.
              assert.ok(
                (await failed()).runs.every(
                  ({ workflowId }) => workflowId !== 'on-its-day',
                ),
              );
              assert.deepEqual(
                await desk.approver((answers, view) => answers.waiting(view)),
                [],
              );
            },
          );

          await t.test(
            'with a calendar it waits for that same day, and ends',
            async () => {
              await declare(null);
              // The calendar alone lets nothing go on: a person does.
              await desk.work();
              assert.deepEqual(await stands(without['a day']!), [
                'SUSPENDED',
                NO_CALENDAR,
              ]);
              for (const name of ['a day', 'day or later day'])
                assert.equal(await goOn(name), true);
              await desk.work();
              for (const name of ['a day', 'day or later day'])
                assert.deepEqual(await stands(without[name]!), [
                  'WAITING',
                  null,
                ]);
              assert.equal((await failed()).runs.length, 0);
              assert.deepEqual(await starts(), [
                { status: 'armed', reason: null },
              ]);

              desk.later(3 * DAY);
              await desk.work();
              for (const record of [without, beside])
                assert.deepEqual(await stands(record['a day']!), [
                  'COMPLETED',
                  null,
                ]);
            },
          );

          await t.test(
            'the database and the table of words agree which run goes on',
            async () => {
              const reasons = [
                ...Object.keys(RUN_ENDS),
                'QUANTITY_BELOW_ZERO',
                'changed-call',
                'something-new',
              ];
              const { rows } = await pool.query<{
                reason: string;
                on: boolean;
                signed: string | null;
              }>(
                `SELECT reason, north_star_internal.workflow_may_go_on('SUSPENDED',reason) AS on,
                        CASE WHEN north_star_internal.workflow_may_go_on('SUSPENDED',reason)
                          THEN north_star_internal.workflow_stood_for(reason) END AS signed
                   FROM unnest($1::text[]) WITH ORDINALITY AS u(reason,n) ORDER BY n`,
                [reasons],
              );
              assert.deepEqual(
                rows,
                reasons.map((reason) => ({
                  reason,
                  on: runEnd(reason).goesOn,
                  // What whoever signs that it goes on reads (PROGRAMS-SIGNED-1).
                  signed: runEnd(reason).goesOn ? runEnd(reason).words : null,
                })),
              );
            },
          );
        } finally {
          await desk.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
