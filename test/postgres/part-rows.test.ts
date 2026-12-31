// postgres-suite: postgres-880 (estimate 90 s)
/**
 * PARTS-2, slice 1: who may write that a company has a part, what the one question
 * answers, a thing that two companies follow in two ways, and two people in the same
 * moment. The parts and the record types are made up in the test.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { setTimeout as pause } from 'node:timers/promises';

import pg from 'pg';

import {
  addPartRow,
  aloneWithParts,
  partsOf,
  PartStateUnknownError,
  readPartStates,
  thingAnswers,
  thingMade,
  type PartRowAsked,
} from '../../packages/postgres-provider/src/part-rows.js';
import {
  BATCHES,
  following,
  HARBOUR,
  KITE,
  LENDING,
  lending,
  nameCompanies,
  NUMBERS,
  partsWorld,
  TIDEWATER,
  type AsWhom,
} from '../helpers/part-rows-world.js';
import { seatStaffAccount } from '../helpers/stock-tracking-owner.js';

const said = (work: Promise<unknown>) =>
  work.then(
    () => 'done',
    (error: Error & { code?: string }) =>
      error.message.startsWith('part.')
        ? error.message
        : `${String(error.code)} ${error.message}`,
  );

test('the rows of a part', { timeout: 600_000 }, (t) =>
  partsWorld(
    'part-rows',
    async (w) => {
      await w.goLive({
        parts: [lending(), ...following],
        change: {
          kind: 'changeSet',
          patches: [
            nameCompanies(LENDING, { [TIDEWATER]: 'begun' }),
            nameCompanies(BATCHES, { [TIDEWATER]: 'begun' }),
            nameCompanies(NUMBERS, { [TIDEWATER]: 'begun' }),
          ],
        },
      });
      const row = (asked: PartRowAsked, whom: AsWhom = {}) =>
        said(w.as(whom, (client) => addPartRow(client, asked)));
      const state = async (
        company = TIDEWATER,
        part = LENDING,
        whom: AsWhom = {},
      ) =>
        (
          await w.as(whom, (client) =>
            readPartStates(client, [company], [part]),
          )
        ).of(company, part).state;
      const { rows: days } = await w.pool.query<{ today: string }>(
        'SELECT north_star_internal.inventory_business_period($1,clock_timestamp())::text AS today',
        [w.scope.tenantId],
      );
      const today = days[0]!.today;
      const dayFrom = (many: number) =>
        new Date(Date.parse(today) + many * 86_400_000)
          .toISOString()
          .slice(0, 10);
      const login = (user: string) =>
        new pg.Pool({ ...w.connection, user, max: 1 });

      await t.test('nobody but the owner in person writes a row', async () => {
        const ends: PartRowAsked = {
          company: TIDEWATER,
          part: LENDING,
          becomes: 'ending',
        };
        const colleague = await seatStaffAccount(
          w.pool,
          w.scope,
          'staff-colleague',
        );
        const robot = randomUUID();
        await w.pool.query(
          `INSERT INTO platform.ai_employee_accounts(tenant_id,environment_id,principal_id,display_name,created_by) VALUES ($1,$2,$3,'Assistant',$4)`,
          [w.scope.tenantId, w.scope.environmentId, robot, w.owner],
        );
        await w.pool.query(
          `INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id)
         SELECT tenant_id,environment_id,gen_random_uuid(),$3,role_id,NULL FROM platform.current_policy_memberships
          WHERE (tenant_id,environment_id,principal_id)=($1,$2,$4)`,
          [w.scope.tenantId, w.scope.environmentId, robot, w.owner],
        );
        const before = await w.written();
        for (const principal of [colleague, robot, randomUUID(), null]) {
          assert.equal(await row(ends, { principal }), 'part.denied');
          assert.equal(
            await said(w.as({ principal }, (client) => aloneWithParts(client))),
            'part.denied',
            'nor holds everybody up',
          );
        }
        // The logins themselves, whoever they say they work for.
        for (const user of [
          'north_star_runtime',
          'north_star_program',
          'north_star_activation_verifier',
        ]) {
          const pool = login(user);
          try {
            for (const sql of [
              'SELECT FROM platform.part_rows',
              'SELECT FROM platform.part_things',
              'SELECT FROM platform.part_carried',
              `INSERT INTO platform.part_rows(tenant_id,environment_id,company_id,part,state,from_day,door,principal_id,changed_at)
               VALUES('${w.scope.tenantId}','${w.scope.environmentId}','${HARBOUR}','${LENDING}','begun',current_date,'owner','${w.owner}',now())`,
              ...(user === 'north_star_program'
                ? [
                    `SELECT platform.part_row_add('${TIDEWATER}','${LENDING}',NULL,NULL,'ending',NULL,NULL)`,
                    'SELECT platform.part_alone()',
                    'SELECT north_star_internal.part_go_live()',
                    `SELECT north_star_internal.part_thing_made('x',gen_random_uuid(),'x','y')`,
                  ]
                : []),
            ])
              assert.match(
                await said(pool.query(sql)),
                /^42501 permission denied/u,
                `${user}: ${sql}`,
              );
          } finally {
            await pool.end();
          }
        }
        // What stands is never changed, by the owner of the tables either.
        for (const table of ['part_rows', 'part_things', 'part_carried'])
          for (const sql of [
            `UPDATE platform.${table} SET tenant_id=tenant_id`,
            `DELETE FROM platform.${table}`,
            `TRUNCATE platform.${table}`,
          ])
            assert.equal(await said(w.pool.query(sql)), 'part.kept');
        assert.deepEqual(await w.written(), before);
      });

      await t.test('each state to each, and what is unknown', async () => {
        const to = (becomes: PartRowAsked['becomes'], more: object = {}) =>
          row({ company: HARBOUR, part: LENDING, becomes, ...more });
        // Harbour had it before the go-live, so it stands at `ending`.
        assert.equal(await state(HARBOUR), 'ending');
        assert.equal(await to('ending'), 'part.notThere');
        assert.equal(await to('chosen'), 'done');
        assert.equal(await state(HARBOUR), 'away');
        assert.equal(await to('chosen'), 'part.thereAlready');
        assert.equal(await to('begun', { day: '-infinity' }), 'done');
        assert.equal(await state(HARBOUR), 'there');
        assert.equal(await to('begun'), 'part.thereAlready');
        assert.equal(await to('chosen'), 'part.thereAlready');
        assert.equal(await to('ending', { day: today }), 'done');
        assert.equal(await state(HARBOUR), 'ending');
        assert.equal(
          await to('begun', { day: dayFrom(1) }),
          'part.dayNotToday',
        );
        assert.equal(
          await to('begun', { day: dayFrom(-1) }),
          'part.dayNotToday',
        );
        assert.equal(await to('gone' as never), 'part.invalid');
        assert.equal(await state(HARBOUR), 'ending');
        assert.equal(
          await row({
            company: HARBOUR,
            part: 'no.such:part',
            becomes: 'begun',
          }),
          'part.unknown',
        );
        assert.equal(
          await row({ company: randomUUID(), part: LENDING, becomes: 'begun' }),
          'part.companyUnknown',
        );
        assert.equal(await state(TIDEWATER), 'there', 'the other company');
      });

      await t.test('a gap in the answer is never "there"', async () => {
        await w.as({}, async (client) => {
          const { of } = await readPartStates(client, [TIDEWATER], [LENDING]);
          assert.throws(() => of(HARBOUR, LENDING), PartStateUnknownError);
          assert.throws(() => of(TIDEWATER, BATCHES), PartStateUnknownError);
        });
        const silent = { query: () => Promise.resolve({ rows: [] }) } as never;
        await assert.rejects(
          readPartStates(silent, [TIDEWATER], [LENDING]),
          PartStateUnknownError,
        );
        const seen = async () =>
          (
            await w.as({}, (client) =>
              readPartStates(client, [HARBOUR, TIDEWATER], [LENDING]),
            )
          ).seen;
        const before = await seen();
        assert.equal(await seen(), before);
        const turn = { company: HARBOUR, part: LENDING } as const;
        await row({ ...turn, becomes: 'begun' });
        await row({ ...turn, becomes: 'ending' });
        assert.notEqual(await seen(), before, 'there and back is seen');
      });

      await t.test(
        'another customer of the same database is another world',
        async () => {
          const environment = {
            tenantId: randomUUID(),
            environmentId: randomUUID(),
          };
          await w.pool.query(
            "INSERT INTO platform.tenants(id,slug) VALUES($1,'other-kites')",
            [environment.tenantId],
          );
          await w.pool.query(
            "INSERT INTO platform.environments(tenant_id,id,slug) VALUES($1,$2,'live')",
            [environment.tenantId, environment.environmentId],
          );
          const kite = randomUUID();
          // The same IDs over there, by hand, and the other way round.
          await w.pool.query(
            `INSERT INTO platform.part_rows(tenant_id,environment_id,company_id,part,thing_id,state,from_day,question,answer,door,principal_id,changed_at)
           VALUES($1,$2,$3,$4,NULL,'ending',current_date,NULL,NULL,'owner',$5,now()),
                 ($1,$2,$3,$6,$7,'begun','-infinity','stock.followed','batch','thing',$5,'-infinity')`,
            [
              environment.tenantId,
              environment.environmentId,
              TIDEWATER,
              LENDING,
              w.owner,
              BATCHES,
              kite,
            ],
          );
          const answers = (whom: AsWhom) =>
            w.as(whom, async (client) =>
              (
                await thingAnswers(
                  client,
                  TIDEWATER,
                  'stock.followed',
                  [kite],
                  today,
                )
              ).get(kite)!,
            );
          assert.equal(await state(), 'there');
          assert.equal((await answers({})).answer, null);
          assert.equal(
            await state(TIDEWATER, LENDING, { environment }),
            'ending',
          );
          assert.equal((await answers({ environment })).answer, 'batch');
          assert.deepEqual(
            await w.as({ environment }, (client) =>
              partsOf(client, lending().acts),
            ),
            [],
            'what a part consists of is not told either',
          );
          assert.equal(
            await row(
              { company: TIDEWATER, part: LENDING, becomes: 'begun' },
              { environment },
            ),
            'part.denied',
            'the owner here is nobody there',
          );
        },
      );

      const follow = (
        company: string,
        kite: string,
        part: string,
        becomes: 'begun' | 'ending',
        more: object = {},
      ) =>
        row({
          ...{ company, part, becomes },
          thing: { entityId: KITE, recordId: kite },
          ...more,
        });
      const answered = (company: string, kite: string, day: string) =>
        w.as({ role: 'north_star_module_runtime' }, async (client) =>
          (
            await thingAnswers(client, company, 'stock.followed', [kite], day)
          ).get(kite)!,
        );

      await t.test(
        'one shared thing: followed in one company from today on, and not in the other',
        async () => {
          const kite = w.kite();
          const none = await answered(TIDEWATER, kite, today);
          assert.deepEqual(none, {
            answer: null,
            firstDay: null,
            since: null,
            carried: false,
          });
          assert.equal(
            await follow(HARBOUR, kite, BATCHES, 'begun'),
            'part.companyHasNot',
          );
          assert.equal(
            await follow(TIDEWATER, kite, BATCHES, 'begun', {
              day: '-infinity',
            }),
            'part.dayNotToday',
            'it may have moved',
          );
          const after = new Date(Date.now() + 3_600_000).toISOString();
          assert.equal(
            await follow(TIDEWATER, kite, BATCHES, 'begun', { after }),
            'done',
          );
          const here = await answered(TIDEWATER, kite, today);
          assert.equal(here.answer, 'batch');
          assert.equal(here.firstDay, today);
          assert.equal(
            here.since,
            after.replace('Z', '000Z'),
            'never before what had moved by then',
          );
          const yesterday = await answered(TIDEWATER, kite, dayFrom(-1));
          assert.deepEqual(
            [yesterday.answer, yesterday.firstDay],
            ['none', today],
          );
          assert.equal((await answered(HARBOUR, kite, today)).answer, null);
          assert.equal(
            await follow(TIDEWATER, kite, NUMBERS, 'begun'),
            'part.oneAnswer',
          );
          assert.equal(
            await follow(TIDEWATER, kite, BATCHES, 'ending'),
            'done',
          );
          const ended = await answered(TIDEWATER, kite, today);
          assert.deepEqual([ended.answer, ended.firstDay], ['none', today]);
          assert.ok(ended.since! >= here.since!, 'the moment never goes back');
          assert.equal(await follow(TIDEWATER, kite, NUMBERS, 'begun'), 'done');
          assert.equal(
            (await answered(TIDEWATER, kite, today)).answer,
            'number',
          );
          for (const [thing, says] of [
            [{ entityId: KITE, recordId: randomUUID() }, 'part.thingUnknown'],
            [{ entityId: 'no:such', recordId: kite }, 'part.thingUnknown'],
          ] as const)
            assert.equal(
              await row({
                ...{ company: TIDEWATER, part: BATCHES, becomes: 'begun' },
                thing,
              }),
              says,
            );
          assert.equal(
            await follow(TIDEWATER, kite, BATCHES, 'begun', {
              after: '2199-01-01T00:00:00Z',
            }),
            'part.oneAnswer',
          );
          assert.equal(
            await follow(TIDEWATER, w.kite(), BATCHES, 'begun', {
              after: '2199-01-01T00:00:00Z',
            }),
            'part.momentAhead',
          );
          // Both follow it, each in its own way and each by its own rows.
          assert.equal(
            await row({ company: HARBOUR, part: BATCHES, becomes: 'begun' }),
            'done',
          );
          assert.equal(await follow(HARBOUR, kite, BATCHES, 'begun'), 'done');
          assert.equal(
            await row({ company: HARBOUR, part: BATCHES, becomes: 'ending' }),
            'done',
          );
          assert.deepEqual(
            [
              (await answered(TIDEWATER, kite, today)).answer,
              (await answered(HARBOUR, kite, today)).answer,
            ],
            ['number', 'batch'],
          );
          // The SQL word of the stock engine, for several, each once.
          const { rows } = await w.as(
            { role: 'north_star_module_runtime' },
            (client) =>
              client.query<{ item: string; answer: string | null }>(
                'SELECT item,answer FROM north_star_internal.item_followed($1,$2,$3)',
                [TIDEWATER, [kite, randomUUID(), kite], today],
              ),
          );
          assert.deepEqual(
            rows.map(({ answer }) => answer).toSorted(),
            ['number', null].toSorted(),
          );
        },
      );

      await t.test(
        'the making of a thing: in that very write, and where the part is',
        async () => {
          const kite = w.kite();
          const made = (
            answer: string | null,
            write: 'here' | 'in a savepoint' | 'elsewhere' = 'here',
            recordId = kite,
          ) =>
            w.as(
              {
                role: 'north_star_module_runtime',
                // Whoever makes a thing needs no seat.
                principal: randomUUID(),
                first: async (client) => {
                  if (write === 'elsewhere') return;
                  if (write === 'in a savepoint')
                    await client.query('SAVEPOINT one');
                  await client.query(
                    `UPDATE ${w.kiteTable} SET revision=revision WHERE record_id=$1`,
                    [recordId],
                  );
                  if (write === 'in a savepoint')
                    await client.query('RELEASE SAVEPOINT one');
                },
              },
              (client) =>
                thingMade(
                  client,
                  { entityId: KITE, recordId },
                  'stock.followed',
                  answer,
                ),
            );
          assert.equal(
            await said(made('batch', 'elsewhere')),
            'part.notInTheWrite',
          );
          assert.equal(await made(null), 0);
          assert.equal(await made('batch', 'in a savepoint'), 1);
          const here = await answered(TIDEWATER, kite, '2001-01-01');
          assert.deepEqual(here, {
            answer: 'batch',
            firstDay: '-infinity',
            since: '-infinity',
            carried: false,
          });
          assert.equal((await answered(HARBOUR, kite, today)).answer, null);
          assert.equal(await made('batch'), 0, 'the same again');
          // It never moved, so it may be followed in another way, or in none.
          assert.equal(await made('number'), 2);
          assert.equal(
            (await answered(TIDEWATER, kite, '2001-01-01')).answer,
            'number',
          );
          assert.equal(await made('none'), 1);
          assert.equal((await answered(TIDEWATER, kite, today)).answer, 'none');
          // One that began on a day has moved: no edit takes that back.
          const other = w.kite();
          assert.equal(
            await follow(TIDEWATER, other, BATCHES, 'begun'),
            'done',
          );
          assert.equal(
            await said(made('none', 'here', other)),
            'part.thingHasMoved',
          );
          await assert.rejects(
            w.as({}, (client) =>
              thingMade(
                client,
                { entityId: KITE, recordId: kite },
                'stock.followed',
                'batch',
              ),
            ),
            /permission denied/u,
            'not by the login of the pages',
          );
        },
      );

      const FENCE =
        'SELECT platform.hold_business_write_fence(p.pointer_id,p.release_id,p.fence) AS held FROM platform.active_release_pointers p WHERE p.tenant_id=$1';
      const press = (client: pg.PoolClient) =>
        client.query<{ held: boolean }>(FENCE, [w.scope.tenantId]);
      const ending: PartRowAsked = {
        company: TIDEWATER,
        part: LENDING,
        becomes: 'ending',
      };

      await t.test(
        'two in one moment: the ending waits for a press, and a press for the ending',
        async () => {
          await w.as({}, async (client) => {
            await press(client);
            const from = performance.now();
            assert.equal(await row(ending), 'part.busy');
            assert.ok(performance.now() - from < 6_000);
          });
          assert.equal(await state(), 'there', 'nothing was written');
          let late: Promise<string> | undefined;
          let answeredNow = false;
          await w.as({}, async (client) => {
            await addPartRow(client, ending);
            late = w.as({}, async (other) => {
              await press(other);
              return (await readPartStates(other, [TIDEWATER], [LENDING])).of(
                TIDEWATER,
                LENDING,
              ).state;
            });
            void late.then(() => (answeredNow = true));
            await pause(500);
            assert.equal(answeredNow, false, 'the press did not wait');
          });
          assert.equal(await late, 'ending');
          assert.equal(await row({ ...ending, becomes: 'begun' }), 'done');
        },
      );

      await t.test(
        'an ending takes back what somebody asked a yes for, where it would begin something',
        async () => {
          const asker = randomUUID();
          const asked = async (
            operation: string,
            company: string,
            state = 'PENDING',
          ) => {
            const record = randomUUID();
            await w.as(
              {
                first: async (client) => {
                  // Past the keys to a person and a design that this test has not.
                  await client.query(
                    "SET LOCAL session_replication_role='replica'",
                  );
                  await client.query(
                    `INSERT INTO platform.record_move_approvals(tenant_id,environment_id,approval_id,approval_kind,record_type,record_id,legal_entity_id,operation_id,transition_id,
                         arguments_digest,release_id,pointer_fence,decider_permission_id,decider_resource_id,requester_may_decide,image_digest,requested_by,status,decided_by,decided_at)
                     VALUES($1,$2,gen_random_uuid(),'move','made.up:loan',$3,$4,$5,'made.up:move',repeat('a',64),gen_random_uuid(),1,'made.up:may','made.up:scope',true,repeat('a',64),
                         $6,$7,CASE WHEN $7='APPROVED' THEN gen_random_uuid() END,CASE WHEN $7='APPROVED' THEN now() END)`,
                    [
                      w.scope.tenantId,
                      w.scope.environmentId,
                      record,
                      company,
                      operation,
                      asker,
                      state,
                    ],
                  );
                },
              },
              () => Promise.resolve(),
            );
            return { record, company };
          };
          const [lend, takeBack] = lending().acts as [string, string];
          const all = [
            await asked(lend, TIDEWATER),
            await asked(lend, TIDEWATER, 'APPROVED'),
            await asked(takeBack, TIDEWATER),
            await asked(lend, HARBOUR),
          ];
          // Whatever a test before this one left.
          await row({ ...ending, becomes: 'begun' });
          assert.equal(await row(ending), 'done');
          const told = [];
          for (const { record, company } of all)
            told.push(
              await w.as(
                { principal: asker, role: 'north_star_module_runtime' },
                async (client) =>
                  (
                    await client.query<{ had_a_yes: boolean }>(
                      "SELECT had_a_yes FROM north_star_internal.move_approvals_taken_back('made.up:loan',$1,$2)",
                      [record, company],
                    )
                  ).rows.map(({ had_a_yes }) => had_a_yes),
              ),
            );
          assert.deepEqual(told, [[false], [true], [], []]);
          assert.equal(await row({ ...ending, becomes: 'begun' }), 'done');
        },
      );

      await t.test('an older picture does not save', async () => {
        const old = await said(
          w.as({ isolation: 'REPEATABLE READ' }, async (client) => {
            const { of } = await readPartStates(client, [TIDEWATER], [LENDING]);
            assert.equal(of(TIDEWATER, LENDING).state, 'there');
            assert.equal(await row(ending), 'done');
            await press(client);
          }),
        );
        assert.match(old, /^40001 /u);
        assert.equal(await row({ ...ending, becomes: 'begun' }), 'done');
        assert.equal(
          await row(ending, { isolation: 'REPEATABLE READ' }),
          'part.requiresReadCommitted',
        );
        // The same for one thing: its row is what a posting locks.
        const kite = w.kite();
        const posting = await said(
          w.as(
            {
              isolation: 'REPEATABLE READ',
              role: 'north_star_module_runtime',
            },
            async (client) => {
              await thingAnswers(
                client,
                TIDEWATER,
                'stock.followed',
                [kite],
                today,
              );
              assert.equal(
                await follow(TIDEWATER, kite, BATCHES, 'begun'),
                'done',
              );
              await client.query(
                `SELECT FROM ${w.kiteTable} WHERE record_id=$1 FOR NO KEY UPDATE`,
                [kite],
              );
            },
          ),
        );
        assert.match(posting, /^40001 /u);
      });

      await t.test(
        'a thing begins beside a posting of it: one waits, nobody in a circle, and nobody else at all',
        async () => {
          const kite = w.kite();
          const revision = async () =>
            (
              await w.pool.query<{ revision: string }>(
                `SELECT revision::text FROM ${w.kiteTable} WHERE record_id=$1`,
                [kite],
              )
            ).rows[0]!.revision;
          const before = await revision();
          let begins: Promise<string> | undefined;
          await w
            .as(
              {
                first: async (client) => {
                  // As a posting: the version shared, then the row of the thing.
                  await client.query(
                    'SELECT FROM platform.active_release_pointers WHERE tenant_id=$1 FOR SHARE',
                    [w.scope.tenantId],
                  );
                  begins = follow(TIDEWATER, kite, BATCHES, 'begun');
                  await pause(300);
                  await client.query(
                    `SELECT FROM ${w.kiteTable} WHERE record_id=$1 FOR NO KEY UPDATE`,
                    [kite],
                  );
                },
              },
              () => Promise.resolve(),
            )
            .catch(() => undefined);
          assert.equal(await begins, 'done');
          await w.as({}, async (client) => {
            await addPartRow(client, {
              ...{ company: TIDEWATER, part: BATCHES, becomes: 'ending' },
              thing: { entityId: KITE, recordId: kite },
            });
            // Another press of the same customer goes on meanwhile.
            const from = performance.now();
            assert.equal(
              (await w.as({}, (other) => press(other))).rows[0]!.held,
              true,
            );
            assert.ok(performance.now() - from < 1_500);
          });
          assert.equal(await revision(), before, 'its values stay');
        },
      );

      await t.test(
        'the live version moves by its own rules alone',
        async () => {
          for (const set of [
            'parts_change=parts_change+2',
            'parts_change=parts_change-1',
            'parts_change=parts_change+1,fence=fence+1',
            `parts_change=parts_change+1,release_id=gen_random_uuid()`,
            'fence=fence+1',
          ])
            assert.match(
              await said(
                w.pool.query(
                  `UPDATE platform.active_release_pointers SET ${set} WHERE tenant_id=$1`,
                  [w.scope.tenantId],
                ),
              ),
              /^23514 active release pointer updates/u,
              set,
            );
        },
      );
    },
    8,
  ),
);
