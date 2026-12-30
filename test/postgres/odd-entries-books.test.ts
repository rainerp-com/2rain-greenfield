// postgres-suite: postgres-868 (estimate 60 s)
/**
 * EXPLAIN-1: the same rules over the posted lines of the books. An entry booked
 * twice is found once, however many lines it has; what was taken back and booked
 * again is not twice; a job on an account it never stood on is found, and only
 * what was before it counts. And the speed: twenty rules together over 100,000
 * rows of a type without money, inside the time a list has.
 */
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import test from 'node:test';

import { BOOKS_COLUMNS as C } from '../../packages/canonical-model/src/books-sources.js';
import type { ProvidedSource } from '../../packages/canonical-model/src/engine-sources.js';
import type { OddRule } from '../../packages/canonical-model/src/odd-rules.js';
import {
  ODD,
  ODD_PROVIDER,
  ODD_SOURCE,
  oddPartId,
} from '../../packages/canonical-model/src/odd-source.js';
import {
  engineSourceReader,
  registerEngineSourceReader,
} from '../../packages/postgres-provider/src/engine-source-reads.js';
import { applied } from '../helpers/books-ask-design.js';
import { opened } from '../helpers/books-proof-world.js';
import { UNIT_LINK } from '../helpers/ledger-cost-object-fixture.js';
import type { Json } from '../helpers/monthly-books-designs.js';
import {
  cask,
  CASK,
  CASKS,
  made,
  oddList,
  oddReaders,
  withCasks,
} from '../helpers/odd-entries-world.js';
import { LINEAGE_INSTALL_VOLUME } from '../helpers/postgres.js';
import {
  withResultMarks,
  type MarksWorld,
} from '../helpers/result-marks-world.js';

const LINES = 'northstar.ledger:source.posted_lines';
const NS = 'northstar.app';
const books = (label: string, more: object) => ({
  kind: 'declareOddRule',
  source: LINES,
  label,
  day: C.day,
  figure: C.net,
  ...more,
});
/** Every rule there may be: three over the books, the others over the casks. */
const RULES = [
  books('Booked twice', {
    how: 'twice',
    by: [C.code, C.party, C.job],
    days: '0',
  }),
  books('A new account for a job', {
    how: 'together',
    first: C.job,
    second: C.code,
    least: '3',
  }),
  books('A cost below zero', {
    how: 'side',
    must: 'above',
    only: [`${C.group}=operating`],
  }),
  ...Array.from({ length: 17 }, (_, n) => {
    const kinds = [
      { how: 'twice', by: [cask('name'), cask('cellar')], days: String(n % 4) },
      {
        how: 'together',
        first: cask('name'),
        second: cask('cellar'),
        least: String(n + 3),
      },
      { how: 'side', by: [cask('cellar')], least: '5' },
      { how: 'round', round: ['1000 from 5000'] },
    ];
    return {
      kind: 'declareOddRule',
      source: CASKS,
      label: `Casks ${String(n)}`,
      day: cask('filled_on'),
      figure: cask('litres'),
      ...kinds[n % kinds.length],
    };
  }),
];
const added = (authored: Json): Json => {
  const ruled = applied(withCasks(authored), RULES);
  return applied(ruled, [oddList(ruled)]);
};

