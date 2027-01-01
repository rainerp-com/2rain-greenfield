/**
 * STANDING-YES-1 in a real browser: a company with an app of theirs that may ask
 * for these acts on a Zibbet, its owner with a passkey, and the loop that does what
 * was signed. Only the passkey itself is a fixture: Decisions belongs to the
 * sign-in service.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import pg from 'pg';

import { PROGRAM_SOURCES } from '../../packages/canonical-model/src/program-source.js';
import { WORKFLOW_OPEN_SOURCE } from '../../packages/canonical-model/src/workflow-sources.js';
import { answerWaiting } from '../../packages/postgres-provider/src/standing-yes.js';
import {
  STANDING_YES_DECISION,
  STANDING_YES_GO_ON_DECISION,
} from '../../packages/postgres-provider/src/standing-yes-terms.js';
import { OWNER, seatTheOwner, takeReadyList } from './app-lists.js';
import { lostBrowser } from './lost-unit-clicks.js';
import { NS } from './program-door-world.js';
import { field, withSignedApp, ZIBBET } from './signed-app-world.js';
import { decisionDesk, signedIn } from './standing-authority.js';

export const act = (name: string) => `${NS}operation.custom_zibbet_${name}`;
const right = (name: string) => `${NS}permission.custom_zibbet_${name}`;
export const LEVY = `${NS}entity.custom_levy`;
const levyRight = (name: string) => `${NS}permission.custom_levy_${name}`;
const role = (names: readonly string[]) => ({
  kind: 'saveStaffRole',
  role: {
    roleKey: 'yard-app',
    label: 'Yard app',
    applicationPermissions: names
      .map((name) => (name.startsWith(NS) ? name : right(name)))
      .sort(),
    choices: ['app', 'appShared'],
  },
});
const DESIGN = [
  { kind: 'declareChangeHistory', entity: ZIBBET, show: true },
  {
    kind: 'addField',
    entity: ZIBBET,
    field: { label: 'Currency', type: 'currency' },
  },
  {
    kind: 'addField',
    entity: ZIBBET,
    field: {
      label: 'Late fee',
      type: 'money',
      currency: { kind: 'stored', fieldLabel: 'Currency' },
    },
  },
  {
    kind: 'declareLifecycle',
    entity: ZIBBET,
    initial: 'Open',
    states: [{ label: 'Open' }, { label: 'Settled' }],
    transitions: [{ label: 'Settle', from: 'Open', to: 'Settled' }],
  },
  {
    kind: 'addRecordType',
    label: 'Levy',
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text' }],
  },
  { kind: 'addLink', entity: LEVY, label: 'Zibbet', target: ZIBBET },
  {
    kind: 'declareDocumentGeneration',
    schemaVersion: 'v6',
    label: 'Raise levy',
    source: ZIBBET,
    target: {
      kind: 'create',
      entity: LEVY,
      backLink: `${NS}relation.custom_levy_zibbet`,
      header: [{ from: field('name'), to: `${NS}field.custom_levy_name` }],
      repeat: 'once',
    },
  },
];
export const list = (name: string) => `${NS}surface.custom_${name}_list`;
export const YESES = list('what_programs_do_by_themselves');

async function yardOver(
  signed: Parameters<Parameters<typeof withSignedApp>[1]>[0],
  rights: readonly string[],
) {
  const { app, company, environment, pool, tenant } = signed;
  await signed.member(
    signed.owner,
    await signed.role([
      [right('action_settle'), ZIBBET],
      [right('levy_generate'), LEVY],
      [levyRight('create'), LEVY],
      [levyRight('read'), LEVY],
    ]),
    null,
  );
  await signed.goLive(role(rights));
  for (const source of [
    WORKFLOW_OPEN_SOURCE,
    PROGRAM_SOURCES.yeses,
    PROGRAM_SOURCES.did,
  ])
    await takeReadyList(signed, source);
  const seat = await seatTheOwner(signed);
  assert.equal(await signed.choose(), 'needsPasskey');
  await signed.sign();
  const scope = { tenantId: tenant, environmentId: environment };
  const owner = await signedIn(pool, scope, false, seat);
  const desk = decisionDesk(pool.options as never, scope, {
    kind: STANDING_YES_DECISION,
    outcome: 'grant',
  });
  const going = decisionDesk(pool.options as never, scope, {
    kind: STANDING_YES_GO_ON_DECISION,
    outcome: 'grant',
  });
  const { host, port, database } = pool.options;
  const worker = new pg.Pool({
    host,
    port,
    database,
    user: 'north_star_workflow_worker',
    max: 2,
  } as pg.PoolConfig);
  const faults: unknown[] = [];
  const pass = async () => {
    const looked = await answerWaiting(
      {
        ...app.runtime.standingYesHost,
        reportFault: (error) => faults.push(error),
      },
      worker,
    );
    assert.deepEqual(faults, []);
    return looked;
  };
  const asks = async (more: object) => {
    await signed.forgetCalls();
    const asked = await signed.call(
      signed.connection,
      signed.key,
      { key: randomUUID(), revision: 1, says: 'It came back late.', ...more },
      { path: 'ask' },
    );
    assert.equal(asked.status, 200, JSON.stringify(asked.body));
  };
  const zibbet = async (name: string, fee: string) =>
    (
      await signed.create('custom_zibbet', {
        name,
        currency: 'CAD',
        late_fee: fee,
      })
    ).recordId;
  const late = async (name: string, fee: string) => {
    const recordId = await zibbet(name, fee);
    await asks({ act: act('action_settle'), record: recordId });
    return recordId;
  };
  const b = await lostBrowser(app.baseUrl);
  const { page, press, said } = b;
  /** The page of this surface in this company, as a link in the menu opens it. */
  const at = async (surface: string, more = {}) => {
    const parameter = await app.runtime.entry.run(
      { headers: OWNER },
      (view) => {
        const { surfaces } = view.projections.surface.payload as unknown as {
          surfaces: { surfaceId: string; dataSourceQueryId: string }[];
        };
        const { queries } = view.projections.query.payload as unknown as {
          queries: {
            queryId: string;
            legalEntityScope: { operand: { parameterId: string } };
          }[];
        };
        const { dataSourceQueryId } = surfaces.find(
          ({ surfaceId }) => surfaceId === surface,
        )!;
        return Promise.resolve(
          queries.find(({ queryId }) => queryId === dataSourceQueryId)!
            .legalEntityScope.operand.parameterId,
        );
      },
    );
    await page.goto(
      new URL(
        `/?${new URLSearchParams({ surface, [parameter]: company, ...more }).toString()}`,
        app.baseUrl,
      ).href,
    );
    return said();
  };
  /** An owner fills in the form for this act, reads it back and signs it. */
  const signs = async (
    what: RegExp,
    fill: (form: ReturnType<typeof page.locator>) => Promise<unknown>,
    words: RegExp,
  ) => {
    await at(YESES);
    await press('Let a program do something by itself');
    const form = page.locator('form[data-step-ask]');
    const choice = form.getByLabel(/Which program, and what it may do/u);
    const label = (await choice.locator('option').allInnerTexts()).find((one) =>
      what.test(one),
    );
    assert.ok(label, await said());
    await choice.selectOption({ label });
    await press('Show what goes with it');
    await form.getByLabel('How many a day').fill('5');
    await fill(form);
    assert.match(await press('Review'), words);
    assert.match(await press(/^\s*(?:Yes|Confirm|Let a)/u), /written down/u);
    const { rows } = await pool.query<{ id: string }>(
      "SELECT authority_id::text AS id FROM platform.standing_authorities WHERE state='prepared' AND asker IS NOT NULL ORDER BY prepared_at DESC LIMIT 1",
    );
    const { terms } = await desk.review(owner, company, rows[0]!.id);
    assert.match(JSON.stringify(terms), words);
    await desk.sign(owner, company, rows[0]!.id);
  };
  return {
    ...b,
    signed,
    pool,
    company,
    owner,
    desk,
    going,
    pass,
    asks,
    zibbet,
    late,
    at,
    signs,
    record: (id: string) =>
      at(`${NS}surface.custom_zibbet_detail`, { record: id, changes: 'all' }),
    async close() {
      await b.browser.close();
      await Promise.all([desk.close(), going.close(), worker.end()]);
    },
  };
}
export type Yard = Awaited<ReturnType<typeof yardOver>>;
export const withYard = (
  rights: readonly string[],
  run: (yard: Yard) => Promise<void>,
) =>
  withSignedApp([role(['read']), ...DESIGN], async (signed) => {
    const yard = await yardOver(signed, rights);
    try {
      await run(yard);
    } finally {
      await yard.close();
    }
  });
