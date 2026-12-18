import assert from 'node:assert/strict';
import type { Pool } from 'pg';
import { readPublishedStockBooksFacts } from '../../packages/postgres-provider/src/published-stock-books-facts.js';
import { previewStockBooksChoices } from '../../packages/postgres-provider/src/published-stock-books-choices.js';
import { reviewStockBooksSelection } from '../../packages/postgres-provider/src/published-stock-books-selection.js';

import type { BrowserStaffFixture } from './staff-browser-fixture.js';
import {
  provisionStaffBookkeeper,
  staffStartBooks,
  staffPutAccounts,
  type StaffAccountChoice,
} from './staff-books-start.js';

// The sign-in, company forms, single candidate check and optional second
// choice are identical for receiving and shipping. The caller still has
// to assign the accounts with the privileged test fixture after revocation.
export async function prepareStockAccounts(
  f: BrowserStaffFixture,
  handle: string,
  principal: string,
  options: {
    startDate: string;
    operations: readonly string[];
    additional: readonly StaffAccountChoice[] | 'canada-v2';
    secondAsset: boolean;
    // FROM-BLANK-JOURNEYS-1: the listed operations only receive, so the
    // starter chart's cost of sales account is no slot of theirs.
    receiveOnly?: boolean;
  },
) {
  const setup = await provisionStaffBookkeeper(
    f.pool,
    f.realm,
    principal,
    f.company,
    f.debts,
  );
  try {
    const accounts = await staffStartBooks(
      f,
      handle,
      principal,
      f.company,
      options.startDate,
      options.additional === 'canada-v2'
        ? options.additional
        : [
            { code: '1200', kind: 'inventory_asset', label: 'Goods on hand' },
            {
              code: '2100',
              kind: 'accrued_liability',
              label: 'Goods received not billed',
            },
            ...options.additional,
          ],
      'form',
    );
    assert.ok(accounts.inventory_asset && accounts.accrued_liability);
    const check = (chosen: Record<string, string>, other?: string) =>
      checkStockChoices(
        f.pool,
        f.realm,
        f.company,
        options.operations,
        options.receiveOnly ? receivingAccounts(chosen) : chosen,
        'unassigned',
        other,
      );
    await check(accounts);
    if (!options.secondAsset) return accounts;
    const second = await staffPutAccounts(
      f,
      handle,
      principal,
      f.company,
      [{ code: '1210', kind: 'inventory_asset', label: 'Goods in storage' }],
      'form',
    );
    assert.ok(second.inventory_asset);
    assert.notEqual(second.inventory_asset, accounts.inventory_asset);
    const selected: Record<string, string> = {
      ...accounts,
      inventory_asset: second.inventory_asset,
    };
    await check(selected, accounts.inventory_asset);
    return selected;
  } finally {
    await setup.revoke();
  }
}

const ROLE = 'northstar.ledger:role.';

/** The owner's accounts without cost of sales, for receive-only previews. */
export function receivingAccounts(owned: Readonly<Record<string, string>>) {
  return Object.fromEntries(
    Object.entries(owned).filter(([kind]) => kind !== 'cost_of_sales'),
  );
}

/**
 * BUILDER-STOCK-CHOICES-OWNER-1. What the existing internal preview
 * (`previewStockBooksChoices`) offers for each of `operationIds`, the real
 * operations of the active release, for the accounts the signed-in owner
 * created (`owned`: stored account ID by core role local name, as
 * staffStartBooks returns them).
 *
 * - 'unassigned': before the privileged fixture enrols them, every slot the
 *   operation needs is open and offers the owner's accounts of that role.
 *   The receipt can include a second inventory account. No account is
 *   selected until the test supplies an explicit choice.
 * - 'assigned': after the fixture enrols and designates them, every slot is
 *   fixed on exactly the owner's account and offers nothing.
 *
 * It reads as in builder-line-billing.test.ts: the owner connection, one
 * REPEATABLE READ snapshot, the trusted tenant and environment, the release
 * the active pointer names (no fallback), and a transaction that always
 * rolls back. The stored mapping is the same after the previews as before,
 * so a preview assigns nothing.
 */
