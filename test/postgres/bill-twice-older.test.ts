// postgres-suite: postgres-885 (estimate 180 s)
/**
 * BILL-TWICE-CURE on PostgreSQL: a bill from before the books began stands on
 * the wrong delivery. It is in no books and cannot be made void, so the right
 * bill is told of it before the yes and goes on; the history keeps that. Where
 * the older bill can be made void, the new one is refused, and the advice works.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import pg from 'pg';

import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { recordChangesRead } from '../../packages/postgres-provider/src/record-changes-read.js';
import { storageOf } from '../../packages/postgres-provider/src/release-payload.js';
import { withTrustedRequestTransaction } from '../../packages/postgres-provider/src/request-context.js';
import { trustedContextForRequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { readByAPerson } from '../../packages/runtime/src/review-warnings.js';
import { COMPANY } from '../agent/agent-world.js';
import { customPermissionBindings } from '../../packages/customization/src/index.js';
import { rentalApplication } from '../helpers/line-totals-fixture.js';
import { changed } from '../helpers/part-for-record-designs.js';
import { supplierCreditDesign } from '../helpers/supplier-credit-design.js';
import { actualReceiptBooks } from '../helpers/actual-receipt-books.js';
import {
  dayOf,
  T,
  withSupplierCredit,
} from '../helpers/supplier-credit-world.js';

const of = (quantity: string, price = '5') => ({
  quantity,
  price,
  amount: String(Number(quantity) * Number(price)),
});
const ENTITY = `northstar.app:entity.${T.bill}`;

test('BILL-TWICE-CURE: older bills outside the books', async (t) => {
  await withSupplierCredit(
    'bill-twice-older',
    async (w) => {
      const { operation: op } = w;
      const supplier = await w.supplier('ACME');
      let made = 0;
      const came = async () =>
        w.buy(supplier, await w.item(`WARE-${String((made += 1))}`), [
          { quantity: '10', cost: '5' },
        ]);
      type Lot = Awaited<ReturnType<typeof came>>;
      const row = async (bill: string) =>
        (
          await w.pool.query<Record<string, unknown>>(
            `SELECT * FROM north_star_module.${physicalNameFor('table', ENTITY)} WHERE record_id=$1`,
            [bill],
          )
        ).rows[0]!;
      const numberOf = async (bill: string) =>
        String(
          Object.values(await row(bill)).find((one) =>
            /^[A-Z]+-\d+$/u.test(String(one)),
          ),
        );
      const issue = async (bill: string) => {
        const read = await w.review(bill, op.issueBill);
        const { outcome } = await w.post(read, op.issueBill);
        assert.equal(outcome, 'succeeded');
        return read.review;
      };
      const refusedWith = async (press: Promise<unknown>, words: RegExp) =>
        assert.rejects(press, (error: Error) => {
          assert.match(error.message, words);
          return true;
        });
      // The history as the page reads it, with the login of the pages.
      const login = new URL(w.databaseUrl);
      login.username = 'north_star_runtime';
      const history = (bill: string) =>
        w.runtime.entry.run(w.manager, async (view) => {
          const pages = new pg.Pool({ connectionString: login.href, max: 1 });
          const read = await recordChangesRead({
            pool: pages,
            queryGateway: w.runtime.queryGateway,
            storage: () => storageOf(pages, view),
          })(view, COMPANY, { entityId: ENTITY, recordId: bill }).finally(() =>
            pages.end(),
          );
          assert.ok(read && read !== 'withheld');
          return read.changes.flatMap(({ what, who, at }) =>
            what.kind === 'action' && /older bill/u.test(what.label)
              ? [{ label: what.label, who, at }]
              : [],
          );
        });
      const inPieces = async (lot: Lot, billed: string) => {
        const bill = await w.create(
          T.bill,
          { name: 'Pieces', currency: 'CAD', document_date: dayOf() },
          { supplier },
        );
        await w.create(
          `${T.bill}_lines`,
          {
            ...{ line_number: '1', billed, unit: 'pcs', price: '5' },
            amount: String(Number(billed) * 5),
          },
          {
            parent: bill,
            request: lot.orderLines[0]!,
            delivery: lot.lines[0]!,
            product: lot.itemId,
          },
        );
        return bill;
      };

      // Everything here is issued while the company keeps no books.
      const lots = {
        shared: await came(),
        wrong: await came(),
        named: await came(),
        pieces: await came(),
        both: await came(),
        later: await came(),
        voidable: await came(),
        noRight: await came(),
        undeclared: await came(),
        paid: await came(),
      };
      const before = async (bill: Promise<string>) => {
        const id = await bill;
        await issue(id);
        return id;
      };
      const older = {
        shared: await before(w.draftBill(lots.shared, [of('10')])),
        wrong: await before(w.draftBill(lots.wrong, [of('10')])),
        named: await before(w.draftBill(lots.named, [of('10')])),
        pieces: await before(inPieces(lots.pieces, '5')),
        both: await before(w.draftBill(lots.both, [of('10')])),
        later: await before(w.draftBill(lots.later, [of('4')])),
        voidable: await before(w.draftBill(lots.voidable, [of('10')])),
        noRight: await before(w.draftBill(lots.noRight, [of('10')])),
        undeclared: await before(w.draftBill(lots.undeclared, [of('10')])),
        paid: await before(w.draftBill(lots.paid, [of('10')])),
      };
      const payment = await w.create(
        T.payment,
        {
          ...{ name: 'Paid', currency: 'CAD', amount: '50' },
          document_date: dayOf(),
        },
        { supplier },
      );
      await w.confirm(
        payment,
        `northstar.app:operation.${T.payment}_action_issue`,
      );
      const used = await w.world.invoke('custom_supplier_payment_uses_create', {
        recordId: payment,
        expectedRevision: await w.revision(T.payment, payment),
        arguments: {
          lines: [
            {
              applicationId: randomUUID(),
              target: older.paid,
              amount: '50.00',
            },
          ],
        },
      } as never);
      assert.equal(used.outcome, 'succeeded');
      // As an issue is kept whose type had no rule to book it yet: nobody can make
      // it void, as a paper that only waited for the books can be since 0521. This
      // design has a rule from its first release, so the word is set past the kernel.
      const disposed = async (
        bills: readonly string[],
        from: 'booksNotStarted' | 'undeclared',
        to: 'booksNotStarted' | 'undeclared',
      ) => {
        const db = await w.pool.connect();
        try {
          await db.query('BEGIN');
          await db.query("SET LOCAL session_replication_role='replica'");
          const { rowCount } = await db.query(
            'UPDATE platform.open_item_post_dispositions SET not_posted=$3 WHERE record_id=ANY($1::uuid[]) AND not_posted=$2',
            [bills, from, to],
          );
          assert.equal(rowCount, bills.length);
          await db.query('COMMIT');
        } finally {
          db.release();
        }
      };
      await disposed([older.undeclared], 'booksNotStarted', 'undeclared');
      await t.test('with no books an older bill is refused as ever', () =>
        w
          .draftBill(lots.wrong, [of('10')])
          .then((bill) => refusedWith(issue(bill), /make it void first/u)),
      );
      await actualReceiptBooks(w.pool, w.scope, undefined, true);
      await w.account('2000', 'payable');
      await w.account('5900', 'expense');
      await disposed(
        [
          ...[older.wrong, older.named, older.pieces, older.both, older.later],
          older.voidable,
        ],
        'booksNotStarted',
        'undeclared',
      );

      await t.test(
        'the right bill goes on, is told of the older one first, and the history keeps it',
        async () => {
          await refusedWith(w.voidIt(T.bill, older.wrong), /voidBeforeBooks/u);
          const right = await w.draftBill(lots.wrong, [of('10')]);
          const said = await issue(right);
          const number = await numberOf(older.wrong);
          assert.match(
            said.summary,
            new RegExp(
              `Line 1 of this bill bills goods that an older bill has already: 10 EA came in on line 1 of Delivery, and ${number} \\(Bill\\) for 10 EA\\. That bill is in no books, and you cannot make it void\\..*You can still confirm\\.`,
              'u',
            ),
            'BILL-TWICE-CURE older: nobody was told of the older bill',
          );
          // Whatever presses without a reader stops on it.
          assert.equal(readByAPerson(said)?.length, 1);
          const [kept, ...rest] = await history(right);
          assert.deepEqual(rest, []);
          assert.equal(
            kept?.label,
            `Issued although an older bill outside the books has the same goods: ${number} for 10 EA`,
            'BILL-TWICE-CURE older: the history does not say it',
          );
          assert.equal(kept.who.kind, 'person');
          // The header is still readable, but the quantity has since been withheld.
          const gateway = w.runtime.queryGateway;
          const fields = gateway.previewWithheldFields.bind(gateway);
          const masked = t.mock.method(
            gateway,
            'previewWithheldFields',
            async (...args: Parameters<typeof fields>) =>
              new Set([
                ...(await fields(...args)),
                `northstar.app:field.${T.bill}_lines_billed`,
              ]),
          );
          try {
            const [hidden] = await history(right);
            assert.match(
              hidden!.label,
              /1 bill you may not see/u,
              'BILL-TWICE-CURE older: a hidden bill quantity appeared in history',
            );
            assert.ok(!hidden!.label.includes(number));
            assert.doesNotMatch(hidden!.label, /10 EA/u);
          } finally {
            masked.mock.restore();
          }
          assert.ok(kept.at);
          // A second new one is refused by the first, which can be made void;
          // the older one is no advice and is not named.
          const second = await w.draftBill(lots.wrong, [of('10')]);
          await refusedWith(
            issue(second),
            new RegExp(
              `; ${await numberOf(right)} \\(Bill\\) for 10 EA has it already\\. If that bill is wrong, make it void first`,
              'u',
            ),
          );
          await w.voidIt(T.bill, right);
          assert.match((await issue(second)).summary, new RegExp(number, 'u'));
        },
      );

      await t.test(
        'a request that names a bill of the books as an older one is refused by that bill',
        async () => {
          const second = await w.draftBill(lots.named, [of('10')]);
          const { input } = (await w.review(second, op.issueBill)).review;
          const right = await w.draftBill(lots.named, [of('10')]);
          await issue(right);
          const number = await numberOf(right);
          const asked = input as unknown as {
            arguments: { olderBills: string[] };
          };
          assert.deepEqual(asked.arguments.olderBills, [
            `${ENTITY}/${older.named}`,
          ]);
          const said = await w.world
            .invoke(`${T.bill}_action_issue`, {
              ...asked,
              arguments: {
                ...asked.arguments,
                olderBills: [`${ENTITY}/${older.named}`, `${ENTITY}/${right}`],
              },
            } as never)
            .then(
              ({ outcome }) => String(outcome),
              (error: unknown) => String((error as Error).message),
            );
          assert.match(
            said,
            new RegExp(`${number} \\(Bill\\) for 10 EA has it already`, 'u'),
            'BILL-TWICE-CURE older: a bill of the books was passed by',
          );
        },
      );

      await t.test(
        'an older bill that comes in by the act for open bills is refused by name too',
        async () => {
          const late = await w.draftBill(lots.named, [of('10')]);
          const said = await w.world
            .invoke(`${T.bill}_action_carry_in`, {
              recordId: late,
              expectedRevision: await w.revision(T.bill, late),
              arguments: {
                mode: 'create',
                number: 'X-1',
                outstanding: '50.00',
              },
            })
            .then(
              ({ outcome }) => String(outcome),
              (error: unknown) => String((error as Error).message),
            );
          assert.match(
            said,
            /for 10 EA have it already/u,
            'BILL-TWICE-CURE old: a bill that comes in is not asked',
          );
        },
      );

      await t.test(
        'the other half, where the older bill says pcs',
        async () => {
          const half = await w.draftBill(lots.pieces, [of('5')]);
          assert.match(
            (await issue(half)).summary,
            / for 5 pcs\. That bill is/u,
            'BILL-TWICE-CURE older: nobody was told of the older bill in pcs',
          );
          await refusedWith(
            issue(await w.draftBill(lots.pieces, [of('6')])),
            /only 5 EA of it is left to bill/u,
          );
        },
      );

      await t.test('two people at once: one new bill stands', async () => {
        const read = [];
        for (let n = 0; n < 2; n += 1)
          read.push(
            await w.review(
              await w.draftBill(lots.both, [of('10')]),
              op.issueBill,
            ),
          );
        const said = await Promise.all(
          read.map((one) =>
            w.post(one, op.issueBill).then(
              ({ outcome }) => outcome as string,
              (error: unknown) => String((error as Error).message),
            ),
          ),
        );
        assert.equal(said.filter((one) => one === 'succeeded').length, 1);
        assert.match(said.join(' | '), / for 10 EA has it already/u);
      });

      await t.test(
        'an older bill that was in nobody’s way when this one was read is read first',
        async () => {
          const six = await w.draftBill(lots.later, [of('6')]);
          const read = await w.review(six, op.issueBill);
          assert.equal(readByAPerson(read.review), null);
          const sent = await w.draftReturn(lots.later, [{ quantity: '2' }]);
          await w.confirm(sent.id, op.sendBack);
          await refusedWith(
            w.post(read, op.issueBill),
            /Look at this bill again, then issue it\. Nothing was issued\./u,
          );
          assert.match(
            (await issue(six)).summary,
            / for 4 EA\. That bill is/u,
            'BILL-TWICE-CURE older: nobody was told of the older bill it meets now',
          );
        },
      );

      await t.test(
        'an older bill of a type that was not booked yet is told and passed too',
        async () => {
          await refusedWith(
            w.voidIt(T.bill, older.undeclared),
            /voidBeforeBooks/u,
          );
          const right = await w.draftBill(lots.undeclared, [of('10')]);
          const said = await issue(right).then(
            ({ summary }) => summary,
            (error: unknown) => String((error as Error).message),
          );
          assert.match(
            said,
            / for 10 EA\. That bill is in no books, and you cannot make it void\./u,
            'BILL-TWICE-CURE undeclared: the right bill has no way on',
          );
          assert.equal((await history(right)).length, 1);
        },
      );

      await t.test(
        'an older bill that is paid is told and passed too',
        async () => {
          const right = await w.draftBill(lots.paid, [of('10')]);
          // Where it can be made void once its payment is off, that is the way.
          await refusedWith(
            w.review(right, op.issueBill),
            /take the payment or credit off it first, then make it void/u,
          );
          await disposed([older.paid], 'booksNotStarted', 'undeclared');
          assert.match(
            (await issue(right)).summary,
            /10 EA came in .* for 10 EA\. That bill is in no books, and you cannot make it void\. Make sure the supplier is not paid twice\./u,
            'BILL-TWICE-CURE older: nobody was told of the older bill that is paid',
          );
          assert.equal((await history(right)).length, 1);
        },
      );

      await t.test(
        'the trial refuses a bill ID shared with another company',
        async () => {
          const table = `north_star_module.${physicalNameFor('table', ENTITY)}`;
          const other = randomUUID();
          const first = await row(older.shared);
          const copy = await w.pool.connect();
          try {
            await copy.query('BEGIN');
            await copy.query("SET LOCAL session_replication_role='replica'");
            // The table includes computed columns. Let PostgreSQL compute
            // those from the same inputs for the second company.
            const {
              rows: [columns],
            } = await copy.query<{ names: string; values: string }>(
              `SELECT string_agg(quote_ident(attname),', ' ORDER BY attnum) AS names,
                 string_agg(CASE WHEN attname='legal_entity_id' THEN '$2::uuid'
                   ELSE quote_ident(attname) END,', ' ORDER BY attnum) AS values
               FROM pg_catalog.pg_attribute
               WHERE attrelid=$1::regclass AND attnum>0 AND NOT attisdropped
                 AND attgenerated='' AND attidentity=''`,
              [table],
            );
            const added = await copy.query(
              `INSERT INTO ${table} (${columns!.names})
                 SELECT ${columns!.values} FROM ${table} WHERE record_id = $1`,
              [older.shared, other],
            );
            assert.equal(added.rowCount, 1);
            await copy.query('COMMIT');
          } catch (error) {
            await copy.query('ROLLBACK');
            throw error;
          } finally {
            copy.release();
          }
          await w.runtime.entry.run(w.manager, async (view) => {
            const pages = new pg.Pool({ connectionString: login.href, max: 1 });
            try {
              await assert.rejects(
                withTrustedRequestTransaction(
                  pages,
                  trustedContextForRequestRuntimeView(view),
                  (client) =>
                    client.query(
                      'SELECT platform.open_item_void_tried($1,$2,$3,$4,$5)',
                      [
                        view.release.releaseId,
                        view.pointer.fence,
                        COMPANY,
                        ENTITY,
                        older.shared,
                      ],
                    ),
                  'read committed',
                ),
                /openItem\.voidNotAsked/u,
                'BILL-TWICE-CURE older: trial reached a different company',
              );
            } finally {
              await pages.end();
            }
          });
          const right = await w.draftBill(lots.shared, [of('10')]);
          await refusedWith(
            w.review(right, op.issueBill),
            /make it void first/u,
          );
          const copies = await w.pool.query(
            `SELECT * FROM ${table} WHERE record_id=$1`,
            [older.shared],
          );
          assert.equal(copies.rowCount, 2);
          for (const paper of copies.rows)
            assert.deepEqual(paper, {
              ...first,
              legal_entity_id: paper.legal_entity_id,
            });
        },
      );

      await t.test(
        'once the older bill can be made void, the new one is refused and the advice works',
        async () => {
          // Read while it could not: the yes of then does not pass it now.
          const readBefore = await w.review(
            await w.draftBill(lots.voidable, [of('10')]),
            op.issueBill,
          );
          // A paper that only waited for the books can be made void (0521).
          await disposed([older.voidable], 'undeclared', 'booksNotStarted');
          const late = await w.post(readBefore, op.issueBill).then(
            ({ outcome }) => String(outcome),
            (error: unknown) => String((error as Error).message),
          );
          assert.match(
            late,
            /Look at this bill again, then issue it\. Nothing was issued\./u,
            'BILL-TWICE-CURE older: a bill that can be made void was passed by',
          );
          const right = await w.draftBill(lots.voidable, [of('10')]);
          await refusedWith(
            issue(right),
            new RegExp(
              `${await numberOf(older.voidable)} \\(Bill\\) for 10 EA has it already\\. If that bill is wrong, make it void first`,
              'u',
            ),
          );
          // Nothing of the question stays behind.
          const { rows } = await w.pool.query(
            "SELECT FROM platform.open_item_approval_grants WHERE channel='SYSTEM'",
          );
          assert.equal(rows.length, 0);
          await w.voidIt(T.bill, older.voidable);
          assert.equal(readByAPerson(await issue(right)), null);
          assert.deepEqual(await history(right), []);
        },
      );

      await t.test(
        'who holds no right to make bills void is told and goes on',
        async () => {
          const taken = await w.scoped<{ id: string }>(
            `UPDATE platform.current_policy_permission_grants SET revoked_at=clock_timestamp()
              WHERE revoked_at IS NULL AND permission_id=(
                SELECT op->>'permissionId' FROM platform.active_release_pointers p,
                  LATERAL jsonb_array_elements(north_star_internal.ledger_release_projection(p.release_id,
                    'northstar.compiler:projection-family.operation-catalog')->'operations') op
                 WHERE op#>>'{openItem,bindingVersion}'='openItem.void/v1' AND op#>>'{openItem,item,entityId}'=$1 LIMIT 1)
            RETURNING permission_id AS id`,
            [ENTITY],
            true,
          );
          assert.ok(taken.length);
          const right = await w.draftBill(lots.noRight, [of('10')]);
          assert.match(
            (await issue(right)).summary,
            /you cannot make it void/u,
            'BILL-TWICE-CURE older: who may not make it void was not told',
          );
          assert.equal((await history(right)).length, 1);
        },
      );
    },
    false,
    // The page of a bill lists its changes, as a company switches it on.
    (() => {
      const { authored } = supplierCreditDesign();
      const design = [
        { kind: 'declareChangeHistory', entity: ENTITY, show: true },
        { kind: 'declareOpenItemCarryIn', entity: ENTITY },
      ].reduce((all, one) => changed(all, one), authored);
      return {
        compiled: rentalApplication(
          design as never,
          customPermissionBindings(design),
        ),
      };
    })(),
  );
});
