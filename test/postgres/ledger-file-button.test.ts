// postgres-suite: postgres-730 (estimate 90 s)
/**
 * The whole ledger as a file, behind a company's own button on a record type no
 * line of the program knows: an allotment club notes its yearly meetings and
 * puts "Books for the auditor" on that page in Customize. The form asks for the
 * company and the days, one yes answers with the file: 105.00, 7.00 in, 112.00.
 * Who lacks the right to the reports of the books has no button, and a press
 * sent by hand gets the same words for every company.
 */
import { readFileTables } from '../../packages/runtime/src/file-table.mjs';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import type { LayoutDefinition } from '../../packages/canonical-model/src/layout.js';
import { allPopupOptions } from '../../packages/canonical-model/src/popup-actions.js';
import {
  popupCommand,
  popupOptionId,
} from '../../packages/customization/src/popup-revision.js';
import { trustedContextForRequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { engineForm, engineHttp } from '../helpers/engine-press.js';
import { ledgerFileWorld } from '../helpers/ledger-file-world.js';
import {
  booksAuthored,
  NS,
  withMonthlyBooks,
} from '../helpers/monthly-books-world.js';
import { visibleText } from '../helpers/visible-text.js';

const TYPE = 'custom_club_meetings';
const REPORTS = `${NS}:permission.bookkeeping_report_read`;
const NOT_HERE =
  'You cannot take this ledger along. You need the right to the reports of the books in that company. No file was made.';

/** The club's record type and its button, made in Customize. */
function club() {
  const type = {
    kind: 'addRecordType',
    label: 'Club meetings',
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }],
  };
  const option = allPopupOptions(
    booksAuthored([type]) as unknown as LayoutDefinition,
  ).find(
    (one) =>
      one.surface === `${NS}:surface.${TYPE}_detail` &&
      one.engine?.kind === 'ledgerFile',
  );
  assert.ok(option, 'the whole ledger cannot be put on a page');
  const button = popupCommand([option], {
    option: popupOptionId(option),
    inputs: option.fields.map(({ id }) => ({ binding: id, source: 'entry' })),
    label: 'Books for the auditor',
    yes: 'Save the file',
  });
  return { chain: [type, button], actionId: button.actionId };
}

