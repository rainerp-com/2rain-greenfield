// postgres-suite: postgres-905 (estimate 240 s)
/**
 * PROGRAMS-APPS-SIGNED-1, by clicking, in the deployed processes and the real
 * sign-in, with the word `programs` on in this test alone: the owner makes a role
 * for an app, writes the app down, gives it the role and a key, and signs with the
 * passkey; the app calls over TLS, reads, does what it may do alone and asks; the
 * owner says yes, a second person says no; the owner pauses it, lets it go on, ends
 * its key and takes it off. Then the word is off again, and each door is shut.
 * The type, the roles and the app are made up; no code names them.
 */
// First: it reads the application while it loads.
import '../helpers/use-books-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';

import type { Page } from '@playwright/test';

import { PROGRAM_SOURCES } from '../../packages/canonical-model/src/program-source.js';
import { WORKFLOW_OPEN_SOURCE } from '../../packages/canonical-model/src/workflow-sources.js';
import { assertDebts, DebtLedger } from '../helpers/from-blank-debts.js';
import { phaseClock } from '../helpers/from-blank-journey.js';
import { withInstalled } from '../helpers/installed-design.js';
import {
  approveOnDecisions,
  clickRoleDesign,
  openDecisionsFromCustomize,
  waitUntilLive,
} from '../helpers/owner-clicks-designs.js';
import { clickFirstLocation } from '../helpers/owner-clicks-journey.js';
import { giveRole, inviteStaff } from '../helpers/owner-clicks-repair.js';
import { ownerClicks, type OwnerClicks } from '../helpers/owner-clicks.js';
import {
  programPlace,
  releaseFiles,
  startPrograms,
  type AppPart,
} from '../helpers/program-processes.js';
import { closePrograms, openPrograms } from '../helpers/programs-word.js';
import { readyList } from '../helpers/source-lists.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import {
  enroll,
  launchStaffBrowser,
  ownerPageFor,
  passkeyDevice,
  secondComputer,
  signIn,
} from '../helpers/staff-browser-sign-in.js';
import { setStaffPart } from '../helpers/staff-parts.js';
import {
  startStaffWorkerProcess,
  type StaffWorkerProcess,
} from '../helpers/staff-worker-process.js';

const NS = 'northstar.app:';
const ZIBBET = `${NS}entity.custom_zibbet`;
const field = (name: string) => `${NS}field.custom_zibbet_${name}`;
const act = (name: string) => `${NS}operation.custom_zibbet_${name}`;
const right = (name: string) => `${NS}permission.custom_zibbet_${name}`;

/** What stands in the company before: a type with two stages, a role for a
 * person, and the ready lists, which a signed-in owner cannot make yet. */
const INSTALLED = [
  {
    name: 'Zibbets',
    draft: () => ({
      kind: 'addRecordType',
      label: 'Zibbet',
      companyOwnership: 'entityOwned',
      fields: [
        { label: 'Name', type: 'text', required: true },
        { label: 'Weight', type: 'decimal', scale: 2 },
      ],
    }),
  },
  {
    name: 'Stages',
    draft: () => ({
      kind: 'declareLifecycle',
      entity: ZIBBET,
      initial: 'Open',
      states: [{ label: 'Open' }, { label: 'Done' }],
      transitions: [{ label: 'Finish', from: 'Open', to: 'Done' }],
    }),
  },
  {
    name: 'Yard hand',
    draft: () => ({
      kind: 'saveStaffRole',
      role: {
        roleKey: 'yard-hand',
        label: 'Yard hand',
        applicationPermissions: [
          right('action_finish'),
          right('read'),
          `${NS}permission.legal_entity_read`,
        ],
      },
    }),
  },
  // The ready list of what is asked has a yes and a no only where something of the
  // company may ask for an act.
  {
    name: 'Gate app',
    draft: () => ({
      kind: 'saveStaffRole',
      role: {
        roleKey: 'gate-app',
        label: 'Gate app',
        applicationPermissions: [right('action_finish'), right('read')],
        choices: ['app'],
      },
    }),
  },
  ...[
    PROGRAM_SOURCES.apps,
    PROGRAM_SOURCES.did,
    PROGRAM_SOURCES.unusual,
    PROGRAM_SOURCES.refused,
    WORKFLOW_OPEN_SOURCE,
  ].map((source) => ({
    name: `A list over ${source}`,
    draft: readyList(source) as (authored: unknown) => unknown,
  })),
] as Parameters<typeof withInstalled>[0];

