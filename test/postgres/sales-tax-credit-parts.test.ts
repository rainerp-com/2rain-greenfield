// postgres-suite: postgres-126 (estimate 40 s)
/**
 * SALES-TAX-T3A: the arithmetic of a credit alone, on the engine's own
 * functions: per tax max(0, rounded tax on everything live and credited
 * including this credit, less the tax live credits gave back), at the rates
 * the invoice was issued with. Many orders of parts and voids end at
 * exactly the invoice's tax and never pass it. Rates are invented.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';

const INVOICE = 'example.billing:entity.invoice';
const CREDIT = 'example.billing:entity.credit';
const DAY = '2026-01-15';
type Rates = Readonly<Record<string, string>>;
interface Assessed {
  readonly assessmentId: string;
  readonly taxPoint: string;
  readonly taxPointSource: string;
  readonly taxTotal: string;
  readonly components: readonly {
    readonly componentId: string;
    readonly tax: string;
    readonly registrationId: string | null;
  }[];
}
const cents = (value: string) => Math.round(Number(value) * 100);
const money = (value: number) => (value / 100).toFixed(2);

test('SALES-TAX-T3A: the parts of a credited invoice', async (t) => {
  await withEphemeralPostgres('sales-tax-parts', async ({ pool }) => {
    const db = await pool.connect();
    try {
      await runMigrations(db, await loadMigrations('db/migrations'));
      const [tenant, environment, company, person] = [1, 2, 3, 4].map(() =>
        randomUUID(),
      ) as [string, string, string, string];
      await db.query(
        "INSERT INTO platform.tenants(id,slug) VALUES ($1,'parts')",
        [tenant],
      );
      await db.query(
        "INSERT INTO platform.environments(tenant_id,id,slug) VALUES ($1,$2,'parts')",
        [tenant, environment],
      );
      await db.query(
        "INSERT INTO platform.tax_places(tenant_id,environment_id,jurisdiction_id,label) VALUES ($1,$2,'place-1','Place 1')",
        [tenant, environment],
      );
      const receipt = async () => {
        const id = randomUUID();
        await db.query(
          `INSERT INTO platform.tax_catalog_receipts(tenant_id,environment_id,receipt_id,principal_id,action,digest,details)
           VALUES ($1,$2,$3,$4,'putCode',repeat('c',64),'{}')`,
          [tenant, environment, id, person],
        );
        return id;
      };
      const put = async (code: string, rates: Rates, from = '2020-01-01') =>
        db.query('SELECT north_star_internal.tax_put_code($1,$2,$3,$4)', [
          tenant,
          environment,
          JSON.stringify({
            code,
            label: code,
            active: true,
            version: {
              effectiveFrom: from,
              components: Object.entries(rates).map(([id, ratePercent]) => ({
                componentId: id,
                jurisdictionId: 'place-1',
                label: id,
                ratePercent,
                recoverablePercent: '0',
              })),
            },
          }),
          await receipt(),
        ]);
      await put('BOTH', { 'tax-a': '10', 'tax-b': '4' });
      await put('ONLY-A', { 'tax-a': '10' });
      await put('ODD', { 'tax-a': '7.125', 'tax-b': '3.3' });
      await db.query(
        `INSERT INTO platform.tax_registrations(tenant_id,environment_id,registration_id,company_id,jurisdiction_id,
           registration_number,effective_from,receipt_id) VALUES ($1,$2,gen_random_uuid(),$3,'place-1','NO-31','2020-01-01',$4)`,
        [tenant, environment, company, await receipt()],
      );
      /** One of the engine's functions, in a transaction of its own. */
      const call = async <T>(sql: string, values: unknown[]): Promise<T> => {
        await db.query('BEGIN');
        try {
          await db.query(
            "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
            [tenant, environment, person],
          );
          const { rows } = await db.query<{ answer: T }>(
            `SELECT ${sql} AS answer`,
            values,
          );
          await db.query('COMMIT');
          return rows[0]!.answer;
        } catch (error) {
          await db.query('ROLLBACK');
          throw error;
        }
      };
      const invoice = async (
        lines: readonly { readonly cents: number; readonly code: string }[],
        exempt: readonly { readonly line: number; readonly tax: string }[] = [],
      ) => {
        const record = randomUUID();
        const ids = lines.map(() => randomUUID());
        const figures = await call<Assessed>(
          "north_star_internal.tax_assess_document($1,$2,$3,gen_random_uuid(),'output','charge','CAD',NULL,$4,2,$5,$6)",
          [
            company,
            INVOICE,
            record,
            DAY,
            JSON.stringify(
              lines.map((line, n) => ({
                lineId: ids[n],
                code: line.code,
                base: money(line.cents),
              })),
            ),
            JSON.stringify(
              exempt.map(({ line, tax }) => ({
                componentId: tax,
                scope: 'line',
                lineId: ids[line],
                reason: 'proof on file',
              })),
            ),
          ],
        );
        return { record, ids, figures };
      };
      type Invoice = Awaited<ReturnType<typeof invoice>>;
      const credit = async (
        of: Pick<Invoice, 'record'>,
        taken: readonly (readonly [line: string, cents: number])[],
      ) => {
        const record = randomUUID();
        const figures = await call<Assessed>(
          "north_star_internal.tax_assess_credit($1,$2,$3,gen_random_uuid(),$4,$5,'CAD','2026-03-10',2,$6)",
          [
            company,
            CREDIT,
            record,
            INVOICE,
            of.record,
            JSON.stringify(
              taken.map(([line, amount]) => ({
                lineId: randomUUID(),
                creditedLine: line,
                base: money(amount),
              })),
            ),
          ],
        );
        return {
          record,
          figures,
          taxes: Object.fromEntries(
            figures.components.map((c) => [c.componentId, cents(c.tax)]),
          ) as Readonly<Record<string, number>>,
        };
      };
      const voided = (entity: string, record: string) =>
        call(
          'north_star_internal.tax_withdraw_document($1,$2,gen_random_uuid())',
          [entity, record],
        );
      const three = (code: string, amount: number) =>
        [1, 2, 3].map(() => ({ cents: amount, code }));

      const bill = await invoice(three('BOTH', 3333));
      const old = await invoice(three('BOTH', 3333));
      await t.test('three thirds give back 10.00 and 4.00', async () => {
        const parts = [];
        for (const line of bill.ids)
          parts.push((await credit(bill, [[line, 3333]])).taxes);
        assert.deepEqual(
          parts,
          [
            { 'tax-a': 333, 'tax-b': 133 },
            { 'tax-a': 334, 'tax-b': 134 },
            { 'tax-a': 333, 'tax-b': 133 },
          ],
          'three parts of an invoice do not give back exactly its tax',
        );
      });

      await t.test(
        'a rate entered since, for the same day even, changes no credit',
        async () => {
          await put('BOTH', { 'tax-a': '12', 'tax-b': '4' }, '2026-02-01');
          const { taxes, figures } = await credit(
            old,
            old.ids.map((line) => [line, 3333] as const),
          );
          assert.deepEqual(
            taxes,
            { 'tax-a': 1000, 'tax-b': 400 },
            'a credit gave back tax at another rate than the invoice bore',
          );
          assert.equal(figures.taxPoint, DAY);
          assert.equal(figures.taxPointSource, 'creditedDocument');
          assert.equal(
            figures.components[0]!.registrationId,
            old.figures.components[0]!.registrationId,
          );
        },
      );

      await t.test('what was not taxed gives nothing back', async () => {
        const free = await invoice(three('BOTH', 3333), [
          { line: 0, tax: 'tax-b' },
        ]);
        const { taxes } = await credit(free, [[free.ids[0]!, 3333]]);
        assert.deepEqual(
          taxes,
          { 'tax-a': 333, 'tax-b': 0 },
          'a credit gave back a tax that was never charged',
        );
        const untaxed = await credit({ record: randomUUID() }, [
          [randomUUID(), 3333],
        ]);
        assert.deepEqual(untaxed.taxes, {});
        assert.equal(untaxed.figures.taxTotal, '0');
      });

      await t.test(
        'a tax given back beyond its share is not taken back again',
        async () => {
          const small = await invoice(three('ONLY-A', 5));
          const parts = [];
          for (const line of small.ids)
            parts.push(await credit(small, [[line, 5]]));
          assert.deepEqual(
            parts.map((one) => one.taxes['tax-a']),
            [1, 0, 1],
          );
          await voided(CREDIT, parts[1]!.record);
          const again = await credit(small, [[small.ids[1]!, 1]]);
          assert.equal(
            again.taxes['tax-a'],
            0,
            'a credit gave back a tax below zero',
          );
        },
      );

      await t.test(
        'a hundred and fifty orders of parts and voids end at the tax of the invoice',
        async () => {
          let seed = 20261224;
          const next = (below: number) => {
            seed = (seed * 48271) % 2147483647;
            return seed % below;
          };
          for (let round = 0; round < 150; round += 1) {
            const lines = Array.from({ length: 1 + next(4) }, () => ({
              cents: 1 + next(round % 2 ? 40 : 90000),
              code: ['BOTH', 'ONLY-A', 'ODD'][next(3)]!,
            }));
            const of = await invoice(lines);
            const whole = Object.fromEntries(
              of.figures.components.map((c) => [c.componentId, cents(c.tax)]),
            );
            const left = lines.map((line) => line.cents);
            const live: {
              record: string;
              taxes: Readonly<Record<string, number>>;
              taken: readonly (readonly [number, number])[];
            }[] = [];
            const give = async (
              taken: readonly (readonly [number, number])[],
            ) => {
              const one = await credit(
                of,
                taken.map(([line, amount]) => [of.ids[line]!, amount] as const),
              );
              for (const [line, amount] of taken) left[line]! -= amount;
              live.push({ ...one, taken });
            };
            const given = (tax: string) =>
              live.reduce((sum, one) => sum + (one.taxes[tax] ?? 0), 0);
            const check = () => {
              for (const [tax, most] of Object.entries(whole))
                assert.ok(
                  given(tax) <= most,
                  `more of a tax was given back than the invoice bore: round ${String(round)}`,
                );
            };
            for (let step = 0; step < 5; step += 1) {
              if (live.length && next(3) === 0) {
                const [gone] = live.splice(next(live.length), 1);
                await voided(CREDIT, gone!.record);
                for (const [line, amount] of gone!.taken) left[line]! += amount;
              } else {
                const taken = left.flatMap((amount, line) =>
                  amount && next(2) ? [[line, 1 + next(amount)] as const] : [],
                );
                if (taken.length) await give(taken);
              }
              check();
            }
            const rest = left.flatMap((amount, line) =>
              amount ? [[line, amount] as const] : [],
            );
            if (rest.length) await give(rest);
            for (const [tax, most] of Object.entries(whole))
              assert.equal(
                given(tax),
                most,
                `an invoice credited in full did not give back its whole tax: round ${String(round)}`,
              );
          }
        },
      );
    } finally {
      db.release();
    }
  });
});
