import { parentPort } from 'node:worker_threads';
import type { KeptRow } from '../../runtime/src/import-profile/sheet-table.js';
import { SheetRefusal } from '../../runtime/src/import-profile/sheet-table.js';
import { FileReadRefusal } from '../../runtime/src/file-read.js';
import {
  openedFile,
  plannedFile,
  ROWS_AT_ONCE,
  type FileRowsAsk,
  type FileRowsSaid,
  type PlanRequest,
} from './file-rows.js';
import { RecordImportInputError } from './record-import-csv.js';

// EXCEL-IN-1: a whole file is read and planned here, never on the thread that
// answers everybody else. It holds the file and the fields' names and kinds; no
// database, no credentials, no environment.
const port = parentPort!;
const say = (said: FileRowsSaid) => {
  port.postMessage(said);
};
let going: Iterator<FileRowsSaid> | null = null;
let request: PlanRequest | null = null;
const rows: KeptRow[] = [];

function* parts<T>(
  first: FileRowsSaid,
  all: readonly T[],
  part: (some: readonly T[]) => FileRowsSaid,
): Generator<FileRowsSaid> {
  yield first;
  for (let at = 0; at < all.length; at += ROWS_AT_ONCE)
    yield part(all.slice(at, at + ROWS_AT_ONCE));
}
const goOn = () => {
  const next = going?.next();
  say(!next || next.done ? { over: true } : next.value);
};

async function hear(ask: FileRowsAsk): Promise<void> {
  if ('open' in ask) {
    const { rows: all, ...opened } = await openedFile(
      ask.open.bytes,
      ask.open.format,
      ask.open.asSheet,
    );
    going = parts({ opened }, all, (some) => ({ rows: some }));
    goOn();
  } else if ('plan' in ask) {
    request = ask.plan;
    say({ next: true });
  } else if ('rows' in ask) {
    for (const row of ask.rows) rows.push(row);
    if (ask.rows.length) {
      say({ next: true });
      return;
    }
    const { head, records } = plannedFile(request!, rows);
    going = parts({ planned: head }, records, (some) => ({ records: some }));
    goOn();
  } else goOn();
}

port.on('message', (ask: FileRowsAsk) => {
  hear(ask).catch((error: unknown) => {
    if (error instanceof SheetRefusal || error instanceof FileReadRefusal)
      say({ refused: { code: 'import.sheet', message: error.message } });
    else if (error instanceof RecordImportInputError)
      say({
        refused: {
          code: error.code,
          message: `${error.message}${error.row > 0 ? ` (row ${String(error.row + 1)})` : ''}`,
        },
      });
    else throw error;
  });
});
