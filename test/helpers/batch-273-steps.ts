import { randomUUID } from 'node:crypto';

import { CONTRACT_STEPS } from './proof2-make-contract.js';
import type { PartForRecordWorld } from './part-for-record-world.js';
import { field, JOB } from './part-for-record-designs.js';

const LINES = `${JOB}_lines`;

/** BATCH-273: the steps of a person whose lines need a worked-out quantity. */
export function savedSteps(w: PartForRecordWorld) {
  type Part = readonly [item: string, fixed: string, eachSet?: string];
  const add = async (
    job: string,
    k: number,
    [item, fixed, each]: Part,
    /** The first digit of its ID. */
    digit?: string,
  ) =>
    (
      await w.world.create(
        LINES,
        {
          line_number: String(k),
          description: 'Part',
          fixed,
          each_set: each ?? '0',
        },
        { parent: job, product: item },
        ...(digit ? [digit + randomUUID().slice(1)] : []),
      )
    ).recordId;
  const job = async (
    name: string,
    parts: readonly Part[],
    ...moves: readonly string[]
  ) => {
    const { recordId } = await w.world.create(
      JOB,
      { name, sets: '1' },
      { customer: w.customer, location: w.main },
    );
    const lines: string[] = [];
    for (const [k, part] of parts.entries())
      lines.push(await add(recordId, k + 1, part));
    for (const move of moves) await w.move(JOB, recordId, move);
    return { recordId, lines };
  };
  const change = async (
    type: string,
    recordId: string,
    values: Readonly<Record<string, string>>,
  ) =>
    w.succeeded(
      await w.world.invoke(`${type}_update`, {
        recordId,
        expectedRevision: (await w.world.read(type, recordId)).revision,
        patch: Object.fromEntries(
          Object.entries(values).map(([k, v]) => [field(`${type}_${k}`), v]),
        ),
      }),
    );
  const held = async (...lines: readonly string[]) => {
    const found: number[] = [];
    for (const line of lines) found.push(await w.heldFor(line));
    return found;
  };
  return { add, job, change, held };
}

/** Deposits held for a project, which `STANDS_STEPS` leaves out. */
export const HELD_STEPS = CONTRACT_STEPS.filter(
  ({ name }) => name === 'Deposits held for a project',
);
