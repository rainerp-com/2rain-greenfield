// postgres-suite: postgres-753 (estimate 100 s)
/**
 * PAY-FILE-1, point 2, through the pages: who pays is told who changed the
 * account of a supplier and when, also where they may not read it; an Issue and
 * an action of a made-up type are stopped by the same fact.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import { PARTY, PARTY_ACCOUNT } from '../helpers/bank-file-designs.js';
import { field } from '../helpers/bill-control-designs.js';
import { formWith, withBillControl } from '../helpers/bill-control-world.js';
import { today } from '../helpers/monthly-books-world.js';
import {
  MEADOW,
  payControl,
  REED,
  WARNING,
} from '../helpers/pay-file-designs.js';

const OLD = '00-1111111-11';
const NEW = '00-2222222-22';

test(
  'PAY-FILE-1: who pays is told who changed the account of a supplier, and never the account',
  { timeout: 900_000 },
  async (t) => {
    await withBillControl(
      'field-changed',
      async (w) => {
        const revisions = new Map<string, number>();
        const change = async (recordId: string, patch: object) => {
          const expectedRevision = revisions.get(recordId) ?? 1;
          const done = await w.world.invoke('party_update', {
            recordId,
            expectedRevision,
            patch,
          } as never);
          assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
          revisions.set(recordId, expectedRevision + 1);
        };
        const issued = async (who: string, name: string, amount: string) => {
          const id = await w.draft({
            name,
            supplier: who,
            lines: [{ amount }],
          });
          await w.confirm(id, await w.pressIssue(id));
          return id;
        };
        /** As if every change of this record had been made so many days ago. */
        const longAgo = (recordId: string, days: number) =>
          // A document is never changed; this is a test's own way back in time.
          w.asOwner(
            `DO $$ BEGIN PERFORM set_config('session_replication_role','replica',true);
               UPDATE platform.trust_business_change_documents
                  SET recorded_at = recorded_at - make_interval(days => ${String(days)}) WHERE record_id = '${recordId}'; END $$`,
          );
        const bills = w.listUrl('custom_office_bill');
        const bank = w.accounts.get(`${COMPANY} 1010`)!;
        const review = async (
          visit: (
            at: string,
            form?: Record<string, string>,
          ) => Promise<{
            readonly html: string;
            readonly text?: string;
          }>,
          ids: readonly string[],
        ) => {
          const open = await visit(bills);
          const ticks = Object.fromEntries(
            ids.map((id) => [
              `tick_${id}`,
              new RegExp(
                `name="tick_${id}" type="checkbox" value="([^"]+)"`,
                'u',
              ).exec(open.html)?.[1] ?? '1',
            ]),
          );
          const page = await visit(bills, {
            ...ticks,
            tickButton: 'Pay the ticked bills',
            ask_date: today(),
            ask_account: bank,
            tickStep: 'review',
          });
          return page.html
            .replaceAll(/<[^>]+>/gu, ' ')
            .replaceAll('&#39;', "'");
        };
        const asManager = (at: string, form?: Record<string, string>) =>
          w.visit(at, form);
        const asPayer = (at: string, form?: Record<string, string>) =>
          w.visitAs(w.people.also!, at, form);

        const calm = await w.supplier('Calm supplier');
        const moved = await w.supplier('Moved supplier');
        for (const one of [calm, moved])
          await change(one, { [PARTY_ACCOUNT]: OLD });
        // The demo's people have no sign-in, so no name; the manager gets one.
        await w.asOwner(
          `INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
             SELECT DISTINCT tenant_id, environment_id, execution_principal_id, sha256('pay-file'::bytea), 'Mona Manager', 'attended', 'active'
               FROM platform.trust_business_change_documents WHERE record_id = $1`,
          [moved],
        );
        await longAgo(calm, 20);
        await longAgo(moved, 20);

        await t.test(
          'nothing is said while no account was changed in these days',
          async () => {
            const page = await review(asManager, [
              await issued(calm, 'One', '10'),
              await issued(moved, 'Two', '20'),
            ]);
            assert.match(page, /20\.00/u);
            assert.doesNotMatch(page, /was changed/u);
          },
        );

        await t.test(
          'the changed one is named with who and when, to who may not read it as well, and the number to neither',
          async () => {
            await change(moved, { [PARTY_ACCOUNT]: NEW });
            const ids = [
              await issued(calm, 'Three', '10'),
              await issued(moved, 'Four', '20'),
            ];
            for (const [visit, name] of [
              [asManager, 'Supplier Moved supplier (MOVED-SUPPLIER)'],
              // This role is not shown what a supplier is called either.
              [asPayer, 'the Supplier of this record'],
            ] as const) {
              const page = await review(visit, ids);
              const said = [
                ...page.matchAll(
                  /“Bank account” of ([^.]+?) was changed on (\S+) \S+(?: UTC)? by ([^.]+)\. You can still confirm\./gu,
                ),
              ];
              assert.deepEqual(
                said.map(([, who]) => who),
                [name],
                `PAY-FILE-1 changed: ${page}`,
              );
              assert.equal(said[0]![3], 'Mona Manager');
              assert.ok(
                !page.includes(OLD) && !page.includes(NEW),
                'PAY-FILE-1 changed: the account itself is told',
              );
            }
          },
        );

        await t.test(
          'an Issue that is refused by it says so before the yes, and again when it was changed after the review',
          async () => {
            const bill = await w.draft({
              name: 'Held',
              supplier: calm,
              lines: [{ amount: '5' }],
            });
            const read = await w.pressIssue(bill);
            assert.match(read.html, /confirmationGrant/u);
            await change(calm, { [WARNING]: 'Do not pay' });
            const late = await w.confirm(bill, read);
            assert.match(
              late.text,
              /“Warning” of the Supplier of this record was changed on/u,
              'PAY-FILE-1 changed: issued although it was changed since',
            );
            assert.equal(await w.stateOf(bill), 'none draft');
            const again = await w.pressIssue(bill);
            assert.match(
              again.text,
              /“Warning” of Supplier Calm supplier \(CALM-SUPPLIER\) was changed on/u,
            );
            assert.doesNotMatch(again.text, /Do not pay/u);
            assert.doesNotMatch(again.html, /confirmationGrant/u);
            await longAgo(calm, 4);
            await w.confirm(bill, await w.pressIssue(bill));
            assert.notEqual(await w.stateOf(bill), 'none draft');
          },
        );

        await t.test(
          'a made-up type: made with the value is no change; a first value and another one are',
          async () => {
            const make = async (name: string, meadow: string | null) => {
              const recordId = randomUUID();
              const done = await w.world.invoke('custom_reed_dues_create', {
                recordId,
                legalEntityId: COMPANY,
                relations: {},
                values: {
                  [field('custom_reed_dues_name')]: name,
                  [field('custom_reed_dues_currency')]: 'CAD',
                  [MEADOW]: meadow,
                },
              } as never);
              assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
              return recordId;
            };
            const cut = (recordId: string, expectedRevision: number) =>
              w.world
                .invoke('custom_reed_dues_action_cut_it', {
                  recordId,
                  expectedRevision,
                } as never)
                .then(
                  ({ outcome }) => outcome as string,
                  (error: unknown) => String((error as Error).message),
                );
            assert.equal(
              await cut(await make('Made so', 'East'), 1),
              'succeeded',
            );
            const later = await make('Filled later', null);
            const done = await w.world.invoke('custom_reed_dues_update', {
              recordId: later,
              expectedRevision: 1,
              patch: { [MEADOW]: 'West' },
            } as never);
            assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
            assert.match(
              await cut(later, 2),
              /“Meadow” of the Reed dues of this record was changed on|“Meadow” of Reed dues Filled later was changed on/u,
            );
            await longAgo(later, 8);
            assert.equal(await cut(later, 2), 'succeeded');
            assert.ok(REED && PARTY && formWith);
          },
        );
      },
      payControl(),
      { name: 'Pia Payer', role: 'Payer' },
    );
  },
);
