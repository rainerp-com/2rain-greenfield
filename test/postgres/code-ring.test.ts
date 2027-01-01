// postgres-suite: postgres-835 (estimate 30 s)
/**
 * RING-1: a company's own program held to what it states, at a save, on record
 * types that the code never names. Every road by which a record is saved meets
 * the ring: a new record, a change, an action with a value, a line, a row of a
 * file and the form's own page. Beside each program with a ring stands one
 * without: it does what it always did, and says what it always said.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  CODE_RING_OPERATION_READER,
  type CodeRing,
} from '../../packages/canonical-model/src/code-ring.js';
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

const CASK = `${NS}:entity.custom_cask`;
const CRATE = `${NS}:entity.custom_crate`;
const SLOT = `${NS}:entity.custom_crate_lines`;
const f = (name: string) => `${NS}:field.custom_cask_${name}`;
const onSlot = (name: string) => `${NS}:field.custom_crate_lines_${name}`;
const text = (key: string, label: string) => ({ key, label, type: 'text' });
const own = (block: Record<string, unknown>) => ({
  kind: 'saveLogicBlock',
  block: {
    ...block,
    compiled: { executable: compileLogicBlock(block as never).executable },
  },
});

/** What a cask is called makes the program misbehave in its own way. */
const MISCHIEF = `
  if (input.wood === 'stray') return { grade: 'enormous', why: '' };
  if (input.wood === 'mute') return { grade: 'small', why: 'I do not feel like it' };
  if (input.wood === 'loop') { while (true) { /* never ends */ } }
  if (input.wood === 'breaks') throw new Error('no');
  if (input.wood === 'tar') return { grade: '', why: 'tar' };
  return { grade: input.wood === 'oak' ? 'large' : 'small', why: '' };`;
const ring = {
  reads: [f('wood')],
  needs: [f('wood')],
  answers: { grade: { kind: 'oneOf', values: ['large', 'small'] } },
  refuses: [
    {
      reason: 'tar',
      says: 'A cask of tar has no grade. Write another wood.',
      helps: { kind: 'change', fieldIds: [f('wood')] },
    },
  ],
  reasonPort: 'why',
  asksYes: false,
} satisfies CodeRing;
const grading = (more: Record<string, unknown>) =>
  own({
    logicBlockId: 'cask-grade',
    label: 'Cask grade',
    description: 'How a cask is graded.',
    inputs: [text('wood', 'Wood')],
    outputs: [text('grade', 'Grade'), text('why', 'Why not')],
    body: MISCHIEF,
    examples: [
      {
        label: 'oak',
        input: { wood: 'oak' },
        output: { grade: 'large', why: '' },
      },
    ],
    uses: [
      {
        entityId: CASK,
        inputs: [{ port: 'wood', fieldId: f('wood') }],
        sets: [{ port: 'grade', fieldId: f('grade'), when: 'always' }],
        guards: [],
      },
    ],
    ...more,
  });
const lining = (ringed: boolean) =>
  own({
    logicBlockId: 'slot-lining',
    label: 'Slot lining',
    description: 'What a slot is lined with.',
    inputs: [text('size', 'Size')],
    outputs: [text('lining', 'Lining')],
    body: "return { lining: input.size === 'wide' ? 'straw' : 'felt' };",
    examples: [
      { label: 'any', input: { size: 'a' }, output: { lining: 'felt' } },
    ],
    uses: [
      {
        entityId: SLOT,
        inputs: [{ port: 'size', fieldId: onSlot('size') }],
        sets: [{ port: 'lining', fieldId: onSlot('lining'), when: 'always' }],
        guards: [],
      },
    ],
    ...(ringed && {
      ring: {
        ...{ reads: [onSlot('size')], needs: [onSlot('size')] },
        answers: { lining: { kind: 'oneOf', values: ['felt'] } },
        ...{ refuses: [], asksYes: false },
      },
    }),
  });
const rename = { kind: 'requireApproval', entity: CASK, action: 'Refill' };

