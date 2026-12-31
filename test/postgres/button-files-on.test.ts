// postgres-suite: postgres-1083 (estimate 45 s)
/**
 * OUTSIDE-1-A6: the files a button takes along where a press makes several
 * records, is made by an action, goes on without a file, or is taken back.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  filedGaffles,
  goAlong,
  steps,
  takesFiles,
} from '../helpers/button-files-design.js';
import { filesOf, notes } from '../helpers/button-files-world.js';
import {
  GAFFLE,
  link,
  N,
  QUIL,
  THINGS,
  ZIB,
} from '../helpers/button-lists-design.js';
import { house, presses } from '../helpers/button-lists-world.js';
import { withTeaHouse } from '../helpers/record-copy-world.js';

test(
  'OUTSIDE-1-A6: a button that goes on leaves them behind and says how many',
  { timeout: 600_000 },
  async (t) => {
    await withTeaHouse(
      'button-files-on',
      async (w) => {
        const { zibbet, quillons, press } = house(w);
        const f = filesOf(w);
        const gaffle = await w.world.create(GAFFLE, { name: 'Gaff' });
        await f.add(GAFFLE, gaffle.recordId, 'marks', 'mark.png');
        const of = { links: { [link(ZIB, 'gaffle')]: gaffle.recordId } };
        const one = await zibbet([['Ladder', '1', 'lend']], {
          ...of,
          name: 'One',
        });
        const two = await zibbet([['Rope', '4', 'sell']], {
          ...of,
          name: 'Two',
        });
        await f.add(ZIB, one.recordId, 'front', 'one.png');
        await f.add(THINGS, one.lines[0]!, 'shots', 'ladder.png');
        await f.add(ZIB, two.recordId, 'front', 'two.png');
        await f.waiting(ZIB, two.recordId, 'front', null);
        await t.test(
          'one press for each linked record: what its own button takes, and the pressed one’s',
          async () => {
            const done = await w.world.invoke(
              'custom_gaffle_quillon_generate',
              {
                recordId: gaffle.recordId,
                expectedRevision: gaffle.revision,
              },
            );
            assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
            assert.match(
              notes(done),
              /5 files went along\. Left behind: 1 file that is not checked yet\./u,
            );
            const names = async (from: string) =>
              f.names(QUIL, (await quillons(from))[0]!.recordId);
            assert.deepEqual(await names(one.recordId), [
              'mark.png',
              'one.png',
            ]);
            assert.deepEqual(await names(two.recordId), [
              'mark.png',
              'two.png',
            ]);
          },
        );

        await t.test('an action that presses it takes them too', async () => {
          const from = await zibbet([], { name: 'Settled' });
          await f.add(ZIB, from.recordId, 'papers', 'paper.png');
          const done = await presses(w).settle(from.recordId);
          assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
          const [made] = await quillons(from.recordId);
          assert.deepEqual(await f.names(QUIL, made!.recordId), ['paper.png']);
        });
        await t.test(
          'files that came with a press are taken back with it; one that was added since is not',
          async () => {
            const from = await zibbet([], { name: 'Undone' });
            await f.add(ZIB, from.recordId, 'front', 'front.png');
            await press(from);
            const [first] = await quillons(from.recordId);
            await f.add(QUIL, first!.recordId, 'letters', 'later.png');
            await assert.rejects(
              presses(w).undo(from.recordId),
              /something has happened with what this press made/u,
            );
            const other = await zibbet([], { name: 'Undone too' });
            await f.add(ZIB, other.recordId, 'front', 'front.png');
            await press(other);
            const [made] = await quillons(other.recordId);
            const done = await presses(w).undo(other.recordId);
            assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
            assert.match(
              JSON.stringify((await w.world.read(QUIL, made!.recordId)).values),
              /_called_off"/u,
            );
            assert.deepEqual(await f.names(ZIB, other.recordId), ['front.png']);
          },
        );
      },
      filedGaffles([
        ...steps,
        takesFiles('goOn', goAlong),
        takesFiles('goOn', [['marks', 'letters']], {
          id: `${N}operation.custom_gaffle_quillon_generate`,
          label: 'Make all quillons',
          source: GAFFLE,
        }),
      ]),
      true,
    );
  },
);
