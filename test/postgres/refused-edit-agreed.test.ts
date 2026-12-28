// postgres-suite: postgres-842 (estimate 330 s)
/**
 * SCREENS-JOIN-1: an edit that a company's own rules refuse stays the edit of
 * its record. Work that was agreed stays as it was agreed; a line stays passed
 * while its section goes by it. From the edit form and from a typed row,
 * through the form's own address, and counted afterwards. Test words only.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  JOBS,
  KEPT,
  KEPT_RULES,
  KEPT_SETUP,
  SECTIONS,
} from '../helpers/kept-records-fixture.js';
import { formOf, sender, stillThatEdit } from '../helpers/posted-form.js';
import { COMPANY } from '../agent/agent-world.js';
import { field, N, withProofWorld } from '../helpers/proof-world.js';

/** Priced work without lines, whose form is the ordinary one. */
const EXTRAS = 'custom_extras';
const LINES = `${SECTIONS}_lines`;
const RESULT = field(`${LINES}_result`);
const SETUP = [
  ...KEPT_SETUP,
  {
    name: 'What came of a task',
    draft: () => ({
      kind: 'addField',
      entity: `${N}entity.${LINES}`,
      field: {
        label: 'Result',
        type: 'choice',
        options: ['Waiting', 'Passed'],
      },
    }),
  },
  {
    name: 'Extras of a job',
    draft: () => ({
      kind: 'changeSet',
      patches: [
        {
          kind: 'addRecordType',
          label: 'Extras',
          companyOwnership: 'entityOwned',
          fields: [
            { label: 'Name', type: 'text', required: true },
            { label: 'Amount', type: 'decimal', scale: 2, required: true },
          ],
        },
        {
          kind: 'addLink',
          entity: `${N}entity.${EXTRAS}`,
          target: `${N}entity.${JOBS}`,
          label: 'Job',
          required: false,
        },
        {
          kind: 'declareLifecycle',
          entity: `${N}entity.${EXTRAS}`,
          initial: 'New',
          states: [{ label: 'New' }, { label: 'Included', role: 'success' }],
          transitions: [{ label: 'Include', from: 'New', to: 'Included' }],
        },
      ],
    }),
  },
  ...KEPT_RULES,
  {
    name: 'Agreed extras stay',
    draft: () => ({
      ...KEPT.while,
      entity: `${N}entity.${EXTRAS}`,
      link: `${N}relation.${EXTRAS}_job`,
      states: [`${N}state.${EXTRAS}_included`],
    }),
  },
  {
    name: 'A section is included when every task of it passed',
    draft: () => ({
      kind: 'guardMove',
      entity: `${N}entity.${SECTIONS}`,
      action: 'Include',
      requires: {
        kind: 'linesIn',
        lines: `${N}relation.${LINES}_parent`,
        field: RESULT,
        answers: ['Passed'],
        whenNone: 'allow',
        stays: true,
      },
    }),
  },
];

test(
  'an edit of agreed work, or one a linked rule stops, comes back as the edit of its record',
  { timeout: 900_000 },
  (t) =>
    withProofWorld('refused-edit-agreed', SETUP as never, async (w) => {
      const { open, send } = sender(w.app.baseUrl, {
        cookie: 'northstar-demo-actor=manager',
      });
      const scope = (type: string, query: string) =>
        `${encodeURIComponent(`${N}parameter.${type}_${query}_legal_entity_scope`)}=${COMPANY}`;
      const form = async (type: string, id: string) =>
        formOf(
          await open(
            `/?surface=${N}surface.${type}_form&record=${id}&${scope(type, 'get')}`,
          ),
          'surface-record-form',
        );
      const count = async (type: string) =>
        (await w.world.list(`${N}query.${type}_list`)).length;

      await t.test('agreed work', async () => {
        const job = await w.create(JOBS, { name: 'Gate' });
        const north = await w.create(
          EXTRAS,
          { name: 'North', amount: '10000' },
          { job },
        );
        await w.move(EXTRAS, north, 'include');
        await w.move(JOBS, job, 'agree');
        const before = await count(EXTRAS);
        const amount = `value:${field(`${EXTRAS}_amount`)}`;
        const row = async () =>
          formOf(
            await open(
              `/?surface=${N}surface.${EXTRAS}_list&typing=${north}&${scope(EXTRAS, 'list')}`,
            ),
            `type-${north}`,
          );
        for (const [where, start] of [
          ['the edit form', () => form(EXTRAS, north)],
          ['a typed row', row],
        ] as const) {
          const posted = await start();
          const refused = await send(posted, { [amount]: '12000' });
          const again = stillThatEdit(
            refused,
            posted,
            /stays as it was agreed/u,
          );
          assert.equal(again.values[amount], '12000', where);
          // The second save is refused as well, and makes nothing.
          stillThatEdit(await send(again), posted, /stays as it was agreed/u);
          assert.equal(await count(EXTRAS), before, where);
        }
        const { values } = await w.world.read(EXTRAS, north);
        assert.equal(Number(values[field(`${EXTRAS}_amount`)]), 10000);
      });

      await t.test('a rule of a linked record', async () => {
        const section = await w.create(SECTIONS, {
          name: 'South',
          amount: '5',
        });
        const line = await w.create(
          LINES,
          { line_number: '1', task: 'Weld' },
          { parent: section },
        );
        const result = `value:${RESULT}`;
        const passing = await form(LINES, line);
        const passed = await send(passing, { [result]: 'Passed' });
        assert.ok(
          [200, 303].includes(passed.status),
          passed.html.slice(0, 500),
        );
        await w.move(SECTIONS, section, 'include');
        const before = await count(LINES);
        const posted = await form(LINES, line);
        const refused = await send(posted, { [result]: 'Waiting' });
        const again = stillThatEdit(refused, posted, /role="alert"/u);
        assert.doesNotMatch(refused.html, /OPERATION_REFUSED/u);
        stillThatEdit(await send(again), posted, /role="alert"/u);
        // What the rule does not go by is still saved, once.
        const saved = await send(await form(LINES, line), {
          [`value:${field(`${LINES}_task`)}`]: 'Weld twice',
        });
        assert.ok([200, 303].includes(saved.status), saved.html.slice(0, 500));
        assert.equal(await count(LINES), before);
      });
    }),
);