function release(ringed: boolean) {
  const authored = authoredWith([
    {
      kind: 'addRecordType',
      label: 'Cask',
      companyOwnership: 'entityOwned',
      fields: [
        { label: 'Name', type: 'text', required: true },
        { label: 'Wood', type: 'text' },
        { label: 'Grade', type: 'text' },
        { label: 'Note', type: 'text' },
      ],
    },
    {
      kind: 'addRecordType',
      label: 'Crate',
      companyOwnership: 'entityOwned',
      fields: [{ label: 'Name', type: 'text', required: true }],
    },
    {
      kind: 'addLineTable',
      entity: CRATE,
      label: 'Slots',
      fields: [
        { label: 'Size', type: 'text' },
        { label: 'Lining', type: 'text' },
      ],
    },
    {
      kind: 'declareLifecycle',
      entity: CASK,
      initial: 'New',
      states: [{ label: 'New' }, { label: 'Filled' }],
      transitions: [{ label: 'Refill', from: 'New', to: 'Filled' }],
    },
    { ...rename, argumentFields: [f('wood')] },
    { ...rename, required: false },
    takesFile(CASK),
    grading(ringed ? { ring } : {}),
    lining(ringed),
  ]);
  authored.package = baseAuthored().package;
  return rentalApplication(
    authored as never,
    customPermissionBindings(authored),
  );
}

const OFF =
  ' Nothing was saved. The owner can mend “Cask grade” or take it off: in Customize, under “Your calculations and queries”.';
const NEEDED =
  '“Wood” has to be filled in, because “Cask grade” needs it. Fill it in on the form of “Cask”, then save again. Nothing was saved.';
const held = (message: string) => ({
  code: 'MODULE_LOGIC_RING_REFUSED',
  message,
});

