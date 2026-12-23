// postgres-suite: postgres-252 (estimate 170 s)
/**
 * BILL-TAKEN-1, round 3, on PostgreSQL: what an issued credit note took back
 * of a bill line, as a quantity, no longer counts as billed. After 7 billed, 2
 * back and 2 credited the other 3 of 10 are billed without a void, and the 2
 * only when they are sent again. A credit without a quantity frees nothing; a
 * void one counts again. A generated walk of ships, returns, presses, issues,
 * credits, voids and edits, also two at once, is held against a plain model.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { CREDIT_INVOICE_LINES } from '../../packages/canonical-model/src/record-members.js';
import {
  deriveLineStockIds,
  draftSettlement,
} from '../../packages/customization/src/index.js';
import { withPartReturns } from '../helpers/part-return-design.js';
import {
  BILL,
  NS,
  ORDER,
  recorded,
  takenOrderChange,
} from '../helpers/taken-billing-fixture.js';
import { withTakenBilling } from '../helpers/taken-billing-world.js';
import {
  afterwards,
  billable,
  walk,
  type Model,
  type Step,
} from '../helpers/taken-credit-model.js';

const CREDIT = 'custom_bill_credit';
const SLIP = deriveLineStockIds(
  `${NS}entity.${ORDER}_lines`,
).slipEntityId.slice(`${NS}entity.`.length);

test('BILL-TAKEN-1: a credited quantity is billable again only when it is sent again', async (t) => {
  const { authored: billed } = recorded([], takenOrderChange());
  const { authored } = recorded(
    [takenOrderChange()],
    draftSettlement(billed, 'Bill credit', {
      target: `${NS}entity.${BILL}`,
      applicationLabel: 'Use bill credit',
      prefix: 'CN',
      creditRole: CREDIT_INVOICE_LINES,
    }),
  );
  const design = withPartReturns(
    authored as Record<string, unknown>,
    `${NS}entity.${ORDER}_lines`,
    9,
  );
  await withTakenBilling('bill-taken-credits', design, async (company) => {
    const {
      runtime,
      pool,
      scope,
      world,
      customer,
      table,
      link,
      today,
      revision,
      invoke,
      confirm,
      order,
      ship,
      partBack,
      press,
      pageNotes,
      editLine,
      refusal,
      billLines,
      shown,
      issue,
      revenue,
    } = company;
    const net = async () => Number(await revenue()) / 100;
    const ten = { quantity: '10', price: '5', total: '50', perSlip: '7' };
    /** A draft credit note of one bill line; no quantity where none is given. */
    const credit = async (
      bill: string,
      line: string,
      amount: string,
      quantity?: string,
    ) => {
      const { recordId } = await world.create(
        CREDIT,
        { name: 'Goods back', currency: 'CAD', document_date: today },
        { customer, invoice: bill },
      );
      await world.create(
        `${CREDIT}_lines`,
        { line_number: '1', amount, ...(quantity && { quantity }) },
        { parent: recordId, invoice_line: line },
      );
      return recordId;
    };
    const issueCredit = `${NS}operation.${CREDIT}_action_issue`;
    const review = async (id: string) =>
      (
        await runtime.entry.run(
          { headers: { cookie: 'northstar-demo-actor=manager' } },
          (view) =>
            runtime.operationGateway.prepareIssueConfirmation(
              view,
              issueCredit,
              id,
              scope[2]!,
            ),
        )
      ).review;
    const voided = async (type: string, recordId: string) =>
      invoke(`${type}_action_void`, {
        recordId,
        expectedRevision: await revision(type, recordId),
        arguments: {},
      });
    /** An order of 10 at 5.00 with 7 taken, billed 35.00 and issued. */
    const billedSeven = async (name: string) => {
      const sold = await order(name, [ten]);
      const slip = await ship(sold.id);
      const { documentId } = await press(sold.id);
      const [line] = await billLines(documentId!);
      await issue(documentId!, '35');
      return { ...sold, slip, bill: documentId!, billLine: line!.id };
    };
    const take = async (sold: { id: string; lines: string[] }, q: string) => {
      await editLine(sold.lines[0]!, { batch_size: q });
      return ship(sold.id);
    };

    await t.test(
      '7 billed, 2 back, 2 credited: the other 3 are billed, the 2 only when sent again',
      async () => {
        const sold = await billedSeven('Order 1');
        await partBack(sold.id, sold.slip, '2');
        const before = await refusal(press(sold.id));
        assert.match(
          before,
          /^Seal kit on Order 1: 7 EA taken on Order 1\/1 is billed on CB-000001, but 2 of it came back\. Credit 2 of it by quantity, or void CB-000001 to correct it\. Nothing new to bill/u,
        );
        assert.match(
          (await pageNotes(sold.id)).join(' '),
          /7 EA billed by button, but only 5 EA still out.*crediting the quantity that came back, or voided\./u,
        );
        const back = await credit(sold.bill, sold.billLine, '10', '2');
        const { summary } = await review(back);
        assert.match(
          String(summary),
          /takes back 2 of 7 billed: that much no longer counts as billed\. Goods that came back can be billed again only when they are sent again\./u,
        );
        await confirm(issueCredit, back);
        assert.deepEqual(await pageNotes(sold.id), []);
        assert.equal(
          await refusal(press(sold.id)),
          'Nothing new to bill on Order 1.',
          'the slip that was credited is billed again',
        );
        await take(sold, '3');
        const rest = await press(sold.id);
        assert.deepEqual(
          await shown(rest.documentId!),
          [['3 EA · Order 1/2', '15.00']],
          'the other 3 are not billed on their own',
        );
        await issue(rest.documentId!, '15');
        assert.equal(await net(), 40);
        // The 2 come back into it only on a slip of their own.
        await take(sold, '2');
        const again = await press(sold.id);
        assert.deepEqual(await shown(again.documentId!), [
          ['2 EA · Order 1/3', '10.00'],
        ]);
        assert.match(
          await refusal(voided(CREDIT, back)),
          /After this credit, more of the same order line was billed or drafted in its place\./u,
          'a credit was voided although its goods were billed elsewhere',
        );
        await issue(again.documentId!, '10');
        assert.equal(await net(), 50, 'the customer has 10 and pays for 10');
        assert.match(
          await refusal(voided(CREDIT, back)),
          /After this credit, more of the same order line/u,
        );
        assert.equal(await net(), 50, 'a refused void changed the books');
      },
    );

    await t.test(
      'a credit without a quantity frees nothing, and the page says so',
      async () => {
        const sold = await billedSeven('Order 2');
        await partBack(sold.id, sold.slip, '2');
        const amount = await credit(sold.bill, sold.billLine, '10');
        assert.match(
          String((await review(amount)).summary),
          /The credited lines stay billed/u,
        );
        await confirm(issueCredit, amount);
        const page = (await pageNotes(sold.id)).join(' ');
        assert.match(
          page,
          /Line 1 · Sample: a credit note takes back an amount of its bill without a quantity, so everything billed there still counts as billed\./u,
          'the page does not say that the credit frees nothing',
        );
        await take(sold, '3');
        assert.match(
          await refusal(press(sold.id)),
          /Credit 2 more of it by quantity, or void the credit first, then the bill before billing more of this line\./u,
          'a credit without a quantity freed goods to bill',
        );
        await voided(CREDIT, amount);
        const back = await credit(sold.bill, sold.billLine, '8', '2');
        assert.match(
          String((await review(back)).summary),
          /2 of 7 was billed at CAD 10\.00, and this credit gives back CAD 8\.00\./u,
        );
        await confirm(issueCredit, back);
        assert.deepEqual(await shown((await press(sold.id)).documentId!), [
          ['3 EA · Order 2/2', '15.00'],
        ]);
      },
    );

    await t.test(
      'a credit never frees more than the bill line was billed for',
      async () => {
        const sold = await billedSeven('Order 3');
        const over = await credit(sold.bill, sold.billLine, '1', '8');
        assert.match(
          await refusal(review(over)),
          /Only 7 of what an invoice line was billed for is left to credit, and this credit takes back 8/u,
        );
        for (const nothing of ['0', '-1'])
          assert.match(
            await refusal(
              credit(sold.bill, sold.billLine, '1', nothing).then(review),
            ),
            /takes back a quantity of zero or less/u,
          );
        await partBack(sold.id, sold.slip, '3');
        await confirm(
          issueCredit,
          await credit(sold.bill, sold.billLine, '10', '2'),
        );
        await take(sold, '3');
        assert.match(
          await refusal(press(sold.id)),
          /but 1 of it came back and is not credited\. Credit 1 more of it by quantity/u,
          'crediting 2 freed all 3 that came back',
        );
        assert.match(
          await refusal(
            credit(sold.bill, sold.billLine, '1', '6').then(review),
          ),
          /Only 5 of what/u,
        );
        await confirm(
          issueCredit,
          await credit(sold.bill, sold.billLine, '5', '1'),
        );
        assert.equal((await press(sold.id)).drafted, 1);
      },
    );

    await t.test(
      'a voided credit counts again; the words of an edited line leave out what was credited',
      async () => {
        const sold = await billedSeven('Order 4');
        await partBack(sold.id, sold.slip, '2');
        const first = await credit(sold.bill, sold.billLine, '10', '2');
        await confirm(issueCredit, first);
        await editLine(sold.lines[0]!, { requested: '12', charge: '60' });
        assert.match(
          await refusal(press(sold.id)),
          /25\.00 stays billed on CB-\d+; 7 EA of 12 EA is still to bill, at 5 each, once it is taken\./u,
          'the words of an edited line do not count what was credited',
        );
        await voided(CREDIT, first);
        await take(sold, '3');
        assert.match(
          await refusal(press(sold.id)),
          /2 of it came back\. Credit 2 of it by quantity/u,
          'a voided credit still frees what it took back',
        );
        await confirm(
          issueCredit,
          await credit(sold.bill, sold.billLine, '10', '2'),
        );
        assert.equal((await press(sold.id)).drafted, 1);
      },
    );

    await t.test(
      'a generated walk bills exactly what is out, also with two at once',
      async (walked) => {
        const began = performance.now();
        const counts = { steps: 0, pairs: 0, refused: 0 };
        const answers = new Set<string>();
        for (const seed of [1, 2, 3, 4, 5, 6, 7, 8, 9]) {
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
          for (const steps of walk(seed, 16, () => model)) {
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
