// postgres-suite: postgres-840 (estimate 180 s)
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

// SCREENS-JOIN-1: an edit that is refused comes back as the edit of the same
// record, on a record type the code never names, through the form's own address
// as a browser sends it. Counted afterwards: no second record was made.

const ns = 'northstar.app';
const TYPE = 'custom_kiln_load';
const field = (local: string) => `${ns}:field.${TYPE}_${local}`;
const surface = (role: string) => `${ns}:surface.${TYPE}_${role}`;
const V = 'v6';

const unescaped = (text: string) =>
  text
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&');
const attribute = (tag: string, name: string) => {
  const found = new RegExp(`\\s${name}="([^"]*)"`, 'u').exec(tag);
  return found ? unescaped(found[1]!) : null;
};
/** What a browser would send for this form: its own controls and those that
 * stand elsewhere and name it, and the address it goes to. */
function formOf(html: string, id: string) {
  const at = html.search(new RegExp(`<form\\b[^>]*\\sid="${id}"`, 'u'));
  assert.notEqual(at, -1, `the page has the form ${id}`);
  const end = html.indexOf('</form>', at);
  const values: Record<string, string> = {};
  for (const found of html.matchAll(
    /<(input|select|textarea)\b[^>]*>(?:([\s\S]*?)<\/\1>)?/gu,
  )) {
    const tag = /^<[^>]*>/u.exec(found[0])![0];
    const name = attribute(tag, 'name');
    const own = attribute(tag, 'form');
    const inside = found.index > at && found.index < end;
    if (!name || (own === null ? !inside : own !== id)) continue;
    if (/\stype="(?:checkbox|radio)"/u.test(tag) && !/\schecked/u.test(tag))
      continue;
    if (tag.startsWith('<select')) {
      const options = [
        ...found[0].matchAll(/<option value="([^"]*)"([^>]*)>/gu),
      ];
      values[name] = unescaped(
        (options.find((one) => one[2]!.includes('selected')) ??
          options[0])?.[1] ?? '',
      );
    } else
      values[name] = tag.startsWith('<textarea')
        ? unescaped(
            html.slice(
              found.index + tag.length,
              html.indexOf('</textarea>', found.index),
            ),
          )
        : (attribute(tag, 'value') ?? '');
  }
  return {
    action: attribute(/^<[^>]*>/u.exec(html.slice(at))![0], 'action')!,
    values,
  };
}

const STEPS = [
  {
    kind: 'addRecordType',
    label: 'Kiln load',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text', required: true },
      { label: 'Pieces', type: 'number', required: true },
      { label: 'Fired on', type: 'date', required: true },
      { label: 'Note', type: 'text' },
    ],
  },
  {
    kind: 'addAddressField',
    schemaVersion: V,
    entity: `${ns}:entity.${TYPE}`,
    fieldId: field('stands_at'),
    label: 'Stands at',
    required: false,
  },
  {
    kind: 'addValidation',
    rule: {
      kind: 'validationRule',
      schemaVersion: V,
      ruleId: `${ns}:rule.${TYPE}_pieces`,
      targetId: `${ns}:entity.${TYPE}`,
      boundOperationIds: ['create', 'update'].map(
        (one) => `${ns}:operation.${TYPE}_${one}`,
      ),
      trigger: { kind: 'afterDefaultsOrChangedFields', schemaVersion: V },
      absence: { kind: 'validationThreeValued', schemaVersion: V },
      effect: 'refuse',
      existingRecords: 'grandfather',
      message: 'A load has at least one piece.',
      fieldAnchors: [field('pieces')],
      predicate: {
        kind: 'comparison',
        schemaVersion: V,
        operator: 'greaterThan',
        left: {
          schemaVersion: V,
          kind: 'field',
          fieldId: field('pieces'),
          select: 'value',
        },
        right: {
          schemaVersion: V,
          kind: 'literal',
          scalar: { kind: 'integer', value: '0' },
        },
      },
    },
  },
];

