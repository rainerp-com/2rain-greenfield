// postgres-suite: postgres-189 (estimate 330 s)
import test from 'node:test';
import assert from 'node:assert/strict';
import { assertDebts, DebtLedger } from '../helpers/from-blank-debts.js';
import { phaseClock } from '../helpers/from-blank-journey.js';
import {
  assertBrowserOnly,
  clickFirstLocation,
  clickProductAndParties,
} from '../helpers/owner-clicks-journey.js';
import {
  COMPILE_WAIT,
  ownerClicks,
  type OwnerClicks,
} from '../helpers/owner-clicks.js';
import {
  approveOnDecisions,
  assertOwnApprovals,
  clickRecordDesign,
  openBuilder,
  openDecisionsFromCustomize,
  waitUntilLive,
} from '../helpers/owner-clicks-designs.js';
import { MONEY_FORMAT } from '../helpers/owner-clicks-purchase-designs.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import {
  launchStaffBrowser,
  ownerPageFor,
} from '../helpers/staff-browser-sign-in.js';
import {
  startStaffWorkerProcess,
  type StaffWorkerProcess,
} from '../helpers/staff-worker-process.js';

const DECIMAL = 'Decimal (up to 20 whole digits and 9 decimal places)';
const DESIGN = 'Work paper: document template';
/** Words a person types that would run if the page or paper trusted them. */
const TYPED = '<img src=x onerror=alert(1)> ${7*7}';

