// postgres-suite: postgres-composed-advancement
// AI-IMPORT-S1, over the signed-in staff ERP's own HTTPS pages: one CSV into
// one owner-built record type. A column with no field becomes the Builder's
// ordinary added field, reviewed by another person and live before any row
// uses it; a check saves nothing and says what it would do; Confirm adds the
// rows whole or not at all, once, into the company of the page.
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

test('a file goes into one record type once: reviewed fields, an honest check, whole or nothing, one company', async (t) => {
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
      assert.match(words, /Nothing can be added yet/u);
      assert.match(words, /Rows refused 3/u, words);
      assert.match(words, /4 Site name This value is required\./u, words);
      assert.doesNotMatch(words, /differs/u, words);
      assert.doesNotMatch(refused.html, /confirmToken/u);
      // One unreadable cell stops the whole file: its good rows are not
      // offered as if they were all of it.
      const partly = await post(
        'check',
        'Code,Site name,Monthly fee\nD-8,Good,1.00\nD-9,Bad,about ten\n',
        {
          'column-1': own('code'),
          'column-2': own('site_name'),
          'column-3': own('monthly_fee'),
        },
      );
      assert.match(said(partly.html), /"about ten" is not a number/u);
      assert.doesNotMatch(
        partly.html,
        /confirmToken/u,
        'a file with a refused row was offered as a whole',
      );
      const checked = await post('check', file, mapped);
      const shown = said(checked.html);
      assert.match(shown, /Ready to add 3 records/u, shown);
      assert.match(shown, /Rows refused 0/u);
      assert.match(shown, /row 5, total row/u);
      assert.match(shown, /2150\.30 CAD 2150\.30 CAD/u, shown);
      assert.deepEqual(await stored(), [], 'a check saved records');
      const confirmToken = formField(checked.html, 'confirmToken');
      assert.ok(
        checked.html.includes('Add 3 records to ' + companyOn(checked.html)),
        'Confirm does not name the company',
      );

      // A currency in the file is compared whatever its column goes to, and
      // one unreadable cell refuses its own row only.
      const priced =
        'Code,Site name,Monthly fee,Currency\n' +
        'C-1,A,100.00,USD\nC-2,B,200.00,CAD\nC-3,C,50.00,n/a\n';
      for (const currency of [own('gate_code'), 'ignore']) {
        const mixed = await post('check', priced, {
          ...mapped,
          'column-4': currency,
        });
        const text = said(mixed.html);
        assert.match(text, /Rows refused 2/u, text);
        assert.match(text, /2 Monthly fee The file says USD/u, text);
        assert.match(text, /4 Monthly fee "n\/a" in the "Currency"/u, text);
        assert.doesNotMatch(mixed.html, /confirmToken/u);
      }

      // "$" alone names no currency: the page says the field's, and nothing
      // is added until the person confirms it, once for the file.
      const dollars =
        'Code,Site name,Monthly fee\nS-1,Pier,$70.00\nS-2,Quay,$30.00\n';
      const three = {
        'column-1': own('code'),
        'column-2': own('site_name'),
        'column-3': own('monthly_fee'),
      };
      const asked = await post('check', dollars, three);
      assert.match(
        said(asked.html),
        /Monthly fee goes to Monthly fee, which is in CAD/u,
      );
      const dollarToken = formField(asked.html, 'confirmToken');
      const silent = await post('confirm', dollars, {
        ...three,
        confirmToken: dollarToken,
      });
      assert.deepEqual(await stored(), [], 'a bare "$" was taken as CAD');
      assert.equal(silent.status, 422, said(silent.html));
      assert.match(said(silent.html), /Confirm what “\$” means/u);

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

      // Re-sorted, its columns moved, matched otherwise: still the same rows.
      const sorted =
        'Gate code,Code,Monthly fee,Site name\n' +
        ',D-3,,Old mill\n' +
        'B-02,D-2,900.20,Hill top\n' +
        'A-17,D-1,"1,250.10","Harbour, west"\n';
      const moved = await post('check', sorted, {
        'column-1': 'ignore',
        'column-2': own('code'),
        'column-3': own('monthly_fee'),
        'column-4': own('site_name'),
      });
      assert.match(said(moved.html), /Nothing to add/u);
      assert.equal((await stored()).length, 3, 'a row was added twice');

      // A row of that file with one more: the known row is skipped, the
      // unique code refuses a changed copy of it, the new one is offered.
      const grown = file.replace(
        'Total,,"2,150.30",',
        'D-4,New yard,10.00,C-1\r\nTotal,,"2,160.30",',
      );
      assert.match(
        said((await post('check', grown, mapped)).html),
        /Ready to add 1 record /u,
      );
      const copied = await post('check', 'Code,Site name\nD-1,Renamed\n', {
        'column-1': own('code'),
        'column-2': own('site_name'),
      });
      assert.match(said(copied.html), /already has this value/u);

      // An archived record still stands for its row: the file does not bring
      // a second one in its place.
      await pool.query(
        `UPDATE north_star_module.${physicalNameFor('table', ns + 'entity.custom_yard')}
            SET archived_at=clock_timestamp()
          WHERE tenant_id=$1 AND environment_id=$2 AND archived_at IS NULL`,
        [tenantId, environmentId],
      );
      const archived = await add('Site name,Note\nLay-by,x\nLay-by,x\n', plain);
      assert.deepEqual(await yards(), [], 'an archived row was added again');
      assert.match(archived, /not added again 2 \(rows 2, 3\)/u, archived);
      // The largest file the page takes goes through whole.
      const full =
        'Site name,Note\n' +
        Array.from({ length: 100 }, (_, i) => `Bay ${String(i)},z\n`).join('');
      const started = performance.now();
      assert.match(await add(full, plain), /Added 100 records/u);
      t.diagnostic(
        '100 rows, check and confirm: ' +
          String(Math.round(performance.now() - started)) +
          ' ms',
      );
      assert.equal((await yards()).length, 100);
      assert.match(
        said((await post('upload', full + 'One more,z\n')).html),
        /more than 100 rows/u,
      );

      // Another company: a person of one company cannot name the other, with
      // the file, the check or a confirmation made for the first.
      const entityForm = await visit(
        '/?surface=' + ns + 'surface.legal_entity_form',
      );
      assert.equal(entityForm.status, 200);
      const markup =
        /<form id="surface-record-form"[^>]*>([\s\S]*?)<\/form>/u.exec(
          entityForm.html,
        )![1]!;
      const south = formField(markup, 'recordId');
      const creation = new URLSearchParams({
        _csrf: csrf(handle),
        operationId: formField(markup, 'operationId'),
        idempotencyKey: formField(markup, 'idempotencyKey'),
        recordId: south,
      });
      for (const [, id] of markup.matchAll(/name="empty:([^"]+)"/gu)) {
        creation.set('empty:' + id!, 'nothing');
        creation.set('value:' + id!, '');
      }
      for (const [name, value] of [
        ['code', 'SOUTH'],
        ['name', 'South company'],
        ['status', ns + 'option.legal_entity_status_active'],
        ['is_default', 'false'],
        ['lists_only', 'false'],
      ] as const) {
        creation.set('value:' + ns + 'field.legal_entity_' + name, value);
      }
      const madeSouth = await visit(
        '/?surface=' + ns + 'surface.legal_entity_form',
        creation,
      );
      assert.equal(madeSouth.status, 200, said(madeSouth.html));
      // A confirmation made for one company does not add to another, even
      // for a person who may add to both; checked there, it does.
      const fresh = 'Site name,Note\nCrossed yard,y\n';
      const offered = formField(
        (await post('check', fresh, plain, f.company, 'yard')).html,
        'confirmToken',
      );
      const inSouth = async () =>
        (await yards()).filter((company) => company === south).length;
      const crossed = await post(
        'confirm',
        fresh,
        { ...plain, confirmToken: offered },
        south,
        'yard',
      );
      assert.equal(await inSouth(), 0, 'rows went into another company');
      assert.equal(crossed.status, 409, said(crossed.html));
      const there = await post('check', fresh, plain, south, 'yard');
      assert.equal(companyOn(there.html), 'South company');
      assert.match(
        await add(fresh, plain, south),
        /Added 1 record to South company/u,
      );
      assert.match(await add(fresh, plain), /Added 1 record /u);
      assert.equal(await inSouth(), 1);
      const narrowed = await pool.query(
        `UPDATE platform.current_policy_memberships m SET legal_entity_id=$3
           FROM platform.current_policy_roles r
          WHERE (r.tenant_id,r.environment_id,r.role_id)=(m.tenant_id,m.environment_id,m.role_id)
            AND r.tenant_id=$1 AND r.environment_id=$2 AND m.revoked_at IS NULL
            AND m.principal_id=$4`,
        [tenantId, environmentId, f.company, session.actor.principalId],
      );
      assert.ok(narrowed.rowCount);
      assert.equal((await visit(importPath(south, 'yard'))).status, 404);
      for (const action of ['upload', 'check', 'confirm'])
        assert.equal(
          (
            await post(
              action,
              fresh,
              { ...plain, confirmToken: offered },
              south,
              'yard',
            )
          ).status,
          404,
          action + ' reached another company',
        );
      assert.equal(await inSouth(), 1, 'rows went into another company');
      const size = await pool.query<{ mb: string }>(
        "SELECT (pg_database_size('postgres')/1048576)::text AS mb",
      );
      t.diagnostic('database MB: ' + size.rows[0]!.mb);
    },
    { drafts: true, initial: installed() },
  );
});
