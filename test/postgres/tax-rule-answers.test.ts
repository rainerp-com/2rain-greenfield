// postgres-suite: postgres-489 (estimate 16 s)
/**
 * SALES-TAX-T4A: the one answer of the database for each line of a bill
 * (`tax_rule_lines`, 0304), asked on small tables of its own: an order with a
 * place, a line of it, a bill and its lines. Everything is invented, and no
 * word of a trade is in it. The same answer on the application, with amounts
 * and entries, is in sales-tax-rules.test.ts.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';

const entity = (name: string) => `example.trade:entity.${name}`;
const field = (name: string) => `example.trade:field.${name}`;
const columns = (...names: string[]) =>
  names.map((name) => ({
    canonicalFieldId: field(name),
    physicalName: name.replace(/^(?:bill|line|order|part)_/u, ''),
  }));
const table = (name: string, ...names: string[]) => ({
  entityId: entity(name),
  physicalTableName: `t_${name}`,
  legalEntity: {},
  columns: columns(...names),
});
const child = (name: string, of: string) => ({
  relationId: `example.trade:relation.${name}_${of}`,
  sourceEntityId: entity(name),
  targetEntityId: entity(of),
  ownership: 'parentScopedChild',
  relationColumn: { physicalName: 'parent_id' },
});
const STORAGE = {
  entities: [
    table('bill', 'bill_day', 'bill_place'),
    table('line', 'line_code', 'line_kind', 'line_reason', 'line_number'),
    table('order', 'order_place'),
    table('part', 'part_place'),
  ],
  relations: [child('line', 'bill'), child('part', 'order')],
};
const BINDING = {
  item: {
    entityId: entity('bill'),
    lines: {
      entityId: entity('line'),
      relationId: 'example.trade:relation.line_bill',
    },
  },
  tax: {
    documentDateFieldId: field('bill_day'),
    lineTaxCodeFieldId: field('line_code'),
    rules: {
      lineKindFieldId: field('line_kind'),
      lineReasonFieldId: field('line_reason'),
      lineNumberFieldId: field('line_number'),
      placeFieldId: field('bill_place'),
      sources: [
        { entityId: entity('order'), fieldId: field('order_place') },
        { entityId: entity('part'), fieldId: field('part_place') },
      ],
    },
  },
};
interface Line {
  readonly kind?: string;
  readonly code?: string;
  readonly reason?: string;
  readonly from?: readonly (readonly ['order' | 'part', string])[];
}

test('SALES-TAX-T4A: which code the rules give a line', async (t) => {
  await withEphemeralPostgres('tax-rule-answers', async ({ pool }) => {
    const db = await pool.connect();
    try {
      await runMigrations(db, await loadMigrations('db/migrations'));
      const [tenant, environment, company, other] = [
        randomUUID(),
        randomUUID(),
        randomUUID(),
        randomUUID(),
      ];
      await db.query('INSERT INTO platform.tenants(id,slug) VALUES ($1,$2)', [
        tenant,
        'rules',
      ]);
      await db.query(
        "INSERT INTO platform.environments(tenant_id,id,slug) VALUES ($1,$2,'rules')",
        [tenant, environment],
      );
      await db.query(
        "SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false)",
        [tenant, environment],
      );
      const system =
        'tenant_id uuid,environment_id uuid,record_id uuid,legal_entity_id uuid,archived_at timestamptz';
      await db.query(
        `CREATE TABLE north_star_module.t_bill(${system},day date,place text);
         CREATE TABLE north_star_module.t_line(${system},parent_id uuid,code text,kind text,reason text,number text);
         CREATE TABLE north_star_module.t_order(${system},place text);
         CREATE TABLE north_star_module.t_part(${system},parent_id uuid,place text)`,
      );
      const receipt = randomUUID();
      await db.query(
        `INSERT INTO platform.tax_catalog_receipts(tenant_id,environment_id,receipt_id,principal_id,action,digest,details)
         VALUES ($1,$2,$3,$3,'putRule',repeat('c',64),'{}')`,
        [tenant, environment, receipt],
      );
      for (const [id, label] of [
        ['p1', 'Place 1'],
        ['p2', 'Place 2'],
      ])
        await db.query(
          'INSERT INTO platform.tax_places(tenant_id,environment_id,jurisdiction_id,label) VALUES ($1,$2,$3,$4)',
          [tenant, environment, id, label],
        );
      for (const code of ['X1', 'X2'])
        await db.query(
          `INSERT INTO platform.tax_catalog_codes(tenant_id,environment_id,code_id,code,label,active,latest_version)
           VALUES ($1,$2,gen_random_uuid(),$3,$3,true,0)`,
          [tenant, environment, code],
        );
      let version = 0;
      /** One rule, entered this many hours ago. */
      const rule = (
        kind: string,
        code: string | null,
        {
          place = 'p1',
          from = '2026-01-01',
          of = company,
          hours = 48,
        }: {
          place?: string;
          from?: string;
          of?: string;
          hours?: number;
        } = {},
      ) =>
        db.query(
          `INSERT INTO platform.tax_rules(tenant_id,environment_id,rule_id,company_id,version,kind,jurisdiction_id,effective_from,code_id,receipt_id,recorded_at)
           VALUES ($1,$2,gen_random_uuid(),$3,$4,$5,$6,$7,(SELECT code_id FROM platform.tax_catalog_codes WHERE code=$8),$9,now()-make_interval(hours=>$10))`,
          [
            tenant,
            environment,
            of,
            (version += 1),
            kind,
            place,
            from,
            code,
            receipt,
            hours,
          ],
        );
      const record = async (
        name: string,
        values: Record<string, string | null>,
      ) => {
        const id = randomUUID();
        const names = Object.keys(values);
        await db.query(
          `INSERT INTO north_star_module.t_${name}(tenant_id,environment_id,record_id,legal_entity_id${names.map((n) => ',' + n).join('')})
           VALUES ($1,$2,$3,$4${names.map((_, k) => `,$${String(k + 5)}`).join('')})`,
          [tenant, environment, id, company, ...Object.values(values)],
        );
        return id;
      };
      /** The answers for these lines, drafted a day ago, as [code or problem, named]. */
      const ask = async (
        lines: readonly Line[],
        {
          day = '2026-03-01',
          place = null,
        }: { day?: string | null; place?: string | null } = {},
      ) => {
        const bill = await record('bill', { day, place });
        for (const [k, line] of lines.entries()) {
          const id = await record('line', {
            parent_id: bill,
            number: String(k + 1),
            kind: line.kind ?? null,
            code: line.code ?? null,
            reason: line.reason ?? null,
          });
          await db.query(
            `INSERT INTO platform.open_item_supplied_lines(tenant_id,environment_id,legal_entity_id,item_id,line_id,line_revision,counterparty_id,currency,supplier,supply_key,sources,invocation_id,supplied_at)
             VALUES ($1,$2,$3,$4,$5::uuid,1,$3,'CAD','northstar.docgen:capability.bill',$5::text,$6,$5::uuid,now()-interval '24 hours')`,
            [
              tenant,
              environment,
              company,
              bill,
              id,
              JSON.stringify(
                (line.from ?? [['bill', bill]]).map(([name, recordId]) => ({
                  entityId: entity(name),
                  recordId,
                  revision: 1,
                })),
              ),
            ],
          );
        }
        const { rows } = await db.query<{
          answers: {
            number: string;
            code: string | null;
            problem?: string;
            named?: string | null;
            place: string | null;
            reason: string | null;
            ruleCode: string | null;
          }[];
        }>(
          'SELECT north_star_internal.tax_rule_lines($1,$2,$3,$4) AS answers',
          [JSON.stringify(BINDING), JSON.stringify(STORAGE), bill, company],
        );
        return rows[0]!.answers.sort(
          (a, b) => Number(a.number) - Number(b.number),
        );
      };
      const codes = async (...asked: Parameters<typeof ask>) =>
        (await ask(...asked)).map(({ code, problem }) => problem ?? code);

      await t.test('each kind and each place has its own rule', async () => {
        await rule('Hire', 'X1');
        await rule('Fee', 'X2');
        await rule('Hire', 'X2', { place: 'p2' });
        const three = [{ kind: 'Hire' }, { kind: 'Fee' }, { kind: 'Else' }];
        assert.deepEqual(
          await codes(three, { place: 'Place 1' }),
          ['X1', 'X2', 'rule'],
          'a line has the code of another kind',
        );
        assert.deepEqual(
          await codes(three, { place: 'Place 2' }),
          ['X2', 'rule', 'rule'],
          'a line has the code of another place',
        );
      });

      await t.test(
        'capitals and outer spaces do not matter; an unknown place does',
        async () => {
          await rule('Clean', 'X1');
          assert.deepEqual(
            await codes([{ kind: ' CLEAN ' }], { place: ' place 1 ' }),
            ['X1'],
          );
          const [answer] = await ask([{ kind: 'Clean' }], { place: 'Plce 1' });
          assert.deepEqual(
            [answer!.problem, answer!.named],
            ['placeUnknown', 'Plce 1'],
          );
        },
      );

      await t.test(
        'what is missing is said, and nothing is guessed',
        async () => {
          await rule('Ask', 'X1');
          assert.deepEqual(await codes([{ kind: 'Ask' }, {}]), [
            'place',
            'kind',
          ]);
          assert.deepEqual(
            await codes([{ kind: 'Ask' }], { day: null, place: 'Place 1' }),
            ['date'],
          );
        },
      );

      await t.test(
        'the place of a line is that of its source, then of the record it is a line of, then of the bill',
        async () => {
          await rule('Move', 'X1');
          await rule('Move', 'X2', { place: 'p2' });
          const order = await record('order', { place: 'Place 2' });
          const silent = await record('order', { place: null });
          const near = await record('part', {
            parent_id: order,
            place: 'Place 1',
          });
          const under = await record('part', { parent_id: order, place: null });
          const none = await record('part', { parent_id: silent, place: null });
          assert.deepEqual(
            await codes(
              [
                { kind: 'Move', from: [['order', order]] },
                { kind: 'Move', from: [['part', under]] },
                { kind: 'Move', from: [['part', none]] },
              ],
              { place: 'Place 1' },
            ),
            ['X2', 'X2', 'X1'],
            'the place of the bill came before that of the source',
          );
          assert.deepEqual(
            await codes([
              {
                kind: 'Move',
                from: [
                  ['part', near],
                  ['order', order],
                ],
              },
            ]),
            ['X1'],
            'the place of an order came before that of its own line',
          );
        },
      );
      await t.test('two sources in two places stop the line', async () => {
        await rule('Both', 'X1');
        await rule('Both', 'X1', { place: 'p2' });
        const [one, two] = [
          await record('order', { place: 'Place 1' }),
          await record('order', { place: 'Place 2' }),
        ];
        const [answer] = await ask([
          {
            kind: 'Both',
            from: [
              ['order', one],
              ['order', two],
            ],
          },
        ]);
        assert.deepEqual(
          [answer!.problem, answer!.named],
          ['places', 'Place 1, Place 2'],
          'one of two places was chosen',
        );
      });

      await t.test(
        'the rule entered last counts from its day; "no answer" stops the line again',
        async () => {
          await rule('Day', 'X1', { from: '2026-02-01' });
          await rule('Day', 'X2', { from: '2026-05-01' });
          const on = async (day: string) =>
            (await codes([{ kind: 'Day' }], { day, place: 'Place 1' }))[0];
          assert.deepEqual(
            [
              await on('2026-01-31'),
              await on('2026-02-01'),
              await on('2026-04-30'),
              await on('2026-05-01'),
            ],
            ['rule', 'X1', 'X1', 'X2'],
            'a rule counts on a day before it starts',
          );
          await rule('Day', 'X1', { from: '2026-03-01' });
          assert.equal(
            await on('2026-05-01'),
            'X1',
            'an earlier rule came before the one entered last',
          );
          await rule('Day', null, { from: '2026-06-01' });
          assert.equal(await on('2026-06-01'), 'rule');
        },
      );

      await t.test('a rule of another company never answers', async () => {
        await rule('Far', 'X1', { of: other });
        assert.deepEqual(
          await codes([{ kind: 'Far' }], { place: 'Place 1' }),
          ['rule'],
          'the rule of another company answered',
        );
      });

      await t.test(
        'a rule changed since the line was drafted stops it, with both codes; a first rule does not',
        async () => {
          await rule('Late', 'X1');
          await rule('Late', 'X2', { hours: 1 });
          const [answer] = await ask([{ kind: 'Late' }], { place: 'Place 1' });
          assert.deepEqual(
            [answer!.problem, answer!.named, answer!.ruleCode, answer!.code],
            ['changed', 'X1', 'X2', null],
            'a rule changed after drafting was taken without a word',
          );
          assert.deepEqual(
            await codes(
              [
                { kind: 'Late', code: 'X2' },
                { kind: 'Late', code: 'X1', reason: 'Agreed' },
              ],
              { place: 'Place 1' },
            ),
            ['X2', 'X1'],
          );
          await rule('New', 'X1', { hours: 1 });
          assert.deepEqual(
            await codes([{ kind: 'New' }], { place: 'Place 1' }),
            ['X1'],
            'the answer that was asked for is refused as a change',
          );
          await rule('Same', 'X1');
          await rule('Same', 'X1', { hours: 1 });
          assert.deepEqual(
            await codes([{ kind: 'Same' }], { place: 'Place 1' }),
            ['X1'],
          );
        },
      );

      await t.test('another code needs a reason', async () => {
        await rule('Pick', 'X1');
        const answers = await ask(
          [
            { kind: 'Pick', code: 'X1' },
            { kind: 'Pick', code: 'X2' },
            { kind: 'Pick', code: 'X2', reason: 'Agreed' },
            { kind: 'Nowhere', code: 'X2' },
            { code: 'X2', reason: 'Agreed' },
            { kind: 'Pick', code: 'X1', reason: 'Agreed' },
          ],
          { place: 'Place 1' },
        );
        assert.deepEqual(
          answers.map((one) => [one.problem ?? one.code, one.reason]),
          [
            ['X1', null],
            ['differs', null],
            ['X2', 'Agreed'],
            ['rule', null],
            ['X2', 'Agreed'],
            // The rule's own code needs no reason, and is said to be the rule's.
            ['X1', null],
          ],
          'another code passed without a reason',
        );
        assert.equal(answers[1]!.named, 'X2');
      });

      await t.test('a rule is only ever added to', async () => {
        for (const change of [
          "UPDATE platform.tax_rules SET kind='Other'",
          'DELETE FROM platform.tax_rules',
        ])
          await assert.rejects(
            db.query(change),
            /tax\.appendOnly/u,
            'a rule was changed in place',
          );
      });
    } finally {
      db.release();
    }
  });
});