test(
  'a refused edit is still the edit of that record, from its form and from a typed row, and never overwrites a change made meanwhile',
  { timeout: 900_000 },
  async () => {
    await withEphemeralPostgres(
      'refused-edit-keeps-record',
      async ({ connection }) => {
        const options = {
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'refused-edit',
        };
        const app = await startComposedApplication({ ...options, port: 0 });
        const opened = await openCustomizeService(options);
        try {
          for (const step of STEPS) {
            const drafted = await opened.service.draft(step, 'visualBuilder');
            assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
            await opened.service.approve(drafted.patchId);
            await opened.service.activate(drafted.patchId);
          }
          const world = worldOver(app.runtime, String(connection.database));
          const make = async (name: string) => {
            const made = await world.invoke(`${TYPE}_create`, {
              recordId: randomUUID(),
              legalEntityId: COMPANY,
              values: {
                [field('name')]: name,
                [field('pieces')]: '12',
                [field('fired_on')]: '2031-03-04',
                [field('stands_at')]: {
                  schemaVersion: 'northstar.address-value/v1',
                  text: '7 Clay Lane, Potterton',
                  lines: ['7 Clay Lane'],
                  city: 'Potterton',
                },
              },
            });
            assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
            return made.readBack!.recordId;
          };
          const stored = () => world.list(`${ns}:query.${TYPE}_list`);
          const one = async (recordId: string) =>
            (await stored()).find((record) => record.recordId === recordId)!;
          const origin = new URL(app.baseUrl).origin;
          const open = async (address: string) => {
            const answer = await fetch(new URL(address, app.baseUrl), {
              redirect: 'manual',
            });
            const html = await answer.text();
            assert.equal(answer.status, 200, html.slice(0, 500));
            return html;
          };
          const send = async (
            { action, values }: ReturnType<typeof formOf>,
            typed: Record<string, string> = {},
          ) => {
            const answer = await fetch(new URL(action, app.baseUrl), {
              method: 'POST',
              redirect: 'manual',
              headers: { origin },
              body: new URLSearchParams({ ...values, ...typed }),
            });
            return {
              status: answer.status,
              location: answer.headers.get('location'),
              html: await answer.text(),
            };
          };
          const scope = (query: string) =>
            `${encodeURIComponent(`${ns}:parameter.${TYPE}_${query}_legal_entity_scope`)}=${COMPANY}`;
          const edit = async (recordId: string) =>
            formOf(
              await open(
                `/?surface=${surface('form')}&record=${recordId}&${scope('get')}`,
              ),
              'surface-record-form',
            );
          const row = async (recordId: string) =>
            formOf(
              await open(
                `/?surface=${surface('list')}&typing=${recordId}&${scope('list')}`,
              ),
              `type-${recordId}`,
            );
          const value = (local: string) => `value:${field(local)}`;
          /** The refused page still holds the record, its update and the
           * revision that was posted. */
          const still = (
            refused: Awaited<ReturnType<typeof send>>,
            posted: ReturnType<typeof formOf>,
            words: RegExp,
          ) => {
            assert.equal(refused.status, 422, refused.html.slice(0, 500));
            assert.match(refused.html, words);
            const again = formOf(refused.html, 'surface-record-form');
            for (const name of ['recordId', 'operationId', 'expectedRevision'])
              assert.equal(again.values[name], posted.values[name], name);
            return again;
          };

          const [first, second, third] = [
            await make('Blue bowls'),
            await make('Tall vases'),
            await make('Small cups'),
          ];

          // 1. Spaces in a required text, from the record's own form.
          let form = await edit(first);
          let again = still(
            await send(form, { [value('name')]: '   ' }),
            form,
            /Enter a value for Name/u,
          );
          let saved = await send(again, { [value('name')]: 'Blue bowls, big' });
          assert.ok(
            [200, 303].includes(saved.status),
            saved.html.slice(0, 500),
          );
          assert.equal(
            (await one(first)).values[field('name')],
            'Blue bowls, big',
          );

          // 2. A rule of the company, from the same form.
          form = await edit(first);
          again = still(
            await send(form, { [value('pieces')]: '0' }),
            form,
            /A load has at least one piece/u,
          );
          assert.equal(again.values[value('pieces')], '0');
          saved = await send(again, { [value('pieces')]: '3' });
          assert.ok(
            [200, 303].includes(saved.status),
            saved.html.slice(0, 500),
          );
          assert.equal((await one(first)).values[field('pieces')], '3');

          // 3. A required number and a required day that were emptied are named.
          form = await edit(first);
          const both = await send(form, {
            [value('pieces')]: '',
            [value('fired_on')]: '',
          });
          still(both, form, /Enter a value for Pieces/u);
          assert.match(both.html, /Enter a value for Fired on/u);

          // 4. A typed row: what it sends stands outside its form, and it goes
          // back to the list it was typed in.
          form = await row(second);
          assert.equal(
            new URLSearchParams(form.values.rowList).get('surface'),
            surface('list'),
          );
          assert.ok(Object.hasOwn(form.values, value('pieces')));
          saved = await send(form, { [value('pieces')]: '14' });
          assert.equal(saved.status, 303, saved.html.slice(0, 500));
          assert.ok(saved.location?.includes(`saved=${second}`));
          assert.equal((await one(second)).values[field('pieces')], '14');

          // 5. The same two refusals from a typed row; its way back stays.
          for (const [typed, words, cured] of [
            [{ name: '  ' }, /Enter a value for Name/u, { name: 'Vases' }],
            [{ pieces: '0' }, /at least one piece/u, { pieces: '15' }],
          ] as const) {
            const named = (of: Readonly<Record<string, string>>) =>
              Object.fromEntries(
                Object.entries(of).map(([local, text]) => [value(local), text]),
              );
            form = await row(second);
            const refused = await send(form, named(typed));
            again = still(refused, form, words);
            assert.equal(again.values.rowList, form.values.rowList);
            assert.match(
              refused.html,
              new RegExp(`data-form-cancel href="[^"]*#row-${second}"`, 'u'),
            );
            saved = await send(again, named(cured));
            assert.equal(saved.status, 303, saved.html.slice(0, 500));
            assert.ok(saved.location?.includes(`saved=${second}`));
          }
          assert.equal((await one(second)).values[field('name')], 'Vases');
          assert.equal((await one(second)).values[field('pieces')], '15');

          // 6. Somebody else changes the record in between: the page says so,
          // and the next save is refused instead of writing over it.
          for (const opened of [edit, row]) {
            form = await opened(third);
            const now = await one(third);
            const note = randomUUID();
            const other = await world.invoke(`${TYPE}_update`, {
              recordId: third,
              expectedRevision: now.revision,
              patch: { [field('note')]: note },
            });
            assert.equal(other.outcome, 'succeeded', JSON.stringify(other));
            const refused = await send(form, { [value('name')]: ' ' });
            again = still(refused, form, /Enter a value for Name/u);
            assert.match(refused.html, /data-form-changed/u);
            const late = await send(again, { [value('name')]: 'Mine' });
            assert.ok([409, 422].includes(late.status), String(late.status));
            const after = await one(third);
            assert.equal(after.values[field('note')], note);
            assert.equal(after.values[field('name')], 'Small cups');
          }
          // A stale row is refused at its first save too.
          form = await row(third);
          const now = await one(third);
          await world.invoke(`${TYPE}_update`, {
            recordId: third,
            expectedRevision: now.revision,
            patch: { [field('note')]: 'later' },
          });
          const stale = await send(form, { [value('name')]: 'Mine' });
          assert.ok([409, 422].includes(stale.status), String(stale.status));
          assert.equal((await one(third)).values[field('name')], 'Small cups');

          // 7. The one line of an address is emptied while its street and city
          // are still filled: the address stays. All of it emptied: it goes.
          const address = value('stands_at');
          form = await edit(first);
          assert.equal(form.values[address], '7 Clay Lane, Potterton');
          saved = await send(form, { [address]: '' });
          assert.ok(
            [200, 303].includes(saved.status),
            saved.html.slice(0, 500),
          );
          assert.match(
            JSON.stringify((await one(first)).values[field('stands_at')]),
            /7 Clay Lane, Potterton/u,
          );
          form = await edit(first);
          saved = await send(form, {
            [address]: '',
            [`${address}.lines`]: '',
            [`${address}.city`]: '',
          });
          assert.ok(
            [200, 303].includes(saved.status),
            saved.html.slice(0, 500),
          );
          assert.equal(
            (await one(first)).values[field('stands_at')] ?? null,
            null,
          );

          assert.equal((await stored()).length, 3, 'no second record was made');
        } finally {
          await opened.close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
