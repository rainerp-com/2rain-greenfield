// postgres-suite: postgres-680 (estimate 230 s)
/**
 * LINES-MOVE-1 on PostgreSQL: a section that stays as it was agreed neither
 * gives a line away nor takes one in, whichever of the two is the agreed one.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  KEPT,
  KEPT_SETUP,
  JOBS,
  SECTIONS,
} from '../helpers/kept-records-fixture.js';
import { moveChange } from '../helpers/lines-move-change.js';
import { linesMover } from '../helpers/lines-mover.js';
import { entity, N, relation, withProofWorld } from '../helpers/proof-world.js';

const LINES = `${SECTIONS}_lines`;

test('what was agreed gives no line and takes none', (t) =>
  withProofWorld(
    'lines-move-agreed',
    [
      ...KEPT_SETUP,
      { name: 'What was agreed stays', draft: () => KEPT.while },
      {
        name: 'Lines go to another section',
        draft: (authored) =>
          moveChange(authored, entity(SECTIONS), relation(`${LINES}_parent`)),
      },
    ],
    async (w) => {
      const { move } = linesMover(
        w.app.runtime,
        `${N}operation.${SECTIONS}_move_sections_lines_generate`,
        (id) => w.revision(SECTIONS, id),
      );
      const section = async (name: string, agree: boolean) => {
        const job = await w.create(JOBS, { name });
        const id = await w.create(SECTIONS, { name, amount: '100' }, { job });
        const line = await w.create(
          LINES,
          { line_number: '1', task: 'Weld' },
          { parent: id },
        );
        await w.move(SECTIONS, id, 'include');
        if (agree) await w.move(JOBS, job, 'agree');
        return { id, line, job };
      };
      const open = await section('Open', false);
      const agreed = await section('Agreed', true);
      const KEEPS =
        /stays as it was agreed, with its lines\. Nothing was changed\./u;
      await t.test('into the agreed one', async () => {
        assert.match(
          await move(open.id, { lines: [open.line], into: agreed.id }),
          KEEPS,
          'a line went into a section that is agreed',
        );
      });
      await t.test('out of it', async () => {
        assert.match(
          await move(agreed.id, { lines: [agreed.line], into: open.id }),
          KEEPS,
        );
        assert.match(
          await move(agreed.id, {
            lines: [agreed.line],
            into: 'new',
            name: 'X',
          }),
          KEEPS,
        );
      });
      await t.test('no longer agreed, it goes', async () => {
        const [from, to] = [
          await section('From', false),
          await section('Back', true),
        ];
        await w.move(JOBS, to.job, 'back_to_quote');
        assert.equal(
          await move(from.id, { lines: [from.line], into: to.id }),
          'Moved: 1 line to Back.',
        );
      });
    },
  ));
