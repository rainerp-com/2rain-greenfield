// postgres-suite: postgres-457 (estimate 60 s)
/**
 * OUTSIDE-1-A3 on PostgreSQL: an action that needs at least one record of a
 * type that names the linked record, or the record itself, in one of these
 * stages and valid long enough; and "asked only when" there is one, or none.
 * Made-up types only, one of them no paper at all; no code names them.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import pg from 'pg';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { parseCustomizationPatch } from '../../packages/customization/src/index.js';
import { COMPANY, worldOver, type AgentWorld } from '../agent/agent-world.js';
import { installableRelease } from '../helpers/combined-business.js';
import { rolesOf } from '../helpers/item-cost-people.js';
import {
  HAS_PERMIT,
  LINKED_HAS_DESIGN,
  LINKED_HAS_RULES,
  needs,
  not,
  NS,
  OF_ITSELF,
  OF_VENDLE,
  PERMIT,
  QUIMBY,
  relation,
  text,
} from '../helpers/linked-has-design.js';
import { needsBeside } from '../helpers/needs-beside.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

// OUTSIDE-1-A2: before each press the page says what it still needs.
needsBeside(['linkedHas']);

const NAME = 'linked-has';
const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };
const ENDS = '2027-05-10';
const parsed = (patch: unknown) => {
  const read = parseCustomizationPatch(patch);
  assert.ok(read.status === 'parsed', JSON.stringify([patch, read]));
  return read.patch;
};
const PHRASE =
  'Permit record that names its Vendle and is Accepted, with “Good until” not before its “Ends on”';
const NONE = `needs a ${PHRASE}. There is none.`;

test(
  'at least one record of a type names it',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      NAME,
      async ({ connection: c, pool }) => {
        const options = {
          databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
          tenantSlug: NAME,
          compiledApplication: installableRelease(
            [...LINKED_HAS_DESIGN, ...LINKED_HAS_RULES].map(parsed),
          ),
        };
        const app = await startComposedApplication({ ...options, port: 0 });
        const world = worldOver(app.runtime, String(c.database));
        const second = randomUUID();
        const other = worldOver(
          app.runtime,
          String(c.database),
          '',
          undefined,
          second,
        );
        const make = async (
          local: string,
          values: Readonly<Record<string, string | null>>,
          links: Record<string, string> = {},
          at: AgentWorld = world,
        ) =>
          (await at.create(`custom_${local}`, { ...values }, links)).recordId;
        const act = async (
          local: string,
          recordId: string,
          action: string,
          at: AgentWorld = world,
          during?: () => Promise<void>,
        ) => {
          const { revision } = await at.read(`custom_${local}`, recordId);
          return at
            .invoke(
              `custom_${local}_action_${action}`,
              { recordId, expectedRevision: revision },
              during ? { afterAdmission: during } : {},
            )
            .then(
              (result) => String(result.outcome),
              (error: unknown) => (error as Error).message,
            );
        };
        /** One that every company shares: it is written in none. */
        const vendle = async (name: string) => {
          const recordId = randomUUID();
          const { outcome } = await world.invoke('custom_vendle_create', {
            recordId,
            values: { [`${NS}:field.custom_vendle_name`]: name },
            relations: {},
          });
          assert.equal(outcome, 'succeeded');
          return recordId;
        };
        let permits = 0;
        const permit = async (
          links: Record<string, string>,
          until: string | null = '2027-12-31',
          accept = true,
          at: AgentWorld = world,
        ) => {
          permits += 1;
          const id = await make(
            'permit',
            { name: `P${String(permits)}`, good_until: until },
            links,
            at,
          );
          if (accept)
            assert.equal(await act('permit', id, 'accept', at), 'succeeded');
          return id;
        };
        const quimby = (
          links: Record<string, string> = {},
          values: Readonly<Record<string, string | null>> = {},
        ) => make('quimby', { name: 'Q', ends_on: ENDS, ...values }, links);
        const archive = async (local: string, recordId: string) => {
          const { revision } = await world.read(`custom_${local}`, recordId);
          const { outcome } = await world.invoke(`custom_${local}_archive`, {
            recordId,
            expectedRevision: revision,
          });
          assert.equal(outcome, 'succeeded');
        };
        const { outcome } = await world.invoke('legal_entity_create', {
          recordId: second,
          relations: {},
          values: {
            [`${NS}:field.legal_entity_name`]: 'Second company',
            [`${NS}:field.legal_entity_code`]: 'SECOND',
            [`${NS}:field.legal_entity_is_default`]: false,
            [`${NS}:field.legal_entity_status`]: `${NS}:option.legal_entity_status_active`,
          },
        });
        assert.equal(outcome, 'succeeded');
        try {
          await t.test('one is enough, and only one that counts', async () => {
            const of = await vendle('Vera');
            const one = await quimby({ vendle: of });
            assert.equal(
              await act('quimby', one, 'open_it'),
              `Open it is not possible now. Q ${NONE} Nothing was changed.`,
            );
            await permit({ vendle: of }, '2027-12-31', false);
            assert.equal(
              await act('quimby', one, 'open_it'),
              `Open it is not possible now. Q ${NONE} Permit P1 is Waiting. Nothing was changed.`,
            );
            await permit({ vendle: of });
            assert.equal(await act('quimby', one, 'open_it'), 'succeeded');
          });

          await t.test('another customer’s does not count', async () => {
            const [mine, theirs] = [
              await vendle('Mine'),
              await vendle('Theirs'),
            ];
            await permit({ vendle: theirs });
            assert.match(
              await act('quimby', await quimby({ vendle: mine }), 'open_it'),
              /There is none\. Nothing/u,
              'OUTSIDE-1-A3 other customer',
            );
          });

          await t.test(
            'nor another company’s, of the same customer',
            async () => {
              const shared = await vendle('Shared');
              await permit({ vendle: shared }, '2027-12-31', true, other);
              assert.match(
                await act(
                  'quimby',
                  await quimby({ vendle: shared }),
                  'open_it',
                ),
                /There is none\. Nothing/u,
                'OUTSIDE-1-A3 other company',
              );
            },
          );

          await t.test(
            'valid until the very day, and not a day less',
            async () => {
              const until = async (day: string | null) => {
                const of = await vendle('Until');
                await permit({ vendle: of }, day);
                return act('quimby', await quimby({ vendle: of }), 'open_it');
              };
              assert.match(
                await until('2027-05-09'),
                /There is none\. Permit P\d+ is Accepted, but “Good until” there is earlier or empty\./u,
                'OUTSIDE-1-A3 a day before',
              );
              assert.equal(await until(ENDS), 'succeeded');
              assert.match(
                await until(null),
                /There is none/u,
                'OUTSIDE-1-A3 no day',
              );
            },
          );

          await t.test(
            'a moment is the day it falls on for the company',
            async () => {
              const at = async (until: string) => {
                const of = await vendle('Moment');
                await permit({ vendle: of }, until);
                const { recordId } = await world.create(
                  'custom_quimby',
                  {
                    name: 'Q',
                    // In the night of the next day by UTC.
                    back_at: {
                      schemaVersion: 'northstar.date-time-value/v1',
                      civil: `${ENDS}T22:30`,
                    },
                  },
                  { vendle: of },
                );
                return act('quimby', recordId, 'fetch_it');
              };
              assert.equal(await at(ENDS), 'succeeded', 'OUTSIDE-1-A3 moment');
              assert.match(
                await at('2027-05-09'),
                /There is none/u,
                'OUTSIDE-1-A3 moment before',
              );
            },
          );

          await t.test('two moments are compared as moments', async () => {
            const at = (civil: string) => ({
              schemaVersion: 'northstar.date-time-value/v1',
              civil,
            });
            const until = async (civil: string) => {
              const of = await vendle('Till');
              const { recordId: paper } = await world.create(
                'custom_permit',
                { name: 'Till', good_till: at(civil) },
                { vendle: of },
              );
              assert.equal(await act('permit', paper, 'accept'), 'succeeded');
              const { recordId } = await world.create(
                'custom_quimby',
                { name: 'Q', back_at: at(`${ENDS}T17:00`) },
                { vendle: of },
              );
              return act('quimby', recordId, 'time_it');
            };
            assert.match(
              await until(`${ENDS}T08:00`),
              /There is none/u,
              'OUTSIDE-1-A3 the same day, too early',
            );
            assert.equal(await until(`${ENDS}T17:00`), 'succeeded');
          });

          await t.test(
            'what is empty on the record itself is said',
            async () => {
              const of = await vendle('Empty');
              await permit({ vendle: of });
              assert.match(
                await act(
                  'quimby',
                  await quimby({ vendle: of }, { ends_on: null }),
                  'open_it',
                ),
                /“Ends on” on it is empty, so nobody can tell\. Fill it in first\./u,
              );
              assert.match(
                await act('quimby', await quimby(), 'open_it'),
                /, and “Vendle” on it is empty\./u,
              );
            },
          );

          await t.test('withdrawn or archived, it does not count', async () => {
            const of = await vendle('Gone');
            const paper = await permit({ vendle: of });
            const one = await quimby({ vendle: of });
            assert.equal(await act('permit', paper, 'withdraw'), 'succeeded');
            assert.match(
              await act('quimby', one, 'open_it'),
              /There is none\. Permit P\d+ is Withdrawn\./u,
              'OUTSIDE-1-A3 withdrawn',
            );
            await archive('permit', await permit({ vendle: of }));
            assert.match(
              await act('quimby', one, 'open_it'),
              /There is none/u,
              'OUTSIDE-1-A3 archived',
            );
          });

          await t.test(
            'without a link it has to name the record itself',
            async () => {
              const of = await vendle('Itself');
              const [one, two] = [
                await quimby({ vendle: of }),
                await quimby({ vendle: of }),
              ];
              await permit({ vendle: of, quimby: two });
              assert.equal(
                await act('quimby', one, 'get_ready'),
                'Get ready is not possible now. Q needs a Permit record that names it and is Accepted. There is none. Nothing was changed.',
                'OUTSIDE-1-A3 another record',
              );
              assert.equal(await act('quimby', two, 'get_ready'), 'succeeded');
            },
          );

          await t.test(
            'a course a person followed, no paper at all',
            async () => {
              const member = await make('member', { name: 'Mo' });
              const one = await quimby({ member });
              const lesson = await make(
                'lesson',
                { name: 'Ladders', holds_until: ENDS },
                { member },
              );
              assert.match(
                await act('quimby', one, 'send_out'),
                /needs a Lesson record that names its Member and is Followed, .*Lesson Ladders is Planned/u,
              );
              assert.equal(await act('lesson', lesson, 'follow'), 'succeeded');
              assert.equal(await act('quimby', one, 'send_out'), 'succeeded');
            },
          );

          await t.test('of its own type, never the record itself', async () => {
            const of = await vendle('Own');
            const one = await quimby({ vendle: of });
            assert.match(
              await act('quimby', one, 'follow_on'),
              /There is none/u,
              'OUTSIDE-1-A3 itself',
            );
            await permit({ vendle: of });
            const two = await quimby({ vendle: of });
            assert.equal(await act('quimby', two, 'open_it'), 'succeeded');
            assert.equal(await act('quimby', one, 'follow_on'), 'succeeded');
          });

          await t.test(
            'asked only when there is none, or only when there is one',
            async () => {
              const [with_, without] = [
                await vendle('With'),
                await vendle('None'),
              ];
              await permit({ vendle: with_ });
              await permit({ vendle: without }, '2027-05-09');
              const press = async (
                action: string,
                links: Record<string, string>,
                values: Readonly<Record<string, string | null>> = {},
              ) => act('quimby', await quimby(links, values), action);
              const NOTE = /“Note” on Q is empty/u;
              const REASON = /“Reason” on Q is empty/u;
              assert.equal(
                await press('note_it', { vendle: with_ }),
                'succeeded',
              );
              assert.match(
                await press('note_it', { vendle: without }),
                NOTE,
                'OUTSIDE-1-A3 has none',
              );
              assert.match(
                await press('tell_it', { vendle: with_ }),
                REASON,
                'OUTSIDE-1-A3 has',
              );
              assert.equal(
                await press('tell_it', { vendle: without }),
                'succeeded',
              );
              // What cannot be told is asked, whichever way it was put.
              for (const [links, values] of [
                [{}, {}],
                [{ vendle: with_ }, { ends_on: null }],
              ] as const) {
                assert.match(
                  await press('note_it', links, values),
                  NOTE,
                  'OUTSIDE-1-A3 unknown',
                );
                assert.match(
                  await press('tell_it', links, values),
                  REASON,
                  'OUTSIDE-1-A3 unknown',
                );
              }
            },
          );

          await t.test('a warning says the same and lets it go', async () => {
            const of = await vendle('Warned');
            const one = await quimby({ vendle: of });
            const warnings = () =>
              app.runtime.entry.run(manager, (view) =>
                app.runtime.operationGateway.previewMoveWarnings(
                  view,
                  `${NS}:operation.custom_quimby_action_try_it`,
                  one,
                  COMPANY,
                ),
              );
            assert.deepEqual(
              await warnings(),
              [`Q ${NONE}`],
              'OUTSIDE-1-A3 warned',
            );
            await permit({ vendle: of });
            assert.deepEqual(await warnings(), []);
          });

          await t.test('taken back while the action runs', async () => {
            const of = await vendle('Meanwhile');
            const paper = await permit({ vendle: of });
            const { rows } = await pool.query<{
              plan: {
                entities: { entityId: string; physicalTableName: string }[];
              };
            }>(
              `SELECT north_star_internal.booking_projection(tenant_id,environment_id,release_id,'storageTargetPayload') AS plan
               FROM platform.active_release_pointers WHERE tenant_id=$1 AND environment_id=$2`,
              [
                app.runtime.identity.tenantId,
                app.runtime.identity.environmentId,
              ],
            );
            const kept = (entityId: string) =>
              rows[0]!.plan.entities.find((one) => one.entityId === entityId)!
                .physicalTableName;
            const table = kept(PERMIT);
            const quimbys = kept(QUIMBY);
            const held = (lock: string) =>
              `SELECT 1 FROM north_star_module."${table}" WHERE record_id = $1 ${lock}`;
            const somebody = new pg.Client(c);
            await somebody.connect();
            try {
              // Somebody is withdrawing it at this moment: nobody can tell.
              const one = await quimby({ vendle: of });
              const note = await quimby({ vendle: of });
              await somebody.query('BEGIN');
              await somebody.query(held('FOR NO KEY UPDATE'), [paper]);
              assert.match(
                await act('quimby', one, 'open_it'),
                /is being changed by somebody else at this moment\. Nothing was changed\. Try again\./u,
                'OUTSIDE-1-A3 meanwhile',
              );
              assert.match(
                await act('quimby', note, 'note_it'),
                /“Note” on Q is empty/u,
                'OUTSIDE-1-A3 meanwhile asked',
              );
              // Another one that nobody changes will do.
              const spare = await permit({ vendle: of });
              assert.equal(await act('quimby', one, 'open_it'), 'succeeded');
              await somebody.query('ROLLBACK');
              await archive('permit', spare);
              // The other way round: while the action runs, it stays as it is.
              for (const [action, id] of [
                ['open_it', await quimby({ vendle: of })],
                ['note_it', note],
              ] as const) {
                await pool.query(`CREATE OR REPLACE FUNCTION public.slowly() RETURNS trigger LANGUAGE plpgsql AS
                $$ BEGIN PERFORM pg_sleep(1.5); RETURN NULL; END $$`);
                await pool.query(
                  `CREATE CONSTRAINT TRIGGER slowly AFTER UPDATE ON north_star_module."${quimbys}"
                   DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.slowly()`,
                );
                const running = act('quimby', id, action);
                await new Promise((resolve) => setTimeout(resolve, 900));
                const taken = await somebody
                  .query(held('FOR NO KEY UPDATE NOWAIT'), [paper])
                  .then(
                    () => 'taken',
                    (error: unknown) => (error as { code?: string }).code,
                  );
                assert.equal(await running, 'succeeded');
                await pool.query(
                  `DROP TRIGGER slowly ON north_star_module."${quimbys}"`,
                );
                assert.equal(taken, '55P03', `OUTSIDE-1-A3 held ${action}`);
              }
            } finally {
              await somebody.end();
            }
          });

          await t.test(
            'who may not read them is told what is asked, no more',
            async () => {
              const of = await vendle('Hidden');
              await permit({ vendle: of }, '2027-05-09');
              await permit({ vendle: of }, '2027-12-31', false);
              const one = await quimby({ vendle: of });
              const { principalId } = await app.runtime.entry.run(
                manager,
                async (view) => Promise.resolve(view),
              );
              const people = await rolesOf(
                pool,
                app.runtime.identity,
                principalId,
              );
              assert.match(
                await act('quimby', one, 'open_it'),
                /Permit P\d+ is Accepted, but .* Permit P\d+ is Waiting\./u,
                'OUTSIDE-1-A3 told first',
              );
              await people({ company: null, without: ['custom_permit_read'] });
              const told = await act('quimby', one, 'open_it');
              await people({ company: null });
              assert.equal(
                told,
                `Open it is not possible now. Q ${NONE} Nothing was changed.`,
                'OUTSIDE-1-A3 told',
              );
            },
          );

          await t.test(
            'closed in the database, alone and in a set',
            async () => {
              const ask = async (sql: string, values: readonly unknown[]) =>
                (await pool.query<{ said: boolean }>(sql, [...values])).rows[0]!
                  .said;
              const row = (change: unknown) =>
                ask(
                  'SELECT north_star_internal.staff_member_closed_part($1::jsonb) AS said',
                  [JSON.stringify(change)],
                );
              const waits = (...patches: readonly unknown[]) =>
                ask(
                  'SELECT north_star_internal.staff_part_waits($1,$2,$3::jsonb) AS said',
                  [
                    randomUUID(),
                    randomUUID(),
                    JSON.stringify({ kind: 'changeSet', patches }),
                  ],
                );
              const linked = needs('Open it', {
                kind: 'linkedIn',
                link: relation('quimby_member'),
                states: ['Followed'],
              });
              assert.equal(await row(linked), false);
              assert.equal(await waits(linked), false);
              for (const change of [
                needs('Open it', OF_VENDLE),
                needs('Open it', OF_ITSELF),
                needs('Open it', text('note'), { askedWhen: not(HAS_PERMIT) }),
              ]) {
                assert.equal(await row(change), true, 'OUTSIDE-1-A3 row');
                assert.equal(await waits(change), true, 'OUTSIDE-1-A3 set');
              }
            },
          );

          await t.test(
            'whoever writes it reads of how many it is asked',
            async () => {
              const { service, close } = await openCustomizeService(options);
              try {
                const drafted = await service.draft(
                  needs('Send out', text('note'), {
                    askedWhen: not(HAS_PERMIT),
                  }) as never,
                  'visualBuilder',
                );
                assert.ok(
                  drafted.status === 'drafted',
                  JSON.stringify(drafted),
                );
                assert.ok(
                  drafted.renderedDiff.includes(
                    'It is asked only when there is no Permit record that names its Vendle and is Accepted, with “Good until” not before its “Ends on”. Where that cannot be told, it is asked.',
                  ),
                  drafted.renderedDiff,
                );
                assert.match(
                  String((drafted as { issuedBefore?: string }).issuedBefore),
                  /^Of the last \d+ Quimby that changed last, it would be asked of \d+ as they are now\.$/u,
                );
              } finally {
                await close();
              }
            },
          );

          await t.test('how long a press takes', async () => {
            const of = await vendle('Timed');
            for (let n = 0; n < 40; n += 1) await permit({ vendle: of });
            const timed = async (action: string) => {
              const took: number[] = [];
              for (let n = 0; n < 9; n += 1) {
                const id = await quimby({ vendle: of }, { note: 'x' });
                const from = performance.now();
                assert.equal(await act('quimby', id, action), 'succeeded');
                took.push(performance.now() - from);
              }
              return took.sort((a, b) => a - b)[4]!.toFixed(0);
            };
            t.diagnostic(
              `a press with its read: needs one of 40 ${await timed('open_it')} ms, asked only when there is none ${await timed('note_it')} ms, nothing asked ${await timed('leave_it')} ms`,
            );
          });
        } finally {
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
