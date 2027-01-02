// postgres-suite: postgres-552 (estimate 118 s)
/**
 * MUST-FILL-1, the read's two musts: a text that must be filled and was ADDED
 * LATER, in a second release, to a type with records. Its column may be empty
 * for good, so only the design knows that it must be filled. A changed link
 * whose record gives nothing for it, or only blanks, keeps the old value and
 * says so, on the record and on its lines; a new record that leaves it empty
 * is refused by the field's name; an old record that stands empty goes on. On
 * record types the code never names, through the served pages.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { openComposedApplicationRuntime } from '../../apps/api/src/composition-root.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import { nextPlatformRelease } from '../helpers/application-before-stock-count-workflow.js';
import { baseAuthored, NS } from '../helpers/change-history-fixture.js';
import type { Stored } from '../helpers/change-history-world.js';
import {
  engineHttp,
  placedButton,
  pressOnPage,
} from '../helpers/engine-press.js';
import { said, withShop } from '../helpers/file-import-world.js';
import { rentalApplication } from '../helpers/line-totals-fixture.js';
import { formOf, sender } from '../helpers/posted-form.js';
import { composeSteps } from '../helpers/three-in-one-setup.js';

const entity = (type: string) => `${NS}:entity.custom_${type}`;
const field = (type: string, name: string) =>
  `${NS}:field.custom_${type}_${name}`;
const link = (type: string, name: string) =>
  `${NS}:relation.custom_${type}_${name}`;
const must = { type: 'text', required: true } as const;
const type = (label: string, fields: object[]) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: [{ label: 'Name', ...must }, ...fields],
});
const starts = (of: string, name: string, from: string) => ({
  kind: 'declareStartingValue',
  entity: entity(of),
  fieldId: field(of, name),
  from: `${from} ${field('paint', 'shade')}`,
});

/** Hue is there from the first day; Colour and the line's Knot come later. */
const FIRST = [
  type('Paint', [{ label: 'Shade', type: 'text' }]),
  type('Tag', [
    { label: 'Hue', ...must },
    { label: 'Note', type: 'text' },
  ]),
  {
    kind: 'addLineTable',
    entity: entity('tag'),
    label: 'Strings',
    fields: [{ label: 'Item', type: 'text' }],
  },
  // A type without lines has the plain form.
  type('Card', []),
  ...['tag', 'card'].map((of) => ({
    kind: 'addLink',
    entity: entity(of),
    label: 'Paint',
    target: entity('paint'),
    required: false,
  })),
  {
    kind: 'declareLinkLater',
    entity: entity('tag'),
    links: [link('tag', 'paint')],
    change: 'yes',
  },
  starts('tag', 'hue', link('tag', 'paint')),
];
const LATER = [
  ...[
    ['tag', 'Colour'],
    ['tag_lines', 'Knot'],
    ['card', 'Colour'],
  ].map(([of, label]) => ({
    kind: 'addField',
    entity: entity(of!),
    field: { label, ...must },
  })),
  starts('tag', 'colour', link('tag', 'paint')),
  starts('card', 'colour', link('card', 'paint')),
  starts(
    'tag_lines',
    'knot',
    `${link('tag_lines', 'parent')} ${link('tag', 'paint')}`,
  ),
];
/** Step by step, as Customize drafts them: the button comes with its change. */
const authoredOf = (changes: Record<string, unknown>[]) => {
  const { authored } = composeSteps(
    changes.map((change, at) => ({
      name: `Step ${String(at + 1)}`,
      draft: () => change,
    })),
  );
  authored.package = baseAuthored().package;
  return authored;
};
function firstRelease() {
  const authored = authoredOf(FIRST);
  return rentalApplication(
    authored as never,
    customPermissionBindings(authored),
  );
}
/** The compiler takes such a field on a type in use only with something to
 * read where a row has none, which no change kind of Customize writes: it is
 * written into the design here. */
function secondRelease(first: unknown) {
  const authored = authoredOf([...FIRST, ...LATER]);
  for (const one of authored.fields as Record<string, unknown>[])
    if (/_(?:colour|knot)$/u.test(String(one.fieldId)))
      Object.assign(one, {
        defaultSemantics: 'coalesceAtRead',
        defaultValue: {
          kind: 'textValue',
          schemaVersion: one.schemaVersion,
          value: '',
        },
      });
  return nextPlatformRelease(
    first,
    authored,
    customPermissionBindings(authored),
  );
}

const NOTHING = 'Nothing in “Shade of Paint”';
const STAYS = `Stays as it was: it must be filled in. ${NOTHING}`;

