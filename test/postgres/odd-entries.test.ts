// postgres-suite: postgres-898 (estimate 120 s)
/**
 * EXPLAIN-1: what a company calls worth a look, on types the test makes up and
 * without any money: casks by litres, their growers, and a type on which "it is
 * right" is written down. A rule finds what it says and nothing else, says what
 * it compared with, tells nobody what they may not read, and crosses no company;
 * what is said to be right stands in its own view, and comes back when the entry
 * changes or the record that said so is archived.
 */
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import test from 'node:test';

import { applied } from '../helpers/books-ask-design.js';
import { withoutRight } from '../helpers/books-ask-world.js';
import { opened, placed } from '../helpers/books-proof-world.js';
import {
  cask,
  CASK,
  CASK_GROWER,
  CASK_RULES,
  checked,
  CHECKED,
  GROWER,
  made,
  oddList,
  oddReaders,
  withCasks,
  type OddRow,
} from '../helpers/odd-entries-world.js';
import { LINEAGE_INSTALL_VOLUME } from '../helpers/postgres.js';
import { oneListAway } from '../helpers/one-list-away.js';
import { withResultMarks } from '../helpers/result-marks-world.js';

const NS = 'northstar.app';
const SLUG = 'odd-entries';
const DAY = 86_400_000;