test(
  'a club takes its whole ledger along by a button of its own',
  { timeout: 600_000 },
  async (t) => {
    const { chain, actionId } = club();
    await withMonthlyBooks('ledger-file-button', chain, async (books) => {
      const w = await ledgerFileWorld(books);
      const [club, other] = [
        await w.company('CLUB', 'Harbour Allotments'),
        await w.company('SHED', 'Tool Shed'),
      ];
      for (const [day, amount, against] of [
        ['2025-02-10', 10500, '3000'],
        ['2025-03-05', 700, '4000'],
      ] as const)
        await w.write(club, day, [
          ['1000', 'D', amount],
          [against, 'C', amount],
        ]);
      const meeting = randomUUID();
      const made = await w.world.invoke(`${TYPE}_create`, {
        recordId: meeting,
        relations: {},
        legalEntityId: club,
        values: { [`${NS}:field.${TYPE}_name`]: 'Spring meeting' },
      });
      assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
      const page = `/?${new URLSearchParams({
        surface: `${NS}:surface.${TYPE}_detail`,
        record: meeting,
        [`${NS}:parameter.${TYPE}_get_legal_entity_scope`]: club,
      }).toString()}`;
      const as = (actor: string) => {
        const headers = { cookie: `northstar-demo-actor=${actor}` };
        const http = engineHttp(w.app.baseUrl, headers);
        return {
          ...http,
          page: async () =>
            (await fetch(new URL(page, w.app.baseUrl), { headers })).text(),
          asks: (company: string, from: string, through: string) =>
            http.review(page, actionId, { company, from, through }),
          /** The yes, with the answer as the browser gets it. */
          yes: async (html: string, more: Record<string, string> = {}) => {
            const answer = await fetch(new URL(page, w.app.baseUrl), {
              method: 'POST',
              headers: {
                ...headers,
                origin: new URL(w.app.baseUrl).origin,
                'content-type': 'application/x-www-form-urlencoded',
              },
              body: new URLSearchParams({
                ...engineForm(html, 'review'),
                ...more,
              }).toString(),
            });
            return {
              status: answer.status,
              file: answer.headers.get('content-disposition'),
              // As bytes: `text()` would drop the mark in front.
              ...(await answer.arrayBuffer().then((body) => ({
                bytes: Buffer.from(body),
                text: Buffer.from(body).toString('utf8'),
              }))),
            };
          },
        };
      };
      const manager = as('manager');

      await t.test('the button, the days, one yes and the file', async () => {
        assert.match(await manager.page(), /Books for the auditor/u);
        const form = await manager.open(page, actionId);
        assert.equal(form.status, 200, visibleText(form.html).slice(0, 600));
        assert.match(form.html, /CLUB/u);
        const review = await manager.asks(club, '2025-03-01', '2025-03-31');
        const words = visibleText(review.html);
        assert.match(words, /CLUB/u);
        assert.match(words, /2025-03-01/u);
        assert.match(words, /Lines now\s*2/u);
        const saved = await manager.yes(review.html);
        assert.equal(saved.status, 200, saved.text.slice(0, 600));
        assert.equal(
          saved.file,
          'attachment; filename="whole-ledger-2025-03-01-to-2025-03-31.csv"',
        );
        const lines = saved.text.split('\r\n');
        assert.equal(lines[0], '\uFEFFWhole ledger,CLUB');
        assert.deepEqual(lines.slice(lines.indexOf('') + 2, -1), [
          'CAD,1000,Till,Opening balance,2025-03-01,,,,,,,105.00',
          'CAD,1000,Till,Entry,2025-03-05,2,By hand,,,7.00,0.00,112.00',
          'CAD,1000,Till,Closing balance,2025-03-31,,,,,,,112.00',
          'CAD,3000,Owner,Opening balance,2025-03-01,,,,,,,-105.00',
          'CAD,3000,Owner,Closing balance,2025-03-31,,,,,,,-105.00',
          'CAD,4000,Sales,Opening balance,2025-03-01,,,,,,,0.00',
          'CAD,4000,Sales,Entry,2025-03-05,2,By hand,,,0.00,7.00,-7.00',
          'CAD,4000,Sales,Closing balance,2025-03-31,,,,,,,-7.00',
        ]);
      });

      // EXCEL-OUT-1: the same press answered as an Excel file.
      await t.test('the same yes as an Excel file', async () => {
        const review = await manager.asks(club, '2025-03-01', '2025-03-31');
        assert.match(review.html, /name="fileFormat" value="xlsx"/u);
        const saved = await manager.yes(review.html, { fileFormat: 'xlsx' });
        assert.equal(saved.status, 200, saved.text.slice(0, 600));
        assert.equal(
          saved.file,
          'attachment; filename="whole-ledger-2025-03-01-to-2025-03-31.xlsx"',
        );
        const [sheet] = readFileTables(saved.bytes, 'xlsx').tables;
        const entry = sheet!.rows.find(
          ({ cells }) => cells[3]?.kind === 'text' && cells[3].text === 'Entry',
        )!.cells;
        // The account code is text, the day a date, the debit money in CAD.
        assert.deepEqual(entry[1], { kind: 'text', text: '1000' });
        assert.deepEqual(entry[4], { kind: 'date', iso: '2025-03-05' });
        assert.equal(entry[9]?.kind, 'number');
        assert.equal(entry[9]?.kind === 'number' && entry[9].text, '7');
        assert.match(
          (entry[9]?.kind === 'number' && entry[9].format) || '',
          /CAD/u,
        );
      });

      await t.test(
        'days it cannot hold are refused before the yes',
        async () => {
          const two = await manager.asks(club, '2024-12-01', '2025-01-31');
          assert.equal(two.status, 422);
          assert.match(visibleText(two.html), /are in two financial years/u);
          const back = await manager.asks(club, '2025-03-31', '2025-03-01');
          assert.equal(back.status, 422);
          assert.match(visibleText(back.html), /not after the last day/u);
        },
      );

      await t.test(
        'who lacks the right to the reports of the books',
        async () => {
          const buyer = as('buyer');
          const scope = [w.tenantId, w.environmentId];
          const principal = await w.as('buyer', (view) =>
            Promise.resolve(
              trustedContextForRequestRuntimeView(view).principalId,
            ),
          );
          const all = (
            await w.pool.query<{ p: string; r: string }>(
              `SELECT DISTINCT permission_id AS p, resource_id AS r FROM platform.current_policy_permission_grants
              WHERE revoked_at IS NULL AND tenant_id = $1`,
              [w.tenantId],
            )
          ).rows;
          /** From now on: every right there is but these, in this company. */
          const holds = async (
            company: string,
            left: readonly string[] = [],
          ) => {
            await w.pool.query(
              'UPDATE platform.current_policy_memberships SET revoked_at = now() WHERE principal_id = $1 AND revoked_at IS NULL',
              [principal],
            );
            const role = randomUUID();
            await w.pool.query(
              'INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,$4)',
              [...scope, role, `club-${role.slice(0, 8)}`],
            );
            await w.pool.query(
              `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
               SELECT $1,$2,$3,g->>'p',g->>'r' FROM jsonb_array_elements($4::jsonb) g`,
              [
                ...scope,
                role,
                JSON.stringify(all.filter(({ p }) => !left.includes(p))),
              ],
            );
            await w.pool.query(
              'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES ($1,$2,gen_random_uuid(),$3,$4,$5)',
              [...scope, principal, role, company],
            );
          };
          const march = (company: string) =>
            buyer.asks(company, '2025-03-01', '2025-03-31');

          await holds(club);
          assert.match(await buyer.page(), /Books for the auditor/u);
          const read = await march(club);
          assert.match(visibleText(read.html), /Lines now\s*2/u);
          // Another company, and one that is not there, read the same.
          const [theirs, nobody] = [
            await march(other),
            await march(randomUUID()),
          ];
          assert.equal(theirs.status, 404);
          assert.ok(visibleText(theirs.html).includes(NOT_HERE));
          assert.equal(visibleText(theirs.html), visibleText(nobody.html));

          // The right goes while the review stands open: the yes gives no file.
          await holds(club, [REPORTS]);
          const late = await buyer.yes(read.html);
          assert.equal(
            late.file,
            null,
            'the ledger went to somebody without the right',
          );
          assert.ok(visibleText(late.text).includes(NOT_HERE));
          const plain = await buyer.page();
          assert.match(plain, /Spring meeting/u);
          assert.doesNotMatch(
            plain,
            /Books for the auditor/u,
            'the button is shown to somebody without the right',
          );
          const pressed = await march(club);
          assert.equal(pressed.status, 404);
          assert.doesNotMatch(visibleText(pressed.html), /Lines now/u);
        },
      );
    });
  },
);
