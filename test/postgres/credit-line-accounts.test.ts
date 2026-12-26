// postgres-suite: postgres-631 (estimate 150 s)
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  lineAccountBench,
  EXPENSE,
  FIXED_ASSET,
  lineAccountInitial,
  OTHER_EXPENSE,
  OTHER_INCOME,
  REVENUE,
  SUPPLIER_BILL,
  SUPPLIER_CREDIT,
} from '../helpers/line-account-world.js';
import { PHASE, PROJECT } from '../helpers/shares-setup.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { creditBench } from '../helpers/staff-credit-lines.js';
import { BILL, CREDIT } from '../helpers/staff-held-money.js';
import { passkeyPlanningSession } from '../helpers/staff-planning-session.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';

// CREDIT-LINE-ACCOUNT-1: a bill whose lines went to 4000 and 4500. Each credit
// line lowers the account of the line it takes back, by the bill's own entry.
test('a credit lowers the account each of its lines was billed to', async () => {
  await withStaffBrowser(
    async (f) => {
      const session = await passkeyPlanningSession(f);
      const model = await session.active();
      const c = await creditBench(f, session, model.permissions);
      const { b, scope, accounts, credit, customer } = c;
      const w = await lineAccountBench(f, model.permissions, c);

      // ---- PROOF-3 (12): 30.00 on 4000 and 15.00 on 4500, credited whole
      const whole = await w.billed(['30', REVENUE], ['15', OTHER_INCOME]);
      assert.deepEqual(await accounts(whole.id), [
        '1100 D 4500',
        '4000 C 3000',
        '4500 C 1500',
      ]);
      const back = await credit(whole, [
        [whole.lines[0]!, '30'],
        [whole.lines[1]!, '15'],
      ]);
      await b.issue(CREDIT, back);
      assert.deepEqual(
        await accounts(back),
        ['1100 C 4500', '4000 D 3000', '4500 D 1500'],
        'a credit did not lower the accounts its lines were billed to',
      );
      assert.equal((await b.header(BILL, whole.id)).balance, '0');
      assert.deepEqual(await b.net(), {}, 'the books are not as before');

      // ---- a part of one line, then parts of two lines of one account
      const bill = await w.billed(
        ['100', REVENUE],
        ['50', OTHER_INCOME],
        ['20', OTHER_INCOME],
      );
      const [work, hall, stage] = bill.lines as [string, string, string];
      const part = await credit(bill, [[hall, '10']]);
      await b.issue(CREDIT, part);
      assert.deepEqual(
        await accounts(part),
        ['1100 C 1000', '4500 D 1000'],
        'a part of a line lowered another account than its own',
      );
      const three = await credit(bill, [
        [stage, '5'],
        [work, '40'],
        [hall, '7'],
      ]);
      await b.issue(CREDIT, three);
      assert.deepEqual(await accounts(three), [
        '1100 C 5200',
        '4000 D 4000',
        '4500 D 1200',
      ]);
      await c.refusedAs(
        await credit(bill, [[hall, '33.01']]),
        /Only CAD 33\.00 of an invoice line is left to credit/u,
        'more was credited than billed',
      );

      // ---- the account of new bills changes: the old bill's entry decides
      await w.account('4600', OTHER_INCOME, 'Hall income, new', true);
      const later = await w.billed(['9', OTHER_INCOME]);
      assert.deepEqual(await accounts(later.id), ['1100 D 900', '4600 C 900']);
      const old = await credit(bill, [[hall, '3']]);
      await b.issue(CREDIT, old);
      assert.deepEqual(
        await accounts(old),
        ['1100 C 300', '4500 D 300'],
        "a credit followed today's account and not the bill's",
      );

      // ---- the setting goes back to one account for every line: the bill was
      // issued under the earlier one, and that one is asked. Today's storage has
      // no such field, and the credit's own rule allows 4000 alone.
      const rolledBack = async (id: string) => {
        const client = await f.pool.connect();
        try {
          await client.query('BEGIN');
          await client.query(
            "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
            scope.slice(0, 2),
          );
          const { rows } = await client.query<{ legs: string[] }>(
            `WITH now AS (
               SELECT north_star_internal.open_item_post_binding(p.release_id,$1,'northstar.openitem:capability.open_item_issue') AS binding,
                      north_star_internal.ledger_release_projection(p.release_id,'northstar.compiler:projection-family.storage-target') AS storage
                 FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id)=($2,$3)),
             back AS (
               SELECT binding, jsonb_set(storage,'{entities}',(SELECT jsonb_agg(CASE WHEN e->>'entityId'=$6
                   THEN jsonb_set(e,'{columns}',(SELECT jsonb_agg(c) FROM jsonb_array_elements(e->'columns') c
                     WHERE c->>'canonicalFieldId' IS DISTINCT FROM $7)) ELSE e END) FROM jsonb_array_elements(storage->'entities') e)) AS storage
                 FROM now),
             plan AS (
               SELECT north_star_internal.open_item_post_plan(binding,$4,$5,
                 north_star_internal.open_item_post_facts(binding,storage,$5,$4),'[]') AS plan FROM back)
             SELECT array_agg(a.account_code||' '||(l->>'side')||' '||(l->>'amount') ORDER BY a.account_code) AS legs
               FROM plan, jsonb_array_elements(plan->'legs') l JOIN platform.ledger_accounts a ON a.account_id=(l->>'accountId')::uuid`,
            [
              `northstar.app:operation.${CREDIT}_action_issue`,
              ...scope,
              id,
              `northstar.app:entity.${BILL}_lines`,
              `northstar.app:field.${BILL}_lines_posting_role`,
            ],
          );
          return rows[0]!.legs;
        } finally {
          await client.query('ROLLBACK');
          client.release();
        }
      };
      assert.deepEqual(
        await rolledBack(await credit(bill, [[hall, '5']])),
        ['1100 C 500', '4500 D 500'],
        'a setting put back changed which account a credit lowers',
      );
      assert.deepEqual(
        await rolledBack(
          await credit(bill, [
            [work, '60'],
            [hall, '30'],
            [stage, '15'],
          ]),
        ),
        ['1100 C 10500', '4000 D 6000', '4500 D 4500'],
      );

      // ---- a typed credit from before lowered 4000 alone, and stays so. The
      // page says it at its use; a line by line credit after it still lowers
      // each line's own account, together never more than the bill.
      const older = await w.billed(['30', REVENUE], ['15', OTHER_INCOME]);
      const goodwill = await c.typed('10');
      assert.match(
        await w.reviewUse(session, goodwill.id, older.id, '10'),
        /This credit lowered one account when it was issued, and using it here moves nothing between them\./u,
        'nobody is told that one account was lowered for all lines',
      );
      await c.useTyped(goodwill.id, older.id, '10');
      const first = await credit(older, [[older.lines[0]!, '30']]);
      await b.issue(CREDIT, first);
      assert.deepEqual(await accounts(first), ['1100 C 3000', '4000 D 3000']);
      await c.refusedAs(
        await credit(older, [[older.lines[1]!, '5.01']]),
        /only CAD 5\.00 is left to credit/u,
        'two kinds of credit took more than the bill',
      );

      // ---- a retired account stops only a credit that goes back to it
      const inUse = (active: boolean) =>
        c.tamper(
          `UPDATE platform.ledger_accounts SET active=$4
            WHERE (tenant_id,environment_id,company_id)=($1,$2,$3) AND account_code='4500'`,
          [...scope, active],
        );
      await inUse(false);
      await c.refusedAs(
        await credit(bill, [[hall, '1']]),
        /booked on account 4500 Hall income, which is no longer in use/u,
        'a credit went to a retired account',
      );
      const other = await credit(bill, [[work, '1']]);
      await b.issue(CREDIT, other);
      assert.deepEqual(await accounts(other), ['1100 C 100', '4000 D 100']);
      await inUse(true);

      // ---- the line names another account than was booked: never guessed
      const role = physicalNameFor(
        'column',
        `northstar.app:field.${BILL}_lines_posting_role`,
      );
      const table = physicalNameFor(
        'table',
        `northstar.app:entity.${BILL}_lines`,
      );
      const says = (account: string) =>
        c.tamper(
          `UPDATE north_star_module.${table} SET ${role}=$1 WHERE record_id=$2`,
          [account, hall],
        );
      const draft = await credit(bill, [[hall, '2']]);
      await says(REVENUE);
      await c.refusedAs(
        draft,
        /do not say where each line goes back to/u,
        'a credit believed a line its entry does not bear out',
      );
      await says(OTHER_INCOME);

      // ---- void: the credit's own entry the other way, on both accounts
      const before = await b.net();
      const gone = await w.billed(['30', REVENUE], ['15', OTHER_INCOME]);
      const undone = await credit(gone, [
        [gone.lines[0]!, '30'],
        [gone.lines[1]!, '15'],
      ]);
      const held = (await b.applied('custom_use_bill_credit')).map(
        (one) => one.id,
      );
      await b.issue(CREDIT, undone);
      await c.release(undone, held);
      await c.voided(CREDIT, undone);
      await c.voided(BILL, gone.id);
      assert.deepEqual(await b.net(), before, 'a void left a balance');

      // ---- PROOF-3 (11): a share is billed to the account that was asked, and
      // its credit lowers that one
      const project = await b.create(
        PROJECT,
        { name: 'Hall', currency: 'CAD' },
        { customer },
      );
      const phase = await b.create(
        PHASE,
        { line_number: '1', phase: 'Frame', agreed: '200' },
        { parent: project },
      );
      const { capabilityResult } = await b.invoke(
        await b.request(`${PROJECT}_customer_bill_generate`, {
          recordId: project,
          expectedRevision: 1,
          shares: [{ lineId: phase, upTo: '40' }],
        }),
      );
      const { documentId } = capabilityResult as { documentId: string };
      await b.invoke(
        await b.request(`${BILL}_update`, {
          recordId: documentId,
          expectedRevision: (await b.header(BILL, documentId)).revision,
          patch: {
            [`northstar.app:field.${BILL}_document_date`]:
              b.terms.document_date,
          },
        }),
      );
      await b.issue(BILL, documentId);
      assert.deepEqual(await accounts(documentId), [
        '1100 D 8000',
        '4600 C 8000',
      ]);
      const [line] = (
        await f.pool.query<{ id: string }>(
          `SELECT line_id::text AS id FROM platform.open_item_supplied_lines WHERE item_id = $1 AND released_at IS NULL`,
          [documentId],
        )
      ).rows;
      const share = await credit({ id: documentId }, [[line!.id, '25']]);
      await b.issue(CREDIT, share);
      assert.deepEqual(await accounts(share), ['1100 C 2500', '4600 D 2500']);

      // ---- a supplier's bill on two cost accounts, credited line by line
      const cost = await w.supplied(['30', EXPENSE], ['15', OTHER_EXPENSE]);
      assert.deepEqual(await accounts(cost.id), [
        '2000 C 4500',
        '6000 D 3000',
        '6900 D 1500',
      ]);
      const [rent, fee] = cost.lines as [string, string];
      const less = await w.supplierCredit(cost, [[fee, '4']]);
      await b.issue(SUPPLIER_CREDIT, less);
      assert.deepEqual(
        await accounts(less),
        ['2000 D 400', '6900 C 400'],
        'a supplier credit lowered another account than its line’s',
      );
      await w.supplierRefused(
        await w.supplierCredit(cost, [[fee, '11.01']]),
        /Only CAD 11\.00 of a bill line is left to credit/u,
        'more was credited than the supplier billed',
      );
      const all = await w.supplierCredit(cost, [
        [rent, '30'],
        [fee, '11'],
      ]);
      // BATCH-276: every line is credited in full now. The page asks nobody to
      // bill it again (CREDIT-FREES-1): that is asked of our own bills alone.
      await b.issue(SUPPLIER_CREDIT, all, (words) =>
        assert.doesNotMatch(
          words,
          /invoice|customer|bill(?:ed)? (?:it|them)? ?again/iu,
        ),
      );
      assert.deepEqual(await accounts(all), [
        '2000 D 4100',
        '6000 C 3000',
        '6900 C 1100',
      ]);
      assert.equal(
        (await b.header(SUPPLIER_BILL, cost.id)).state.length > 0,
        true,
      );
      await assert.rejects(
        c.voided(SUPPLIER_BILL, cost.id),
        /takes back lines of this bill|openItem\.(?:notOpen|applied)/u,
        'a credited supplier bill was voided',
      );

      // ---- a machine of 1,200.00 and a cost of 30.00: the asset register keeps
      // the machine's cost by itself, so no credit line takes it off its account.
      const both = await w.supplied(['1200', FIXED_ASSET], ['30', EXPENSE]);
      const [machine, oil] = both.lines as [string, string];
      const onAsset = await w.supplierCredit(both, [[machine, '1200']]);
      await w.supplierRefused(
        onAsset,
        /booked as a fixed asset\. A credit would lower that account and not the asset/u,
        'a credit took a fixed asset off its account',
      );
      // The other order: registered after that credit was tried, at what stands.
      assert.equal(
        await w.registered(both.id, session.actor.principalId),
        '120000',
      );
      for (const part of [
        onAsset,
        await w.supplierCredit(both, [
          [machine, '200'],
          [oil, '1'],
        ]),
      ])
        await w.supplierRefused(
          part,
          /It is asset #7 in the register: withdraw that asset first\./u,
          'a credit left the asset register behind its account',
        );
      // A sold or scrapped one is never withdrawn, nor its bill voided (a storage
      // step stands for the sale; only the sentence reads it).
      const sold = (on: string) =>
        c.tamper(
          `UPDATE platform.fixed_assets SET disposed_on=${on},disposal_entry_id=CASE WHEN ${on} IS NULL THEN NULL ELSE source_entry_id END,
             disposal_proceeds=CASE WHEN ${on} IS NULL THEN NULL ELSE 0 END,disposal_gain=CASE WHEN ${on} IS NULL THEN NULL ELSE 0 END,
             disposed_by=CASE WHEN ${on} IS NULL THEN NULL ELSE registered_by END
            WHERE (tenant_id,environment_id,company_id)=($1,$2,$3)`,
          scope,
        );
      await sold('in_service');
      await w.supplierRefused(
        onAsset,
        /The bill of a sold or scrapped asset is put right by the bookkeeper\./u,
        'a credit took a sold asset off its account',
      );
      await sold('NULL::date');
      // Who may not see the register is told to ask, never the number.
      for (const right of ['assets_configure', 'assets_depreciate'])
        await f.pool.query(
          `UPDATE platform.current_policy_permission_grants SET revoked_at=clock_timestamp()
            WHERE tenant_id=$1 AND environment_id=$2 AND permission_id=$3 AND revoked_at IS NULL`,
          [...scope.slice(0, 2), `northstar.ledger:permission.${right}`],
        );
      await w.supplierRefused(
        onAsset,
        /It may be in the asset register: ask whoever keeps it\./u,
        'the number of an asset was told to who may not see it',
      );
      const other30 = await w.supplierCredit(both, [[oil, '30']]);
      await b.issue(SUPPLIER_CREDIT, other30);
      assert.deepEqual(await accounts(other30), ['2000 D 3000', '6000 C 3000']);
      assert.equal(
        (await accounts(both.id)).find((leg) => leg.startsWith('1500')),
        '1500 D 120000',
      );
    },
    { drafts: true, initial: lineAccountInitial('plain') },
  );
});