test(
  'EXPLAIN-1: odd entries on types without money',
  { timeout: 900_000 },
  async (t) => {
    await withResultMarks(
      SLUG,
      'bill',
      async (w) => {
        const company = await w.company();
        let byHand = '';
        const customize = await placed(w, SLUG);
        const app = await opened(w, SLUG);
        const { as, list, right } = oddReaders(app.runtime);
        // The demo's people have no sign-in, so no name; this one gets one.
        await w.pool.query(
          `INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
           VALUES($1,$2,$3,$4,'Ida Marsh','attended','active')`,
          [
            ...w.scope,
            await as('manager', (view) => Promise.resolve(view.principalId)),
            randomBytes(32),
          ],
        );
        const today = Date.parse(
          (
            await w.pool.query<{ day: string }>(
              "SELECT to_char(now() AT TIME ZONE 'America/Halifax','YYYY-MM-DD') AS day",
            )
          ).rows[0]!.day,
        );
        const ago = (days: number) =>
          new Date(today - days * DAY).toISOString().slice(0, 10);
        const grower = (of: string, name: string) =>
          made(w, of, GROWER, { [`${NS}:field.custom_grower_name`]: name });
        const filled = (
          of: string,
          name: string,
          by: string,
          cellar: string | null,
          days: number,
          litres: string | null,
          sealed?: number,
        ) =>
          made(
            w,
            of,
            CASK,
            {
              [cask('name')]: name,
              [cask('cellar')]:
                cellar && `${NS}:option.custom_cask_cellar_${cellar}`,
              [cask('filled_on')]: ago(days),
              [cask('sealed_on')]: sealed === undefined ? null : ago(sealed),
              [cask('litres')]: litres,
            },
            { [CASK_GROWER]: by },
          );
        const vine = await grower(company, 'Vine Hill');
        const moor = await grower(company, 'Moor End');
        const first = await filled(
          company,
          'C1',
          vine,
          'upper',
          50,
          '120.5',
          10,
        );
        await filled(company, 'C2', vine, 'upper', 40, '80.25');
        await filled(company, 'C3', vine, 'upper', 30, '64');
        await filled(company, 'C4', vine, 'upper', 20, '99.5');
        await filled(company, 'C5', vine, 'upper', 19, '99.5');
        await filled(company, 'C6', vine, 'lower', 10, '71');
        await filled(company, 'C7', moor, 'lower', 12, '-15');
        const big = await filled(company, 'C8', moor, 'lower', 11, '600');
        await filled(company, 'C9', moor, 'lower', 9, null);

        const by = (rows: readonly OddRow[], label: string) =>
          rows
            .filter(({ rule }) => rule === label)
            .map(({ title }) => title)
            .sort();
        const authored = w.authored as never;

        await t.test('nothing is there before a rule is', async () => {
          await assert.rejects(list(company), /no list/u);
          assert.throws(() => oddList(authored), /no ready list/u);
        });

        const rules = {
          kind: 'changeSet',
          patches: [
            CASK_RULES.twice,
            CASK_RULES.together,
            CASK_RULES.side,
            CASK_RULES.round,
          ],
        };
        // The rules, the list and its button, in one change.
        const placing = oddList(applied(authored, [rules])) as {
          patches: readonly object[];
        };
        await customize.live({
          kind: 'changeSet',
          patches: [...rules.patches, ...placing.patches],
        });

        await t.test('each rule finds what it says, and says why', async () => {
          const { rows, partly } = await list(company);
          assert.deepEqual(by(rows, 'Filled twice'), ['C5']);
          assert.deepEqual(by(rows, 'A new cellar'), ['C6']);
          assert.deepEqual(by(rows, 'Less than nothing'), ['C7']);
          assert.deepEqual(by(rows, 'Round casks'), ['C8']);
          assert.equal(rows.length, 4);
          assert.equal(partly, false);
          const twice = rows.find(({ rule }) => rule === 'Filled twice')!;
          assert.equal(twice.otherTitle, 'C4');
          assert.match(String(twice.beside), /2 are alike/u);
          const cellar = rows.find(({ rule }) => rule === 'A new cellar')!;
          assert.equal(
            cellar.beside,
            'Vine Hill stood 5 times in the 12 months before, never with Lower; the last time with Upper',
          );
        });

        const find = async (label: string, view?: string) =>
          (await list(company, view)).rows.find(({ rule }) => rule === label)!;
        const press = async (rowId: string, why: string, of = company) => {
          const button = await right(of, rowId);
          const seen = await button.read({ why });
          assert.ok(seen, 'the button is not there');
          return seen.kind === 'review'
            ? { seen, done: await button.yes(seen, { why }) }
            : { seen, done: null };
        };

        await t.test(
          'said to be right, it stands in its own view with name and reason',
          async () => {
            const round = await find('Round casks');
            const { seen, done } = await press(round.rowId, 'A big one');
            assert.match(JSON.stringify(seen), /a multiple of 100/u);
            assert.match(
              JSON.stringify(seen),
              /"Figure","value":"600(?:\.00)? l"/u,
              'the figure is not read before the yes',
            );
            assert.equal(done!.kind, 'done', JSON.stringify(done));
            const left = await list(company);
            assert.deepEqual(by(left.rows, 'Round casks'), []);
            assert.deepEqual(
              left.counts,
              [3, 1],
              'what was left out is not counted beside the list',
            );
            const said = await find('Round casks', 'Said to be right');
            assert.equal(said.title, 'C8');
            assert.equal(said.saidWhy, 'A big one');
            assert.equal(said.saidBy, 'Ida Marsh', 'who said it is not told');
            assert.ok(said.saidOn, 'when it was said is not told');
            const again = await press(round.rowId, 'Once more');
            assert.equal(again.seen.kind, 'refused');
            assert.match(
              JSON.stringify(again.seen),
              /Said already by Ida Marsh/u,
            );
          },
        );

        await t.test('two people at once say it once', async () => {
          const { rowId } = await find('Less than nothing');
          const buttons = [
            await right(company, rowId),
            await right(company, rowId),
          ];
          const seen = await Promise.all(buttons.map((one) => one.read()));
          const done = await Promise.all(
            buttons.map((one, i) => {
              const review = seen[i]!;
              assert.ok(review?.kind === 'review', JSON.stringify(review));
              return one.yes(review);
            }),
          );
          assert.deepEqual(
            done.map((one) => one?.kind).sort(),
            ['done', 'refused'],
            JSON.stringify(done),
          );
          // The platform tries every type out itself, for companies it makes up.
          const { rows } = await w.pool.query(
            `SELECT count(*)::int AS n FROM platform.trust_business_change_documents
              WHERE record_type=$1 AND tenant_id=$2 AND environment_id=$3 AND changes::text LIKE '%'||$4||'%'`,
            [CHECKED, ...w.scope, company],
          );
          assert.deepEqual(rows, [{ n: 2 }], 'one mark was written down twice');
        });

        await t.test('a mark made by hand is counted, not hidden', async () => {
          const { rowId } = await find('A new cellar');
          byHand = await made(w, company, CHECKED, {
            [checked('mark')]: rowId,
          });
          assert.deepEqual(
            (await list(company)).counts,
            [1, 3],
            'what was said by hand is not counted',
          );
          assert.equal(
            (await find('A new cellar', 'Said to be right')).title,
            'C6',
          );
        });

        await t.test('archived, the entry is worth a look again', async () => {
          const done = await w.world.invoke('custom_checked_entry_archive', {
            recordId: byHand,
            expectedRevision: 1,
          });
          assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
          assert.equal((await find('A new cellar')).title, 'C6');
        });

        await t.test(
          'an entry that changed is worth a look again',
          async () => {
            const done = await w.world.invoke('custom_cask_update', {
              recordId: big,
              expectedRevision: 1,
              patch: { [cask('litres')]: '700' },
            });
            assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
            const now = await find('Round casks');
            assert.ok(now, 'a changed entry was kept away by an old mark');
            assert.equal(now.title, 'C8');
          },
        );

        await t.test('another company has nothing of it', async () => {
          const other = await w.company();
          assert.deepEqual((await list(other)).rows, []);
          const mine = await grower(other, 'Vine Hill');
          await filled(other, 'X1', mine, 'lower', 10, '71');
          assert.deepEqual(
            (await list(other)).rows,
            [],
            'the casks of another company were compared with',
          );
          const { rowId } = await find('Filled twice');
          const { seen } = await press(rowId, '', other);
          assert.equal(seen.kind, 'refused');
        });

        await t.test(
          'who may not read what a rule goes by is told nothing of it',
          async () => {
            await withoutRight(w)(
              `${NS}:permission.custom_grower_read`,
              async () => {
                const { rows, partly } = await list(company);
                assert.deepEqual(
                  [...new Set(rows.map(({ rule }) => rule))].sort(),
                  ['Round casks'],
                  'a rule was told by a column that is kept',
                );
                assert.equal(
                  partly,
                  true,
                  'nothing says that a part is missing',
                );
              },
            );
          },
        );

        await t.test('without one list, each taken away in turn', async () => {
          const { asked } = await oneListAway({
            admin: w.pool,
            gateway: app.runtime.queryGateway,
            run: (work) => as('manager', work),
            company,
          });
          assert.deepEqual(asked, ['northstar.odd:source.entries']);
        });

        await t.test('changed and taken off in Customize', async () => {
          const label = 'Filled twice';
          const rule = `${NS}:odd.filled_twice`;
          await customize.live({
            kind: 'changeSet',
            patches: [
              {
                kind: 'declareOddRule',
                source: CASK_RULES.twice.source,
                rule,
                remove: 'yes',
              },
              CASK_RULES.month,
            ],
          });
          const { rows } = await list(company);
          assert.deepEqual(by(rows, label), []);
          assert.deepEqual(by(rows, 'A new cellar'), ['C6']);
          assert.deepEqual(
            by((await list(company)).rows, 'Sealed in another month'),
            ['C1'],
          );
        });

        await t.test('a day that changed is worth a look again', async () => {
          const label = 'Sealed in another month';
          const { rowId } = await find(label);
          assert.equal((await press(rowId, 'So it was')).done!.kind, 'done');
          assert.equal(
            (await find(label, 'Said to be right'))?.title,
            'C1',
            'what was said to be right is not shown',
          );
          const done = await w.world.invoke('custom_cask_update', {
            recordId: first,
            expectedRevision: 1,
            patch: { [cask('filled_on')]: ago(47) },
          });
          assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
          assert.equal(
            (await find(label))?.title,
            'C1',
            'a day nobody read was said to be right',
          );
        });

        await t.test(
          'every entry of the first day of a new pair, each with its own yes',
          async () => {
            const weir = await grower(company, 'Weir');
            for (let n = 0; n < 5; n += 1)
              await filled(
                company,
                `W${String(n)}`,
                weir,
                'upper',
                40 - n,
                '31',
              );
            await filled(company, 'W small', weir, 'lower', 8, '120');
            await filled(company, 'W large', weir, 'lower', 8, '9801');
            const met = async (view?: string) =>
              (await list(company, view)).rows.filter(({ title }) =>
                /^W /u.test(String(title)),
              );
            const both = await met();
            assert.deepEqual(
              both.map(({ title }) => title).sort(),
              ['W large', 'W small'],
              'an entry of that day is not told',
            );
            const small = both.find(({ title }) => title === 'W small')!;
            assert.equal(
              (await press(small.rowId, 'A sample')).done!.kind,
              'done',
            );
            assert.deepEqual(
              (await met()).map(({ title }) => title),
              ['W large'],
              'a yes to one entry hides another',
            );
            assert.deepEqual(
              (await met('Said to be right')).map(({ title }) => title),
              ['W small'],
              'what was said to be right is not shown',
            );
          },
        );
        await customize.close();
        await app.close();
      },
      false,
      LINEAGE_INSTALL_VOLUME,
      withCasks,
    );
  },
);