const ROLE = 'Yard app';
const APP = 'Yard Planner';

/** The passkey's yes to what waits on Decisions, and what its page said. */
async function sign(page: Page, identityOrigin: string): Promise<string> {
  await page.goto(identityOrigin + '/decisions');
  await page.getByRole('button', { name: 'Find pending decisions' }).click();
  await page
    .getByRole('button')
    .filter({ hasText: /^connectionActivate · / })
    .click();
  await page.getByRole('button', { name: 'Review terms' }).click();
  await page.locator('#terms dt').first().waitFor();
  const terms = await page.locator('#terms').innerText();
  await page
    .getByRole('button', { name: 'Confirm with passkey', exact: true })
    .click();
  await page.getByText(/Confirmed\. Decision reference /u).waitFor();
  for (const deadline = Date.now() + 60_000; ;) {
    await page.getByRole('button', { name: 'Find receipt' }).click();
    const status = page.getByRole('status').filter({ hasText: /\S/u });
    const shown = (await status.first().textContent()) ?? '';
    if (shown.startsWith('Decision recorded')) return terms;
    assert.doesNotMatch(shown, /^Not applied/u, shown);
    assert.ok(Date.now() < deadline, 'the yes was not applied: ' + shown);
    await page.waitForTimeout(1000);
  }
}

