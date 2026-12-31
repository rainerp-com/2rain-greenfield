// postgres-suite: postgres-961 (estimate 240 s)
/**
 * STANDING-YES-1, slice 2, clicked in a real browser: an owner lets an app of
 * theirs settle a late fee by itself, up to 200.00 each. 85.00 is done and history
 * says how; 340.00 waits for a person and says why. Then a change of one field and
 * a button that makes a record are signed as well; one press stops everything, and
 * a passkey lets it go on.
 * Only the passkey itself is a fixture: Decisions belongs to the sign-in service.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import pg from 'pg';

import { PROGRAM_SOURCES } from '../../packages/canonical-model/src/program-source.js';
import { WORKFLOW_OPEN_SOURCE } from '../../packages/canonical-model/src/workflow-sources.js';
import { answerWaiting } from '../../packages/postgres-provider/src/standing-yes.js';
import {
  STANDING_YES_DECISION,
  STANDING_YES_GO_ON_DECISION,
} from '../../packages/postgres-provider/src/standing-yes-terms.js';
import { OWNER, seatTheOwner, takeReadyList } from '../helpers/app-lists.js';
import { lostBrowser } from '../helpers/lost-unit-clicks.js';
import { NS } from '../helpers/program-door-world.js';
import { field, withSignedApp, ZIBBET } from '../helpers/signed-app-world.js';
import { decisionDesk, signedIn } from '../helpers/standing-authority.js';

const act = (name: string) => `${NS}operation.custom_zibbet_${name}`;
const right = (name: string) => `${NS}permission.custom_zibbet_${name}`;
const LEVY = `${NS}entity.custom_levy`;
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
const list = (name: string) => `${NS}surface.custom_${name}_list`;

test('the late fee of an app: signed for, done by itself, told in history, and stopped', async () => {
  await withSignedApp([role(['read']), ...DESIGN], async (signed) => {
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
    await signed.goLive(role(['action_settle', 'read']));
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
    try {
      const { page, press, said } = b;
      /** The page of this surface in this company, as a link in the menu opens it. */
      const at = async (surface: string, more = {}) => {
        const parameter = await app.runtime.entry.run(
          { headers: OWNER },
          (view) => {
            const { surfaces } = view.projections.surface
              .payload as unknown as {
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
      const yeses = list('what_programs_do_by_themselves');
      await at(yeses);
      await press('Let a program do something by itself');
      const form = page.locator('form[data-step-ask]');
      // The only program there is stands there already.
      assert.match(
        await form
          .getByLabel(/Which program, and what it may do/u)
          .locator('option:checked')
          .innerText(),
        /^Yard Planner: Settle, on Zibbet$/u,
      );
      await form.getByLabel('How many a day').fill('20');
      await form
        .getByLabel(/Counted by which amount/u)
        .selectOption({ label: 'Late fee' });
      await form
        .getByLabel(/In which currency/u)
        .selectOption({ label: 'CAD' });
      await form.getByLabel(/The most for one/u).fill('200');
      await form.getByLabel(/The most for a day in all/u).fill('1500');
      const review = await press('Review');
      assert.match(
        review,
        /CAD 200\.00 each, CAD 1,500\.00 and 20 a day/u,
        review,
      );
      assert.match(review, /does not stop many small ones/u);
      assert.match(await press(/^\s*(?:Yes|Confirm|Let a)/u), /written down/u);

      // Nothing is allowed by that: only the passkey counts.
      const first = await late('Alder late', '85');
      assert.equal(await pass(), 0);
      const {
        rows: [written],
      } = await pool.query<{ id: string }>(
        "SELECT authority_id::text AS id FROM platform.standing_authorities WHERE state='prepared' AND asker IS NOT NULL",
      );
      const { terms } = await desk.review(owner, company, written!.id);
      assert.match(
        JSON.stringify(terms),
        /CAD 200\.00 each, CAD 1,500\.00 and 20 a day/u,
      );
      await desk.sign(owner, company, written!.id);

      // What waited already stays a person's; what comes now is done.
      const second = await late('Birch late', '85');
      const third = await late('Cedar late', '340');
      assert.equal(await pass(), 2);
      const record = (id: string) =>
        at(`${NS}surface.custom_zibbet_detail`, { record: id, changes: 'all' });
      assert.ok(first);
      const told = await record(second);
      assert.match(
        told,
        /Done by the program “Yard Planner” by itself, under the standing yes that .+ signed on \d{4}-\d\d-\d\d: up to CAD 200\.00 each, and CAD 1,500\.00 and 20 a day\. This one: CAD 85\.00\. That day so far: CAD 85\.00, 1 in all\. Nobody read this one before it was done\./u,
        told,
      );
      assert.doesNotMatch(told, /confirmed by/iu);
      const waits = await at(list('asked_by_a_workflow_or_an_app'));
      assert.match(waits, /Cedar late/u);
      const row = page.locator('tr', { hasText: 'Cedar late' });
      await row.getByRole('button', { name: /Say yes/u }).click();
      await page.waitForLoadState('load');
      assert.match(
        await said(),
        /yet a person is asked: CAD 340\.00 is above 200\.00, the most for one\./u,
      );
      assert.ok(third);
      assert.match(
        await at(list('what_apps_did')),
        /Yard Planner, under a standing yes/u,
      );
      assert.match(await press(/Undo/u), /moved the record to another stage/u);

      // A change of one field, and a button that makes a record.
      await signed.goLive(
        role(['action_settle', 'levy_generate', 'read', 'update']),
      );
      const signs = async (
        what: RegExp,
        fill: () => Promise<unknown>,
        words: RegExp,
      ) => {
        await at(yeses);
        await press('Let a program do something by itself');
        const all = page.locator('form[data-step-ask]');
        const choice = all.getByLabel(/Which program, and what it may do/u);
        const label = (await choice.locator('option').allInnerTexts()).find(
          (one) => what.test(one),
        );
        assert.ok(label, await said());
        await choice.selectOption({ label });
        await press('Show what goes with it');
        await all.getByLabel('How many a day').fill('5');
        await fill();
        const read = await press('Review');
        assert.match(read, words);
        assert.match(
          await press(/^\s*(?:Yes|Confirm|Let a)/u),
          /written down/u,
        );
        const { rows } = await pool.query<{ id: string }>(
          "SELECT authority_id::text AS id FROM platform.standing_authorities WHERE state='prepared' AND asker IS NOT NULL ORDER BY prepared_at DESC LIMIT 1",
        );
        const signing = JSON.stringify(
          (await desk.review(owner, company, rows[0]!.id)).terms,
        );
        assert.match(signing, words);
        await desk.sign(owner, company, rows[0]!.id);
      };
      await signs(
        /Change a Zibbet, on Zibbet$/u,
        () =>
          page
            .locator('form[data-step-ask]')
            .getByRole('checkbox', { name: /^Weight/u })
            .check(),
        /Weight/u,
      );
      await signs(
        /Raise levy, on Zibbet$/u,
        () => Promise.resolve(),
        /Raise levy, on Zibbet/u,
      );
      const elm = await zibbet('Elm', '5');
      await asks({
        act: act('update'),
        record: elm,
        values: { [field('weight')]: '12.5' },
      });
      assert.equal(await pass(), 1);
      assert.match(
        await record(elm),
        /Weight.+12\.50?.+Done by the program “Yard Planner” by itself.+up to 5 a day\. This was number 1 of that day\./u,
      );
      const fir = await zibbet('Fir', '5');
      await asks({ act: act('levy_generate'), record: fir });
      assert.equal(await pass(), 1);
      const { rows: made } = await pool.query<{ id: string }>(
        "SELECT made_id::text AS id FROM platform.workflow_proposals WHERE record_id=$1 AND status='done' AND made_type=$2",
        [fir, LEVY],
      );
      assert.equal(made.length, 1);

      // A paused app is no changed one: nobody is called, and it goes on when it is on.
      const app_is = (status: string) =>
        pool.query(
          'UPDATE platform.connections SET status=$1 WHERE connection_id=$2',
          [status, signed.connection],
        );
      await late('Gum late', '5');
      await app_is('paused');
      assert.equal(await pass(), 0);
      const paused = await at(yeses);
      assert.match(paused, /The app is paused/u);
      assert.doesNotMatch(paused, /Sign it again/u);
      const { rows: calls } = await pool.query<{ n: number }>(
        "SELECT count(*)::int AS n FROM platform.standing_yes_asks WHERE state='waits'",
      );
      assert.equal(calls[0]!.n, 1, 'only the one above the limit waits');
      await app_is('active');
      assert.equal(await pass(), 1);

      const now = await at(yeses);
      assert.match(now, /CAD 85\.00/u);
      await press('Stop all of them');
      assert.match(
        await press(/^\s*(?:Yes|Confirm|Stop all)/u),
        /All programs of this company are stopped/u,
      );
      await late('Dogwood late', '5');
      assert.equal(await pass(), 0);
      assert.match(await at(yeses), /Stopped with all programs/u);
      await press('Stop all of them');
      assert.match(await said(), /To let them go on, open Decisions/u);
      const { terms: onward } = await going.review(owner, company, company);
      assert.match(
        JSON.stringify(onward),
        /Yard Planner: Settle, on Zibbet, CAD 200\.00 each/u,
      );
      await going.sign(owner, company, company);
      assert.equal(await pass(), 1);
      assert.doesNotMatch(await at(yeses), /Stopped with all programs/u);
    } finally {
      await b.browser.close();
      await Promise.all([desk.close(), going.close(), worker.end()]);
    }
  });
});
