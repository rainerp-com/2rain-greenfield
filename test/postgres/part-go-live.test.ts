// postgres-suite: postgres-589 (estimate 169 s)
/**
 * PARTS-2, slice 1, door 1: a go-live says what a part consists of and which own
 * companies have it, out of the release and the approved change alone. On a part and
 * record types that are made up in the test.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { companyQuestion } from '../../packages/postgres-provider/src/part-away-count.js';

import {
  partsGoLive,
  partsOf,
  readPartStates,
} from '../../packages/postgres-provider/src/part-rows.js';
import {
  HARBOUR,
  LEND,
  LENDING,
  lending,
  LOANS,
  nameCompanies,
  partsWorld,
  PLEDGE,
  TAKE_BACK,
  TIDEWATER,
} from '../helpers/part-rows-world.js';

// Start from an empty company. This single choice stands on its own, so
// either a premature start or an invented approval is caught at its source.
test(
  'a new company begins only the parts its owner named',
  { timeout: 600_000 },
  () =>
    partsWorld('part-first-choice', async (w) => {
      assert.deepEqual(
        await w.written(),
        [],
        'a new company was given a part before its owner chose one',
      );
      await w.goLive({
        parts: [lending()],
        change: nameCompanies(LENDING, { [TIDEWATER]: 'begun' }),
      });
      assert.deepEqual(
        (await w.written()).toSorted(),
        [
          `Harbour ${LENDING} ending goLive`,
          `Tidewater ${LENDING} begun goLive`,
        ],
        'the switch began a part in a company outside the approval',
      );
    }),
);

test('a go-live and the parts of a company', { timeout: 600_000 }, (t) =>
  partsWorld('part-go-live', async (w) => {
    assert.deepEqual(
      await w.written(),
      [],
      'a new company was given a part before its owner chose one',
    );
    const states = () =>
      w.as({}, async (client) => {
        const { of } = await readPartStates(
          client,
          [TIDEWATER, HARBOUR],
          [LENDING],
        );
        return [of(TIDEWATER, LENDING).state, of(HARBOUR, LENDING).state];
      });
    const things = async () =>
      (
        await w.pool.query<{ width: string }>(
          'SELECT width FROM platform.part_things ORDER BY change_no',
        )
      ).rows.map(({ width }) => width);
    const asked = [LEND, TAKE_BACK, LOANS, PLEDGE, 'made.up:operation.other'];
    const told = () => w.as({}, (client) => partsOf(client, asked));
    const only = (companies: Parameters<typeof nameCompanies>[1]) => ({
      kind: 'changeSet',
      patches: [
        { kind: 'addField', part: 'no such' },
        nameCompanies(LENDING, companies),
      ],
    });
    const { rows: first } = await w.pool.query<{ release_id: string }>(
      'SELECT release_id FROM platform.active_release_pointers WHERE tenant_id=$1',
      [w.scope.tenantId],
    );

    await t.test(
      'two real go-lives wrote nothing: no part has a width',
      async () => {
        assert.deepEqual([await w.written(), await things()], [[], []]);
        assert.deepEqual(await told(), []);
        assert.deepEqual(
          await states(),
          ['away', 'away'],
          'a part nobody knows',
        );
      },
    );

    await t.test(
      'what is refused goes live nowhere, and the switch goes back with it',
      async () => {
        const parts = [lending()];
        for (const [says, why] of [
          [
            { parts, change: only({ [TIDEWATER]: 'begun' }), altered: true },
            /part\.changeAltered/u,
          ],
          // The whole customer had it, and nobody said who keeps it.
          [{ parts, change: { kind: 'addField' } }, /part\.companiesNotSaid/u],
          [
            { parts, change: only({ [w.owner]: 'begun' }) },
            /part\.companyUnknown/u,
          ],
          [
            { parts, change: only({ [TIDEWATER]: 'ending' as never }) },
            /part\.companyUnknown/u,
          ],
          [
            {
              parts: [lending({ partId: 'made.up:part.other' })],
              change: only({ [TIDEWATER]: 'begun' }),
            },
            /part\.notByCompany/u,
          ],
          [
            {
              parts: [lending({ width: 'town' })],
              change: only({ [TIDEWATER]: 'begun' }),
            },
            /part\.thingsUnreadable/u,
          ],
          // What ends has to be one of its acts.
          [
            {
              parts: [lending({ finishes: [LOANS] })],
              change: only({ [TIDEWATER]: 'begun' }),
            },
            /part_things/u,
          ],
        ] as const) {
          await assert.rejects(w.goLive(says), why);
        }
        assert.deepEqual([await w.written(), await things()], [[], []]);
        const { rows } = await w.pool.query(
          'SELECT release_id FROM platform.active_release_pointers WHERE tenant_id=$1',
          [w.scope.tenantId],
        );
        assert.deepEqual(rows, first);
      },
    );

    const source = LOANS.replace(':query.', ':source.records_of_');
    const borrow = randomUUID();
    await t.test(
      'new work in an omitted company makes the switch ask again',
      async () => {
        const question = () =>
          w.as({}, (client) =>
            companyQuestion(client, first[0]!.release_id, LENDING, source),
          );
        const before = await question();
        const own = (one: typeof before, company: string) =>
          one.companies.find((row) => row.company === company)!;
        assert.equal(own(before, HARBOUR).many, 0);
        await w.invoke('custom_kite_loan_create', {
          recordId: borrow,
          legalEntityId: HARBOUR,
          relations: {},
          values: { [PLEDGE.replace('_pledge', '_name')]: 'Loan still out' },
        });
        const after = await question();
        assert.equal(own(after, HARBOUR).many, 1);
        assert.deepEqual(own(after, HARBOUR).few, [borrow]);
        assert.equal(
          own(after, TIDEWATER).many,
          0,
          'another company counted the loan',
        );
        assert.notEqual(before.review, after.review);
        await assert.rejects(
          w.goLive({
            parts: [lending({ open: source })],
            change: {
              ...nameCompanies(LENDING, { [TIDEWATER]: 'begun' }),
              writes: { companyReview: before.review },
            },
          }),
          /part\.reviewChanged/u,
          'the switch kept an out-of-date count of open work',
        );
        assert.deepEqual(await w.written(), []);
        assert.deepEqual(await things(), []);
        const { rows } = await w.pool.query(
          'SELECT release_id FROM platform.active_release_pointers WHERE tenant_id=$1 AND environment_id=$2',
          [w.scope.tenantId, w.scope.environmentId],
        );
        assert.deepEqual(
          rows,
          first,
          'a refused switch changed the live release',
        );
        await assert.rejects(
          w.as({ principal: randomUUID() }, (client) =>
            companyQuestion(client, first[0]!.release_id, LENDING, source),
          ),
          /part\.denied/u,
        );
      },
    );

    let entry = '';
    await t.test(
      'only for Tidewater: Harbour had it until now, so there it is ending',
      async () => {
        entry = await w.goLive({
          parts: [lending({ open: source })],
          change: only({ [TIDEWATER]: 'begun' }),
          role: 'north_star_activation_verifier',
        });
        assert.equal(
          (await w.written()).filter((line) => line.includes('begun')).length,
          1,
          'the switch began a part in a company outside the approval',
        );
        assert.deepEqual((await w.written()).toSorted(), [
          `Harbour ${LENDING} ending goLive`,
          `Tidewater ${LENDING} begun goLive`,
        ]);
        assert.deepEqual(await states(), ['there', 'ending']);
        const { rows } = await w.pool.query<{ who: string }>(
          'SELECT DISTINCT principal_id AS who FROM platform.part_rows',
        );
        assert.deepEqual(rows, [{ who: w.owner }], 'whose yes it was');
        const { rows: others } = await w.pool.query<{ state: string }>(
          `SELECT DISTINCT state FROM platform.part_rows WHERE company_id<>$1`,
          [TIDEWATER],
        );
        assert.deepEqual(others, [{ state: 'ending' }], 'every other company');
      },
    );

    await t.test(
      'an ending asks about work in that company only and says no number',
      async () => {
        const open = () =>
          w.as({}, async (client) => {
            const { rows } = await client.query<{
              stands: { company: string; state: string; open?: boolean }[];
            }>('SELECT stands FROM platform.part_reads($1)', [[LENDING]]);
            const one = rows[0]!.stands.find((row) => row.company === HARBOUR)!;
            assert.equal(one.state, 'ending');
            assert.equal('many' in one, false);
            assert.equal('few' in one, false);
            return one.open;
          });
        assert.equal(await open(), true);
        const { rows: catalog } = await w.pool.query<{ table_name: string }>(
          'SELECT north_star_internal.part_table($1,$2,$3) AS table_name',
          [
            w.scope.tenantId,
            w.scope.environmentId,
            lending().boxes[0]!.entityId,
          ],
        );
        const done = await w.pool.query(
          `UPDATE north_star_module.${catalog[0]!.table_name} SET archived_at=clock_timestamp()
        WHERE tenant_id=$1 AND environment_id=$2 AND legal_entity_id=$3 AND record_id=$4`,
          [w.scope.tenantId, w.scope.environmentId, HARBOUR, borrow],
        );
        assert.equal(done.rowCount, 1);
        assert.equal(
          await open(),
          false,
          'the last open loan went away but its page did not',
        );
        assert.deepEqual(
          await states(),
          ['there', 'ending'],
          'a page never changes the answer for a press',
        );
      },
    );

    await t.test('of which parts these are, in one statement', async () => {
      let statements = 0;
      const got = await w.as({}, (client) =>
        partsOf(
          {
            query: ((...one: Parameters<typeof client.query>) => {
              statements += 1;
              return client.query(...one);
            }) as typeof client.query,
          },
          [...asked, ...asked],
        ),
      );
      assert.equal(statements, 1);
      assert.deepEqual(
        got
          .map(({ thing, sort, part, width, finishes }) =>
            [thing, sort, part, width, finishes].join(' '),
          )
          .toSorted(),
        [
          `${LEND} act ${LENDING} company false`,
          `${LOANS} read ${LENDING} company false`,
          `${PLEDGE} box ${LENDING} company false`,
          `${TAKE_BACK} act ${LENDING} company true`,
        ].toSorted(),
      );
      const box = got.find(({ thing }) => thing === PLEDGE)!;
      assert.deepEqual(box.box, lending().boxes[0]);
      assert.equal(box.label, 'Lending');
    });

    await t.test('asked after the switch, it writes for nobody', async () => {
      await assert.rejects(
        w.as({}, (client) => partsGoLive(client)),
        /part\.notInTheSwitch/u,
      );
      assert.equal((await w.written()).length, 2);
    });

    await t.test(
      'an upgrade writes what a part consists of, and no company',
      async () => {
        await w.goLive({
          parts: [lending({ label: 'Lending out' })],
          change: only({ [HARBOUR]: 'begun' }),
          upgrade: true,
        });
        assert.equal((await w.written()).length, 2);
        assert.deepEqual(await things(), ['company', 'company']);
        assert.equal((await told())[0]!.label, 'Lending out');
        // The same again is not written again.
        await w.goLive({ parts: [lending({ label: 'Lending out' })] });
        assert.equal((await things()).length, 2);
      },
    );

    await t.test(
      'a step back over the entry itself writes nothing',
      async () => {
        await w.goLive({ release: first[0]!.release_id });
        assert.deepEqual(await things(), ['company', 'company']);
        assert.deepEqual(await states(), ['there', 'ending']);
        assert.equal(
          (await told()).length,
          4,
          'the older version is cut alike',
        );
        // Forward again to a release that was live: no second beginning.
        await w.goLive({
          release: entry,
          change: only({ [HARBOUR]: 'begun' }),
        });
        assert.equal((await w.written()).length, 2);
      },
    );

    await t.test(
      'forward without the entry it is of the whole customer again',
      async () => {
        await w.goLive({});
        assert.equal((await things()).at(-1), 'design');
        assert.deepEqual(await states(), ['there', 'there']);
        assert.deepEqual(await told(), [], 'the release says what is there');
        assert.equal((await w.written()).length, 2);
      },
    );

    await t.test(
      'and by company once more: chosen waits for its first act, a last word counts',
      async () => {
        await w.goLive({
          parts: [lending()],
          change: {
            kind: 'changeSet',
            patches: [
              nameCompanies(LENDING, { [TIDEWATER]: 'begun' }),
              nameCompanies(LENDING, { [HARBOUR]: 'chosen' }),
            ],
          },
        });
        assert.deepEqual(await states(), ['ending', 'away']);
        const chosen = await w.as({}, (client) =>
          readPartStates(client, [HARBOUR], [LENDING]),
        );
        assert.equal(chosen.of(HARBOUR, LENDING).chosen, true);
      },
    );

    await t.test(
      'a part that nobody had begins only where it is named',
      async () => {
        const NEW = 'made.up:part.fresh';
        const away = { partId: NEW, label: 'Fresh', boxes: [], choices: [] };
        await w.goLive({ parts: [lending(), away] });
        await w.goLive({
          parts: [lending(), { ...away, width: 'company' }],
          change: nameCompanies(NEW, { [HARBOUR]: 'begun' }),
        });
        assert.deepEqual(await w.written(NEW), [`Harbour ${NEW} begun goLive`]);
      },
    );

    await t.test(
      'choosing a part for later for the first time is shown as waiting',
      async () => {
        const NEW = 'made.up:part.later';
        const { rows } = await w.pool.query<{ release_id: string }>(
          'SELECT release_id FROM platform.active_release_pointers WHERE tenant_id=$1 AND environment_id=$2',
          [w.scope.tenantId, w.scope.environmentId],
        );
        const question = await w.as({}, (client) =>
          companyQuestion(client, rows[0]!.release_id, NEW),
        );
        const harbour = question.companies.find(
          (one) => one.company === HARBOUR,
        )!;
        assert.equal(harbour.state, 'begun');
        assert.equal(
          harbour.ifChosen,
          'chosen',
          'the review turned a first choice into a beginning',
        );
        await w.goLive({
          parts: [
            lending(),
            {
              partId: NEW,
              label: 'Later',
              boxes: [],
              choices: [],
              width: 'company',
            },
          ],
          change: {
            ...nameCompanies(NEW, { [HARBOUR]: 'chosen' }),
            writes: { companyReview: question.review },
          },
        });
        const actual = await w.as({}, (client) =>
          readPartStates(client, [HARBOUR, TIDEWATER], [NEW]),
        );
        assert.equal(actual.of(HARBOUR, NEW).chosen, true);
        assert.equal(actual.of(TIDEWATER, NEW).state, 'ending');
      },
    );
  }),
);
