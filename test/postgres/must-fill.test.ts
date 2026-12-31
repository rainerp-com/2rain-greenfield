// postgres-suite: postgres-819 (estimate 180 s)
/**
 * MUST-FILL-1: what fills a field by itself cannot leave a field empty that
 * must be filled. On record types the code never names, by every way in: a
 * start from a linked record, a change and an action sent past the
 * form, a line, a row of a file, a button that makes a record, the form's own
 * page. A field that may stay empty may still be emptied, and an old record
 * that stands empty opens and takes a change of another field.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import {
  authoredWith,
  baseAuthored,
  NS,
} from '../helpers/change-history-fixture.js';
import { said, takesFile, withShop } from '../helpers/file-import-world.js';
import { rentalApplication } from '../helpers/line-totals-fixture.js';
import { formOf, sender } from '../helpers/posted-form.js';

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
const linkTo = (of: string, label: string, target: string) => ({
  kind: 'addLink',
  entity: entity(of),
  label,
  target: entity(target),
  required: false,
});
/** Trims a text: of blanks nothing is left. */
const works = (of: string, name: string, from: string) => ({
  kind: 'addDerivedValue',
  schemaVersion: 'v6',
  entity: entity(of),
  value: {
    kind: 'derived',
    fieldId: field(of, name),
    expression: {
      kind: 'call',
      name: 'trim',
      args: [{ kind: 'field', fieldId: field(of, from) }],
    },
  },
});
const starts = (of: string, name: string, from: string) => ({
  kind: 'declareStartingValue',
  entity: entity(of),
  fieldId: field(of, name),
  from,
});
const rename = {
  kind: 'requireApproval',
  entity: entity('tag'),
  action: 'Rename',
};

function release() {
  const authored = authoredWith([
    type('Paint', [{ label: 'Shade', type: 'text' }]),
    type('Tag', [
      { label: 'Colour', ...must },
      { label: 'Hint', type: 'text' },
      { label: 'Look', ...must },
      { label: 'Note', type: 'text' },
    ]),
    linkTo('tag', 'Paint', 'paint'),
    starts(
      'tag',
      'colour',
      `${link('tag', 'paint')} ${field('paint', 'shade')}`,
    ),
    works('tag', 'look', 'hint'),
    type('Bundle', []),
    {
      kind: 'addLineTable',
      entity: entity('bundle'),
      label: 'Strings',
      fields: [
        { label: 'Item', type: 'text' },
        { label: 'Knot', ...must },
      ],
    },
    linkTo('bundle_lines', 'Paint', 'paint'),
    starts(
      'bundle_lines',
      'knot',
      `${link('bundle_lines', 'paint')} ${field('paint', 'shade')}`,
    ),
    // A button of a paint makes a swatch, with the shade as its colour.
    type('Swatch', [{ label: 'Colour', ...must }]),
    linkTo('swatch', 'Paint', 'paint'),
    {
      kind: 'declareDocumentGeneration',
      schemaVersion: 'v6',
      label: 'Make a swatch',
      source: entity('paint'),
      target: {
        kind: 'create',
        entity: entity('swatch'),
        backLink: link('swatch', 'paint'),
        header: [
          { from: field('paint', 'name'), to: field('swatch', 'name') },
          { from: field('paint', 'shade'), to: field('swatch', 'colour') },
        ],
        repeat: 'eachPress',
      },
    },
    {
      kind: 'declareLifecycle',
      entity: entity('tag'),
      initial: 'New',
      states: [{ label: 'New' }, { label: 'Renamed' }],
      transitions: [{ label: 'Rename', from: 'New', to: 'Renamed' }],
    },
    // An action gets a value to enter with an approval, taken off again.
    { ...rename, argumentFields: [field('tag', 'name')] },
    { ...rename, required: false },
    takesFile(entity('tag')),
  ]);
  authored.package = baseAuthored().package;
  return rentalApplication(
    authored as never,
    customPermissionBindings(authored),
  );
}

const refused = (message: string) => ({
  code: 'MODULE_REQUIRED_FIELD_EMPTIED',
  message,
});
const STARTS = (label = 'Colour') =>
  `“${label}” starts from “Shade of Paint”, which is empty there, but “${label}” must be filled.`;
const TYPED = (label: string) =>
  `“${label}” must be filled, but it would be left empty.`;