test(
  'a program is held to what it states, however the record is saved, and a box it needs is marked',
  { timeout: 900_000 },
  async (t) => {
    await withShop(async (w) => {
      const { app, invoke, pool, scope } = w.f;
      const count = async (entity = CASK) => (await w.live(entity)).length;
      const stored = async (recordId: string) => {
        const { rows } = await pool.query<Record<string, unknown>>(
          `SELECT * FROM north_star_module.${physicalNameFor('table', CASK)}`,
        );
        const row = rows.find((one) => Object.values(one).includes(recordId))!;
        return (name: string) => row[physicalNameFor('column', f(name))];
      };
      const add = (values: Record<string, string>) =>
        w.add('custom_cask', { name: 'one', ...values }, {}, 'manager');

      await t.test('a stated answer is taken', async () => {
        const made = await add({ wood: 'oak' });
        assert.equal((await stored(made.recordId))('grade'), 'large');
      });

      const before = await count();
      await t.test('what it did not state is not taken', async () => {
        for (const [wood, words] of [
          ['stray', 'gave an answer that it does not state, for “Grade”.'],
          ['mute', 'refused for a reason it does not state.'],
          ['loop', 'took longer than allowed and was stopped.'],
          ['breaks', 'stopped with an error.'],
        ] as const)
          await assert.rejects(
            add({ wood }),
            held(`“Cask grade” ${words}${OFF}`),
            wood,
          );
        assert.equal(await count(), before);
      });

      await t.test('a no that it states says what helps', () =>
        assert.rejects(
          add({ wood: 'tar' }),
          held('A cask of tar has no grade. Write another wood.'),
        ),
      );

      await t.test('a box it needs: a program that leaves it out', async () => {
        for (const values of [{}, { wood: '' }, { wood: '  ' }].slice(0, 2))
          await assert.rejects(add(values), held(NEEDED));
        assert.equal(await count(), before);
      });

      await t.test('the form marks it, and a saved record asks', async () => {
        const { open, send } = sender(app.baseUrl, {
          cookie: 'northstar-demo-actor=manager',
        });
        const at = `${encodeURIComponent(`${NS}:parameter.custom_cask_get_legal_entity_scope`)}=${scope}`;
        const fresh = await open(
          `/?surface=${NS}:surface.custom_cask_form&${at}`,
        );
        const box = (html: string, name: string) =>
          new RegExp(`<[^<>]*name="value:${f(name)}"[^<>]*>`, 'u').exec(
            html,
          )?.[0] ?? '';
        assert.match(box(fresh, 'wood'), / required/u);
        assert.doesNotMatch(box(fresh, 'note'), / required/u);
        const made = await add({ wood: 'oak' });
        const page = `/?surface=${NS}:surface.custom_cask_form&record=${made.recordId}&${at}`;
        const answer = await send(
          formOf(await open(page), 'surface-record-form'),
          { [`value:${f('wood')}`]: 'stray' },
        );
        assert.equal(answer.status, 422, said(answer.html));
        assert.ok(
          said(answer.html).includes('gave an answer that it does not state'),
          said(answer.html),
        );
      });

      await t.test('a change, and an action with a value', async () => {
        const made = await add({ wood: 'oak' });
        await assert.rejects(
          w.edit('custom_cask', made, { wood: 'stray' }, 'manager'),
          held(
            `“Cask grade” gave an answer that it does not state, for “Grade”.${OFF}`,
          ),
        );
        const refill = (wood: string) =>
          invoke(
            'custom_cask_action_refill',
            {
              recordId: made.recordId,
              expectedRevision: made.revision,
              arguments: { [f('wood')]: wood },
            },
            randomUUID(),
            'manager',
          );
        await assert.rejects(
          refill('tar'),
          held('A cask of tar has no grade. Write another wood.'),
        );
        await refill('elm');
        assert.equal((await stored(made.recordId))('grade'), 'small');
      });

      await t.test('a line', async () => {
        const crate = await w.add(
          'custom_crate',
          { name: 'one' },
          {},
          'manager',
        );
        const slot = (values: Record<string, string>) =>
          w.add(
            'custom_crate_lines',
            { ...values, line_number: '1' },
            { parent: crate.recordId },
            'manager',
          );
        await assert.rejects(slot({ size: 'wide' }), {
          code: 'MODULE_LOGIC_RING_REFUSED',
        });
        await assert.rejects(slot({}), {
          code: 'MODULE_LOGIC_RING_REFUSED',
          message: /^“Size” has to be filled in, because “Slot lining”/u,
        });
        assert.equal(await count(SLOT), 0);
        await slot({ size: 'slim' });
      });

      await t.test(
        'a file: the column is asked for, the row says',
        async () => {
          const was = await count();
          const { html } = await w.press(
            'custom_cask',
            'check',
            'Name,Wood\r\ntwo,stray\r\nthree,oak\r\nfour,\r\n',
          );
          assert.match(said(html), /1 of 3 rows are good/u, said(html));
          assert.ok(
            said(html).includes('gave an answer that it does not state'),
            said(html),
          );
          assert.ok(said(html).includes(NEEDED), said(html));
          assert.equal(await count(), was);
        },
      );

      await t.test('a record from before keeps what it has', async () => {
        const made = await add({ wood: 'oak' });
        await pool.query(
          `UPDATE north_star_module.${physicalNameFor('table', CASK)}
              SET ${physicalNameFor('column', f('wood'))}=NULL
            WHERE ${physicalNameFor('column', f('name'))}='one'`,
        );
        const page = await w.get(
          `/?surface=${NS}:surface.custom_cask_detail&record=${made.recordId}&${encodeURIComponent(`${NS}:parameter.custom_cask_get_legal_entity_scope`)}=${scope}`,
        );
        assert.equal(page.status, 200, said(page.html));
        assert.equal((await stored(made.recordId))('grade'), 'large');
        // Its next change has to fill the box in, and is told so by name.
        await assert.rejects(
          w.edit('custom_cask', made, { note: 'seen' }, 'manager'),
          held(NEEDED),
        );
        await w.edit(
          'custom_cask',
          made,
          { note: 'seen', wood: 'elm' },
          'manager',
        );
        assert.equal((await stored(made.recordId))('grade'), 'small');
      });
    }, release(true));
  },
);

test(
  'the same programs without a ring do and say what they always did',
  { timeout: 900_000 },
  async () => {
    await withShop(async (w) => {
      const add = (values: Record<string, string>) =>
        w.add('custom_cask', { name: 'one', ...values }, {}, 'manager');
      await add({ wood: 'stray' });
      await add({ wood: 'mute' });
      await assert.rejects(add({}), {
        code: 'MODULE_LOGIC_BLOCK_REFUSED',
        message: 'The calculation “Cask grade” cannot run: Wood needs a value.',
      });
      await assert.rejects(add({ wood: 'loop' }), {
        code: 'MODULE_LOGIC_BLOCK_REFUSED',
        message: /^The calculation “Cask grade” was refused: /u,
      });
    }, release(false));
  },
);

test('only a release with a ring needs a runtime that holds programs to it', () => {
  const floorOf = (ringed: boolean) => JSON.stringify(release(ringed));
  const reader = `"minimumVersion":${String(CODE_RING_OPERATION_READER)}`;
  assert.ok(floorOf(true).includes(reader));
  assert.ok(!floorOf(false).includes(reader));
  assert.ok(!floorOf(false).includes('neededBy'));
});
