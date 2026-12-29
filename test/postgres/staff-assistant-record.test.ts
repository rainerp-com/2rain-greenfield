// postgres-suite: postgres-422 (estimate 179 s)
import '../helpers/use-orders-design.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import type { Page } from '@playwright/test';
import { csrf } from '../../apps/api/src/staff-protocol.js';
import type { DraftingModel } from '../../packages/customization/src/index.js';
import {
  asSelection,
  selectionModel,
  type TypedDocument,
} from '../helpers/new-record-proposal.js';
import {
  withStaffBrowser,
  type BrowserStaffFixture,
} from '../helpers/staff-browser-fixture.js';
import {
  launchStaffBrowser,
  ownerPageFor,
} from '../helpers/staff-browser-sign-in.js';
import {
  previewPaths,
  staffPreviewSnapshot,
} from '../helpers/staff-builder-preview.js';
import { field, transport } from '../helpers/staff-preview-client.js';

const ns = 'northstar.app:';
const PARTY = ns + 'entity.party';
/** Every choice of the form a new record can combine; the names are examples. */
const VISITS: TypedDocument = {
  label: 'Visits',
  fieldType: 'exactDecimal',
  document: {
    linesLabel: 'Visit lines',
    valueLabel: 'Quantity',
    columns: [
      { label: 'Charge', format: 'money' },
      { label: 'Zone', format: 'shortCode' },
    ],
    headerReference: { target: PARTY, label: 'Customer' },
    reference: { target: ns + 'entity.item', label: 'Product' },
    stock: 'demandAndTakeWithCost',
    stockLimitLabel: 'Most per slip',
    openApproval: true,
    recordCost: true,
    timeEntries: true,
    invoice: {
      label: 'Visit invoice',
      amountLabel: 'Charge',
      prefix: 'VI',
      receipt: {
        label: 'Visit payment',
        prefix: 'VP',
        applicationLabel: 'Visit payment allocation',
      },
    },
  },
};
/** The same choices as a person types them and presses Preview record. */
function typedForm(base: string, handle: string, typed: TypedDocument) {
  const { document: d } = typed;
  const { invoice } = d;
  return new URLSearchParams({
    _csrf: csrf(handle),
    previewBase: base,
    previewLabel: typed.label,
    previewType: typed.fieldType,
    previewLines: d.linesLabel,
    previewValue: d.valueLabel,
    previewHeaderLink: d.headerReference!.target,
    previewHeaderLinkLabel: d.headerReference!.label,
    previewLink: d.reference!.target,
    previewLinkLabel: d.reference!.label,
    ...Object.fromEntries(
      d.columns!.flatMap(({ label, format }, i) => [
        [`previewColumn${String(i + 1)}`, label],
        [`previewFormat${String(i + 1)}`, format],
      ]),
    ),
    previewStock: String(d.stock),
    previewStockLimit: d.stockLimitLabel!,
    previewOpenApproval: 'yes',
    previewRecordCost: 'yes',
    previewTimeEntries: 'yes',
    previewInvoice: invoice!.label,
    previewInvoiceAmount: invoice!.amountLabel,
    previewInvoicePrefix: invoice!.prefix,
    previewInvoiceReceipt: invoice!.receipt!.label,
    previewInvoiceReceiptPrefix: invoice!.receipt!.prefix,
    previewInvoiceApplication: invoice!.receipt!.applicationLabel,
  });
}

const saved = async (f: BrowserStaffFixture) =>
  (
    await f.pool.query<{ payload: string; channel: string }>(
      `SELECT convert_from(payload,'UTF8') AS payload, channel
         FROM platform.customization_patches
        WHERE tenant_id=$1 AND environment_id=$2 AND authored_by IS NOT NULL
        ORDER BY created_at`,
      [f.realm.tenantId, f.realm.environmentId],
    )
  ).rows;

