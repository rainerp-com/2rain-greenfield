// postgres-suite: postgres-752 (estimate 78 s)
/**
 * OPEN-MORE-1: the list "Changes" in the real sign-in. An owner turns it on for
 * a type the program has never heard of, with no word of the installer; then its
 * page says who changed what, from which value to which, also what was changed
 * before. Who may not read a field reads that something is left out, and not its
 * name; who may not open the record gets nothing. What was asked for and was not
 * to be had stays shut.
 */
import '../helpers/use-shipped-design.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { releaseOf } from '../helpers/clocks-fixture.js';
import { entity, field } from '../helpers/other-names-types.js';
import { placed } from '../helpers/place-plan-fixture.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { colleagueWith, nobody, visitAs } from '../helpers/staff-colleague.js';
import { CUSTOMIZE, signedInOwnerOf } from '../helpers/staff-engine-part.js';
import {
  asServed,
  customizeForm,
  pageOf,
  pageSays,
  saveNew,
  type Visit,
} from '../helpers/staff-forms.js';
import { anotherApprover } from '../helpers/staff-other-approver.js';
import { sessionFor } from '../helpers/staff-preview-client.js';
import { withoutElement } from '../helpers/visible-text.js';

type Row = Record<string, unknown>;
const KIND = 'declareChangeHistory';
const DRAFTED = /data-customize-result="drafted"/u;
const KEEPER = 'keeper';

const initial = () => {
  const shipped = JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as Row;
  const authored: Row = {
    ...placed(shipped, [
      {
        kind: 'addRecordType',
        label: 'Kennel',
        companyOwnership: 'entityOwned',
        fields: [
          { label: 'Name', type: 'text', required: true },
          { label: 'Bedding', type: 'text' },
          { label: 'Zwingo', type: 'text' },
        ],
      },
      (design: Row) => ({
        kind: 'saveStaffRole',
        role: {
          roleKey: KEEPER,
          label: 'Keeper',
          applicationPermissions: (design.permissions as Row[])
            .map(({ permissionId }) => String(permissionId))
            .filter((id) => id.includes(':permission.custom_kennel')),
        },
      }),
      {
        kind: 'declareRoleReads',
        roleKey: KEEPER,
        entity: entity('kennel'),
        hiddenFields: [field('kennel_zwingo')],
      },
    ]),
    package: shipped.package,
  };
  return { authored, compiled: releaseOf(authored) };
};

test(
  'a signed-in owner turns on the list of changes, and each person reads what they may',
  { timeout: 900_000 },
  async () => {
    await withStaffBrowser(
      async (f) => {
        const who = await signedInOwnerOf(f);
        const { company } = f;
        const colleague = await anotherApprover(
          f.pool,
          { tenantId: f.realm.tenantId, environmentId: f.realm.environmentId },
          'Colleague',
        );

        // 1. A kennel, changed before anybody asked for the list.
        const kennel = await saveNew(
          who.visit,
          'custom_kennel',
          { name: 'North', bedding: 'Straw', zwingo: 'quiet' },
          {},
          company,
        );
        const page = pageOf('custom_kennel', company, { record: kennel });
        const form = `/?${new URLSearchParams({
          surface: 'northstar.app:surface.custom_kennel_form',
          record: kennel,
          'northstar.app:parameter.custom_kennel_get_legal_entity_scope':
            company,
        }).toString()}`;
        const edit =
          /<form id="surface-record-form"[^>]*>([\s\S]*?)<\/form>/u.exec(
            (await who.visit(form)).html,
          )?.[1];
        assert.ok(edit, 'the kennel cannot be edited');
        const saved = await who.visit(form, {
          ...asServed(edit),
          [`value:${field('kennel_bedding')}`]: 'Wool',
          [`value:${field('kennel_zwingo')}`]: 'plomb',
        });
        assert.ok(saved.status < 400, pageSays(saved.html));
        const read = async (visit: Visit) => {
          const { html, status } = await visit(page);
          return { status, html, says: pageSays(html, 20_000) };
        };
        assert.doesNotMatch((await read(who.visit)).says, /Straw/u);

        // 2. The list, from the first day; and nothing else of its kind.
        const way = (await who.visit(CUSTOMIZE)).html;
        assert.doesNotMatch(way, /not to be had/u);
        const { typed } = await customizeForm(
          who.visit,
          KIND,
          /^Kennel: list its changes on its page$/u,
        );
        for (const visit of [
          visitAs(f, await sessionFor(f, colleague)),
          nobody(f),
        ])
          assert.doesNotMatch((await visit(CUSTOMIZE, typed)).html, DRAFTED);
        const drafted = await who.visit(CUSTOMIZE, typed);
        assert.match(drafted.html, DRAFTED, pageSays(drafted.html));
        await who.live(drafted.html);
        await who.signInAgain();

        // 3. The owner reads all of it, with the name of who did it.
        const own = await read(who.visit);
        assert.match(own.says, /Pilot owner .*Bedding.* Straw Wool/u);
        assert.match(own.says, /Zwingo.* quiet plomb/u);

        // 4. Somebody from whom a field is kept.
        const keeper = await read(
          await colleagueWith(f, colleague, { roleKey: KEEPER }),
        );
        assert.match(keeper.says, /Bedding.* Straw Wool/u);
        assert.match(
          keeper.says,
          /Something is left out: a change of a field or a line that you may not see/u,
        );
        // The page says by itself which field is kept from a role. The list does
        // not, and no value of it stands anywhere.
        const written = withoutElement(keeper.html, 'script');
        assert.match(written, /<\/body>/u, 'the page was read to its end');
        const told = /.{0,80}(?:zwingo|plomb|quiet).{0,80}/iu.exec(
          written.replace(/<p[^>]* data-withheld-fields>[^<]*<\/p>/u, ''),
        );
        assert.equal(
          told?.[0],
          undefined,
          'a hidden field is told by the list of changes',
        );

        // 5. Who may not open the record, and who has no sign-in.
        for (const visit of [
          await colleagueWith(f, colleague, {
            without: [
              'northstar.app:permission.custom_kennel_read',
              'northstar.app:permission.custom_kennel_list',
              'northstar.app:permission.custom_kennel_get',
            ],
          }),
          nobody(f),
        ])
          assert.doesNotMatch(
            (await read(visit)).html,
            /Straw|Wool|plomb|Bedding/u,
            'the changes of a record nobody may open were told',
          );
      },
      { drafts: true, customize: {}, initial: initial() },
    );
  },
);
