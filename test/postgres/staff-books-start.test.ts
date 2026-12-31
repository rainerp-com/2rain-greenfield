// postgres-suite: postgres-450 (estimate 146 s)
/**
 * BUILDER-STAFF-BOOKS-START-1. Whether the signed-in staff owner, using the
 * published bookkeeping operations of the installed release, can start the
 * books and create the stock accounts (inventory asset, accrued liability,
 * cost of sales) in the owner company. The install step seats the owner
 * with books_configure (OWNER-SEAT-1); the first test unseats that row, then
 * verifies the refusal, supplies books_configure in one company only and
 * retries through signed-in commands, and later revokes it.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import {
  parsePinnedOperationCatalog,
  SEMANTIC_OPERATION_REQUEST_VERSION,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { staffDocumentGateway } from '../helpers/staff-document-stock.js';
import { planningSession } from '../helpers/staff-planning-session.js';
import {
  companyRevision,
  holdsFor,
  provisionStaffBookkeeper,
  unseatOwner,
  staffLedgerCommands,
  staffStartBooks,
  storedBooks,
} from '../helpers/staff-books-start.js';
import {
  ACCOUNT_PUT_ACTION,
  BOOKS_START_ACTION,
  staffBooksForm,
  assertBooksTaskDone,
  booksTaskCompleted,
} from '../helpers/staff-books-form.js';
import { launchStaffBrowser } from '../helpers/staff-browser-sign-in.js';
import {
  browserBooksTask,
  signedInOwner,
} from '../helpers/staff-books-browser.js';

const NS = 'northstar.app:';
const BOOKS_START = NS + 'operation.bookkeeping_books_start_set';
const ACCOUNT_PUT = NS + 'operation.bookkeeping_account_put';
const CAPABILITIES = {
  [BOOKS_START]: 'northstar.ledger:capability.ledger_books_start',
  [ACCOUNT_PUT]: 'northstar.ledger:capability.ledger_account_put',
};
const BOOKS_CONFIGURE = 'northstar.ledger:permission.books_configure';

test('a signed-in bookkeeper can start books and create stock accounts only with the company grant', async () => {
  await withStaffBrowser(
    async (f) => {
      const session = await planningSession(f);
      const { handle, pool, tenantId, environmentId, actor } = session;
      const realm = { tenantId, environmentId };
      const { entry, operationGateway, operationMediation } =
        await staffDocumentGateway(f, handle);

      // The installed release publishes both operations, bound to the
      // ledger's own capabilities and confirmed by a person.
      const catalog = await entry.run({}, (view) => {
        assert.equal(view.principalId, actor.principalId);
        return Promise.resolve(
          parsePinnedOperationCatalog(view.projections.operation.payload),
        );
      });
      for (const [operationId, capability] of Object.entries(CAPABILITIES)) {
        const operation = catalog.find((op) => op.operationId === operationId);
        assert.ok(operation, 'the release does not publish ' + operationId);
        assert.equal(operation.lifecycle, 'active');
        assert.equal(operation.confirmation, 'humanRequired');
        const effect = operation.effect;
        assert.ok(
          effect.kind === 'registeredCapabilityEffect',
          operationId + ' is not a capability operation',
        );
        assert.equal(effect.capability.targetId, capability);
      }

      // The signed-in principal's held permissions, read independently.
      const held = (permission: string) =>
        holdsFor(pool, realm, actor.principalId, permission, f.company);
      assert.equal(
        await held(NS + 'permission.bookkeeping_books_start_set'),
        true,
        'the owner lacks the published books-start permission',
      );
      assert.equal(
        await held(NS + 'permission.bookkeeping_account_put'),
        true,
        'the owner lacks the published account-put permission',
      );
      // OWNER-SEAT-1: the install step seated the owner with the books
      // grant. To exercise the company-scoped grant alone, this test unseats
      // that one row first (disclosed fixture state; nothing is granted).
      assert.equal(
        await held(BOOKS_CONFIGURE),
        true,
        'the install step did not seat the owner with the books grant',
      );
      await unseatOwner(pool, realm, BOOKS_CONFIGURE);
      assert.equal(
        await held(BOOKS_CONFIGURE),
        false,
        'the unseated owner still holds the ledger books grant',
      );

      // The company record's stored revision, from the released master.
      const revision = await companyRevision(pool, realm, f.company);
      assert.ok(revision >= 1, 'the owner company has no stored revision');

      // Everything a books start or an account put could persist.
      const books = async () => ({
        company: await storedBooks(pool, realm, f.company),
        consumed: (
          await pool.query<{ n: number }>(
            `SELECT count(*)::int AS n FROM platform.ledger_approval_grants
             WHERE (tenant_id,environment_id)=($1,$2) AND consumed_at IS NOT NULL`,
            [tenantId, environmentId],
          )
        ).rows[0]!.n,
      });
      const before = await books();
      assert.equal(before.consumed, 0, 'a ledger grant was already spent');

      // The owner's confirmed request through the signed-in gateway:
      // 'succeeded', or the refusal's message and code.
      const { prepare, send } = await staffLedgerCommands(f, handle);
      const confirmed = async (
        operationId: string,
        input: ImmutableJsonValue,
      ) => (await send(await prepare(operationId, input))).text;
      const started = await confirmed(BOOKS_START, {
        recordId: f.company,
        expectedRevision: revision,
        arguments: {
          date: '2026-01-01',
          expectedPrior: before.company.companies[0]?.start ?? null,
        },
      });
      assert.match(
        started,
        /ledger\.unavailable/u,
        'the staff owner started the books without the ledger grant: ' +
          started,
      );
      for (const [code, kind, label] of [
        ['1300', 'inventory_asset', 'Inventory'],
        ['2400', 'accrued_liability', 'Received not billed'],
        ['5000', 'cost_of_sales', 'Cost of sales'],
      ] as const) {
        const put = await confirmed(ACCOUNT_PUT, {
          recordId: f.company,
          expectedRevision: revision,
          arguments: {
            code,
            kind,
            label,
            active: 'yes',
            expectedLabel: null,
            expectedActive: null,
          },
        });
        assert.match(
          put,
          /ledger\.unavailable/u,
          'the staff owner created a ' + kind + ' account: ' + put,
        );
      }
      assert.deepEqual(
        await books(),
        before,
        'a refused books start or account put persisted',
      );

      // BUILDER-STAFF-BOOKS-PROVISIONED-1. The same signed-in owner as an
      // already provisioned bookkeeper. Disclosed fixture authority: one
      // test role holding only books_configure, with one membership scoped
      // to this company (provisionStaffBookkeeper); no product grant, user,
      // policy or approval is changed or simulated. Every book and account
      // write below is the published operation, confirmed and retried.
      const access = await provisionStaffBookkeeper(
        pool,
        realm,
        actor.principalId,
        f.company,
      );
      assert.equal(
        await holdsFor(
          pool,
          realm,
          actor.principalId,
          BOOKS_CONFIGURE,
          f.company,
        ),
        true,
        'the provisioned bookkeeper lacks the scoped ledger grant',
      );
      const ids = await staffStartBooks(
        f,
        handle,
        actor.principalId,
        f.company,
        '2026-01-01',
        [
          { code: '1310', kind: 'inventory_asset', label: 'Stock on hand' },
          {
            code: '2410',
            kind: 'accrued_liability',
            label: 'Goods received not billed',
          },
          { code: '5010', kind: 'cost_of_sales', label: 'Cost of goods sold' },
        ],
      );
      const provisioned = await storedBooks(pool, realm, f.company);
      assert.deepEqual(
        provisioned.accounts.map((a) => [
          a.account_id,
          a.account_code,
          a.kind_role_id,
          a.active,
          a.label,
        ]),
        [
          [
            ids.inventory_asset,
            '1310',
            'northstar.ledger:role.inventory_asset',
            true,
            'Stock on hand',
          ],
          [
            ids.accrued_liability,
            '2410',
            'northstar.ledger:role.accrued_liability',
            true,
            'Goods received not billed',
          ],
          [
            ids.cost_of_sales,
            '5010',
            'northstar.ledger:role.cost_of_sales',
            true,
            'Cost of goods sold',
          ],
        ],
        'the stored accounts are not exactly the three the owner entered',
      );
      assert.deepEqual(
        provisioned.consumed,
        [
          { operation: ACCOUNT_PUT, principal: actor.principalId, n: 3 },
          { operation: BOOKS_START, principal: actor.principalId, n: 1 },
        ],
        'the approvals spent are not one per confirmed request',
      );

      // The scope is this company only: a second company, created by the
      // same owner's ordinary command, refuses books start.
      const second = randomUUID();
      const createCompany = NS + 'operation.legal_entity_create';
      const companyCreate = catalog.find(
        (op) => op.operationId === createCompany,
      );
      assert.ok(companyCreate, 'the release does not publish company create');
      const companyInput = {
        recordId: second,
        relations: {},
        values: {
          [NS + 'field.legal_entity_name']: 'Second company',
          [NS + 'field.legal_entity_code']: 'SECOND',
          [NS + 'field.legal_entity_is_default']: false,
          [NS + 'field.legal_entity_status']:
            NS + 'option.legal_entity_status_active',
        },
      };
      const created = await entry.run({}, (view) =>
        operationGateway.invoke(
          view,
          {
            schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId: createCompany,
            input: companyInput,
            idempotencyKey: randomUUID(),
            confirmationGrant:
              companyCreate.confirmation === 'humanRequired'
                ? operationMediation.issueConfirmationGrant(
                    view,
                    createCompany,
                    companyInput,
                  )
                : null,
          },
          operationMediation.issueInvocation(view, 'UI'),
        ),
      );
      assert.equal(created.outcome, 'succeeded', JSON.stringify(created));
      const secondBefore = await storedBooks(pool, realm, second);
      const elsewhere = await send(
        await prepare(BOOKS_START, {
          recordId: second,
          expectedRevision: await companyRevision(pool, realm, second),
          arguments: { date: '2026-01-01', expectedPrior: null },
        }),
      );
      assert.match(
        elsewhere.text,
        /ledger\.unavailable/u,
        'the company-scoped bookkeeper started another company: ' +
          elsewhere.text,
      );
      assert.deepEqual(
        await storedBooks(pool, realm, second),
        secondBefore,
        'a refused books start persisted on the second company',
      );

      // Removing the fixture access ends it: the next put is refused.
      await access.revoke();
      assert.equal(
        await holdsFor(
          pool,
          realm,
          actor.principalId,
          BOOKS_CONFIGURE,
          f.company,
        ),
        false,
      );
      const removed = await send(
        await prepare(ACCOUNT_PUT, {
          recordId: f.company,
          expectedRevision: await companyRevision(pool, realm, f.company),
          arguments: {
            code: '1320',
            kind: 'inventory_asset',
            label: 'Second stock account',
            active: 'yes',
            expectedLabel: null,
            expectedActive: null,
          },
        }),
      );
      assert.match(
        removed.text,
        /ledger\.unavailable/u,
        'a removed bookkeeper put an account: ' + removed.text,
      );
      assert.deepEqual(
        await storedBooks(pool, realm, f.company),
        provisioned,
        'a refused put after removal persisted',
      );

      // BUILDER-STAFF-BOOKS-FORM-1. The same owner on the released company
      // record page (packages/domain/src/bookkeeping/workspace.ts), through
      // the same pilot server: the rendered "Set books start" and "Put
      // account" tasks, entered, reviewed and confirmed as rendered. The
      // page issues its own confirmation; no grant or gateway call is made
      // here. Without the ledger grant the page refuses and stores nothing.
      const form = staffBooksForm(f, handle);
      const changeDate = { date: '2026-02-01', prior: '2026-01-01' };
      const addAccount = {
        code: '1330',
        kind: 'inventory_asset',
        label: 'Goods in transit',
        active: 'yes',
        prior_label: '',
        prior_active: '',
      };
      const diagnostic = (html: string) =>
        /data-diagnostic-code="([A-Z_]+)"/u.exec(html)?.[1] ??
        'no diagnostic code';
      const refusedOnPage = async (
        action: string,
        values: Record<string, string>,
      ) => {
        const { confirmed } = await form.run(f.company, action, values);
        assert.equal(
          diagnostic(confirmed.html),
          'OPERATION_UNAVAILABLE',
          'missing ledger grant did not stop ' + action,
        );
        assert.ok(
          !booksTaskCompleted(confirmed.html),
          'a refused task showed a result',
        );
        assert.deepEqual(
          await storedBooks(pool, realm, f.company),
          provisioned,
          'a refused task changed the books ' + action,
        );
      };
      await refusedOnPage(BOOKS_START_ACTION, changeDate);
      await refusedOnPage(ACCOUNT_PUT_ACTION, addAccount);

      // The same disclosed fixture authority as above, provisioned again
      // for this company only and removed when the page work ends.
      const pageAccess = await provisionStaffBookkeeper(
        pool,
        realm,
        actor.principalId,
        f.company,
      );
      try {
        const moved = await form.run(f.company, BOOKS_START_ACTION, changeDate);
        assertBooksTaskDone(moved.confirmed.html, 'set books start');
        const afterStart = await storedBooks(pool, realm, f.company);
        assert.deepEqual(
          afterStart,
          {
            companies: [{ start: '2026-02-01' }],
            accounts: provisioned.accounts,
            consumed: [
              { operation: ACCOUNT_PUT, principal: actor.principalId, n: 3 },
              { operation: BOOKS_START, principal: actor.principalId, n: 2 },
            ],
          },
          'the page books start did not persist exactly once',
        );
        // Sending the same confirm form again posts nothing new.
        const startAgain = await form.resend(
          f.company,
          moved.confirmed,
          moved.confirm,
        );
        assertBooksTaskDone(startAgain.html, 'the resent books start');
        assert.deepEqual(
          await storedBooks(pool, realm, f.company),
          afterStart,
          'a resent books start confirmation wrote again',
        );

        // Put account: a new code, with an owner-entered kind and name.
        const put = await form.run(f.company, ACCOUNT_PUT_ACTION, addAccount);
        assertBooksTaskDone(put.confirmed.html, 'put account');
        const afterPut = await storedBooks(pool, realm, f.company);
        const added = afterPut.accounts.find((a) => a.account_code === '1330');
        assert.ok(added, 'the page put stored no account 1330');
        assert.deepEqual(
          afterPut,
          {
            companies: [{ start: '2026-02-01' }],
            accounts: [
              provisioned.accounts[0]!,
              {
                account_id: added.account_id,
                account_code: '1330',
                kind_role_id: 'northstar.ledger:role.inventory_asset',
                active: true,
                label: 'Goods in transit',
              },
              ...provisioned.accounts.slice(1),
            ],
            consumed: [
              { operation: ACCOUNT_PUT, principal: actor.principalId, n: 4 },
              { operation: BOOKS_START, principal: actor.principalId, n: 2 },
            ],
          },
          'the page account put did not persist exactly the typed account once',
        );
        assert.ok(
          !provisioned.accounts.some((a) => a.account_id === added.account_id),
          'the page put reused an existing account',
        );
        const putAgain = await form.resend(
          f.company,
          put.confirmed,
          put.confirm,
        );
        assertBooksTaskDone(putAgain.html, 'the resent account put');
        assert.deepEqual(
          await storedBooks(pool, realm, f.company),
          afterPut,
          'a resent account put confirmation wrote again',
        );
        // The second company is still outside the page work's scope.
        assert.deepEqual(
          await storedBooks(pool, realm, second),
          secondBefore,
          'the page work changed the second company',
        );
      } finally {
        await pageAccess.revoke();
      }
      assert.equal(
        await holdsFor(
          pool,
          realm,
          actor.principalId,
          BOOKS_CONFIGURE,
          f.company,
        ),
        false,
        'the page fixture access was not removed',
      );
    },
    { drafts: true },
  );
});

// BUILDER-STAFF-BOOKS-BROWSER-1. A fresh owner of a new fixture enrols a
// passkey, signs in, and uses the released company record page in a real
// browser: Set books start, then Put account, each reviewed and confirmed
// on the page. OWNER-SEAT-1: no added authority; the install step seated
// the owner with books_configure. Stored rows and spent approvals are read
// directly.
test('a fresh signed-in owner starts books and puts an account on the company page in a real browser', async () => {
  await withStaffBrowser(
    async (f) => {
      const { pool, realm } = f;
      const browser = await launchStaffBrowser(f);
      try {
        const { page, principal } = await signedInOwner(browser, f);
        const before = await storedBooks(pool, realm, f.company);
        assert.ok(
          before.companies.length <= 1 &&
            before.companies.every((c) => c.start === null),
          'the fresh company already had a books start',
        );
        assert.deepEqual(
          [before.accounts, before.consumed],
          [[], []],
          'the fresh company already had accounts or spent approvals',
        );
        // OWNER-SEAT-1: no fixture grant; the install step seated the owner.
        {
          assert.equal(
            await holdsFor(pool, realm, principal, BOOKS_CONFIGURE, f.company),
            true,
            'the install step did not seat the owner with the books grant',
          );
          // First books start: the current books start is left empty, as
          // the page asks the first time.
          assert.equal(
            await browserBooksTask(
              page,
              f,
              f.company,
              'bookkeeping_books_start_set',
              { 'Books start (YYYY-MM-DD)': '2026-03-01' },
            ),
            'done',
            'the browser books start did not complete',
          );
          const started = await storedBooks(pool, realm, f.company);
          assert.deepEqual(
            started,
            {
              companies: [{ start: '2026-03-01' }],
              accounts: [],
              consumed: [{ operation: BOOKS_START, principal, n: 1 }],
            },
            'the browser books start did not persist exactly once',
          );
          assert.equal(
            await browserBooksTask(
              page,
              f,
              f.company,
              'bookkeeping_account_put',
              {
                'Account code': '1340',
                'Kind (a core role name, such as cash)': 'inventory_asset',
                Name: 'Stock in the yard',
                'Active (yes or no)': 'yes',
              },
            ),
            'done',
            'the browser account put did not complete',
          );
          const put = await storedBooks(pool, realm, f.company);
          assert.equal(put.accounts.length, 1, 'expected one stored account');
          assert.deepEqual(
            put,
            {
              companies: [{ start: '2026-03-01' }],
              accounts: [
                {
                  account_id: put.accounts[0]!.account_id,
                  account_code: '1340',
                  kind_role_id: 'northstar.ledger:role.inventory_asset',
                  active: true,
                  label: 'Stock in the yard',
                },
              ],
              consumed: [
                { operation: ACCOUNT_PUT, principal, n: 1 },
                { operation: BOOKS_START, principal, n: 1 },
              ],
            },
            'the browser account put did not persist exactly the typed account once',
          );

          // Follow the version shown for inventory and customer credits.
          assert.equal(
            await browserBooksTask(
              page,
              f,
              f.company,
              'bookkeeping_chart_setup',
              {
                'Starter (canada)': 'canada',
                'Starter version (3 includes inventory, customer credits and Price difference)':
                  '3',
                'Country or province (CA, or CA-BC, CA-SK, CA-MB)': 'CA',
              },
            ),
            'done',
            'the browser chart setup did not complete',
          );
          const chart = await storedBooks(pool, realm, f.company);
          assert.deepEqual(chart.companies, started.companies);
          assert.deepEqual(chart.consumed, [
            ...put.consumed,
            {
              operation: NS + 'operation.bookkeeping_chart_setup',
              principal,
              n: 1,
            },
          ]);
          assert.deepEqual(
            chart.accounts.filter((account) => account.account_code === '1340'),
            put.accounts,
          );
          const added = chart.accounts.filter(
            (account) => account.account_code !== '1340',
          );
          assert.equal(added.length, 32);
          assert.equal(
            new Set(chart.accounts.map((account) => account.account_id)).size,
            33,
          );
          const active = new Map(
            added
              .filter((account) => account.active)
              .map((account) => [account.account_code, account.kind_role_id]),
          );
          assert.equal(active.size, 32);
          for (const [code, role] of Object.entries({
            '1100': 'receivable',
            '1200': 'inventory_asset',
            '2000': 'payable',
            '2350': 'customer_credit',
            '2400': 'accrued_liability',
            '4000': 'revenue',
            '5000': 'cost_of_sales',
            '5100': 'purchase_price_variance',
          }))
            assert.equal(
              active.get(code),
              'northstar.ledger:role.' + role,
              code,
            );
        }
        assert.equal(
          await holdsFor(pool, realm, principal, BOOKS_CONFIGURE, f.company),
          true,
          'the seat lost the books grant',
        );
      } finally {
        await browser.close();
      }
    },
    { drafts: true },
  );
});