export async function checkStockChoices(
  pool: Pool,
  realm: { tenantId: string; environmentId: string },
  company: string,
  operationIds: readonly string[],
  owned: Readonly<Record<string, string>>,
  stage: 'unassigned' | 'assigned',
  otherInventory?: string,
) {
  assert.ok(
    operationIds.length > 0,
    'the stock preview needs a published operation',
  );
  assert.equal(
    new Set(operationIds).size,
    operationIds.length,
    'repeated stock operation',
  );
  const scope = [realm.tenantId, realm.environmentId];
  const db = await pool.connect();
  try {
    await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
    await db.query(
      "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
      scope,
    );
    const pointers = (
      await db.query<{ release: string; operations: unknown }>(
        `SELECT p.release_id AS release,
           north_star_internal.ledger_release_projection(p.release_id,
             'northstar.compiler:projection-family.operation-catalog')->'operations' AS operations
           FROM platform.active_release_pointers p
          WHERE (p.tenant_id,p.environment_id)=($1,$2)`,
        scope,
      )
    ).rows;
    assert.equal(pointers.length, 1, 'expected one active release');
    const { release, operations } = pointers[0]!;
    assert.ok(Array.isArray(operations), 'the release has no catalog');
    for (const operationId of operationIds)
      assert.ok(
        operations.some(
          (op: { operationId?: unknown }) => op.operationId === operationId,
        ),
        stage + ': the active release does not publish ' + operationId,
      );
    // The stored stock mapping, read before and after the previews.
    const mapping = async () => {
      const read = await readPublishedStockBooksFacts(db, {
        companyId: company,
        releaseId: release,
      });
      assert.ok(read.kind === 'facts', stage + ': facts were ' + read.kind);
      return {
        enrolment: read.facts.enrolment,
        costOfSales: read.facts.costOfSalesAccountId,
        routes: read.facts.enabledOperationIds,
      };
    };
    const before = await mapping();
    if (stage === 'unassigned')
      assert.deepEqual(
        [before.enrolment, before.costOfSales],
        [null, null],
        'the stock accounts were assigned before the fixture ran',
      );
    // This company's active accounts of one role, read on their own.
    const activeOf = async (roleId: string) =>
      (
        await db.query<{ id: string }>(
          `SELECT account_id AS id FROM platform.ledger_accounts
            WHERE (tenant_id,environment_id,company_id)=($1,$2,$3)
              AND active AND kind_role_id=$4 ORDER BY account_id`,
          [...scope, company, roleId],
        )
      ).rows.map((row) => row.id);
    for (const operationId of operationIds) {
      const choices = await previewStockBooksChoices(db, {
        companyId: company,
        releaseId: release,
        operationId,
      });
      assert.ok(
        choices.kind === 'preview',
        stage + ': ' + operationId + ' preview was ' + choices.kind,
      );
      assert.deepEqual(
        [choices.operationId, choices.releaseId, choices.companyId],
        [operationId, release, company],
        'the preview answered for another operation, release or company',
      );
      assert.deepEqual(
        choices.slots.map((slot) => slot.slot).sort(),
        owned.cost_of_sales
          ? ['costOfSales', 'inventoryAsset', 'receiptClearing']
          : ['inventoryAsset', 'receiptClearing'],
        operationId + ' must show all stock account slots',
      );
      for (const slot of choices.slots) {
        const kind = slot.roleId.startsWith(ROLE)
          ? slot.roleId.slice(ROLE.length)
          : '';
        const mine = owned[kind];
        assert.ok(
          mine,
          operationId + ' needs a ' + slot.roleId + ' the owner did not create',
        );
        const offered = [
          ...slot.eligible,
          ...slot.blocked.map((b) => b.candidate),
        ];
        assert.ok(
          offered.every(
            (c) => c.companyId === company && c.roleId === slot.roleId,
          ),
          operationId + ': a choice crossed company or role',
        );
        const what = stage + ': ' + operationId + ' ' + slot.slot;
        if (stage === 'unassigned') {
          const expected =
            slot.slot === 'inventoryAsset' && otherInventory
              ? [mine, otherInventory].sort()
              : [mine];
          assert.deepEqual(await activeOf(slot.roleId), expected, what);
          assert.deepEqual(
            [
              slot.state,
              slot.accountId,
              slot.eligible.map((c) => c.accountId).sort(),
              slot.blocked,
            ],
            ['choose', null, expected, []],
            what + ' did not offer exactly the owner accounts, unchosen',
          );
          assert.equal(
            slot.waitsFor,
            slot.establishedBy === 'stock_enrol_company'
              ? null
              : 'stock_enrol_company',
            what + ' did not wait for enrolment',
          );
        } else {
          assert.deepEqual(
            [slot.state, slot.accountId, offered],
            ['fixed', mine, []],
            what + ' was not fixed on the owner account',
          );
        }
      }
      // BUILDER-STOCK-SELECTION-1: the owner's explicit selections reviewed
      // against this same preview. A review only: it assigns nothing (the
      // mapping check below), defaults nothing and keeps each slot's state.
      const review = (selections: { slot: string; accountId: string }[]) =>
        reviewStockBooksSelection(db, {
          companyId: company,
          releaseId: release,
          operationId,
          selections,
        });
      const mineFor = (roleId: string) => owned[roleId.slice(ROLE.length)]!;
      const explicit = choices.slots.map((slot) => ({
        slot: slot.slot,
        accountId: mineFor(slot.roleId),
      }));
      const kept = (r: Awaited<ReturnType<typeof review>>) => {
        assert.ok(r.kind === 'selectionReview', operationId + ' ' + r.kind);
        assert.equal(r.reviewOnly, true);
        assert.deepEqual(
          r.slots.map((s) => [s.slot, s.state, s.accountId, s.waitsFor]),
          choices.slots.map((s) => [s.slot, s.state, s.accountId, s.waitsFor]),
          stage + ': ' + operationId + ' review changed a slot',
        );
        return r;
      };
      const chosen = kept(await review(explicit));
      const none = kept(await review([]));
      if (stage === 'unassigned') {
        assert.deepEqual(
          [chosen.selectionsValid, chosen.slots.map((s) => s.verdict)],
          [true, choices.slots.map(() => 'selected')],
          operationId + ': the owner selections were not reviewed as valid',
        );
        assert.deepEqual(
          chosen.slots.map((s) => ({ slot: s.slot, accountId: s.selected })),
          explicit,
          operationId + ': the review changed the explicit account IDs',
        );
        if (otherInventory) {
          const alternative = explicit.map((s) =>
            s.slot === 'inventoryAsset'
              ? { ...s, accountId: otherInventory }
              : s,
          );
          assert.notDeepEqual(alternative, explicit);
          const switched = kept(await review(alternative));
          assert.equal(switched.selectionsValid, true);
          assert.deepEqual(
            switched.slots.map((s) => ({
              slot: s.slot,
              accountId: s.selected,
            })),
            alternative,
            operationId + ': the review ignored the other eligible account',
          );
          const omitted = kept(
            await review(explicit.filter((s) => s.slot !== 'inventoryAsset')),
          );
          const unchosen = omitted.slots.find(
            (s) => s.slot === 'inventoryAsset',
          );
          assert.deepEqual(
            [unchosen?.selected, unchosen?.verdict],
            [null, 'refused'],
            operationId +
              ': an omitted inventory account must remain unselected',
          );
          assert.deepEqual(
            [omitted.selectionsValid, omitted.problems],
            [false, [{ kind: 'missingSelection', slot: 'inventoryAsset' }]],
            operationId + ': the review guessed between eligible accounts',
          );
        }
        assert.ok(
          none.slots.every(
            (s) => s.selected === null && s.verdict === 'refused',
          ),
          operationId + ': an empty review returned an account choice',
        );
        assert.deepEqual(
          [none.selectionsValid, none.problems],
          [
            false,
            choices.slots.map((s) => ({
              kind: 'missingSelection',
              slot: s.slot,
            })),
          ],
          operationId + ': a candidate was chosen for the owner',
        );
      } else {
        assert.deepEqual(
          [none.selectionsValid, none.slots.map((s) => s.verdict)],
          [true, choices.slots.map(() => 'fixed')],
          operationId + ': an assigned slot did not stay fixed',
        );
        assert.deepEqual(
          [chosen.selectionsValid, chosen.problems],
          [
            false,
            choices.slots.map((s) => ({
              kind: 'slotNotOpen',
              slot: s.slot,
              state: 'fixed',
            })),
          ],
          operationId + ': a selection was accepted for an assigned slot',
        );
      }
    }
    assert.deepEqual(
      await mapping(),
      before,
      stage + ': a preview or review changed the stock mapping',
    );
    if (stage === 'assigned')
      assert.deepEqual(
        [before.enrolment?.assetAccountId, before.enrolment?.clearingAccountId],
        [owned.inventory_asset, owned.accrued_liability],
        'the fixture enrolled other accounts',
      );
  } finally {
    await db.query('ROLLBACK').catch(() => undefined);
    db.release();
  }
}
