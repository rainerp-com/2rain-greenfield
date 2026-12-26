/** LINES-MOVE-1: the workshop of PROOF-2 with the button that moves tasks:
 * read what a move does, then say yes to exactly that; and what is held. */
import { linesMover } from './lines-mover.js';
import { MOVE_TASKS } from './lines-move-stock-steps.js';
import { JOB, PART, TASK } from './proof2-make-build.js';
import type { Workshop } from './proof2-make-world.js';
import { field, N } from './proof-names.js';

export function stockMoves(w: Workshop) {
  const { review, confirm, move } = linesMover(
    w.app.runtime,
    `${N}operation.${MOVE_TASKS}`,
    (id) => w.revision(JOB, id),
  );
  const task = (job: string, n: number, what: string) =>
    w.create(TASK, { line_number: String(n), task: what }, { parent: job });
  const part = (
    job: string,
    n: number,
    product: string,
    needed: string,
    of: string,
  ) =>
    w.create(
      PART,
      {
        line_number: String(n),
        description: `Part ${String(n)}`,
        needed,
        charge: '0',
      },
      { parent: job, product, for_task: of },
    );
  /** What is held for a record: "line quantity", and for all together. */
  const held = async (id: string) =>
    (await w.world.list(`${N}query.reservation_list`, {}))
      .filter(
        ({ values }) =>
          values[field('reservation_held_for_record')] === id &&
          ['active', 'partially_consumed'].some((state) =>
            String(values[field('reservation_state')]).endsWith(state),
          ),
      )
      .map(({ values }) => ({
        line: String(values[field('reservation_held_for_line')]),
        quantity: Number(values[field('reservation_quantity')]),
      }));
  const heldSum = async (id: string) =>
    (await held(id)).reduce((sum, one) => sum + one.quantity, 0);
  /** The record that this name was given, whatever it is called in the list. */
  const named = async (name: string) =>
    (await w.world.list(`${N}query.${JOB}_list`, {})).find(
      ({ values }) => values[field(`${JOB}_name`)] === name,
    )?.recordId;
  return { review, confirm, move, task, part, held, heldSum, named };
}
