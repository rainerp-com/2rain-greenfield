/** CREDIT-FREES-1: a credit by hand of hires billed ahead, with an answer, and
 * what stands billed afterwards. */
import { randomUUID } from 'node:crypto';

import { COMPANY } from '../agent/agent-world.js';
import type { AheadWorld } from './credit-ahead-world.js';
import { answering, type Answer } from './credit-frees-world.js';

const NS = 'northstar.app:';
const CREDIT = 'custom_hire_credit';

export function ahead(w: AheadWorld) {
  const { issued } = answering(w.hires.app.runtime, CREDIT);
  const credit = async (
    on: Awaited<ReturnType<typeof w.late>>,
    takes: readonly (readonly [line: string, amount: string])[],
    answer: Answer,
  ) => {
    const id = randomUUID();
    const field = (name: string) => `${NS}field.${CREDIT}_${name}`;
    await w.books.invoke(CREDIT + '_create', {
      recordId: id,
      legalEntityId: COMPANY,
      values: {
        [field('name')]: 'Wrong',
        [field('currency')]: 'CAD',
        [field('document_date')]: '2026-06-02',
      },
      relations: {
        [`${NS}relation.${CREDIT}_customer`]: on.customerId,
        [`${NS}relation.${CREDIT}_invoice`]: on.invoice,
      },
    });
    for (const [k, [line, amount]] of takes.entries())
      await w.books.invoke(CREDIT + '_lines_create', {
        recordId: randomUUID(),
        legalEntityId: COMPANY,
        values: {
          [field('lines_amount')]: amount,
          [field('lines_line_number')]: String(k + 1),
        },
        relations: {
          [`${NS}relation.${CREDIT}_lines_parent`]: id,
          [`${NS}relation.${CREDIT}_lines_invoice_line`]: line,
        },
      });
    await issued(id, answer);
    return id;
  };
  /** What stands billed: lines a void or a credit freed are left out. */
  const standing = async (on: Awaited<ReturnType<typeof w.late>>) => {
    const lines = await on.lines();
    const { rows } = await w.hires.pool.query<{ id: string }>(
      `SELECT line_id::text AS id FROM platform.open_item_supplied_lines
          WHERE released_at IS NULL AND line_id = ANY($1::uuid[])`,
      [lines.map(({ line }) => line)],
    );
    return lines.filter(({ line }) => rows.some(({ id }) => id === line));
  };
  const billed = async (on: Awaited<ReturnType<typeof w.late>>) =>
    (await standing(on)).map((line) => line.cents).sort();

  return { credit, standing, billed };
}
