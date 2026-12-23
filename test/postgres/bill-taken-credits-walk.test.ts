// postgres-suite: postgres-276 (estimate 140 s)
/**
 * BILL-TAKEN-1, rounds 3 and 4, on PostgreSQL: a generated walk of ships,
 * returns, presses, issues, credits, voids and edits, also two at once, and
 * one of credits that stand in for each other, held against a plain model.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { BILL } from '../helpers/taken-billing-fixture.js';
import {
  CREDIT,
  SLIP,
  issueCredit,
  withCreditedBills,
} from '../helpers/taken-credit-world.js';
import {
  afterwards,
  billable,
  neverAbove,
  standIn,
  walk,
  type Model,
  type Step,
} from '../helpers/taken-credit-model.js';

test('BILL-TAKEN-1: billed less credited is never more than was out, whatever the order', async (t) => {
  await withCreditedBills('bill-taken-credits-walk', async (company) => {
    const {
      pool,
      scope,
      table,
      link,
      confirm,
      order,
      partBack,
      press,
      editLine,
      billLines,
      issue,
      credit,
      voided,
      take,
    } = company;
    await t.test(
      'a generated walk bills exactly what is out, also with two at once',
      async (walked) => {
        const began = performance.now();
        const counts = { steps: 0, pairs: 0, refused: 0 };
        const answers = new Set<string>();
        for (const seed of [1, 2, 3, 4, 5, 6, 7, 8, 9, 'stand-in'] as const) {
          const name = `Walk ${String(seed)}`;
          const sold = await order(name, [
            { quantity: '10', price: '5', total: '50', perSlip: '1' },
          ]);
          const slips: string[] = [];
          const credits: string[] = [];
          let model: Model = {
            ordered: 10,
            slips: [],
            claims: [],
            credits: [],
          };
          /** The same facts, read from the database, in the model's shape. */
          const stored = async () => {
            const claims = await pool.query<{
              slip: string;
              quantity: string;
              issued: boolean;
              item: string;
              line: string;
            }>(
              `SELECT p.parent AS slip, trim_scale(s.quantity)::text AS quantity, s.issued_at IS NOT NULL AS issued,
                      s.item_id::text AS item, s.line_id::text AS line
                 FROM platform.open_item_supplied_lines s
                 JOIN (SELECT record_id, ${link(`${SLIP}_lines_parent`)}::text AS parent FROM ${table(`${SLIP}_lines`)}) p
                   ON p.record_id = s.quantity_line_id
                WHERE s.tenant_id=$1 AND s.origin_line_id=$2 AND s.released_at IS NULL`,
              [scope[0], sold.lines[0]],
            );
            const freed = await pool.query<{ credit: string }>(
              `SELECT credit_id::text AS credit FROM platform.open_item_credited_claims c
                JOIN platform.open_item_supplied_lines s USING (tenant_id, environment_id, line_id)
               WHERE c.tenant_id=$1 AND s.origin_line_id=$2 AND c.released_at IS NULL`,
              [scope[0], sold.lines[0]],
            );
            return { claims: claims.rows, credits: freed.rows };
          };
          const shape = (m: Model) => ({
            claims: m.claims
              .filter((c) => c.live)
              .map(
                (c) =>
                  `${String(c.slip)}:${String(c.quantity)}:${c.issued ? 'issued' : 'draft'}`,
              )
              .sort(),
            credits: m.credits.filter((c) => c.live).length,
          });
          const now = async () => {
            const { claims, credits: freed } = await stored();
            return {
              claims: claims
                .map(
                  (c) =>
                    `${String(slips.indexOf(c.slip))}:${c.quantity}:${c.issued ? 'issued' : 'draft'}`,
                )
                .sort(),
              credits: freed.length,
            };
          };
          const run = async (step: Step): Promise<boolean> => {
            const { claims } = await stored();
            const claimOf = (slip: number) =>
              claims.find((c) => c.slip === slips[slip]);
            const act = async () => {
              switch (step.kind) {
                case 'ship':
                  slips.push(await take(sold, String(step.quantity)));
                  return;
                case 'back':
                  return partBack(
                    sold.id,
                    slips[step.slip]!,
                    String(step.quantity),
                  );
                case 'press':
                  return press(sold.id);
                case 'issue': {
                  const bill = claims.find((c) => !c.issued)!.item;
                  const total = (await billLines(bill)).reduce(
                    (n, l) => n + Number(l.amount),
                    0,
                  );
                  return issue(bill, String(total));
                }
                case 'credit': {
                  const { item, line } = claimOf(step.slip)!;
                  const id = await credit(
                    item,
                    line,
                    String(step.quantity * 5),
                    String(step.quantity),
                  );
                  await confirm(issueCredit, id);
                  credits[step.at] = id;
                  return;
                }
                case 'voidCredit':
                  return voided(CREDIT, credits[step.credit]!);
                case 'voidBill':
                  return voided(BILL, claimOf(step.slip)!.item);
                case 'edit':
                  return editLine(sold.lines[0]!, {
                    requested: String(step.ordered),
                    charge: String(step.ordered * 5),
                  });
              }
            };
            try {
              await act();
              return true;
            } catch (error) {
              answers.add(
                (error as Error).message.replace(/\d+/gu, '#').slice(0, 90),
              );
              return false;
            }
          };
          for (const steps of seed === 'stand-in'
            ? standIn(() => model)
            : walk(seed, 16, () => model)) {
            const results = await Promise.all(steps.map(run));
            const at = await now();
            counts.steps += steps.length;
            counts.refused += results.filter((ok) => !ok).length;
            if (steps.length > 1) counts.pairs += 1;
            const possible = afterwards(model, steps, results);
            const reached = possible.find(
              (m) => JSON.stringify(shape(m)) === JSON.stringify(at),
            );
            assert.ok(
              reached,
              `what is stored is not what the model allows: ${name}, ${JSON.stringify(steps)} ${JSON.stringify(results)} from ${JSON.stringify(model)}: stored ${JSON.stringify(at)}, model ${JSON.stringify(possible.map(shape))}`,
            );
            const before = model.claims.length;
            model = reached;
            assert.ok(
              neverAbove(model),
              `${name}: more is billed than was out, after ${JSON.stringify(steps)}`,
            );
            // Whenever something new is drafted, never more is claimed than is out.
            if (steps.length === 1 && reached.claims.length > before)
              assert.ok(billable(model), `${name}: more is billed than is out`);
          }
        }
        walked.diagnostic(
          `${String(counts.steps)} steps, ${String(counts.pairs)} pairs at once, ${String(counts.refused)} refused, ${String(Math.round((performance.now() - began) / 1000))} s`,
        );
        for (const answer of answers) walked.diagnostic(answer);
        assert.ok(
          ![...answers].some((a) => /deadlock/iu.test(a)),
          'two at once blocked each other',
        );
        assert.ok(counts.pairs > 20 && counts.refused > 20);
      },
    );
  });
});
