// postgres-suite: postgres-822 (estimate 150 s)
// IMPORT-FILE-1 (from AI-IMPORT-S1), over the signed-in staff ERP's own HTTPS
// pages: a column with no field becomes the Builder's ordinary added field,
// reviewed by another person and live before any row uses it; rows that repeat
// are asked about; a hostile file is refused quickly. The part itself is closed
// in the real sign-in, so the installed release brings it here.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { csrf } from '../../apps/api/src/staff-protocol.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import {
  applyCustomizationPatches,
  CustomizationPatchSchema,
} from '../../packages/customization/src/index.js';
import { rentalApplication } from '../helpers/line-totals-fixture.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { planningSession } from '../helpers/staff-planning-session.js';
import { field as formField } from '../helpers/staff-preview-client.js';
import { visibleText } from '../helpers/visible-text.js';

const ns = 'northstar.app:';
/** The page's own words, one space between what separate elements say. */
const said = (html: string) =>
  visibleText(
    (/<main[\s\S]*<\/main>/u.exec(html)?.[0] ?? html).replaceAll('<', ' <'),
  )
    .replace(/\s+/gu, ' ')
    .trim();
/** The company the page says its records go into. */
const companyOn = (html: string) => {
  const name = /data-import-company>Into <strong>([^<]+)</u.exec(html)?.[1];
  assert.ok(name, 'the page does not name the company');
  return name;
};
const depot = ns + 'entity.custom_depot';
const own = (name: string) => ns + 'field.custom_depot_' + name;

/** The installed app already has one owner-built, company-owned record type. */
function installed() {
  const base = JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  );
  const applied = applyCustomizationPatches(base, [
    CustomizationPatchSchema.parse({
      kind: 'addRecordType',
      label: 'Depot',
      companyOwnership: 'entityOwned',
      fields: [
        { label: 'Code', type: 'text', unique: 'company' },
        { label: 'Site name', type: 'text', required: true },
        {
          label: 'Monthly fee',
          type: 'money',
          currency: { kind: 'fixed', code: 'CAD' },
        },
      ],
    }),
    // Nothing on it is unique: only the import itself keeps a row single.
    CustomizationPatchSchema.parse({
      kind: 'addRecordType',
      label: 'Yard',
      companyOwnership: 'entityOwned',
      fields: [{ label: 'Site name', type: 'text' }],
    }),
    ...[depot, ns + 'entity.custom_yard'].map((entity) =>
      CustomizationPatchSchema.parse({
        kind: 'declareFileImport',
        entity,
        take: true,
      }),
    ),
    // A page of the company's own, which asks a currency and a total.
    CustomizationPatchSchema.parse({
      kind: 'declareFileImport',
      entity: depot,
      take: true,
      title: 'Depot fees',
      columns: [own('code'), own('site_name'), own('monthly_fee')],
      totals: [own('monthly_fee')],
      mustTotal: 'yes',
    }),
  ]);
  assert.equal(applied.status, 'applied', JSON.stringify(applied));
  if (applied.status !== 'applied') throw new Error('fixture');
  const authored = {
    ...applied.authored,
    // The installed base, not a tenant's change to it.
    package: {
      ...(applied.authored.package as object),
      provenance: 'firstParty',
    },
  };
  return {
    authored,
    compiled: rentalApplication(authored as never, applied.permissionBindings),
  };
}