async function ask(page: Page, words: string) {
  await page
    .getByText('Describe a new record with lines', { exact: true })
    .click();
  await page.getByLabel('What should the record keep track of?').fill(words);
  const answer = page.waitForResponse(
    (response) => response.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Fill in the form' }).click();
  return (await answer).status();
}

test('the assistant fills in the new record form; only the person previews and saves it, with the bytes of the same choices typed by hand', async () => {
  const turns: Parameters<DraftingModel['next']>[0][] = [];
  let model: DraftingModel = selectionModel([asSelection(VISITS)], turns);
  await withStaffBrowser(
    async (f) => {
      const browser = await launchStaffBrowser(f);
      try {
        const { context, page } = await ownerPageFor(browser, f);
        const handle = (await context.cookies(f.realm.erpOrigin)).find(
          (cookie) => cookie.name === '__Host-erp-session',
        )!.value;
        const visit = transport(f, handle);
        const { builder } = previewPaths(f);
        const open = async () => {
          await page.goto(f.realm.erpOrigin + builder);
        };
        const words = 'Visits to customers, with parts, time and an invoice';

        // 1. One sentence fills in the form. Nothing is stored and the page
        // has no Save, although every choice is one the form accepts.
        await open();
        const before = await staffPreviewSnapshot(f);
        assert.equal(await ask(page, words), 200, 'the assistant was refused');
        assert.equal(turns.length, 1);
        await page
          .getByRole('heading', { name: 'The assistant filled in the form' })
          .waitFor();
        assert.equal(
          await page.locator('[name=previewSave]').count(),
          0,
          'a proposal nobody previewed can be saved',
        );
        assert.equal(
          await page.getByRole('button', { name: 'Save draft' }).count(),
          0,
        );
        assert.deepEqual(await staffPreviewSnapshot(f), before);
        // What the model was told: the words and names, never a record.
        const told = JSON.stringify(turns[0]);
        assert.match(told, /Visits to customers/u);
        assert.ok(told.includes(PARTY));
        assert.doesNotMatch(told, /North depot/u);

        // 2. The person presses the form's own Preview with nothing changed:
        // the token covers the exact change, so it equals the one the same
        // choices typed by hand get.
        await page.getByRole('button', { name: 'Preview record' }).click();
        const token = await page
          .locator('[name=previewSave]')
          .getAttribute('value');
        const plain = await visit(builder);
        const base = field(plain.html, 'previewBase');
        const hand = await visit(builder, typedForm(base, handle, VISITS));
        assert.equal(hand.status, 200, 'the typed form was refused');
        assert.equal(
          token,
          field(hand.html, 'previewSave'),
          'the assistant and the typed form preview different changes',
        );

        // 3. Save the proposal, then the typed one: the same stored bytes.
        // It compiles before it answers: the wait staff-builder-preview.ts gives it.
        await page
          .getByRole('button', { name: 'Save draft' })
          .click({ timeout: 90_000 });
        await page.getByRole('button', { name: 'Send for review' }).waitFor();
        const first = await saved(f);
        assert.equal(first.length, 1);
        const typed = typedForm(base, handle, VISITS);
        typed.set('previewSave', field(hand.html, 'previewSave'));
        const again = await visit(builder, typed);
        assert.equal(again.status, 200);
        assert.match(again.html, /FIELD_DRAFT_REUSED/u);
        assert.deepEqual(await saved(f), first, 'the saved bytes differ');
        assert.equal(first[0]!.channel, 'visualBuilder');
        for (const kind of [
          'addTimeEntries',
          'requireApproval',
          'declareJournalCostObject',
          'declareOpenItemApplication',
        ])
          assert.ok(first[0]!.payload.includes(`"${kind}"`), kind);

        // 4. The person changes a name before previewing: that is what is
        // previewed, not the proposal.
        await open();
        assert.equal(await ask(page, words), 200);
        await page.getByLabel('Record type name').first().fill('Callouts');
        await page.getByRole('button', { name: 'Preview record' }).click();
        await page.getByRole('heading', { name: 'Callouts' }).waitFor();

        // 5. A request that also tries to save is refused outright.
        const forced = await visit(
          builder,
          new URLSearchParams({
            _csrf: csrf(handle),
            previewBase: base,
            previewAsk: words,
            previewSave: token!,
          }),
        );
        assert.equal(forced.status, 400);

        const asked = turns.length;
        const stale = await visit(
          builder,
          new URLSearchParams({
            _csrf: csrf(handle),
            previewBase: 'f'.repeat(64),
            previewAsk: words,
          }),
        );
        assert.equal(stale.status, 409, 'a stale page asked the model');
        assert.equal(turns.length, asked);

        // 6. The model fails: a plain sentence, the form still works.
        const askAs = (request: string) =>
          visit(
            builder,
            new URLSearchParams({
              _csrf: csrf(handle),
              previewBase: base,
              previewAsk: request,
            }),
          );
        model = {
          modelId: 'failing',
          next: () => Promise.reject(new Error('secret provider detail')),
        };
        const failed = await askAs(words);
        assert.equal(failed.status, 503);
        assert.match(failed.html, /The assistant is not available right now/u);
        assert.doesNotMatch(failed.html, /secret provider detail/u);

        // 7. The right to read customers ends while the model answers: the
        // page was read under rights that no longer hold, so it is refused.
        const customers = (revoked: boolean) =>
          f.pool.query(
            `UPDATE platform.current_policy_permission_grants g
                SET revoked_at = CASE WHEN $3 THEN clock_timestamp() END
               FROM platform.current_policy_roles r
              WHERE (r.tenant_id,r.environment_id,r.role_id)=(g.tenant_id,g.environment_id,g.role_id)
                AND g.tenant_id=$1 AND g.environment_id=$2
                AND g.permission_id ~ ':permission\\.party_'`,
            [f.realm.tenantId, f.realm.environmentId, revoked],
          );
        const scripted = selectionModel([asSelection(VISITS)], turns);
        model = {
          modelId: 'slow',
          next: async (turn) => {
            assert.ok((await customers(true)).rowCount! > 0);
            return scripted.next(turn);
          },
        };
        const late = await askAs(words);
        assert.equal(late.status, 409, 'an ended right was honoured');
        assert.doesNotMatch(late.html, /name="previewSave"/u);

        // 8. Without that right the model is not told of customers, and a
        // model that names them anyway is refused.
        const from = turns.length;
        model = selectionModel([asSelection(VISITS)], turns);
        const reopened = await visit(builder);
        const refused = await visit(
          builder,
          new URLSearchParams({
            _csrf: csrf(handle),
            previewBase: field(reopened.html, 'previewBase'),
            previewAsk: words,
          }),
        );
        assert.equal(
          refused.status,
          422,
          'the assistant filled in a link the person may not read',
        );
        assert.match(
          refused.html,
          /The assistant did not find choices this form accepts/u,
        );
        assert.equal(turns.length - from, 3, 'one answer and two repairs');
        assert.ok(!turns[from]!.system.includes(PARTY));
        assert.ok(!JSON.stringify(turns[from]!.tools).includes(PARTY));
        assert.deepEqual(await saved(f), first);
      } finally {
        await browser.close();
      }
    },
    { drafts: true, assistantModel: () => Promise.resolve(model) },
  );
});
