/**
 * READ-SCOPE-1: the clicks of the technician, apart from the company they are
 * made in, so that both can be run alone.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import { clicksOn } from './happened-world.js';
import {
  field,
  hide,
  JOB,
  MACHINE,
  ownJobs,
  PRICE,
  relation,
  roleReadsRelease,
  TASK,
  TECHNICIAN,
  VISIT,
} from './role-reads-fixture.js';
import { roleReadsWorld } from './role-reads-world.js';

const RATE = field(`${TASK}_rate`);
const CHOICES = [hide(MACHINE, PRICE), hide(TASK, RATE), ownJobs];
const FIGURES = /731\.25|168\.75/u;

export async function technicianShop() {
  const w = await roleReadsWorld('role-reads-clicks', ...CHOICES);
  const machine = await w.made(MACHINE, {
    name: 'Loader',
    purchase_price: '731.25',
    sell_price: '900',
    remark: 'In the yard',
  });
  const job = async (name: string, value: string, technician: string) => {
    const id = await w.made(JOB, { name, value }, { machine, technician });
    await w.made(
      TASK,
      { line_number: '1', what: `Task of ${name}`, hours: '2', rate: '417.35' },
      { parent: id },
    );
    return {
      id,
      visit: await w.made(VISIT, { name: `Visit ${value}` }, { job: id }),
    };
  };
  const his = await job('Alpha', '200', w.ben.worker);
  const hers = await job('Bravo', '3000', w.ana.worker);
  // The demo's own scanner, so that files can be added.
  await w.admin.query(
    `ALTER DATABASE ${new URL(w.world.databaseUrl).pathname.slice(1)} SET north_star.isolated_document_demo = 'on'`,
  );
  const app = await startComposedApplication({
    databaseUrl: w.world.databaseUrl,
    documentDemoScanner: true,
    port: 0,
    tenantSlug: w.world.tenantSlug,
    compiledApplication: roleReadsRelease(...CHOICES),
  });
  return {
    w,
    machine,
    his,
    hers,
    baseUrl: app.baseUrl,
    end: () => app.close(),
  };
}

export async function technicianClicks({
  w,
  machine,
  his,
  hers,
  baseUrl,
}: Awaited<ReturnType<typeof technicianShop>>) {
  // The second start of the application gave the demo roles their own names.
  await w.roleKey(w.ben, TECHNICIAN);
  const { o, page, close } = await clicksOn(baseUrl);
  const at = (surface: string, more: Record<string, string> = {}) => {
    const local = surface.replace(/_(?:list|detail|form)$/u, '');
    const query = surface.endsWith('_list') ? `${local}_list` : `${local}_get`;
    return `${baseUrl}/?${new URLSearchParams({
      surface: `${NS}:surface.${surface}`,
      [`${NS}:parameter.${query}_legal_entity_scope`]: COMPANY,
      ...more,
    }).toString()}`;
  };
  const signIn = (actor: 'manager' | 'buyer') =>
    page
      .context()
      .addCookies([
        { name: 'northstar-demo-actor', value: actor, url: baseUrl },
      ]);
  /** What stands around a figure on the page as it was sent, or nothing. */
  const leak = async () =>
    /.{0,160}(?:731\.25|168\.75).{0,80}/su.exec(await page.content())?.[0] ??
    null;
  const html = () => page.content();
  try {
    // The owner's pages show the figures, so that their absence means something.
    await o.visit(at(`${MACHINE}_detail`, { record: machine }));
    assert.match(await html(), /731\.25/u);

    await signIn('buyer');
    await o.visit(at(`${MACHINE}_list`));
    assert.match(await o.text(), /Loader/u);
    assert.equal(await leak(), null);
    assert.match(
      await page.locator('[data-withheld-fields]').innerText(),
      /Purchase price, Margin: not shown for your role\./u,
    );
    // A list the company built offers no download; its address gives none.
    const file = await page
      .context()
      .request.get(at(`${MACHINE}_list`, { export: 'csv' }));
    assert.doesNotMatch(await file.text(), FIGURES);

    // The record: neither the price, nor a total over everybody's jobs.
    await o.open('Loader');
    assert.equal(await leak(), null);
    assert.match(
      await page.locator('[data-withheld-fields]').innerText(),
      /not shown for your role/u,
    );
    // An address that sorts by the hidden price tells nothing.
    const sorted = await page
      .context()
      .request.get(at(`${MACHINE}_list`, { sort: `-${PRICE}` }));
    assert.doesNotMatch(await sorted.text(), FIGURES);

    // The form does not offer it, and saving leaves it alone.
    await o.visit(at(`${MACHINE}_form`, { record: machine }));
    assert.equal(await page.locator(`[name="value:${PRICE}"]`).count(), 0);
    assert.equal(await leak(), null);
    await o.fill('Remark', 'At the gate');
    await o.press('Save');
    const saved = (await w.get(w.ana, MACHINE, machine))!;
    assert.equal(saved.values[field(`${MACHINE}_remark`)], 'At the gate');
    assert.equal(Number(saved.values[PRICE]), 731.25);

    // Jobs: only the technician's own; a visit to another one names none.
    await o.visit(at(`${JOB}_list`));
    assert.match(await o.text(), /Alpha/u);
    assert.doesNotMatch(await html(), /Bravo/u);
    await o.visit(at(`${VISIT}_detail`, { record: hers.visit }));
    assert.match(await o.text(), /not visible to you/u);
    assert.equal(
      new RegExp(`.{0,200}(?:Bravo|${hers.id}).{0,60}`, 'su').exec(
        await html(),
      )?.[0],
      undefined,
    );
    const other = await page
      .context()
      .request.get(at(`${JOB}_detail`, { record: hers.id }));
    // The page's scripts wait 3000 ms here and there; what is shown counts.
    assert.doesNotMatch(
      (await other.text()).replace(/<script[\s\S]*?<\/script>/gu, ''),
      /Bravo|3,?000/u,
    );

    // Saving a line does not empty the rate that is not shown to him.
    await o.visit(at(`${JOB}_form`, { record: his.id }));
    assert.doesNotMatch(await html(), /417\.35/u);
    await page.getByLabel('Line 1 hours', { exact: true }).fill('3');
    await o.press('Save draft');
    const [line] = (
      await w.list(w.ana, TASK, {
        parentScope: {
          recordId: his.id,
          relationId: relation(`${TASK}_parent`),
        },
      })
    ).records;
    assert.equal(Number(line!.values[field(`${TASK}_hours`)]), 3);
    assert.equal(Number(line!.values[RATE]), 417.35);

    // A new job starts with the technician, and says what naming another means.
    await o.visit(at(`${JOB}_form`));
    assert.match(
      await page.locator('[data-own-records]').innerText(),
      /shows you only the records that name you as “Technician”\. If you name somebody else there, or nobody, you will not see this one any more once it is saved\./u,
    );
    const name = `Charlie ${randomUUID().slice(0, 8)}`;
    await o.fill('Name', name);
    await o.fill('Value', '5');
    await page.getByLabel('Line 1 what', { exact: true }).fill('Look');
    await page.getByLabel('Line 1 hours', { exact: true }).fill('1');
    await o.press('Save draft');
    const mine = await w.list(w.ben, JOB, { search: name });
    assert.equal(mine.records.length, 1, await o.text());

    // The choice is taken away and made again while the page stands open.
    await o.visit(at(`${MACHINE}_detail`, { record: machine }));
    assert.equal(await leak(), null);
    await w.roleKey(w.ben, null);
    await o.reload();
    assert.match(await html(), /731\.25/u);
    await w.roleKey(w.ben, TECHNICIAN);
    await o.reload();
    assert.equal(await leak(), null);

    // The owner's own choice, in Customize, while that page stands open.
    const draft = async (on: string, ...ticks: readonly string[]) => {
      await page.goto(`${baseUrl}/?customize`);
      const form = page.locator('form', {
        has: page.locator('input[name="changeKind"]'),
        hasText: 'What a role does not see',
      });
      await form.locator('select[name="offer"]').selectOption({ label: on });
      await form.getByRole('button', { name: 'Continue' }).click();
      for (const tick of ticks)
        await page.getByLabel(tick, { exact: true }).check();
      await page.getByRole('button', { name: 'Draft change' }).click();
      await page.waitForLoadState('load', { timeout: 180_000 });
      return page.locator('body').innerText();
    };
    await signIn('manager');
    assert.match(
      await draft('Technician: Jobs', 'Value'),
      /“Value” cannot be hidden from “Technician”: it must be filled in when a record is added/u,
    );
    assert.match(
      await draft(
        'Technician: Machines',
        'Purchase price (hidden now)',
        'Remark',
      ),
      /Access change: “Technician” no longer sees “Remark” of Machines\./u,
    );
    for (const step of ['Approve', 'Activate now']) {
      await page
        .getByRole('button', { name: step, exact: true })
        .first()
        .click({ timeout: 180_000 });
      await page.waitForLoadState('load', { timeout: 180_000 });
    }
    // Going live names the demo's own roles anew; the person's is as it was.
    await w.roleKey(w.ben, TECHNICIAN);
    await signIn('buyer');
    await o.visit(at(`${MACHINE}_detail`, { record: machine }));
    assert.doesNotMatch(await html(), /At the gate/u);
    assert.equal(await leak(), null);
    assert.match(
      await page.locator('[data-withheld-fields]').innerText(),
      /Remark/u,
    );
  } finally {
    await close();
  }
}

const PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGOoBwAAgQCA05RTSgAAAABJRU5ErkJggg==',
  'base64',
);
/** Ben's role may open files as Ana's may. */
export async function technicianFiles({
  w,
  his,
  hers,
  baseUrl,
}: Awaited<ReturnType<typeof technicianShop>>) {
  await w.admin.query(
    `INSERT INTO platform.current_policy_permission_grants (tenant_id, environment_id, role_id, permission_id, resource_id)
     SELECT DISTINCT g.tenant_id, g.environment_id, b.role_id, g.permission_id, g.resource_id
       FROM platform.current_policy_permission_grants g
       JOIN platform.current_policy_memberships m USING (tenant_id, environment_id, role_id)
       JOIN platform.current_policy_memberships b USING (tenant_id, environment_id)
      WHERE tenant_id = $1 AND environment_id = $2 AND m.principal_id = $3 AND b.principal_id = $4
        AND g.permission_id LIKE 'northstar.documents:permission.%'
        AND m.revoked_at IS NULL AND b.revoked_at IS NULL AND g.revoked_at IS NULL
        AND NOT EXISTS (SELECT FROM platform.current_policy_permission_grants h
             WHERE (h.tenant_id, h.environment_id, h.role_id, h.permission_id) = (g.tenant_id, g.environment_id, b.role_id, g.permission_id)
               AND h.revoked_at IS NULL)`,
    [w.tenant, w.environment, w.ana.principal, w.ben.principal],
  );
  await w.roleKey(w.ben, TECHNICIAN);
  const ask = (
    actor: 'manager' | 'buyer',
    record: string,
    more: Record<string, string>,
    body?: Buffer,
  ) =>
    fetch(
      `${baseUrl}/documents?${new URLSearchParams({
        surface: `${NS}:surface.${JOB}_detail`,
        record,
        company: COMPANY,
        ...more,
      }).toString()}`,
      {
        headers: {
          cookie: `northstar-demo-actor=${actor}`,
          origin: baseUrl,
          ...(body && { 'content-type': 'image/png' }),
        },
        ...(body && { method: 'POST', body: new Uint8Array(body) }),
      },
    );
  const added = async (record: string, fileName: string) => {
    const answer = await ask(
      'manager',
      record,
      { mode: 'upload', retryKey: randomUUID(), fileName },
      PIXEL,
    );
    assert.equal(answer.status, 201, await answer.clone().text());
    const file = (await answer.json()) as { linkId: string; versionId: string };
    return { mode: 'download', link: file.linkId, version: file.versionId };
  };
  const ofHis = await added(his.id, 'alpha.png');
  const ofHers = await added(hers.id, 'bravo.png');
  const status = async (...asked: Parameters<typeof ask>) => {
    const answer = await ask(...asked);
    return [answer.status, (await answer.text()).includes('bravo')];
  };
  // Ana opens both; Ben the one of his own job, so he may open files.
  assert.deepEqual(await status('manager', hers.id, ofHers), [200, false]);
  assert.deepEqual(await status('buyer', his.id, ofHis), [200, false]);
  assert.equal((await ask('buyer', his.id, { mode: 'list' })).status, 200);
  // Hers: not listed, not opened by its ID, nor by its ID beside his own job.
  const none = [404, false];
  assert.deepEqual(await status('buyer', hers.id, { mode: 'list' }), none);
  assert.deepEqual(await status('buyer', hers.id, ofHers), none);
  assert.deepEqual(await status('buyer', his.id, ofHers), none);
}