test('signed in: a missing column becomes a reviewed field, and then the file goes in once', async (t) => {
  await withStaffBrowser(
    async (f) => {
      const session = await planningSession(f);
      const { pool, review, handle, visit, tenantId, environmentId } = session;
      const listPath = (company: string) =>
        '/?' +
        new URLSearchParams({
          surface: ns + 'surface.custom_depot_list',
          [ns + 'parameter.custom_depot_list_legal_entity_scope']: company,
        }).toString();
      const importPath = (company: string, type = 'depot') =>
        '/?' +
        new URLSearchParams({
          importFile: ns + 'surface.custom_' + type + '_list',
          importCompany: company,
        }).toString();
      const post = (
        action: string,
        text: string,
        more: Record<string, string> = {},
        company = f.company,
        type = 'depot',
      ) =>
        visit(
          importPath(company, type),
          new URLSearchParams({
            _csrf: csrf(handle),
            importAction: action,
            artifact: Buffer.from(text).toString('base64'),
            fileName: 'depots.csv',
            'currency-3': 'CAD',
            ...more,
          }),
        );
      // The release check's own probe rows are archived; none of ours is.
      const stored = async () => {
        const { rows } = await pool.query<Record<string, unknown>>(
          `SELECT * FROM north_star_module.${physicalNameFor('table', depot)}
            WHERE tenant_id=$1 AND environment_id=$2 AND archived_at IS NULL`,
          [tenantId, environmentId],
        );
        return rows.map((row) => ({
          company: String(row.legal_entity_id),
          code: row[physicalNameFor('column', own('code'))],
          fee: row[physicalNameFor('column', own('monthly_fee'))],
          gate: row[physicalNameFor('column', own('gate_code'))],
        }));
      };
      const matching = (html: string) =>
        Object.fromEntries(
          [
            ...html.matchAll(
              /<select id="(column-\d+)"[^>]*>([\s\S]*?)<\/select>/gu,
            ),
          ].map(([, name, options]) => [
            name!,
            /value="([^"]+)" selected/u.exec(options!)?.[1] ?? 'ignore',
          ]),
        );
      const file =
        'Code,Site name,Monthly fee,Gate code\r\n' +
        'D-1,"Harbour, west","1,250.10",A-17\r\n' +
        'D-2,Hill top,900.20,B-02\r\n' +
        'D-3,Old mill,,\r\n' +
        'Total,,"2,150.30",\r\n';

      // The list offers it beside New, and opening it reads nothing new.
      const list = await visit(listPath(f.company));
      assert.equal(list.status, 200);
      assert.match(list.html, /Import from a file/u);
      assert.ok(
        list.html.includes(importPath(f.company).replaceAll('&', '&amp;')),
      );
      assert.equal((await visit(importPath(f.company))).status, 200);

      // A page of its own, its real form with a real file: what it asks beside
      // the file arrives, and only that.
      const ownPage = [
        ...list.html.matchAll(/<a[^>]*href="([^"]+)"[^>]*>([^<]*)</gu),
      ]
        .find(([, , words]) => words === 'Depot fees')?.[1]
        ?.replaceAll('&amp;', '&');
      assert.ok(ownPage, 'the page of its own is not on the list');
      const multipart = (fields: Record<string, string>) => {
        const edge = 'file-import-edge';
        const parts = Object.entries(fields).map(
          ([name, value]) =>
            `--${edge}\r\nContent-Disposition: form-data; name="${name}"${name === 'artifact' ? '; filename="fees.csv"\r\nContent-Type: text/csv' : ''}\r\n\r\n${value}\r\n`,
        );
        return visit(
          ownPage,
          { toString: () => `${parts.join('')}--${edge}--\r\n` } as never,
          { 'content-type': `multipart/form-data; boundary=${edge}` },
        );
      };
      const real = {
        _csrf: csrf(handle),
        importAction: 'upload',
        [`currency:${own('monthly_fee')}`]: 'CAD',
        [`total:${own('monthly_fee')}`]: '1,600.00',
        artifact: 'Code,Site name,Monthly fee\r\nD-9,West quay,1500.00\r\n',
      };
      const uploaded = await multipart(real);
      assert.equal(uploaded.status, 200, said(uploaded.html));
      assert.match(
        said(uploaded.html),
        /add up to 1,500\.00 CAD, and the total you typed is 1,600\.00 CAD/u,
        said(uploaded.html),
      );
      assert.equal((await multipart({ ...real, tenantId: 'x' })).status, 403);
      assert.equal((await multipart({ ...real, _csrf: 'x' })).status, 403);

      // Matching: three columns by name, one ordinary field proposed.
      const read = await post('upload', file);
      assert.equal(read.status, 200, said(read.html));
      assert.match(said(read.html), /Proposed: Gate code, text/u);
      const columns = matching(read.html);
      assert.deepEqual(columns, {
        'column-1': own('code'),
        'column-2': own('site_name'),
        'column-3': own('monthly_fee'),
        'column-4': 'ignore',
      });

      // The field: preview, draft and review; each is its own press, and
      // nothing is drafted by reading, matching or previewing.
      const drafts = async () =>
        (await pool.query('SELECT FROM platform.customization_patches'))
          .rowCount;
      const gate = { fieldLabel: 'Gate code', fieldType: 'text' };
      const preview = await post('fieldPreview', file, gate);
      assert.equal(preview.status, 200, said(preview.html));
      assert.match(
        said(preview.html),
        /Add Gate code as optional text on Depot/u,
      );
      assert.equal(await drafts(), 0, 'reading or previewing drafted a change');
      const token = formField(preview.html, 'fieldToken');
      for (const [fields, status] of [
        [{ ...gate, fieldToken: '0'.repeat(64) }, 409],
        [{ ...gate, fieldLabel: 'Site secret', fieldToken: token }, 409],
        [{ ...gate, fieldType: 'number', fieldToken: token }, 409],
        [{ ...gate, fieldType: 'money', fieldToken: token }, 404],
      ] as const)
        assert.equal(
          (await post('fieldSave', file, fields)).status,
          status,
          'another field was saved on this preview',
        );
      assert.equal(
        await drafts(),
        0,
        'another field was saved on this preview',
      );
      const saved = await post('fieldSave', file, {
        ...gate,
        fieldToken: token,
      });
      assert.equal(saved.status, 200, said(saved.html));
      assert.equal(await drafts(), 1);
      const before = await session.active();
      const has = (definition: { fields: readonly { fieldId: string }[] }) =>
        definition.fields.some((one) => one.fieldId === own('gate_code'));
      const reviewToken = formField(saved.html, 'fieldToken');
      const sent = await post('fieldSubmit', file, {
        ...gate,
        fieldToken: reviewToken,
      });
      assert.equal(sent.status, 200, said(sent.html));
      assert.match(said(sent.html), /Sent for review/u);
      // Nobody approved it: the application and the matching are as before.
      assert.deepEqual(await review.activations(), []);
      assert.equal((await session.active()).release, before.release);
      assert.ok(!has((await session.active()).definition));
      assert.equal(
        matching((await post('match', file)).html)['column-4'],
        'ignore',
        'a field nobody approved was offered',
      );
      const { rows } = await pool.query<{ preparation: string }>(
        `SELECT preparation_id AS preparation FROM platform.release_activation_preparations
          WHERE tenant_id=$1 AND environment_id=$2 AND staff_review_patch_id=$3`,
        [tenantId, environmentId, reviewToken.split('.')[0]],
      );
      assert.equal(rows.length, 1, 'expected one prepared review');
      await review.approve(
        rows[0]!.preparation as Parameters<typeof review.approve>[0],
        session.actor.principalId,
      );
      await review.activations();
      assert.ok(
        has((await session.active()).definition),
        'the field is not live',
      );

      // The same file again: its column finds the field that is now live.
      const again = await post('match', file);
      const mapped = matching(again.html);
      assert.equal(mapped['column-4'], own('gate_code'));

      // A check says what it would do and saves nothing.
      const bad = file.replace('900.20', '900.205').replace('Old mill', '');
      const refused = await post('check', bad, mapped);
      assert.equal(refused.status, 200);
      const words = said(refused.html);
      // Its total no longer adds up either: nothing of the file is offered.
      assert.match(words, /Nothing can be added yet/u, words);
      assert.match(words, /Row 5 is (?:a total|called a total)/u, words);
      assert.doesNotMatch(refused.html, /confirmToken/u);
      const checked = await post('check', file, mapped);
      const shown = said(checked.html);
      assert.match(shown, /Ready to add 3 records/u, shown);
      assert.match(shown, /Rows that are wrong 0/u);
      assert.match(shown, /row 5, total row/u);
      assert.match(shown, /2150\.30 CAD 2150\.30 CAD/u, shown);
      assert.deepEqual(await stored(), [], 'a check saved records');
      const confirmToken = formField(checked.html, 'confirmToken');
      assert.ok(
        checked.html.includes('Add 3 records to ' + companyOn(checked.html)),
        'Confirm does not name the company',
      );

      // A small file with long runs of spaces is refused, and quickly.
      const hostile = performance.now();
      const long = await post(
        'upload',
        'Fee\n' + ('1' + ' '.repeat(8_000) + 'x\n').repeat(30),
      );
      assert.equal(long.status, 200);
      assert.ok(performance.now() - hostile < 5_000, 'a small file took long');
      assert.match(
        said((await post('upload', 'Fee\n1' + ' '.repeat(9_000) + 'x\n')).html),
        /more than 8 KB/u,
      );

      // Confirm adds exactly what was checked: another file, matching or
      // token changes nothing.
      for (const [text, more] of [
        [bad, {}],
        [file.replace('900.20', '800.20').replace('2,150', '2,050'), {}],
        [file, { 'column-4': 'ignore' }],
        [file, { confirmToken: '0'.repeat(64) }],
      ] as const) {
        const other = await post('confirm', text, {
          ...mapped,
          confirmToken,
          ...more,
        });
        assert.deepEqual(await stored(), [], 'an unchecked file was added');
        assert.equal(other.status, 409, said(other.html));
      }

      // Two presses at once, then one more: the rows are added once.
      const presses = await Promise.all(
        [0, 1].map(() => post('confirm', file, { ...mapped, confirmToken })),
      );
      const outcomes = presses.map((p) => said(p.html));
      const into = companyOn(checked.html);
      assert.ok(
        outcomes.some((o) => o.includes('Added 3 records to ' + into)),
        outcomes.join('\n'),
      );
      // The other press says what the first one added, never "nothing".
      assert.ok(
        outcomes.some((o) =>
          o.includes('Already added to ' + into + ': 3 records'),
        ),
        'a double click was told nothing was added: ' + outcomes.join('\n'),
      );
      const rowsNow = await stored();
      assert.deepEqual(
        rowsNow.sort((a, b) => (String(a.code) < String(b.code) ? -1 : 1)),
        [
          {
            company: f.company,
            code: 'D-1',
            fee: rowsNow[0]!.fee,
            gate: 'A-17',
          },
          {
            company: f.company,
            code: 'D-2',
            fee: rowsNow[1]!.fee,
            gate: 'B-02',
          },
          { company: f.company, code: 'D-3', fee: null, gate: null },
        ],
      );
      assert.deepEqual(
        rowsNow.slice(0, 2).map((r) => Number(r.fee)),
        [1250.1, 900.2],
      );
      const repeated = await post('confirm', file, { ...mapped, confirmToken });
      assert.equal(repeated.status, 409);
      assert.match(said(repeated.html), /Already added to .*: 3 records/u);
      const same = said((await post('check', file, mapped)).html);
      assert.match(same, /Nothing to add/u);
      assert.match(same, /not added again 3 \(rows 2, 3, 4\)/u, same);
      // Rows with nothing unique: two alike are two records, and the same
      // file, its columns turned round, adds neither again.
      const yards = async () =>
        (
          await pool.query<{ company: string }>(
            `SELECT legal_entity_id AS company
               FROM north_star_module.${physicalNameFor('table', ns + 'entity.custom_yard')}
              WHERE tenant_id=$1 AND environment_id=$2 AND archived_at IS NULL`,
            [tenantId, environmentId],
          )
        ).rows.map((row) => row.company);
      const add = async (
        text: string,
        choices: Record<string, string>,
        company = f.company,
        repeats?: 'each' | 'one',
      ) => {
        choices = { ...choices, ...(repeats ? { repeats } : {}) };
        const check = await post('check', text, choices, company, 'yard');
        const offer = /name="confirmToken" value="([a-f0-9]{64})"/u.exec(
          check.html,
        )?.[1];
        return offer
          ? said(
              (
                await post(
                  'confirm',
                  text,
                  { ...choices, confirmToken: offer },
                  company,
                  'yard',
                )
              ).html,
            )
          : said(check.html);
      };
      const plain = {
        'column-1': ns + 'field.custom_yard_site_name',
        'column-2': 'ignore',
      };
      const twice = 'Site name,Note\nLay-by,x\nLay-by,x\n';
      const question = await add(twice, plain);
      assert.deepEqual(await yards(), [], 'a repeated row was added unasked');
      assert.match(question, /rows 2, 3\. Are they separate records/u);
      const single = await post(
        'check',
        twice,
        { ...plain, repeats: 'one' },
        f.company,
        'yard',
      );
      assert.match(said(single.html), /Ready to add 1 record /u);
      assert.match(said(single.html), /row 3, the same as row 2/u);
      assert.match(
        await add(twice, plain, f.company, 'each'),
        /Added 2 records/u,
      );
      // Even when asked for each of them again.
      const turned = await add(
        'Note,Site name\nx,Lay-by\nx,Lay-by\n',
        {
          'column-1': 'ignore',
          'column-2': ns + 'field.custom_yard_site_name',
        },
        f.company,
        'each',
      );
      assert.equal((await yards()).length, 2, 'a row was added twice');
      assert.match(turned, /Nothing to add/u);

      // A record that a person archived still stands for its row: the file does
      // not bring a second one in its place, and the row is named.
      await pool.query(
        `UPDATE north_star_module.${physicalNameFor('table', ns + 'entity.custom_yard')}
            SET archived_at=clock_timestamp()
          WHERE tenant_id=$1 AND environment_id=$2 AND archived_at IS NULL`,
        [tenantId, environmentId],
      );
      const archived = await add('Site name,Note\nLay-by,x\nLay-by,x\n', plain);
      assert.deepEqual(await yards(), [], 'an archived row was added again');
      assert.match(archived, /Rows that are wrong 2/u, archived);
      assert.equal(archived.match(/is archived, and not because/gu)?.length, 2);
      const size = await pool.query<{ mb: string }>(
        "SELECT (pg_database_size('postgres')/1048576)::text AS mb",
      );
      t.diagnostic('database MB: ' + size.rows[0]!.mb);
    },
    { drafts: true, initial: installed() },
  );
});
