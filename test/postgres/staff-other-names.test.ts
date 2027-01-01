// postgres-suite: postgres-872 (estimate 110 s)
/**
 * OPEN-MORE-1: other names in the real sign-in. An owner turns them on for a
 * type the program has never heard of, with no word of the installer; another
 * person says yes; a name is added on an ordinary form, and it finds the record
 * in the search box, in a choice on a form and in a file that is read in. Who may
 * not change the application, or has no sign-in, changes nothing, and the
 * installer can close it again.
 */
import '../helpers/use-shipped-design.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { csrf } from '../../apps/api/src/staff-protocol.js';
import { releaseOf } from '../helpers/clocks-fixture.js';
import { takesFile } from '../helpers/file-import-world.js';
import {
  entity,
  HARNESS_NAMES,
  kennelTypes,
} from '../helpers/other-names-types.js';
import { placed } from '../helpers/place-plan-fixture.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import {
  CUSTOMIZE,
  NOT_OPEN,
  signedInOwnerOf,
} from '../helpers/staff-engine-part.js';
import {
  customizeForm,
  hiddenOf,
  pageOf,
  pageSays,
  saveNew,
} from '../helpers/staff-forms.js';
import { anotherApprover } from '../helpers/staff-other-approver.js';
import { sessionFor, transport } from '../helpers/staff-preview-client.js';

type Row = Record<string, unknown>;
const KIND = 'declareOtherNames';
const DRAFTED = /data-customize-result="drafted"/u;

const initial = () => {
  const shipped = JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as Row;
  const authored: Row = {
    ...placed(shipped, [
      ...kennelTypes(),
      takesFile(entity('walk')),
      // A type with lines is filled in where a choice is searched for.
      {
        kind: 'addRecordType',
        label: 'Outing',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }],
      },
      {
        kind: 'addLink',
        entity: entity('outing'),
        target: entity('harness'),
        label: 'Harness',
      },
      {
        kind: 'addLineTable',
        entity: entity('outing'),
        label: 'Stops',
        fields: [{ label: 'Where', type: 'text', required: true }],
      },
    ]),
    package: shipped.package,
  };
  return { authored, compiled: releaseOf(authored) };
};

test(
  'a signed-in owner gives a type other names from the first day, and a name finds its record everywhere',
  { timeout: 900_000 },
  async () => {
    await withStaffBrowser(
      async (f) => {
        const who = await signedInOwnerOf(f);
        const { company } = f;

        // 1. Nobody typed a word, and the way is there.
        const { html, typed } = await customizeForm(
          who.visit,
          KIND,
          /^Harness: its records can have other names$/u,
        );
        assert.match(
          pageSays(html),
          /A list “Other names of Harness” is made/u,
        );

        // 2. Who may not change the application, and who has no sign-in.
        const colleague = await anotherApprover(
          f.pool,
          { tenantId: f.realm.tenantId, environmentId: f.realm.environmentId },
          'Colleague',
        );
        for (const [handle, headers] of [
          [await sessionFor(f, colleague), {}],
          ['x'.repeat(43), { authorization: `Bearer ${'k'.repeat(43)}` }],
        ] as const) {
          const go = transport(f, handle);
          assert.doesNotMatch((await go(CUSTOMIZE)).html, /declareOtherNames/u);
          const tried = await go(
            CUSTOMIZE,
            new URLSearchParams({ _csrf: csrf(handle), ...typed }),
            headers,
          );
          assert.doesNotMatch(
            tried.html,
            DRAFTED,
            'other names were drafted without the right',
          );
        }

        // 3. Sent, approved by another person, live.
        const drafted = await who.visit(CUSTOMIZE, typed);
        assert.match(drafted.html, DRAFTED, pageSays(drafted.html));
        assert.match(
          pageSays(drafted.html),
          /another name of one record of “Harness”/u,
        );
        await who.live(drafted.html);
        await who.signInAgain();

        // 4. A harness, and a name for it, each on its ordinary form.
        const harness = await saveNew(
          who.visit,
          'custom_harness',
          { name: 'Harness RX-1' },
          {},
          company,
        );
        await saveNew(
          who.visit,
          'custom_harness',
          { name: 'Harness BX-2' },
          {},
          company,
        );
        const own = pageOf('custom_harness', company, { record: harness });
        assert.match(
          pageSays((await who.visit(own)).html),
          /Other names .*No other name yet/u,
        );
        await saveNew(
          who.visit,
          HARNESS_NAMES,
          { other_name: 'Old Betsy' },
          { harness },
          company,
        );
        assert.match(
          pageSays((await who.visit(own)).html),
          /Other names .*Old Betsy/u,
        );

        // 5. The search box of the list.
        const found = pageSays(
          (await who.visit(pageOf('custom_harness', company, { q: 'betsy' })))
            .html,
        );
        assert.match(found, /RX-1 .*Also called: Old Betsy/u);
        assert.doesNotMatch(found, /BX-2/u);

        // 6. A choice on a form: searched for by the name.
        const form = `/?${new URLSearchParams({
          surface: 'northstar.app:surface.custom_outing_form',
          'northstar.app:parameter.custom_outing_get_legal_entity_scope':
            company,
        }).toString()}`;
        const opened = (await who.visit(form)).html;
        const box = /name="(draftSearch:[^"]+relation[^"]*harness[^"]*)"/u.exec(
          opened,
        )?.[1];
        assert.ok(box, `no choice to search: ${pageSays(opened)}`);
        const searched = await who.visit(form, {
          ...hiddenOf(opened),
          [box]: 'betsy',
          draftAction: box.replace('draftSearch:', 'search:'),
        });
        assert.match(
          pageSays(searched.html),
          /Harness RX-1.*also called Old Betsy/u,
        );

        // 7. A file that names it.
        const list = `/?${new URLSearchParams({
          importFile: 'northstar.app:surface.custom_walk_list',
          importCompany: company,
        }).toString()}`;
        const file = {
          artifact: Buffer.from(
            'Name,Harness\nEast,Old Betsy\nPond,Nobody\n',
          ).toString('base64'),
          fileName: 'walks.csv',
        };
        const read = await who.visit(list, { ...file, importAction: 'match' });
        const columns = Object.fromEntries(
          [
            ...read.html.matchAll(
              /<select id="(column-\d+)"[^>]*>([\s\S]*?)<\/select>/gu,
            ),
          ].map(([, name, options]) => [
            name!,
            /value="([^"]+)" selected/u.exec(options!)?.[1] ?? 'ignore',
          ]),
        );
        const checked = pageSays(
          (
            await who.visit(list, {
              ...file,
              ...columns,
              importAction: 'check',
            })
          ).html,
        );
        assert.match(checked, /Rows ready to add 1/u, checked);
        assert.match(checked, /No Harness called "Nobody"/u, checked);

        // 8. Closed by the installer: no way there, and what stands stays.
        await who.installer('close-kinds', KIND);
        assert.doesNotMatch(
          (await who.visit(CUSTOMIZE)).html,
          /declareOtherNames/u,
          'the installer closed it and the way is there',
        );
        assert.match(
          (await who.visit(`${CUSTOMIZE}=&changeKind=${KIND}&offer=0`)).html,
          NOT_OPEN,
        );
        assert.doesNotMatch((await who.visit(CUSTOMIZE, typed)).html, DRAFTED);
        assert.match(
          pageSays((await who.visit(own)).html),
          /Other names .*Old Betsy/u,
        );
        await who.installer('open-kinds', KIND);
        assert.match((await who.visit(CUSTOMIZE)).html, /declareOtherNames/u);
      },
      { drafts: true, customize: {}, initial: initial() },
    );
  },
);