// OWNER-PRINT-1, by the rules of owner-clicks-sale: from a blank company,
// through the deployed staff ERP, identity and worker processes, the owner
// alone clicks a record type with lines, saves a record, opens Design a
// document on that record, chooses the fields, line columns, totals and words
// it prints, reads the result with that record's own values, saves, sends for
// review, approves and sees it live. The page's request log matches the ERP
// listener's one for one.
//
// Then the one step the journey cannot take is measured, not hidden: no
// signed-in person holds a file permission, so the record's Files panel
// refuses and nobody can make or download the copy. The record of this packet
// lists the decision it needs; when that lands, the last assertions fail and
// are replaced by the download.
test('an owner alone designs, previews and publishes a document by clicking', async (t) => {
  const clock = phaseClock();
  const debts = new DebtLedger();
  const requests: { method: string; path: string }[] = [];
  let clicks: OwnerClicks | undefined;
  let worker: StaffWorkerProcess | undefined;
  try {
    await withStaffBrowser(
      async (f) => {
        const { realm } = f;
        worker = startStaffWorkerProcess(f);
        const browser = await launchStaffBrowser(f);
        f.review!.onClose(() => browser.close());
        const { page } = await ownerPageFor(browser, f);
        const o = (clicks = ownerClicks(
          page,
          realm.erpOrigin,
          realm.identityOrigin,
        ));
        requests.splice(0);
        await o.watch();
        await clickFirstLocation(o);
        const publish = async (title: string) => {
          await openDecisionsFromCustomize(o, title);
          await approveOnDecisions(page, title, true);
          await waitUntilLive(o, title, 'Job sheets');
        };
        await publish(
          await clickRecordDesign(o, {
            name: 'Job sheets',
            title: 'Job sheets: new record type and 4 more changes',
            header: { type: 'Party', name: 'Customer' },
            lines: 'Entries',
            value: 'Requested',
            valueType: DECIMAL,
            columns: [['Charge', MONEY_FORMAT]],
            line: { type: 'Item', name: 'Product' },
          }),
        );
        clock.mark('record type live');

        await clickProductAndParties(o, [['C-01', 'Customer A']]);
        await o.sidebar('Job sheets');
        await o.press('New');
        await o.fill('Name', 'Job 1');
        await o.fill('Currency', 'CAD');
        await o.choose('Location', 'North', 'North depot');
        await o.choose('Customer', 'Customer', 'Customer A');
        const lines = [
          ['First', '6', '33.06'],
          [TYPED, '0.5', '0.1'],
          ['Third', '1.25', '1000'],
        ] as const;
        for (const [index, [words, quantity, charge]] of lines.entries()) {
          const line = 'Line ' + String(index + 1) + ' ';
          if (index) await o.press('Add line');
          await o.fill(line + 'description', words);
          await o.fill(line + 'requested', quantity);
          await o.fill(line + 'charge', charge);
          await o.choose(line + 'product', 'Seal', 'Seal kit');
        }
        await o.press('Save draft');
        assert.equal(await o.heading(), 'Job 1');

        // The design, from the record itself.
        await o.press('Design a document');
        assert.equal(await o.heading(), 'Document design for Job sheets');
        await o.fill('Template name', 'Work paper');
        await o.fill('Document kind', 'Work order');
        await o.fill('Issued number', 'Name');
        await o.fill('Heading', 'Work done');
        await o.fill('Text', 'Thank you. ' + TYPED);
        await o.fill('Field 1', 'Name');
        await o.fill('Field 2', 'Currency');
        await o.fill('Table heading', 'Entries');
        await o.fill('Column 1', 'Entries · Description');
        await o.fill('Column 2', 'Entries · Requested');
        await o.fill('Column 3', 'Entries · Charge');
        await o.tick('Add up column 2');
        await o.tick('Add up column 3');
        await o.fill('Closing text', 'Due in 30 days.');
        await o.press('Preview document');
        const shown = page.locator('[data-document-design-preview]');
        const text = (await shown.innerText()).replace(/\s+/gu, ' ');
        // The company's name, the chosen words and fields, and no other.
        assert.equal(
          text.split(' Entries ')[0],
          'Default legal entity Work done Thank you. ' +
            TYPED +
            ' Name: Job 1 Currency: CAD',
        );
        assert.match(text, /Due in 30 days\.$/u);
        // The lines in the record's order, and the exact totals.
        assert.deepEqual(await o.table(), {
          columns: ['Description', 'Requested', 'Charge'],
          rows: [
            ['First', '6', '33.06'],
            [TYPED, '0.5', '0.10'],
            ['Third', '1.25', '1,000.00'],
          ],
        });
        assert.deepEqual(await shown.locator('tfoot td').allInnerTexts(), [
          'Total',
          '7.75',
          '1,033.16',
        ]);
        // What a person typed is words on the page, never markup.
        assert.equal(await shown.locator('img, script').count(), 0);
        // The choices are kept when the owner goes back to change them.
        await o.press('Change the design');
        await o.fill('Heading', 'Work completed');
        await o.press('Preview document');
        assert.match(await o.text(), /Work completed/u);
        await o.press('Save draft', COMPILE_WAIT);
        assert.match(await o.text(), /Draft saved for review\./u);
        await o.press('Send for review');
        assert.match(await o.text(), /Sent for review\./u);
        clock.mark('document designed');
        await openBuilder(o);
        for (const deadline = Date.now() + 180_000; ;) {
          const line = await o.requestLine(DESIGN);
          if (/: Ready on Decisions/u.test(line ?? '')) break;
          assert.doesNotMatch(line ?? '', /Refused: /u);
          assert.ok(Date.now() < deadline, DESIGN + ' not prepared: ' + line);
          await new Promise((resolve) => setTimeout(resolve, 1000));
        }
        await publish(DESIGN);
        await assertOwnApprovals(f.pool, realm, 2);
        clock.mark('document live');

        // Open the design again: the published one, ready to change.
        await o.sidebar('Job sheets');
        await o.open('Job 1');
        await o.press('Design a document');
        await o.press('Change Work paper');
        assert.equal(
          await page.getByLabel('Heading', { exact: true }).inputValue(),
          'Work completed',
        );
        await o.press('Back to record');
        o.assertClean('during the document journey');
        assertBrowserOnly(requests, o.takeRequests(), o.aborted());
        o.stop();

        // THE STOP, measured: the record offers the published document, and
        // the file service refuses the owner, who holds no file permission.
        await page.locator('details[data-documents] > summary').click();
        await page
          .locator('[data-document-generate]')
          .filter({ hasText: 'Work paper' })
          .waitFor();
        await page
          .locator('[data-documents-status]')
          .filter({ hasText: 'Files are unavailable for this record.' })
          .waitFor();
        const { rows } = await f.pool.query<{ held: number }>(
          `SELECT count(*)::int AS held FROM platform.current_policy_permission_grants
            WHERE permission_id LIKE 'northstar.documents:%'
               OR permission_id LIKE '%:permission.document_attach_%'`,
        );
        assert.deepEqual(rows, [{ held: 0 }], 'a file permission is now held');
      },
      {
        drafts: true,
        blank: true,
        deployed: true,
        debts,
        onErpRequest: ({ method, path }) => {
          requests.push({ method, path });
        },
      },
    );
  } catch (error) {
    t.diagnostic('staff worker: ' + (worker?.output() ?? ''));
    if (error instanceof Error)
      error.message +=
        '\nphases so far: ' +
        JSON.stringify(clock.seconds) +
        '\nlast clicked steps:\n' +
        (clicks?.trace() ?? []).join('\n');
    throw error;
  }
  t.diagnostic(JSON.stringify(clock.seconds));
  t.diagnostic('slowest steps: ' + JSON.stringify(clicks?.slowest()));
  assertDebts(debts, {
    operatorInstallsTenantWithCompany: 1,
    operatorInvitesFirstOwner: 1,
  });
});
