/**
 * CODE-SCREEN-1: the running half of a drawing. It is handed values and gives
 * back a picture or a reason: it reaches no database, gateway or kernel
 * (test/architecture/logic-block-authority.test.ts). It runs where every
 * program of a company runs (`runCompanyCode`), and so does the process
 * without logins when that is there.
 */
import {
  COMPANY_CODE_PLACES,
  DRAWN_RECORD_COLUMN,
  pictureProblem,
  pictureTooMuch,
  type LogicBlockDefinition,
  type LogicBlockPort,
  type Picture,
} from '@north-star/canonical-model';

import type {
  DrawingAnswer,
  DrawingRefusal,
  DrawnCell,
  DrawnRows,
} from '../../runtime/src/drawings.js';
import { readPort } from './logic-block-binding.js';
import {
  evaluateApprovedLogicBlock,
  ISOLATE_CEILING,
  LogicBlockEvaluationSlots,
  type LogicBlockOptions,
  type LogicBlockRefusalCode,
} from './logic-block-runtime.js';

/**
 * Places of their own under the server's one ceiling, one a customer, taken
 * before a connection. A page holds
 * at most two drawings, so the second waits for the first.
 */
export const DRAWING_SLOTS = new LogicBlockEvaluationSlots(
  {
    perTenant: COMPANY_CODE_PLACES.perTenant,
    process: 4,
    waiting: COMPANY_CODE_PLACES.waiting,
    waitMs: COMPANY_CODE_PLACES.waitMs,
    // A save's calculation and a press come first.
    spare: 4,
  },
  ISOLATE_CEILING,
);

const REASONS: Readonly<Record<LogicBlockRefusalCode, DrawingRefusal>> = {
  LOGIC_BLOCK_BUSY: 'busy',
  LOGIC_BLOCK_NO_ROOM: 'noRoom',
  LOGIC_BLOCK_COMPILE_REFUSED: 'failed',
  LOGIC_BLOCK_INPUT_INVALID: 'misfit',
  LOGIC_BLOCK_EXECUTION_FAILED: 'failed',
  LOGIC_BLOCK_NOT_STARTED: 'busy',
  LOGIC_BLOCK_OUTPUT_INVALID: 'wrong',
  LOGIC_BLOCK_OUTPUT_TOO_LARGE: 'tooMuch',
  LOGIC_BLOCK_LIMIT_EXCEEDED: 'tooLong',
  LOGIC_BLOCK_NONDETERMINISTIC: 'failed',
};
const STORED: Readonly<Record<string, string>> = {
  integer: 'exactDecimalFieldType',
  date: 'dateFieldType',
  boolean: 'booleanFieldType',
};

/** One value as the program reads it; a string says why it cannot. */
function value(
  port: LogicBlockPort,
  cell: Extract<DrawnCell, { hidden: false }>,
  places: number,
): { value: unknown } | string {
  if (port.type === 'text') return { value: cell.text };
  const raw = typeof cell.raw === 'number' ? String(cell.raw) : cell.raw;
  return readPort(
    port,
    { fieldType: { kind: STORED[port.type] } } as never,
    raw,
    places,
  );
}

/** What the program is handed, or null when a value does not fit. */
export function drawingInput(
  block: LogicBlockDefinition,
  { rows, today }: Pick<DrawnRows, 'rows' | 'today'>,
): Record<string, unknown> | null {
  const draws = block.draws!;
  const input = block.inputs.find(({ key }) => key === draws.rows);
  const ports = new Map(
    (input?.type === 'rows' ? input.columns : []).map((one) => [one.key, one]),
  );
  const handed: Record<string, unknown>[] = [];
  for (const row of rows) {
    const values: Record<string, unknown> = {
      [DRAWN_RECORD_COLUMN]: row.recordId,
    };
    for (const { port, columnId, decimals, hidden } of draws.columns) {
      const cell = row.cells[columnId];
      if (!cell) return null;
      if (hidden !== undefined) values[hidden] = cell.hidden;
      if (cell.hidden) {
        // Never handed on as empty where the program could not tell.
        if (hidden === undefined) return null;
        values[port] = null;
        continue;
      }
      const read = value(ports.get(port)!, cell, decimals ?? 0);
      if (typeof read === 'string') return null;
      values[port] = read.value;
    }
    handed.push(values);
  }
  return {
    [draws.rows]: handed,
    ...(draws.today === undefined ? {} : { [draws.today]: today }),
  };
}

/** Runs an approved drawing over rows that were read and are closed. */
export async function runDrawing(
  block: LogicBlockDefinition,
  handed: Pick<DrawnRows, 'rows' | 'today'>,
  options: LogicBlockOptions = {},
): Promise<DrawingAnswer> {
  const refused = (reason: DrawingRefusal): DrawingAnswer =>
    Object.freeze({ outcome: 'refused', reason });
  const input = drawingInput(block, handed);
  if (!input) return refused('misfit');
  const answer = await evaluateApprovedLogicBlock(block, input, options);
  if (answer.status !== 'evaluated')
    return refused(
      answer.code === 'LOGIC_BLOCK_OUTPUT_INVALID' &&
        pictureTooMuch(answer.message)
        ? 'tooMuch'
        : REASONS[answer.code],
    );
  const picture = answer.values[block.outputs[0]!.key];
  // The lists are asked again here, whatever the engine said of its answer.
  if (pictureProblem(picture) !== null) return refused('wrong');
  return Object.freeze({ outcome: 'drawn', picture: picture as Picture });
}
