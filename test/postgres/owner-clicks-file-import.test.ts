// postgres-suite: postgres-composed-advancement
// AI-IMPORT-S1, clicked: against the deployed staff ERP, identity and worker
// processes, the owner of a blank company uploads a file of locations, adds
// the column that has no field through draft, review and go-live, imports the
// file, and imports it again.
import test from 'node:test';
import assert from 'node:assert/strict';
import { assertDebts, DebtLedger } from '../helpers/from-blank-debts.js';
import {
  assertBrowserOnly,
  clickFirstLocation,
} from '../helpers/owner-clicks-journey.js';
import {
  COMPILE_WAIT,
  ownerClicks,
  type OwnerClicks,
} from '../helpers/owner-clicks.js';
import { approveOnDecisions } from '../helpers/owner-clicks-designs.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import {
  launchStaffBrowser,
  ownerPageFor,
} from '../helpers/staff-browser-sign-in.js';
import {
  startStaffWorkerProcess,
  type StaffWorkerProcess,
} from '../helpers/staff-worker-process.js';

const FILE = [
  'Code,Name,Type,Gate code,Docks',
  'EAST,"East yard, rear",Store,A-17,4',
  'WEST,West yard,Warehouse,B-02,12',
  '',
].join('\r\n');

test('the owner clicks a file in: a missing column becomes a reviewed field, then the rows are added once', async (t) => {
  const debts = new DebtLedger();
  const requests: { method: string; path: string }[] = [];
  let clicks: OwnerClicks | undefined;
  let worker: StaffWorkerProcess | undefined;
  try {
    await withStaffBrowser(
      async (f) => {
        worker = startStaffWorkerProcess(f);
        const browser = await launchStaffBrowser(f);
        f.review!.onClose(() => browser.close());
        const { page } = await ownerPageFor(browser, f);
        const o = (clicks = ownerClicks(
          page,
          f.realm.erpOrigin,
          f.realm.identityOrigin,
        ));
        requests.splice(0);
        await o.watch();
        await clickFirstLocation(o);
        const upload = async () => {
          await o.home();
          await o.sidebar('Locations');
          await o.press('Import from a file');
          assert.equal(await o.heading(), 'Import Locations from a file');
          await page.getByLabel('CSV file').setInputFiles({
            name: 'yards.csv',
            mimeType: 'text/csv',
            buffer: Buffer.from(FILE),
          });
          await o.press('Read the file');
        };

        await upload();
        const read = await o.text();
        assert.match(read, /Proposed: Gate code, text/u);
        assert.match(read, /Proposed: Docks, whole number/u);
        // One column becomes a field; the other the owner leaves out.
        await o.press('Preview new field Gate code');
        assert.match(
          await o.text(),
          /Add Gate code as optional text on Locations?\./u,
        );
        await o.press('Save draft', COMPILE_WAIT);
        assert.match(await o.text(), /Draft saved for review/u);
        await o.press('Send for review');
        assert.match(await o.text(), /Sent for review/u);
        await o.open('Decisions');
        await approveOnDecisions(page, 'New field Gate code', true);

        // Live once the same column finds its field, with nothing chosen.
        const gate = page.getByLabel('Gate code', { exact: true });
        for (const deadline = Date.now() + 120_000; ;) {
          await upload();
          if (
            (await gate.locator('option:checked').innerText()) === 'Gate code'
          )
            break;
          assert.ok(Date.now() < deadline, 'the field did not go live');
          await page.waitForTimeout(3000);
        }
        await o.press('Check the file');
        const checked = await o.text();
        assert.match(checked, /Ready to add 2 records/u, checked);
        assert.match(checked, /Columns left out Docks/u, checked);
        const company = await page
          .locator('[data-import-company] strong')
          .innerText();
        await o.press('Add 2 records to ' + company);
        assert.match(await o.text(), /Added 2 records/u);
        await o.press('Open the list');
        await o.open('EAST');
        const record = await o.text();
        assert.match(record, /East yard, rear/u);
        assert.match(record, /Gate code A-17/u, record);

        await upload();
        await o.press('Check the file');
        const again = await o.text();
        assert.match(again, /Nothing to add/u, again);
        assert.match(again, /not added again 2 \(rows 2, 3\)/u, again);
        const { rows } = await f.pool.query<{ n: number }>(
          `SELECT count(*)::int AS n FROM north_star_module.${f.locationTable}
            WHERE tenant_id=$1 AND environment_id=$2 AND archived_at IS NULL`,
          [f.realm.tenantId, f.realm.environmentId],
        );
        assert.equal(rows[0]!.n, 3, 'the first location and the two rows');
        o.assertClean('for the owner');
        assertBrowserOnly(requests, o.takeRequests(), o.aborted());
        o.stop();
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
    t.diagnostic('staff worker: ' + (worker?.output().slice(-3000) ?? ''));
    if (error instanceof Error)
      error.message +=
        '\nlast clicked steps:\n' + (clicks?.trace() ?? []).join('\n');
    throw error;
  }
  t.diagnostic('slowest steps: ' + JSON.stringify(clicks?.slowest()));
  assertDebts(debts, {
    operatorInstallsTenantWithCompany: 1,
    operatorInvitesFirstOwner: 1,
  });
});
