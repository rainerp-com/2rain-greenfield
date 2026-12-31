// postgres-suite: postgres-935 (estimate 120 s)
/**
 * OUTSIDE-1, E: the page of a rule, clicked on an installed application with a
 * real passkey in a real browser: an owner looks at what is due, writes the rule
 * down, signs it on Decisions; the worker's own login lists the record by the
 * database's clock; "Do not erase" is pressed from the company's own list of what
 * is due, and the rule is stopped. The record is as it was, to the last byte.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import pg from 'pg';

import { ERASING_SOURCE } from '../../packages/canonical-model/src/index.js';
import { erasingNight } from '../../packages/postgres-provider/src/erasing.js';
import {
  DONE,
  entity,
  erasingShop,
  JOB,
  NAME,
  PHONE,
  RULES,
  SHOP_CHANGES,
  STAGE,
} from '../helpers/erasing-world.js';
import type { Json } from '../helpers/outside-door-world.js';
import { oneListAway } from '../helpers/one-list-away.js';
import { roleReadsRelease, shop } from '../helpers/role-reads-fixture.js';
import { readyList } from '../helpers/source-lists.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import {
  launchStaffBrowser,
  ownerPageFor,
} from '../helpers/staff-browser-sign-in.js';
import { staffDocumentGateway } from '../helpers/staff-document-stock.js';
import { setStaffPart } from '../helpers/staff-parts.js';

const CHANGES: Parameters<typeof shop> = [
  ...SHOP_CHANGES,
  (now: Json) => readyList(ERASING_SOURCE)(now as never) as unknown as Json,
];

test('an owner signs how long jobs are kept, and holds one from the list', async () => {
  const { authored, said } = shop(...CHANGES);
  assert.equal(said, null);
  await withStaffBrowser(
    async (f) => {
      const { review, pool } = f;
      const { erpOrigin, tenantId, environmentId } = f.realm;
      assert.ok(review);
      const browser = await launchStaffBrowser(f);
      const worker = new pg.Pool({
        connectionString: review.databaseUrl('north_star_workflow_worker'),
        max: 1,
      });
      try {
        const { context, page } = await ownerPageFor(browser, f);
        const jobs = (erasingShop.storage.entities as Json[]).find(
          ({ entityId }) => entityId === entity(JOB),
        )! as {
          physicalTableName: string;
          columns: { canonicalFieldId: string; physicalName: string }[];
        };
        const column = (id: string) =>
          `"${jobs.columns.find((c) => c.canonicalFieldId === id)!.physicalName}"`;
        const table = `north_star_module."${jobs.physicalTableName}"`;
        const required = `northstar.app:field.${JOB}_value`;
        const {
          rows: [job],
        } = await pool.query<{ id: string }>(
          `INSERT INTO ${table} (tenant_id,environment_id,legal_entity_id,record_id,${[NAME, PHONE, STAGE, required].map(column).join(',')})
           VALUES ($1,$2,$3,gen_random_uuid(),'Old roof','555 0101',$4,1) RETURNING record_id AS id`,
          [tenantId, environmentId, f.company, DONE],
        );
        const client = await pool.connect();
        try {
          await client.query('BEGIN');
          await client.query('SET LOCAL session_replication_role = replica');
          await client.query(
            `INSERT INTO platform.trust_business_change_documents(tenant_id,environment_id,change_document_id,document_version,invocation_id,
               request_id,action_id,correlation_id,release_id,release_content_hash,record_type,record_id,revision,changes,
               execution_principal_kind,execution_principal_id,domain_event_id,outbox_id,recorded_at)
             VALUES ($1,$2,gen_random_uuid(),'northstar.business-change-document/v1',gen_random_uuid(),gen_random_uuid(),'t',gen_random_uuid(),
               gen_random_uuid(),repeat('0',64),$3,$4,1,$5,'HUMAN',gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),now()-interval '90 days')`,
            [
              tenantId,
              environmentId,
              entity(JOB),
              job!.id,
              JSON.stringify([
                {
                  fieldId: STAGE,
                  classification: 'INTERNAL',
                  oldState: { state: 'ABSENT' },
                  newState: {
                    state: 'VALUE',
                    representation: 'VALUE',
                    value: DONE,
                  },
                },
              ]),
            ],
          );
          await client.query('COMMIT');
        } finally {
          client.release();
        }
        const stored = async () =>
          (
            await pool.query<{ row: string }>(
              `SELECT x::text AS row FROM ${table} x WHERE record_id=$1`,
              [job!.id],
            )
          ).rows[0]!.row;
        const before = await stored();
        const rulePage = `${erpOrigin}/?${new URLSearchParams({ kept: RULES.jobs }).toString()}`;
        const press = (name: string) =>
          page.getByRole('button', { name, exact: true }).click();
        const says = (words: RegExp | string) =>
          page
            .locator('main, body')
            .filter({ hasText: words })
            .first()
            .waitFor();

        // Closed in the real sign-in until the installer stores the word.
        assert.equal((await page.goto(rulePage))!.status(), 404);
        await setStaffPart(f, 'open-kinds', 'eraseRules');
        await pool.query(
          "INSERT INTO platform.contact_realms VALUES ($1,$2,'https://door.test','door.test',gen_random_uuid())",
          [tenantId, environmentId],
        );
        await page.goto(rulePage);
        await says('Nothing is erased by this version.');
        await says('has not said how long backups stay');
        await pool.query(
          "INSERT INTO platform.erasing_settings(tenant_id,environment_id,backup_days,copy_place) VALUES ($1,$2,35,'/var/empty/erasing')",
          [tenantId, environmentId],
        );
        await review.activations();
        await page.goto(rulePage);
        await says('1 record is due today, and 0 more in the next 30 days.');
        const roof = page.getByRole('link', { name: 'Old roof' }).first();
        const recordPage = new URL(
          (await roof.getAttribute('href'))!,
          erpOrigin,
        ).href;
        await press('Write it down to sign');
        await says('Written down. Read it on Decisions');
        await page
          .getByRole('link', { name: /Read it on Decisions and confirm/u })
          .first()
          .click();
        await page
          .getByRole('button', { name: 'Find pending decisions' })
          .click();
        await page.getByRole('button', { name: /^eraseByRule · / }).click();
        await page.getByRole('button', { name: 'Review terms' }).click();
        await page.getByText('Say how long “Jobs” is kept').first().waitFor();
        const terms = await page.locator('body').innerText();
        for (const words of [
          'Nothing is erased by it',
          'Phone, Tasks: What',
          '30 days after it last came into the stage “Done”',
          'nobody else can approve, so this yes stands alone',
          'keep a copy for 35 days',
        ])
          assert.ok(terms.includes(words), `${words}: ${terms}`);
        await page
          .getByRole('button', { name: 'Confirm with passkey' })
          .click();
        await page
          .locator('p[role=status]')
          .filter({ hasText: /^Confirmed\. Decision reference/u })
          .waitFor();
        await review.activations();
        // On the tables as the installation made them, none is without an answer.
        assert.deepEqual(
          (await erasingNight(worker)).map(({ went }) => went),
          ['ran'],
        );
        await page.goto(rulePage);
        await says('1 record stands in its list; 0 would have gone.');

        // The company's own list of it, made of the shared catalogue.
        const list = (authored.surfaces as Json[]).find(
          (one) =>
            (one.list as Json | undefined)?.source !== undefined &&
            JSON.stringify(one.list).includes(ERASING_SOURCE),
        )!;
        await page.goto(
          `${erpOrigin}/?${new URLSearchParams({ surface: String(list.surfaceId), company: f.company }).toString()}`,
        );
        await says('Old roof');
        // Without one list, each in turn, no other day and no other word.
        const cookie = (await context.cookies(erpOrigin)).find(
          ({ name }) => name === '__Host-erp-session',
        );
        const { entry, queryGateway } = await staffDocumentGateway(
          f,
          cookie!.value,
          undefined,
          true,
        );
        const { asked } = await oneListAway({
          admin: pool,
          gateway: queryGateway,
          run: (work) => entry.run({}, (view) => work(view as never)),
          company: f.company,
        });
        assert.deepEqual(asked, ['northstar.erasing:source.due_to_go']);
        await page
          .getByRole('link', { name: 'Do not erase', exact: true })
          .first()
          .click();
        await page.getByLabel('Why').first().fill('The customer went to court');
        await press('Do not erase');
        await says('Nothing of this record goes until this is taken off.');
        await says('The customer went to court');
        await says('Not yet kept outside.');
        await page.goto(rulePage);
        await says('Stays: “Do not erase”');
        // None of them may go, and an owner takes that off again on the same page,
        // also when no rule holds any more.
        await page
          .getByLabel('Why none of the Jobs may go')
          .fill('An audit of the year');
        await press('Do not erase any of them');
        await says('None of them goes until this is taken off.');
        await says('An audit of the year');
        await press('Stop this rule now');
        await says('To start it again it is signed anew.');
        await page.goto(rulePage);
        const held = page.locator('[data-erasing-type-held]');
        await held.getByLabel('Why').fill('The audit is over');
        await held
          .getByRole('button', { name: 'Take it off the whole type' })
          .click();
        await says('Taken off. Each of them stands its seven days anew.');
        assert.equal(await held.count(), 0);
        // The page of the record itself leads to the press.
        await page.goto(
          `${erpOrigin}/?${new URLSearchParams({ kept: 'list' }).toString()}`,
        );
        await says('What is due to go');
        // The brake of the clock is let go where its link leads.
        await pool.query(
          `INSERT INTO platform.erasing_nights (tenant_id,environment_id,night_on,ran_at,outcome) VALUES ($1,$2,current_date+400,now()+interval '400 days','clock')`,
          [tenantId, environmentId],
        );
        await page.reload();
        await press('I looked: go on');
        await says('The nights go on.');
        assert.equal(await page.locator('[data-erasing-clock]').count(), 0);
        await page.goto(recordPage);
        await page.locator('[data-erasing-hold]').click();
        await says('The customer went to court');
        assert.equal(await stored(), before);
      } finally {
        await worker.end();
        await browser.close();
      }
    },
    {
      drafts: true,
      initial: { authored, compiled: roleReadsRelease(...CHANGES) } as never,
    },
  );
});