test(
  'a text that must be filled and was added later is never left empty, and stops no changed link',
  { timeout: 600_000 },
  async (t) => {
    const release = firstRelease();
    await withShop(async (w) => {
      const { app, pool, scope } = w.f;
      const as = {
        cookie: 'northstar-demo-actor=manager',
        'sec-fetch-site': 'same-origin',
      };
      const stored = (of: string, recordId: string) =>
        pool.query<Record<string, unknown>>(
          `SELECT * FROM north_star_module.${physicalNameFor('table', entity(of))} WHERE record_id=$1`,
          [recordId],
        );
      const shows = async (of: string, recordId: string, name: string) => {
        const { rows } = await stored(of, recordId);
        return [name, `${name}_comes_from`].map(
          (one) => rows[0]![physicalNameFor('column', field(of, one))],
        );
      };
      const paint = async (name: string, values: object) =>
        (await w.add('custom_paint', { name, ...values }, {}, 'manager'))
          .recordId;
      const [red, green, bare, blank] = [
        await paint('Rust', { shade: 'red' }),
        await paint('Moss', { shade: 'green' }),
        await paint('Bare', {}),
        await paint('Blank', { shade: '   ' }),
      ];
      const tag = (name: string, values: object = {}): Promise<Stored> =>
        w.add('custom_tag', { name, ...values }, { paint: red }, 'manager');
      const pageOf = (recordId: string) =>
        `/?${new URLSearchParams({
          surface: `${NS}:surface.custom_tag_detail`,
          record: recordId,
          [`${NS}:parameter.custom_tag_get_legal_entity_scope`]: scope,
        }).toString()}`;
      /** The button of the record's own page: filled in, read, and the yes. */
      const repaint = async (recordId: string, to: string) => {
        const { post } = engineHttp(app.baseUrl, as);
        const { asked, done } = await pressOnPage(
          (form) => post(pageOf(recordId), form),
          placedButton('changeLink', 'custom_tag', 'detail'),
          { link: link('tag', 'paint'), to },
        );
        assert.match(asked.html, /data-step-review/u, said(asked.html));
        assert.match(done.html, /data-step-done/u, said(done.html));
        const { rows } = await stored('tag', recordId);
        assert.ok(Object.values(rows[0]!).includes(to), 'the link is changed');
      };

      const old = await tag('old');
      const next = await openComposedApplicationRuntime({
        compiledApplication: secondRelease(release),
        databaseUrl: `postgresql://${pool.options.user!}@${pool.options.host!}:${String(pool.options.port)}/${pool.options.database!}`,
        tenantSlug: 'order-entry',
      });
      await next.close();

      for (const [what, to] of [
        ['nothing', bare],
        ['blanks', blank],
      ] as const)
        await t.test(
          `a link changed to a record with ${what} keeps the value, on the record and its line`,
          async () => {
            const { recordId } = await tag(`to ${what}`);
            const line = await w.add(
              'custom_tag_lines',
              { item: 'a', line_number: '1' },
              { parent: recordId },
              'manager',
            );
            const all = async () => [
              await shows('tag', recordId, 'hue'),
              await shows('tag', recordId, 'colour'),
              await shows('tag_lines', line.recordId, 'knot'),
            ];
            const of = 'Shade of Paint';
            assert.deepEqual((await all()).slice(0, 2), [
              ['red', of],
              ['red', of],
            ]);
            const [knot, from] = (await all())[2] as [string, string];
            assert.equal(knot, 'red');
            await repaint(recordId, to);
            assert.deepEqual(await all(), [
              ['red', STAYS],
              ['red', STAYS],
              [
                'red',
                `Stays as it was: it must be filled in. Nothing in “${from}”`,
              ],
            ]);
            // Nobody typed it, so with the next link it follows again.
            await repaint(recordId, green);
            assert.deepEqual(await all(), [
              ['green', of],
              ['green', of],
              ['green', from],
            ]);
          },
        );

      await t.test('an old record that stands empty goes on', async () => {
        assert.equal((await shows('tag', old.recordId, 'colour'))[0], null);
        await repaint(old.recordId, bare);
        assert.equal((await shows('tag', old.recordId, 'colour'))[0], null);
        await repaint(old.recordId, blank);
        await repaint(old.recordId, green);
        assert.equal((await shows('tag', old.recordId, 'colour'))[0], 'green');
      });

      await t.test('a new record that leaves it empty is refused', async () => {
        const before = (await w.live(entity('card'))).length;
        const { open, send } = sender(app.baseUrl, as);
        const form = formOf(
          await open(
            `/?surface=${NS}:surface.custom_card_form&${['get', 'list']
              .map(
                (how) =>
                  `${encodeURIComponent(`${NS}:parameter.custom_card_${how}_legal_entity_scope`)}=${scope}`,
              )
              .join('&')}`,
          ),
          'surface-record-form',
        );
        const typed = {
          [`value:${field('card', 'name')}`]: 'new',
          [`relation:${link('card', 'paint')}`]: red,
        };
        const ticked = await send(form, {
          ...typed,
          [`leaveEmpty:${field('card', 'colour')}`]: 'yes',
        });
        assert.equal(ticked.status, 422, said(ticked.html));
        const words = '“Colour” must be filled, but it would be left empty.';
        assert.ok(said(ticked.html).includes(words), said(ticked.html));
        await assert.rejects(
          w.f.invoke(
            'custom_card_create',
            {
              recordId: randomUUID(),
              legalEntityId: scope,
              values: {
                [field('card', 'name')]: 'x',
              },
              relations: { [link('card', 'paint')]: red },
              leftEmpty: [field('card', 'colour')],
            },
            randomUUID(),
            'manager',
          ),
          {
            code: 'MODULE_REQUIRED_FIELD_EMPTIED',
            message: words,
            subjectId: field('card', 'colour'),
          },
        );
        // The linked record has nothing: the sentence says where it looked.
        const nothing = await send(form, {
          ...typed,
          [`relation:${link('card', 'paint')}`]: bare,
        });
        assert.equal(nothing.status, 422, said(nothing.html));
        assert.ok(
          said(nothing.html).includes(`${words} ${NOTHING}.`),
          said(nothing.html),
        );
        assert.equal((await w.live(entity('card'))).length, before);
      });
    }, release);
  },
);
