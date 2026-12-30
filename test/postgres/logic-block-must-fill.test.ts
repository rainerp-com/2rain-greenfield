// postgres-suite: postgres-878 (estimate 180 s)
/**
 * LOGIC-MUST-1: a company's own calculation cannot empty a field that must be
 * filled. On a record type the code never names, saved as a person saves: a new
 * record, a change, an action with a value to enter, a line, a row of a file and
 * the form's own page. A field that may stay empty may still be emptied, and an
 * old record whose field stands empty opens and takes a change of another field.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import { compileLogicBlock } from '../../packages/postgres-provider/src/logic-block-compile.js';
import {
  authoredWith,
  baseAuthored,
  NS,
} from '../helpers/change-history-fixture.js';
import { said, takesFile, withShop } from '../helpers/file-import-world.js';
import { rentalApplication } from '../helpers/line-totals-fixture.js';
import { formOf, sender } from '../helpers/posted-form.js';

const TAG = `${NS}:entity.custom_tag`;
const BUNDLE = `${NS}:entity.custom_bundle`;
const STRING = `${NS}:entity.custom_bundle_lines`;
const onString = (name: string) => `${NS}:field.custom_bundle_lines_${name}`;
const f = (name: string) => `${NS}:field.custom_tag_${name}`;
const must = { type: 'text', required: true } as const;
const text = (key: string, label: string) => ({ key, label, type: 'text' });
const own = (block: Record<string, unknown>) => ({
  kind: 'saveLogicBlock',
  block: {
    ...block,
    compiled: {
      executable: compileLogicBlock(block as never).executable,
    },
  },
});

/** “plain” gives no colour, “blanks” only blanks, “dim” no shade. */
const colour = own({
  logicBlockId: 'tag-colour',
  label: 'Tag colour',
  description: 'What a tag looks like.',
  inputs: [text('name', 'Name')],
  outputs: [text('colour', 'Look'), text('shade', 'Depth')],
  body: "return { colour: input.name === 'plain' ? '' : input.name === 'blanks' ? '   ' : 'red', shade: input.name === 'dim' ? '' : 'deep' };",
  examples: [
    {
      label: 'any',
      input: { name: 'a' },
      output: { colour: 'red', shade: 'deep' },
    },
  ],
  uses: [
    {
      entityId: TAG,
      inputs: [{ port: 'name', fieldId: f('name') }],
      sets: [
        { port: 'colour', fieldId: f('colour'), when: 'always' },
        { port: 'shade', fieldId: f('shade'), when: 'always' },
      ],
      guards: [],
    },
  ],
});
const knot = own({
  logicBlockId: 'string-knot',
  label: 'String knot',
  description: 'How a string is tied.',
  inputs: [text('item', 'Item')],
  outputs: [text('knot', 'Knot')],
  body: "return { knot: input.item === 'loose' ? '' : 'bow' };",
  examples: [{ label: 'any', input: { item: 'a' }, output: { knot: 'bow' } }],
  uses: [
    {
      entityId: STRING,
      inputs: [{ port: 'item', fieldId: onString('item') }],
      sets: [{ port: 'knot', fieldId: onString('knot'), when: 'always' }],
      guards: [],
    },
  ],
});
const rename = { kind: 'requireApproval', entity: TAG, action: 'Rename' };

function release() {
  const authored = authoredWith([
    {
      kind: 'addRecordType',
      label: 'Tag',
      companyOwnership: 'entityOwned',
      fields: [
        { label: 'Name', ...must },
        { label: 'Colour', ...must },
        { label: 'Shade', type: 'text' },
        { label: 'Note', type: 'text' },
      ],
    },
    {
      kind: 'addRecordType',
      label: 'Bundle',
      companyOwnership: 'entityOwned',
      fields: [{ label: 'Name', ...must }],
    },
    {
      kind: 'addLineTable',
      entity: BUNDLE,
      label: 'Strings',
      fields: [
        { label: 'Item', ...must },
        { label: 'Knot', ...must },
      ],
    },
    {
      kind: 'declareLifecycle',
      entity: TAG,
      initial: 'New',
      states: [{ label: 'New' }, { label: 'Renamed' }],
      transitions: [{ label: 'Rename', from: 'New', to: 'Renamed' }],
    },
    // An action gets a value to enter with an approval, taken off again.
    { ...rename, argumentFields: [f('name')] },
    { ...rename, required: false },
    takesFile(TAG),
    colour,
    knot,
  ]);
  authored.package = baseAuthored().package;
  return rentalApplication(
    authored as never,
    customPermissionBindings(authored),
  );
}

const EMPTIED =
  'The calculation “Tag colour” gave Look a value that is empty, but “Colour” must be filled.';
const refused = (message = EMPTIED) => ({
  code: 'MODULE_LOGIC_VALUE_INVALID',
  message,
});

