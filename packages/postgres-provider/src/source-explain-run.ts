/**
 * EXPLAIN-1: takes the lines of a report that are over a limit apart, in the
 * snapshot the report itself was read in. It never costs the report: what takes
 * too long is given up, the figures stand, and the page says so.
 */
import { DatabaseError, type PoolClient } from 'pg';

import {
  askedCauses,
  CHANGE_WORDS,
  explainedLines,
  explainIdle,
  linesOver,
  MOST_LINES_EXPLAINED,
  type CausesFound,
  type ComparedLine,
  type LineOver,
  type SourceExplain,
  type SourceExplained,
} from '../../canonical-model/src/source-explain.js';
import type { EngineSourceDeclaration } from '../../canonical-model/src/engine-sources.js';
import type { SourceReportChoices } from '../../canonical-model/src/source-report.js';
import { answerLabel } from '../../canonical-model/src/source-report-read.js';

/** What the last checks of a report need of its time. */
const KEPT_BACK_MS = 500;
const LEAST_MS = 50;

export async function explainLines(
  client: PoolClient,
  {
    source,
    theirs,
    choices,
    lines,
    kept,
    remaining,
    spent = 0,
    known,
    read,
  }: {
    readonly source: EngineSourceDeclaration;
    readonly theirs?: EngineSourceDeclaration;
    readonly choices: SourceReportChoices;
    /** The lines as this person reads them. */
    readonly lines: readonly ComparedLine[];
    /** Whether the column at this place is kept from this person. */
    readonly kept: (columnId: string, at: number) => boolean;
    readonly remaining: () => number;
    /** How long the report itself took, in milliseconds. */
    readonly spent?: number;
    /** What is asked is known already: it needs no more of the time. */
    readonly known?: true;
    readonly read: (asks: {
      readonly over: readonly LineOver[];
      readonly explain: SourceExplain;
      readonly asked: readonly number[];
    }) => Promise<readonly (readonly CausesFound[])[]>;
  },
): Promise<SourceExplained | undefined> {
  const { explain, figures } = choices;
  if (!explain) return undefined;
  const idle = explainIdle(source, explain, choices, theirs);
  if (idle !== null)
    return {
      lines: [],
      passedOver: false,
      said: [`What changed is not said here any more: ${idle}`],
    };
  const { asked, passedOver } = askedCauses(explain, kept);
  const { over, said } = linesOver(explain, figures, lines);
  if (over.length > MOST_LINES_EXPLAINED)
    return {
      lines: [],
      passedOver,
      said: [...said, CHANGE_WORDS.tooMany],
    };
  const label = answerLabel(source);
  const answer = (found: Parameters<typeof explainedLines>[0]['found']) =>
    explainedLines({
      explain,
      over,
      found,
      passedOver,
      name: label,
      said,
    });
  if (!over.length) return answer([]);
  if (!asked.length) return answer('notShown');
  if (known) return answer(await read({ over, explain, asked }));
  const time = Math.floor(remaining()) - KEPT_BACK_MS;
  // The same rows are read once more, and there is more to do with them. What
  // cannot fit is not begun, so nobody waits for nothing.
  if (time < Math.max(LEAST_MS, spent)) return answer('tooMuch');
  await client.query('SAVEPOINT what_changed');
  try {
    await client.query(
      "SELECT pg_catalog.set_config('statement_timeout',$1,true)",
      [String(time)],
    );
    const found = await read({ over, explain, asked });
    await client.query('RELEASE SAVEPOINT what_changed');
    return answer(found);
  } catch (error) {
    // Whatever the database says against it, the report itself is there. Where
    // the connection is gone the way back fails, and so does the report.
    if (!(error instanceof DatabaseError)) throw error;
    await client.query('ROLLBACK TO SAVEPOINT what_changed');
    return answer(error.code === '57014' ? 'tooMuch' : 'notWorked');
  }
}