test(
  'EXPLAIN-1: odd entries of the books, and twenty rules over 100,000 rows',
  { timeout: 900_000 },
  async (t) => {
    await withResultMarks(
      'odd-entries-books',
      'bill',
      async (w) => {
        const company = await w.company();
        const app = await opened(w, 'odd-entries-books');
        const { list } = oddReaders(app.runtime);
        const today = Date.now();
        const ago = (days: number) =>
          new Date(today - days * 86_400_000).toISOString().slice(0, 10);
        for (const [code, kind, label] of [
          ['1010', 'cash', 'Bank'],
          ['5000', 'cost_of_sales', 'Steel'],
        ])
          await w.pool.query(
            'INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,gen_random_uuid(),$4,$5,true,$6)',
            [
              ...w.scope,
              company,
              code,
              `northstar.ledger:role.${kind!}`,
              label,
            ],
          );
        const weir = await w.job(company, 'Weir');
        const book = async (
          day: string,
          debit: string,
          amount: string,
          job?: string,
        ) =>
          (
            await w.journal(
              company,
              [
                [debit, 'debit', amount, job ? { [UNIT_LINK]: job } : {}],
                ['1010', 'credit', amount],
              ],
              {},
              { date: day },
            )
          ).post();
        const under = async (label: string) =>
          (await list(company)).rows.filter(({ rule }) => rule === label);

        await book(ago(40), '5000', '120', weir);
        await book(ago(35), '5000', '130', weir);
        await book(ago(30), '5000', '140', weir);
        await book(ago(25), '6000', '55.5', weir);
        await book(ago(20), '6000', '150');

        await t.test('nothing is odd that was there once', async () => {
          assert.deepEqual(await under('Booked twice'), []);
        });
        await t.test('booked twice, it is found once', async () => {
          await book(ago(20), '6000', '150');
          const [found, ...more] = await under('Booked twice');
          assert.ok(found);
          assert.deepEqual(more, [], 'one entry stands under a rule twice');
          assert.equal(found.title, 'By hand', 'the entry is not named');
          assert.match(String(found.about), /Account number: \d{4}/u);
          assert.match(String(found.beside), /2 are alike/u);
        });
        await t.test('a job on an account it never had', async () => {
          const found = await under('A new account for a job');
          assert.equal(found.length, 1);
          assert.match(
            String(found[0]!.beside),
            /^Weir stood 3 times in the 12 months before, never with 6000; the last time with 5000$/u,
          );
          // The same slip again next time does not make the first one vanish.
          await book(ago(5), '6000', '57', weir);
          assert.equal(
            (await under('A new account for a job')).length,
            1,
            'a mistake that was copied is hidden by its copy',
          );
        });
        await t.test(
          'taken back and booked again is neither twice nor below zero',
          async () => {
            const bill = async () => {
              const paper = await w.document('fee_note', company, ago(15), [
                { amount: '640' },
              ]);
              await paper.issue('640');
              return paper;
            };
            const before = (await under('Booked twice')).length;
            const wrong = await bill();
            await wrong.void();
            await bill();
            assert.equal(
              (await under('Booked twice')).length,
              before,
              'what was taken back counts as booked',
            );
            assert.deepEqual(
              await under('A cost below zero'),
              [],
              'what takes an entry back stands on the wrong side',
            );
            await bill();
            assert.equal((await under('Booked twice')).length, before + 1);
          },
        );

        await t.test(
          'a name that is hidden in a row is not compared',
          async () => {
            // A made-up engine that says "Behind a door" where it hides a name.
            const fog = (local: string) => `fog.engine:column.${local}`;
            const FOG = 'fog.engine:source.sightings';
            const source: ProvidedSource = {
              provider: 'fog.engine',
              sourceId: FOG,
              label: 'Sightings',
              row: 'one sighting',
              columns: [
                { columnId: fog('day'), label: 'Day', value: { kind: 'date' } },
                { columnId: fog('who'), label: 'Who', value: { kind: 'text' } },
                {
                  columnId: fog('how_many'),
                  label: 'How many',
                  value: { kind: 'count', unit: 'birds' },
                },
              ],
              parts: [],
              companies: 'one',
              speaksOf: 'period',
              order: [],
              limits: { rows: 100 },
            };
            registerEngineSourceReader({
              provider: 'fog.engine',
              source: (at) =>
                Promise.resolve({
                  kind: 'statement',
                  text: `SELECT * FROM (VALUES ('1',$1::date,'Heron',4),('2',$1::date,'Heron',4),
                    ('3',$1::date,'Behind a door',7),('4',$1::date,'Behind a door',7)) v(row_id,day,who,many)`,
                  values: [at.period!.to],
                  columns: {
                    day: fog('day'),
                    who: fog('who'),
                    many: fog('how_many'),
                  },
                  keptAs: ['Behind a door'],
                }),
            });
            const rule: OddRule = {
              id: 'fog.engine:odd.twice',
              label: 'Seen twice',
              sourceId: FOG,
              day: fog('day'),
              figure: fog('how_many'),
              months: 1,
              is: { kind: 'twice', same: [fog('who')], days: 0 },
            };
            const answer = await engineSourceReader(ODD_PROVIDER).source!(
              {
                client: w.pool,
                view: {},
                storage: { entities: [] },
                companies: [{ company, day: ago(0) }],
                period: { from: ago(10), to: ago(0) },
                declared: {
                  detail: {
                    rules: [rule],
                    bases: { [FOG]: source },
                    rightLists: {},
                  },
                },
              } as never,
              ODD_SOURCE,
              [oddPartId(rule)],
            );
            assert.ok(answer.kind === 'rows');
            assert.deepEqual(
              answer.rows.map(({ values }) => values[ODD.about]),
              ['Who: Heron'],
              'two hidden names were taken for one',
            );
            assert.equal(answer.partly, true, 'nothing says what is missing');
          },
        );

        await t.test('twenty rules over 100,000 rows', async () => {
          const recordId = await made(w, company, CASK, {
            [cask('name')]: 'One',
            [cask('filled_on')]: ago(3),
            [cask('litres')]: '5',
            [cask('cellar')]: `${NS}:option.custom_cask_cellar_upper`,
          });
          await many(w, recordId);
          const took: number[] = [];
          for (let i = 0; i < 3; i += 1) {
            const start = performance.now();
            const { rows, unread } = await list(company);
            took.push(Math.round(performance.now() - start));
            assert.ok(rows.length > 0);
            assert.deepEqual(unread, []);
          }
          t.diagnostic(`20 rules, 100,000 rows: ${took.join(', ')} ms`);
        });
        await app.close();
      },
      false,
      LINEAGE_INSTALL_VOLUME,
      added,
    );
  },
);