test(
  'a calculation that gives nothing for a field that must be filled stops the save, however the record is saved',
  { timeout: 900_000 },
  async (t) => {
    await withShop(async (w) => {
      const { app, invoke, pool, scope } = w.f;
      const count = async (entity = TAG) => (await w.live(entity)).length;
      const stored = async (recordId: string) => {
        const { rows } = await pool.query<Record<string, unknown>>(
          `SELECT * FROM north_star_module.${physicalNameFor('table', TAG)}`,
        );
        const row = rows.find((one) => Object.values(one).includes(recordId))!;
        return (name: string) => row[physicalNameFor('column', f(name))];
      };

      await t.test('a new record, by any kind of nothing', async () => {
        for (const name of ['plain', 'blanks'])
          await assert.rejects(
            w.add('custom_tag', { name, colour: 'blue' }, {}, 'manager'),
            refused(),
          );
        assert.equal(await count(), 0);
      });

      await t.test('a field that may stay empty is emptied', async () => {
        const made = await w.add(
          'custom_tag',
          { name: 'dim', colour: 'blue', shade: 'light' },
          {},
          'manager',
        );
        const held = await stored(made.recordId);
        assert.equal(held('colour'), 'red');
        assert.equal(held('shade'), '');
      });

      const tag = await w.add(
        'custom_tag',
        { name: 'one', colour: 'blue' },
        {},
        'manager',
      );
      await t.test('a change and an action with a value', async () => {
        await assert.rejects(
          w.edit('custom_tag', tag, { name: 'plain' }, 'manager'),
          refused(),
        );
        await assert.rejects(
          invoke(
            'custom_tag_action_rename',
            {
              recordId: tag.recordId,
              expectedRevision: tag.revision,
              arguments: { [f('name')]: 'plain' },
            },
            randomUUID(),
            'manager',
          ),
          refused(),
        );
        const held = await stored(tag.recordId);
        assert.equal(held('name'), 'one');
        assert.equal(held('colour'), 'red');
      });

      await t.test('a line', async () => {
        const bundle = await w.add(
          'custom_bundle',
          { name: 'one' },
          {},
          'manager',
        );
        const line = (item: string) =>
          w.add(
            'custom_bundle_lines',
            { item, knot: 'round', line_number: '1' },
            { parent: bundle.recordId },
            'manager',
          );
        await assert.rejects(
          line('loose'),
          refused(
            'The calculation “String knot” gave Knot a value that is empty, but “Knot” must be filled.',
          ),
        );
        assert.equal(await count(STRING), 0);
        await line('tight');
      });

      await t.test('a row of a file, and its page says why', async () => {
        const before = await count();
        const { html } = await w.press(
          'custom_tag',
          'check',
          'Name,Colour\r\nplain,blue\r\ntwo,blue\r\n',
        );
        assert.match(said(html), /1 of 2 rows are good/u);
        assert.ok(said(html).includes(EMPTIED), said(html));
        assert.equal(await count(), before);
      });

      await t.test('the form says it to the person who saves', async () => {
        const { open, send } = sender(app.baseUrl, {
          cookie: 'northstar-demo-actor=manager',
        });
        const page = `/?surface=${NS}:surface.custom_tag_form&record=${tag.recordId}&${encodeURIComponent(`${NS}:parameter.custom_tag_get_legal_entity_scope`)}=${scope}`;
        const answer = await send(
          formOf(await open(page), 'surface-record-form'),
          { [`value:${f('name')}`]: 'plain' },
        );
        assert.equal(answer.status, 422, said(answer.html));
        assert.ok(said(answer.html).includes(EMPTIED), said(answer.html));
      });

      await t.test('an old record that stands empty', async () => {
        await pool.query(
          `UPDATE north_star_module.${physicalNameFor('table', TAG)}
              SET ${physicalNameFor('column', f('colour'))}='', ${physicalNameFor('column', f('name'))}='plain'
            WHERE ${physicalNameFor('column', f('name'))}='one'`,
        );
        const page = await w.get(
          `/?surface=${NS}:surface.custom_tag_detail&record=${tag.recordId}&${encodeURIComponent(`${NS}:parameter.custom_tag_get_legal_entity_scope`)}=${scope}`,
        );
        assert.equal(page.status, 200, said(page.html));
        // A person's save of another field leaves it alone, and so does this.
        const noted = await w.edit(
          'custom_tag',
          tag,
          { note: 'seen' },
          'manager',
        );
        assert.equal((await stored(tag.recordId))('note'), 'seen');
        // Whoever fills it in meets the calculation that empties it again.
        await assert.rejects(
          w.edit('custom_tag', noted, { colour: 'blue' }, 'manager'),
          refused(),
        );
      });
    }, release());
  },
);
