// postgres-suite: postgres-753 (estimate 150 s)
/**
 * OUTSIDE-1, "the door", clicked with a real passkey in a real browser: an
 * owner looks at a page for people outside, reads on Decisions what goes out
 * and signs it; the staff worker opens it; another owner closes it with one
 * press. No page is served to anybody outside by it.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import type { Page } from '@playwright/test';

import { outsidePagesOf } from '../../packages/canonical-model/src/index.js';
import pg from 'pg';
import {
  CHANGES,
  NAME,
  PRICE,
  SIZE,
  storageOf,
  type Json,
} from '../helpers/outside-door-world.js';
import {
  jobStage,
  machinesView,
  SITE,
  viewIdOf,
} from '../helpers/outside-fixture.js';
import { looked, photo } from '../helpers/made-pictures.js';
import {
  lookedRound,
  PICTURES,
  putPicture,
} from '../helpers/outside-pictures-world.js';
import { outsidePictureLooks } from '../../packages/postgres-provider/src/outside-pictures.js';
import {
  entity,
  field,
  JOB,
  MACHINE,
  roleReadsRelease,
  shop,
} from '../helpers/role-reads-fixture.js';
import { scannerTypes } from '../helpers/scanner-keys.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import {
  enroll,
  launchStaffBrowser,
  ownerPageFor,
  passkeyDevice,
  signIn,
} from '../helpers/staff-browser-sign-in.js';
import { setStaffPart } from '../helpers/staff-parts.js';

const { machine: PICTURE } = PICTURES;
/** The machines as in the other tests, with one picture of each; and a page that
 * shows jobs, so that not all a door shows is on one page. */
const SHOWN: Parameters<typeof shop> = [
  {
    kind: 'declareCompanyLook',
    accent: 'plum',
    ground: 'warm',
    corners: 'square',
    rows: 'compact',
    mode: 'light',
  },
  ...CHANGES.flatMap((one) =>
    (one as Json).title === machinesView.title
      ? [
          { kind: 'changeSet', patches: PICTURE.members },
          { ...(one as Json), fields: [NAME, PRICE, SIZE, PICTURE.fieldId] },
        ]
      : [one],
  ),
  (now: Json) => ({
    kind: 'declareOutsideView',
    entity: entity(JOB),
    audience: 'everyone',
    title: 'Work we did',
    fields: [field(`${JOB}_name`)],
    stages: [jobStage(now, 'Done')],
  }),
  (now: Json) => ({
    kind: 'declareOutsidePage',
    audience: 'everyone',
    title: 'About us',
    parts: [`cards ${viewIdOf(now, 'Work we did')}`],
  }),
];

/** Each thing to press is large enough for a finger, wears the ring when the
 * keyboard is on it, and the keyboard comes to all of them in their order; and
 * the page is in the colours the company chose. */
const reached = async (page: Page) => {
  const all = await page.evaluate(() =>
    [...document.querySelectorAll('a,button,[tabindex="0"]')].map((one) => {
      const { width, height } = one.getBoundingClientRect();
      return { says: one.textContent, small: width < 44 || height < 44 };
    }),
  );
  assert.ok(all.length > 1);
  assert.deepEqual(
    all.filter(({ small }) => small),
    [],
  );
  await page.evaluate(() => {
    (document.activeElement as HTMLElement | null)?.blur();
    window.getSelection()?.removeAllRanges();
  });
  for (const { says } of all) {
    await page.keyboard.press('Tab');
    const [on, ring] = await page.evaluate(() => {
      const one = document.activeElement!;
      return [one.textContent, getComputedStyle(one).outlineStyle];
    });
    assert.deepEqual([on, ring], [says, 'solid']);
  }
  const looks = await page.evaluate(() => {
    const said = getComputedStyle(document.documentElement);
    return ['--accent', '--paper', '--r-lg', 'color-scheme'].map((one) =>
      said.getPropertyValue(one).trim(),
    );
  });
  assert.deepEqual(looks, ['#86357F', '#F8F4EC', '4px', 'light']);
};