test(
  'nothing that fills a field by itself leaves one empty that must be filled',
  { timeout: 900_000 },
  async (t) => {
    await withShop(async (w) => {
      const { app, invoke, pool, scope } = w.f;
      const count = async (of: string) => (await w.live(entity(of))).length;
      const row = async (of: string, recordId: string) => {
        const { rows } = await pool.query<Record<string, unknown>>(
          `SELECT * FROM north_star_module.${physicalNameFor('table', entity(of))}`,
        );
        const found = rows.find((one) =>
          Object.values(one).includes(recordId),
        )!;
        return (name: string) =>
          found[physicalNameFor('column', field(of, name))];
      };
      const tag = (values: object, links: object = {}) =>
        w.add('custom_tag', values, links, 'manager');
      const paint = async (name: string, shade: string) =>
        (await w.add('custom_paint', { name, shade }, {}, 'manager')).recordId;
      const [red, blank] = [
        await paint('Rust', 'red'),
        await paint('Bare', '   '),
      ];
      const good = { name: 'one', colour: 'blue', hint: 'dark' };
      const first = await tag(good);

      await t.test(
        'a field with a formula is one that may be empty',
        async () => {
          // The design says so to whoever approves the formula: it had to be
          // filled in until now. So nothing is refused here.
          const made = await tag({ ...good, hint: '  ' });
          assert.equal((await row('tag', made.recordId))('look'), null);
          await w.archive('custom_tag', made, 'manager');
        },
      );

      await t.test(
        'a start from a linked record that holds blanks',
        async () => {
          const rest = { name: 'one', hint: 'dark' };
          await assert.rejects(tag(rest, { paint: blank }), refused(STARTS()));
          const made = await tag(rest, { paint: red });
          assert.equal((await row('tag', made.recordId))('colour'), 'red');
          await w.archive('custom_tag', made, 'manager');
        },
      );

      await t.test('a change and an action sent past the form', async () => {
        for (const nothing of ['', '   '])
          await assert.rejects(
            w.edit('custom_tag', first, { name: nothing }, 'manager'),
            refused(TYPED('Name')),
          );
        await assert.rejects(
          invoke(
            'custom_tag_action_rename',
            {
              recordId: first.recordId,
              expectedRevision: first.revision,
              arguments: { [field('tag', 'name')]: ' ' },
            },
            randomUUID(),
            'manager',
          ),
          refused(TYPED('Name')),
        );
        assert.equal((await row('tag', first.recordId))('name'), 'one');
      });

      await t.test('a line', async () => {
        const bundle = await w.add(
          'custom_bundle',
          { name: 'one' },
          {},
          'manager',
        );
        const line = (from: string) =>
          w.add(
            'custom_bundle_lines',
            { item: 'a', line_number: '1' },
            { parent: bundle.recordId, paint: from },
            'manager',
          );
        await assert.rejects(line(blank), refused(STARTS('Knot')));
        const made = await line(red);
        await assert.rejects(
          w.edit('custom_bundle_lines', made, { knot: ' ' }, 'manager'),
          refused(TYPED('Knot')),
        );
      });

      await t.test('a button that makes a record', async () => {
        const press = (from: string) =>
          invoke(
            'custom_paint_swatch_generate',
            { recordId: from, expectedRevision: 1 },
            randomUUID(),
            'manager',
          );
        await assert.rejects(press(blank), {
          // As a person who leaves it out: refused before the last check.
          code: 'MODULE_REQUIRED_FIELD_MISSING',
          subjectId: field('swatch', 'colour'),
        });
        assert.equal(await count('swatch'), 0);
        await press(red);
        assert.equal(await count('swatch'), 1);
      });

      await t.test('one bad row of a file names itself', async () => {
        const before = await count('tag');
        const { html } = await w.press(
          'custom_tag',
          'check',
          'Name,Colour,Paint\r\ntwo,,Bare\r\nthree,,Rust\r\n',
        );
        assert.match(said(html), /1 of 2 rows are good/u);
        assert.ok(said(html).includes(STARTS()), said(html));
        assert.equal(await count('tag'), before);
      });

      await t.test('the form says it to the person who saves', async () => {
        const { open, send } = sender(app.baseUrl, {
          cookie: 'northstar-demo-actor=manager',
        });
        const page = `/?surface=${NS}:surface.custom_tag_form&${['get', 'list']
          .map(
            (how) =>
              `${encodeURIComponent(`${NS}:parameter.custom_tag_${how}_legal_entity_scope`)}=${scope}`,
          )
          .join('&')}`;
        const answer = await send(
          formOf(await open(page), 'surface-record-form'),
          {
            [`value:${field('tag', 'name')}`]: 'four',
            [`value:${field('tag', 'colour')}`]: '',
            [`relation:${link('tag', 'paint')}`]: blank,
          },
        );
        assert.equal(answer.status, 422, said(answer.html));
        assert.ok(said(answer.html).includes(STARTS()), said(answer.html));
      });

      await t.test('what may stay empty, and an old record', async () => {
        const { recordId } = first;
        const column = (name: string) =>
          physicalNameFor('column', field('tag', name));
        await pool.query(
          `UPDATE north_star_module.${physicalNameFor('table', entity('tag'))}
              SET ${column('colour')}=''
            WHERE ${column('name')}='one'`,
        );
        const page = await w.get(
          `/?surface=${NS}:surface.custom_tag_detail&record=${recordId}&${encodeURIComponent(`${NS}:parameter.custom_tag_get_legal_entity_scope`)}=${scope}`,
        );
        assert.equal(page.status, 200, said(page.html));
        const noted = await w.edit(
          'custom_tag',
          first,
          { note: 'seen' },
          'manager',
        );
        const emptied = await w.edit(
          'custom_tag',
          noted,
          { note: '' },
          'manager',
        );
        assert.equal((await row('tag', recordId))('note'), '');
        // Filled again, it stays filled.
        const filled = await w.edit(
          'custom_tag',
          emptied,
          { colour: 'green' },
          'manager',
        );
        await assert.rejects(
          w.edit('custom_tag', filled, { colour: ' ' }, 'manager'),
          refused(TYPED('Colour')),
        );
      });
    }, release());
  },
);