test('an app of others works in the real sign-in, and one word shuts it', async (t) => {
  const clock = phaseClock();
  const debts = new DebtLedger();
  let clicks: OwnerClicks | undefined;
  let theirs: OwnerClicks | undefined;
  let worker: StaffWorkerProcess | undefined;
  let programs: Awaited<ReturnType<typeof startPrograms>> | undefined;
  try {
    await withInstalled(INSTALLED, async (initial) => {
      const files = await releaseFiles(initial);
      await withStaffBrowser(
        async (f) => {
          const { realm, pool } = f;
          worker = startStaffWorkerProcess(f, 1, files.settings);
          const place = await programPlace(f.review!.databaseUrl);
          f.review!.onClose(async () => {
            await programs?.stop();
            await place.clear();
          }, 'the two processes for apps');
          const browser = await launchStaffBrowser(f);
          f.review!.onClose(() => browser.close());
          const { page } = await ownerPageFor(browser, f);
          const o = (clicks = ownerClicks(
            page,
            realm.erpOrigin,
            realm.identityOrigin,
          ));
          await o.watch();
          await clickFirstLocation(o);
          await o.sidebar('Companies');
          await o.open('DEFAULT');
          const company = o.record();
          const connect = async () => {
            await o.sidebar('Connected apps');
            await o.press('Connect an app');
            await o.fill('Name of the app', APP);
            await o.fill('Who made it and looks after it', 'Tess Alder');
            await o.fill('Where what it reads goes', 'A screen in the yard');
            await o.press('Review');
            await o.press('Connect an app');
            return o.text();
          };
          const apps = async () =>
            (
              await pool.query<{ id: string; status: string }>(
                'SELECT c.connection_id AS id, c.status FROM platform.connections c JOIN platform.connection_programs USING (connection_id)',
              )
            ).rows;

          // Shut, as it is installed: said in words, and nothing is written.
          await o.sidebar('Connected apps');
          assert.match(
            await o.text(),
            /Workflows and apps of your company are not open here yet\./u,
          );
          assert.equal(await o.offers('Connect an app'), false);
          assert.deepEqual(await apps(), []);
          clock.mark('shut');

          await openPrograms(pool);
          for (const part of ['roleChoices', 'roleForApps'] as const)
            await setStaffPart(f, 'open-kinds', part);
          await o.home();
          const title = await clickRoleDesign(o, {
            name: ROLE,
            permissions: [
              'Zibbet read',
              'Zibbet create',
              'Zibbet update',
              'Finish',
            ],
            ticks: ['app', 'appAlone'],
          });
          await openDecisionsFromCustomize(o, title);
          await approveOnDecisions(page, title, true);
          await waitUntilLive(o, title);
          clock.mark('a role for an app');

          programs = await startPrograms(place);
          await o.home();
          assert.match(await connect(), /Yard Planner is written down/u);
          const address = (await apps())[0]!.id;
          const press = async (
            button: string,
            typed: Readonly<Record<string, string>> = {},
            asks = Object.keys(typed).length > 0,
          ) => {
            await o.sidebar('Connected apps');
            await o.press(button);
            for (const [label, value] of Object.entries(typed))
              await o.fill(label, value);
            if (asks) await o.press('Review');
            const review = await o.text();
            await o.press(button);
            return { review, done: await o.text() };
          };
          const newKey = async () => {
            await press('New key', {
              'How long the old key still works': 'It ends now',
            });
            const key = await page
              .locator('[data-step-once] code')
              .first()
              .innerText();
            assert.match(key, /^[A-Za-z0-9_-]{43}$/u);
            return key;
          };
          const chosen = await press('What it may read', {
            'Role for the app': ROLE,
          });
          assert.match(chosen.done, /Yard app is chosen for Yard Planner/u);
          let key = await newKey();
          const call = async (part: AppPart, asked: unknown) =>
            place.call(address, key, part, asked);
          const list = { list: `${NS}query.custom_zibbet_list` };
          assert.equal((await call('list', list)).status, 401);

          const terms = await sign(page, realm.identityOrigin);
          for (const said of [
            APP,
            'Tess Alder',
            'A screen in the yard',
            'pilot',
          ])
            assert.ok(
              terms.includes(said),
              `the yes does not say ${said}: ${terms}`,
            );
          clock.mark('signed');

          // It reads, and does alone what was signed.
          assert.deepEqual((await call('list', list)).body.records, []);
          const make = (name: string) =>
            call('do', {
              act: act('create'),
              key: `make-${name}-0001`,
              values: { [field('name')]: name, [field('weight')]: '12.5' },
            });
          // What it did alone stands on a list, and the owner undoes it there.
          assert.equal((await make('Rowan')).status, 200);
          await o.home();
          await o.sidebar('What apps did');
          assert.match(await o.text(), /Rowan/u);
          await o.press('Undo');
          await o.press('Undo');
          assert.match(await o.text(), /Done|undone|put away/iu);
          assert.deepEqual((await call('list', list)).body.records, []);
          const made = await make('Alder');
          assert.equal(made.status, 200, JSON.stringify(made.body));
          assert.deepEqual(await make('Alder'), made);
          const birch = await make('Birch');
          const read = await call('list', list);
          assert.equal(read.body.records!.length, 2);

          // A move waits for a person.
          const finish = { act: act('action_finish'), key: 'finish-alder-01' };
          const on = { record: made.body.record, revision: made.body.revision };
          assert.equal((await call('do', { ...finish, ...on })).status, 409);
          const asked = await call('ask', {
            ...finish,
            ...on,
            says: 'It is ready.',
          });
          assert.equal(asked.status, 200, JSON.stringify(asked.body));
          const stands = async (ask: string) =>
            (await call('asks', { ask })).body.asks![0]!.stands;
          assert.equal(await stands(asked.body.ask!), 'waits');
          await o.home();
          await o.sidebar('Asked by a workflow or an app');
          assert.match(await o.text(), /Yard Planner writes: It is ready/u);
          await o.press('Say yes');
          assert.match(await o.text(), /Asked by the app/u);
          await o.press('Say yes');
          assert.match(await o.text(), /Done/u);
          assert.equal(await stands(asked.body.ask!), 'done');
          clock.mark('read, done alone, asked, yes');

          // Somebody else says no, with the rights of their own role.
          const second = await call('ask', {
            act: act('action_finish'),
            key: 'finish-birch-01',
            record: birch.body.record,
            revision: birch.body.revision,
          });
          assert.equal(second.status, 200, JSON.stringify(second.body));
          const { token, staffId } = await inviteStaff(page, f, 'Bram Hazel');
          const context = await (await secondComputer(f)).newContext();
          const other = await context.newPage();
          other.setDefaultTimeout(15000);
          await passkeyDevice(context, other);
          await enroll(other, f, token);
          await signIn(other, f);
          await giveRole(page, f, {
            staffId,
            person: 'Bram Hazel',
            company,
            role: 'Yard hand',
          });
          const w = (theirs = ownerClicks(
            other,
            realm.erpOrigin,
            realm.identityOrigin,
          ));
          await w.watch();
          await w.home();
          assert.equal(await w.hasSidebarEntry('Connected apps'), false);
          await w.sidebar('Asked by a workflow or an app');
          await w.press('Say no');
          await w.fill('Reason', 'Not today.');
          await w.press('Review');
          await w.press('Say no');
          assert.equal(await stands(second.body.ask!), 'declined');
          clock.mark('a second person says no');

          // The owner pauses it, lets it go on, and changes and ends its key.
          await o.home();
          await press('Turn off');
          assert.equal((await call('list', list)).status, 401);
          await press('Turn on again');
          assert.equal((await call('list', list)).status, 200);
          // On a day far above its ordinary one it is on a list of its own, with Pause.
          await pool.query(
            'UPDATE platform.connection_act_days SET done=60 WHERE connection_id=$1',
            [address],
          );
          await o.sidebar('Apps that do far more than usual');
          assert.ok((await o.text()).includes(APP));
          await o.press('Pause');
          await o.press('Pause');
          assert.equal((await call('list', list)).status, 401);
          await press('Turn on again');
          assert.equal((await call('list', list)).status, 200);
          await o.sidebar('Refused calls of apps');
          assert.match(await o.text(), /The app is turned off/u);
          await press('End its keys');
          assert.equal((await call('list', list)).status, 401);
          key = await newKey();
          assert.equal((await call('list', list)).status, 200);

          // The word off: the same key at the same door, and the page.
          await closePrograms(pool);
          assert.deepEqual(await call('list', list), {
            status: 401,
            body: { error: 'Not accepted.' },
          });
          await openPrograms(pool);
          assert.equal((await call('list', list)).status, 200);

          await press('End');
          assert.equal((await call('list', list)).status, 401);
          assert.deepEqual(await apps(), [{ id: address, status: 'revoked' }]);
          assert.doesNotMatch(programs.said(), /FAILED|Error/u);
          assert.ok(!programs.said().includes(key));
          o.assertClean('for the owner');
          w.assertClean('for the second person');
          clock.mark('paused, ended, shut');
        },
        {
          initial,
          drafts: true,
          blank: true,
          deployed: true,
          clientAddresses: true,
          erpSettings: files.settings,
          debts,
        },
      ).finally(files.clear);
    });
  } catch (error) {
    t.diagnostic('phases so far: ' + JSON.stringify(clock.seconds));
    t.diagnostic('staff worker: ' + (worker?.output().slice(-3000) ?? ''));
    t.diagnostic('apps: ' + (programs?.said().slice(-3000) ?? ''));
    if (error instanceof Error)
      error.message +=
        '\nlast steps, owner:\n' +
        (clicks?.trace() ?? []).slice(-12).join('\n') +
        '\nlast steps, the other:\n' +
        (theirs?.trace() ?? []).slice(-12).join('\n');
    throw error;
  }
  t.diagnostic(JSON.stringify(clock.seconds));
  assertDebts(debts, {
    operatorInstallsTenantWithCompany: 1,
    operatorInvitesFirstOwner: 1,
  });
});
