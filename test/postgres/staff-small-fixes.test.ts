// postgres-suite: postgres-916 (estimate 90 s)
/**
 * STOP-FIXES-1 in the real sign-in: a signed-in author saves a change on the page,
 * the star that its new record type needs is written into it, and one line says so.
 * Where the type is live it is asked, and with the switch off nobody looks for one.
 *
 * Today no kind of step may be in a set there, so no page can send such a change
 * (`changeIsOpen`). The test opens the kinds that it needs by itself. Made-up types.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { openStaffDraftingService } from '../../apps/api/src/staff-drafting.js';
import { csrf } from '../../apps/api/src/staff-protocol.js';
import { setUpStop } from '../../packages/postgres-provider/src/setup-stop.js';
import { hireBase, hireRelease } from '../helpers/company-rule-fixture.js';
import {
  designOf,
  entity,
  link,
  operation,
  relation,
  stages,
  type,
} from '../helpers/config-made-up.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { ownerSession, transport } from '../helpers/staff-preview-client.js';

const LIVE = {
  ...designOf([
    type('Lamp'),
    stages('lamp', ['Dark', 'Lit', 'Light']),
    type('Wick'),
    link('wick', 'Lamp', 'lamp'),
    stages('wick', ['Whole', 'Spent', 'Snuff']),
  ]),
  package: hireBase().package,
};
const lights = (owner: string, action: string) => ({
  kind: 'addLinkedStep',
  entity: entity(owner),
  action,
  link: relation(`${owner}_lamp`),
  operation: operation('lamp_action_light'),
});
const swing = [
  type('Swing'),
  link('swing', 'Lamp', 'lamp'),
  stages('swing', ['Down', 'Up', 'Raise']),
  lights('swing', 'Raise'),
];
const IN_SET = [
  ...['addRecordType', 'addLink', 'declareLifecycle', 'addLinkedStep'],
];
const PATCH = /data-patch-id="([0-9a-f-]{36})"/u;

test(
  'a signed-in author finds the small fix in the change, told in one line, and the way back',
  { timeout: 900_000 },
  async (t) => {
    const stop = setUpStop();
    let inSet: readonly string[] = IN_SET;
    await withStaffBrowser(
      async (f) => {
        const handle = await ownerSession(f);
        const visit = transport(f, handle);
        const press = async (fields: Readonly<Record<string, string>>) =>
          (
            await visit(
              '/?customize',
              new URLSearchParams({ ...fields, _csrf: csrf(handle) }),
            )
          ).html;
        /** The form that sends changes as they are written. */
        const save = (patches: readonly unknown[]) =>
          press({
            ...{ action: 'draft', kind: 'saveListView' },
            ready: JSON.stringify(patches),
          });
        const review = async (patchId: string) => {
          let html = await press({ action: 'reviewChange', patchId });
          for (let tries = 0; html.includes('="notInTime"'); tries += 1) {
            assert.ok(tries < 30, 'the check takes too long');
            html = await press({ action: 'reviewChange', patchId });
          }
          return html;
        };
        const count = async () =>
          Number(
            (
              await f.pool.query<{ n: string }>(
                'SELECT count(*) AS n FROM platform.customization_patches',
              )
            ).rows[0]!.n,
          );

        // After its time is over the change stands as it was sent. On a slow
        // machine the first look takes longer, and the next one has its answers.
        let html = '';
        let [before, tries] = [0, 0];
        for (; !html.includes('data-small-fixes'); tries += 1) {
          assert.ok(tries < 6, `no fix went in: ${html.slice(0, 3_000)}`);
          before = await count();
          const from = performance.now();
          html = await save(swing);
          t.diagnostic(
            `saved in ${((performance.now() - from) / 1_000).toFixed(1)} s`,
          );
          assert.match(html, /data-customize-result="drafted"/u);
        }
        assert.equal(await count(), before + 2);
        assert.match(
          html,
          /A small fix went in with your change, without being asked: “Lamp” has to be filled in when somebody makes a Swing\. Nothing is live yet\./u,
        );
        // With it the change can be sent; the one as it was sent cannot.
        const now = PATCH.exec(html)?.[1];
        const sent =
          /data-small-fixes.*?name="patchId" value="([0-9a-f-]{36})"/su.exec(
            html,
          )?.[1];
        assert.ok(now && sent && now !== sent, html.slice(0, 3_000));
        assert.match(await review(now), /reviewToken/u);
        const first = await review(sent);
        assert.match(first, /data-review-withheld/u);
        assert.match(first, /data-setup-stops="1"/u);
        assert.doesNotMatch(first, /data-small-fixes/u);

        // On a type that is live it is asked: “Look for a fix” stands there.
        const stood = await count();
        const live = await save([lights('wick', 'Snuff')]);
        assert.match(live, /data-customize-result="drafted"/u);
        assert.doesNotMatch(live, /data-small-fixes/u);
        assert.equal(await count(), stood + 1);
        const wick = PATCH.exec(live)?.[1];
        assert.ok(wick);
        assert.match(await review(wick), /data-look-for-fix/u);

        // As it is today the step is in no set, so neither the change nor its
        // fix is written.
        inSet = IN_SET.filter((kind) => kind !== 'addLinkedStep');
        const closed = await save(swing);
        assert.match(closed, /This kind of change is not open here yet\./u);
        assert.equal(await count(), stood + 1);

        // By the switch as it stands nobody is there who looks for one.
        const today = await openStaffDraftingService(
          f.review!.databaseUrl('north_star_runtime'),
          f.realm,
          {
            authored: LIVE,
            compiled: hireRelease(LIVE) as never,
            acknowledgement: undefined,
          } as never,
          { setupCheck: true },
        );
        try {
          assert.ok(today.customize.setupCures);
          assert.equal(today.customize.smallFix, undefined);
        } finally {
          await today.close();
        }
      },
      {
        ...{ drafts: true, setupCheck: true, setUpStop: stop },
        smallFixes: true,
        customize: {
          openKinds: () =>
            Promise.resolve({
              byPerson: ['saveListView', 'addLinkedStep', 'requireApproval'],
              byAssistant: [],
              inSet,
            }),
        },
        initial: { authored: LIVE, compiled: hireRelease(LIVE) as never },
      },
    );
  },
);