test('one owner opens the pages with a passkey, another closes them with one press', async () => {
  const { authored } = shop(...SHOWN);
  const { pageId } = outsidePagesOf(authored).find(
    ({ title }) => title === 'Our machines',
  )!;
  await withStaffBrowser(
    async (f) => {
      const { review, pool } = f;
      const { identityOrigin, erpOrigin, tenantId, environmentId } = f.realm;
      assert.ok(review);
      const browser = await launchStaffBrowser(f);
      try {
        const { page } = await ownerPageFor(browser, f);
        const door = (on: Page) => on.locator('[data-outside-door]');
        const look = async (on: Page) => {
          await on.goto(
            `${erpOrigin}/?${new URLSearchParams({ outside: pageId, company: f.company }).toString()}`,
          );
          await on
            .getByRole('heading', { name: 'Machines for a day' })
            .waitFor();
        };
        const says = (on: Page, words: RegExp | string) =>
          door(on).filter({ hasText: words }).waitFor();
        const press = (on: Page, name: string) =>
          on.getByRole('button', { name, exact: true }).click();

        // Two machines in the table the installation made, one to be shown.
        const machines = (storageOf().entities as Json[]).find(
          ({ entityId }) => entityId === entity(MACHINE),
        )! as {
          physicalTableName: string;
          columns: { canonicalFieldId: string; physicalName: string }[];
        };
        const [name, site] = [NAME, SITE].map(
          (id) =>
            machines.columns.find((c) => c.canonicalFieldId === id)!
              .physicalName,
        );
        const digger = await pool.query<{ id: string }>(
          `INSERT INTO north_star_module."${machines.physicalTableName}" (tenant_id,environment_id,legal_entity_id,record_id,"${name!}","${site!}")
           VALUES ($1,$2,$3,gen_random_uuid(),'Digger',true),($1,$2,$3,gen_random_uuid(),'Not shown',false) RETURNING record_id AS id`,
          [tenantId, environmentId, f.company],
        );
        await putPicture(pool, f.realm, PICTURE, {
          record: digger.rows[0]!.id,
          bytes: photo(1200, 900, { turn: 6 }),
          scope: f.company,
          by: f.company,
        });
        /** The worker's own look, on its own login. */
        const cleaner = new pg.Pool({
          connectionString: review.databaseUrl('north_star_workflow_worker'),
          max: 1,
        });
        const makeSmall = () => lookedRound(pool, outsidePictureLooks(cleaner));

        const jobs = (storageOf().entities as Json[]).find(
          ({ entityId }) => entityId === entity(JOB),
        )!;
        /** As a change of their storage holds them. */
        const whileJobsAreHeld = async (work: () => Promise<void>) => {
          const client = await pool.connect();
          try {
            await client.query('BEGIN');
            await client.query(
              `LOCK TABLE north_star_module."${String(jobs.physicalTableName)}" IN ACCESS EXCLUSIVE MODE`,
            );
            await work();
          } finally {
            await client.query('ROLLBACK');
            client.release();
          }
        };

        // Without the installer's word the preview is what it was.
        await look(page);
        assert.equal(await door(page).count(), 0);
        await setStaffPart(f, 'open-kinds', 'outsideDoor');
        await look(page);
        await says(page, 'Closed. Nobody outside was ever shown these pages.');
        await reached(page);
        // A hand scanner whose code ends with Enter presses no button here.
        await page
          .getByRole('button', { name: 'Open for everyone', exact: true })
          .focus();
        await scannerTypes(page, 'CODE-12345');
        await page
          .getByRole('status')
          .filter({ hasText: '“CODE-12345” was not taken' })
          .waitFor();
        await says(page, 'Closed. Nobody outside was ever shown these pages.');
        assert.equal(await page.locator('main [data-scan-left]').count(), 0);
        await makeSmall();
        await look(page);
        await page.getByText('Not made yet').waitFor();
        await press(page, 'Open for everyone');
        await says(page, 'must first give it the number that is changed');
        await pool.query(
          "INSERT INTO platform.contact_realms VALUES ($1,$2,'https://door.test','door.test',gen_random_uuid())",
          [tenantId, environmentId],
        );
        await press(page, 'Open for everyone');
        await says(page, 'still being checked');
        await review.activations();
        await press(page, 'Open for everyone');
        await says(page, 'Written down.');

        await page
          .getByRole('link', { name: /Read it on Decisions and confirm/u })
          .click();
        await page
          .getByRole('button', { name: 'Find pending decisions' })
          .click();
        await page.getByRole('button', { name: /^openOutside · / }).click();
        await page.getByRole('button', { name: 'Review terms' }).click();
        await page
          .getByText('Show this company’s pages to everyone on the internet')
          .first()
          .waitFor();
        const terms = await page.locator('body').innerText();
        for (const words of [
          '“Our machines”',
          'Size (Large, Small)',
          'Sell price in “What we rent”',
          'Site picture (the picture, as a small copy without place and device)',
        ])
          assert.ok(terms.includes(words), `${words}: ${terms}`);
        // Beside what is signed, and no part of it.
        assert.match(
          await page.locator('[data-outside-counted]').innerText(),
          /^Records that go out now with this yes: (?:“What we rent” 1, “Work we did” 0|“Work we did” 0, “What we rent” 1)\. .*not part of what you sign\.$/u,
        );
        // Somebody holds the jobs: the terms come all the same.
        await whileJobsAreHeld(async () => {
          await page.getByRole('button', { name: 'Review terms' }).click();
          await page
            .locator('[data-outside-counted]')
            .filter({ hasText: 'is not known now' })
            .waitFor();
          const same = await page.locator('body').innerText();
          assert.ok(same.includes('Sell price in “What we rent”'), same);
        });
        await page.getByRole('button', { name: 'Review terms' }).click();
        await page
          .locator('[data-outside-counted]')
          .filter({ hasText: /“What we rent” 1/u })
          .waitFor();
        await page
          .getByRole('button', { name: 'Confirm with passkey' })
          .click();
        await page
          .locator('p[role=status]')
          .filter({ hasText: /^Confirmed\. Decision reference/u })
          .waitFor();
        // Signed, and not yet applied: the owner sees what will go out.
        await makeSmall();
        await look(page);
        const image = page.getByRole('img', { name: 'Digger' });
        assert.deepEqual(
          await image.evaluate(async (one: HTMLImageElement) => {
            one.loading = 'eager';
            await one.decode();
            return [one.naturalWidth, one.naturalHeight];
          }),
          [600, 800],
        );
        await says(page, 'Closed.');
        await review.activations();
        await look(page);
        await says(page, /These pages are open: opened by Pilot owner on/u);
        await says(page, /Records that go out now: [^.]*“What we rent” 1/u);
        await whileJobsAreHeld(async () => {
          await look(page);
          await says(page, /These pages are open: opened by Pilot owner on/u);
          await says(page, 'How many records go out is not known now.');
          await door(page)
            .getByRole('button', { name: 'Close now', exact: true })
            .waitFor();
          assert.equal(
            await door(page)
              .filter({ hasText: /“Work we did”|“What we rent”/u })
              .count(),
            0,
          );
        });
        // The visitor's login, on the tables as the installation made them. No
        // process of the product uses it.
        const visitor = new pg.Client(review.databaseUrl('north_star_visitor'));
        await visitor.connect();
        try {
          const { rows: doors } = await pool.query<{ id: string }>(
            "SELECT door_id AS id FROM platform.outside_doors WHERE state='live'",
          );
          const { rows } = await visitor.query<{
            seen: { records: { fields: { value: unknown }[] }[] };
          }>('SELECT platform.outside_records($1,$2,NULL) AS seen', [
            doors[0]!.id,
            viewIdOf(authored, 'What we rent'),
          ]);
          assert.deepEqual(
            rows[0]!.seen.records.map(({ fields }) => fields[0]!.value),
            ['Digger'],
          );
          const { rows: small } = await visitor.query<{ copy: Buffer }>(
            'SELECT platform.outside_picture($1,$2,$3,$4) AS copy',
            [
              doors[0]!.id,
              viewIdOf(authored, 'What we rent'),
              digger.rows[0]!.id,
              PICTURE.name,
            ],
          );
          assert.deepEqual(looked(small[0]!.copy).height, 800);
        } finally {
          await cleaner.end();
          await visitor.end();
        }
        await page.goto(identityOrigin + '/staff');
        assert.match(
          await page.locator('[data-outside-holder]').innerText(),
          /^Pilot owner \(Staff ID .*\) opened the pages for everyone of company .*closes with this account\.$/u,
        );

        // A second person, who is made an owner as well.
        await page
          .getByLabel('Staff name', { exact: true })
          .fill('Second person');
        await page
          .getByLabel('Verified recovery contact')
          .fill('attended handoff');
        await page.getByRole('button', { name: 'Invite staff member' }).click();
        const link = await page.getByLabel('Enrollment link').inputValue();
        const seated = await pool.query(
          `INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id)
           SELECT $1,$2,gen_random_uuid(),s.principal_id,r.role_id
             FROM platform.staff_accounts s JOIN platform.current_policy_roles r USING (tenant_id,environment_id)
            WHERE (s.tenant_id,s.environment_id,s.display_name,r.role_key)=($1,$2,'Second person','staff-owner')`,
          [tenantId, environmentId],
        );
        assert.equal(seated.rowCount, 1);
        const context = await browser.newContext();
        const other = await context.newPage();
        other.setDefaultTimeout(15000);
        await passkeyDevice(context, other);
        await enroll(other, f, link.split('#invite=')[1]!);
        await signIn(other, f);
        await look(other);
        await says(other, 'opened by Pilot owner');
        await press(other, 'Close now');
        await says(other, /^Closed by Second person on/u);
        await look(page);
        await says(page, /^Closed by Second person on/u);
        await page.goto(identityOrigin + '/staff');
        assert.equal(await page.locator('[data-outside-holder]').count(), 0);
      } finally {
        await browser.close();
      }
    },
    {
      drafts: true,
      initial: {
        authored,
        compiled: roleReadsRelease(...SHOWN),
      } as never,
    },
  );
});