/** The one cask 100,000 times over two years, by the database alone. */
async function many(
  { pool, trusted, scope }: MarksWorld,
  recordId: string,
): Promise<void> {
  const [found] = await trusted<{
    entity: {
      physicalTableName: string;
      columns: { canonicalFieldId?: string; physicalName: string }[];
    };
  }>([
    [
      `SELECT s AS entity FROM platform.active_release_pointers p,
         jsonb_array_elements(north_star_internal.ledger_release_projection(p.release_id,
           'northstar.compiler:projection-family.storage-target')->'entities') s
        WHERE (p.tenant_id,p.environment_id)=($1,$2) AND s->>'entityId'=$3`,
      [...scope, CASK],
    ],
  ]);
  const { physicalTableName, columns } = found!.entity;
  const of = (local: string) =>
    columns.find(({ canonicalFieldId }) => canonicalFieldId === cask(local))!
      .physicalName;
  const table = `north_star_module."${physicalTableName}"`;
  // Its triggers judge one record at a time, as a person writes them.
  await pool.query('BEGIN');
  await pool.query('SET LOCAL session_replication_role=replica');
  const { rows: own } = await pool.query<{ name: string }>(
    `SELECT string_agg(quote_ident(column_name),',') AS name FROM information_schema.columns
      WHERE table_schema='north_star_module' AND table_name=$1 AND is_generated='NEVER' AND is_identity='NO'`,
    [physicalTableName],
  );
  await pool.query(
    `INSERT INTO ${table}(${own[0]!.name}) SELECT ${own[0]!.name} FROM (SELECT (jsonb_populate_record(c,jsonb_build_object(
        'record_id',gen_random_uuid(),$2::text,(c."${of('filled_on')}"-(n%700)),$3::text,((n*7919)%99991)/100.0+0.01,$4::text,'Cask '||(n%500),
        $5::text,CASE WHEN n%97=0 THEN $6::text ELSE c."${of('cellar')}" END))).*
       FROM ${table} c,generate_series(1,99999) n WHERE c.record_id=$1) many`,
    [
      recordId,
      of('filled_on'),
      of('litres'),
      of('name'),
      of('cellar'),
      `${NS}:option.custom_cask_cellar_lower`,
    ],
  );
  await pool.query('COMMIT');
  await pool.query(`ANALYZE ${table}`);
}
