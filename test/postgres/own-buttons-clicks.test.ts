// postgres-suite: postgres-790 (estimate 200 s)
/**
 * BUTTON-ACTS-2: doors 2 to 4 and 6 by clicking, on record types that no line
 * of the program names, each behind a button the company renamed and moved to
 * the front: a job of a repair yard, a sheet cut after a pattern, a fee note.
 * Doors 1, 5 and 7 are clicked in `change-link-button`, `lot-buttons` and
 * `contract-sign-browser`.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import test from 'node:test';

import { createSurfaceRuntimeServer } from '../../apps/web/src/app-server.js';
import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { COMPANY, NS, worldOver } from '../agent/agent-world.js';
import { inOwnWords, placeButtons, placeEvery } from '../helpers/as-saved.js';
import { releaseOf, repairAuthored } from '../helpers/clocks-fixture.js';
import { at, clocksWorld } from '../helpers/clocks-world.js';
import { emailTypes, noteEmail } from '../helpers/document-email-fixture.js';
import { openEmailWorld } from '../helpers/document-email-world.js';
import { fill, fillFixture } from '../helpers/line-fill-fixture.js';
import { rentalApplication } from '../helpers/line-totals-fixture.js';
import { JOB } from '../helpers/line-host-fixture.js';
import { openItemApplication } from '../helpers/open-item-fixture.js';
import { clicksAt } from '../helpers/own-button-clicks.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { GET_SCOPE } from '../helpers/time-totals-fixture.js';

const pageOf = (type: string, recordId: string) =>
  `/?${new URLSearchParams({
    surface: `${NS}:surface.${type}_detail`,
    record: recordId,
    [`${NS}:parameter.${type}_get_legal_entity_scope`]: COMPANY,
  }).toString()}`;

test(
  'a job: work nobody wrote down gets a clock, and an open job is not merged away',
  { timeout: 400_000 },
  async () => {
    const authored = repairAuthored();
    placeButtons([JOB, 'clockInNamed'], [JOB, 'mergeDuplicate'])(authored);
    inOwnWords(
      [JOB, 'mergeDuplicate', 'These are one job', 'Make them one'],
      [JOB, 'clockInNamed', 'Something came up', 'Start on it'],
    )(authored);
    const { w } = await clocksWorld('own-buttons-clicks', releaseOf(authored));
    const { runtime } = w.world;
    const server = createSurfaceRuntimeServer(runtime.entry, {
      queryGateway: runtime.queryGateway,
      operationGateway: runtime.operationGateway,
      operationMediation: runtime.operationMediation,
      timeClock: runtime.timeClock,
      stepButtons: runtime.stepButtons,
    } as never);
    await new Promise<void>((resolve) =>
      server.listen(0, '127.0.0.1', () => resolve()),
    );
    const clicks = await clicksAt(
      `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`,
    );
    try {
      const [mine, twin] = [
        await w.record(JOB, 'Winch of the north quay'),
        await w.record(JOB, 'North quay winch'),
      ];
      const there = pageOf(JOB, mine);
      assert.equal(
        new URLSearchParams(there.slice(2)).get(GET_SCOPE(JOB)),
        COMPANY,
      );
      assert.deepEqual((await clicks.buttons(there)).slice(0, 2), [
        'These are one job',
        'Something came up',
      ]);
      await w.clock(at('2031-07-01', '08:00'));
      const work = await clicks.review(there, 'Something came up', {
        text: 'Cut the old cable',
      });
      assert.match(work, /Whose clock yours/u);
      assert.match(work, /“Cut the old cable” is written down here/u);
      assert.match(
        await clicks.yes('Start on it'),
        /You are clocked in on “Cut the old cable” now/u,
      );
      const { rows } = await w.admin.query<{ open: string }>(
        "SELECT count(*)::text AS open FROM platform.time_entry_heads WHERE state='open' AND NOT is_day",
      );
      assert.equal(rows[0]!.open, '1');

      // An open job is not finished, so it does not become another one.
      await clicks.choose(pageOf(JOB, twin), 'These are one job', 'other', {
        search: 'Winch of',
        value: mine,
      });
      assert.match(await clicks.refused(), /cannot be merged yet/u);
    } finally {
      await clicks.close();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  },
);

test(
  'a sheet: its lines come from the pattern it names, and a pattern drawn twice becomes one',
  { timeout: 300_000 },
  async () => {
    const { authored, bindings } = fillFixture();
    const design = authored as unknown as Record<string, unknown>;
    placeButtons(
      ['custom_sheet', 'fillLines'],
      ['custom_pattern', 'mergeDuplicate'],
    )(design);
    inOwnWords(
      ['custom_sheet', 'fillLines', 'Cut it to size', 'Cut'],
      ['custom_pattern', 'mergeDuplicate', 'Drawn twice', 'Keep one'],
    )(design);
    await withEphemeralPostgres(
      'own-buttons-sheet',
      async ({ connection }) => {
        const app = await startComposedApplication({
          compiledApplication: rentalApplication(authored, bindings),
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'own-buttons-sheet',
          port: 0,
        });
        const clicks = await clicksAt(app.baseUrl);
        try {
          const world = worldOver(app.runtime, String(connection.database));
          const custom = (local: string) => `${NS}:field.custom_${local}`;
          const make = async (
            type: string,
            values: Record<string, string>,
            relations: Record<string, string> = {},
          ) => {
            const made = await world.invoke(`custom_${type}_create`, {
              recordId: randomUUID(),
              legalEntityId: COMPANY,
              values,
              relations,
            });
            assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
            return made.readBack!.recordId;
          };
          const pattern = await make('pattern', {
            [custom('pattern_name')]: 'Awning',
            [custom('pattern_batch')]: '4',
          });
          for (const number of ['1', '2'])
            await make(
              'pattern_lines',
              {
                [custom('pattern_lines_note')]: `Strip ${number}`,
                [custom('pattern_lines_amount')]: '2.5',
                [custom('pattern_lines_line_number')]: number,
              },
              { [fill.sourceLines]: pattern },
            );
          const sheet = await make(
            'sheet',
            {
              [custom('sheet_name')]: 'Awning for the ferry',
              [custom('sheet_ordered')]: '9',
            },
            { [fill.sourceLink]: pattern },
          );
          const there = pageOf('custom_sheet', sheet);
          assert.equal((await clicks.buttons(there))[0], 'Cut it to size');
          const read = await clicks.review(there, 'Cut it to size', {});
          // Nine ordered of a pattern for four: 2.5 x 9 / 4.
          for (const strip of ['Strip 1 5.63', 'Strip 2 5.63'])
            assert.ok(read.includes(strip), read);
          assert.match(await clicks.yes('Cut'), /2 lines were added/u);
          await clicks.page.goto(there);
          assert.match(await clicks.text(), /Strip 1/u);

          const twice = await make('pattern', {
            [custom('pattern_name')]: 'Awning, second drawing',
            [custom('pattern_batch')]: '4',
          });
          await clicks.choose(
            pageOf('custom_pattern', twice),
            'Drawn twice',
            'other',
            { search: 'Awning', value: pattern },
          );
          assert.match(await clicks.reviewed(), /Awning, second drawing/u);
          assert.match(await clicks.yes('Keep one'), /was merged into/u);
          await clicks.page.goto(pageOf('custom_pattern', pattern));
          assert.match(await clicks.text(), /Awning/u);
        } finally {
          await clicks.close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);

test(
  'a fee note: mailed once, taken as sent another way, and taken back',
  { timeout: 400_000 },
  async () => {
    await withEphemeralPostgres(
      'own-buttons-note',
      async ({ connection, pool }) => {
        const note = 'custom_fee_note';
        const w = await openEmailWorld({
          connection,
          pool,
          slug: 'own-buttons-note',
          application: openItemApplication(
            { customize: [...emailTypes(), noteEmail()] },
            (authored) => {
              placeEvery('emailPaper')(authored);
              placeButtons(
                [note, 'markSent'],
                [note, 'takeBackSent'],
              )(authored);
              inOwnWords(
                [note, 'emailPaper', 'Mail this paper', 'Off it goes'],
                [note, 'markSent', 'It went out', 'Yes, it did'],
                [note, 'takeBackSent', 'It never went', 'Right, it did not'],
              )(authored);
            },
          ),
        });
        const clicks = await clicksAt(w.app.baseUrl);
        try {
          const harbour = await w.account(
            'Harbour Clinic',
            'desk@harbour.test',
          );
          const id = await w.issuedNote(harbour, 'Autumn visit');
          const there = w.path('fee_note', id);
          assert.deepEqual((await clicks.buttons(there)).slice(0, 2), [
            'Mail this paper',
            'It went out',
          ]);
          const read = await clicks.review(there, 'Mail this paper', {
            subject: 'Your fee note',
          });
          assert.match(read, /To desk@harbour\.test/u);
          assert.match(read, /From “Email” of Harbour Clinic/u);
          assert.match(read, /It sends something out of the company/u);
          assert.deepEqual(await w.outbox(id), []);
          assert.match(await clicks.yes('Off it goes'), /desk@harbour\.test/u);
          const [mail, ...more] = await w.outbox(id);
          assert.deepEqual(
            [mail!.to, mail!.subject, more.length],
            ['desk@harbour.test', 'Your fee note', 0],
          );
          // One on its way is waited for: no button for another.
          assert.ok(!(await clicks.buttons(there)).includes('Mail this paper'));

          const second = await w.issuedNote(harbour, 'Winter visit');
          const by = w.path('fee_note', second);
          const said = await clicks.review(by, 'It went out', {
            sentOn: '2026-06-03',
            way: 'byHand',
            sentTo: 'Ann <Harbour>',
          });
          assert.match(said, /2026-06-03, by hand, to Ann <Harbour>/u);
          assert.match(said, /The app sends nothing itself/u);
          assert.match(
            await clicks.yes('Yes, it did'),
            /It was recorded as sent/u,
          );
          assert.match(
            await clicks.review(by, 'It never went', { reason: 'Still here' }),
            /Sent by hand on 2026-06-03 to Ann <Harbour>/u,
          );
          await clicks.yes('Right, it did not');
          assert.deepEqual((await clicks.buttons(by)).slice(0, 2), [
            'Mail this paper',
            'It went out',
          ]);

          // A narrow screen: every button is there to press, none is cut off.
          await clicks.page.setViewportSize({ width: 360, height: 740 });
          assert.equal((await clicks.buttons(by)).length >= 2, true);
          for (const button of await clicks.page
            .locator('form:has(input[name="stepButton"]) button')
            .all()) {
            const box = (await button.boundingBox())!;
            assert.ok(box.x >= 0 && box.x + box.width <= 360, 'cut off');
          }
          assert.ok(
            await clicks.page.evaluate(
              () => document.documentElement.scrollWidth <= innerWidth,
            ),
            'the page scrolls sideways',
          );
        } finally {
          await clicks.close();
          await w.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
