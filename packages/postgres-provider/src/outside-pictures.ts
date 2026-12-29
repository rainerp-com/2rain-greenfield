/**
 * OUTSIDE-1: the small copies of pictures that people outside may see
 * (migration `outside_pictures`). SQL says which there should be and takes away
 * the others; the points of a picture are worked on here, between two calls and
 * in no transaction, by a process of its own (`small-picture.ts`).
 */
import { randomUUID } from 'node:crypto';

import pg from 'pg';

import { smallPictureOf } from './small-picture.js';

/** Where the next turn of a door goes on; null: from the beginning. */
interface Place {
  readonly on_field: string | null;
  readonly on_after: string | null;
}
interface Due extends Place {
  readonly door: string;
  readonly next_door: string | null;
  readonly failed: string | null;
  readonly record: string | null;
  readonly field: string;
  readonly original: string;
  readonly bytes: Buffer;
}
interface Gone {
  readonly tenant: string;
  readonly environment: string;
  readonly company: string;
  readonly on_after: string;
  readonly gone: number;
  readonly doors: readonly string[];
  readonly door: string | null;
  readonly failed: string | null;
}

/** What one look came to. */
export interface OutsidePictureLook {
  /** Whether there was something to make or to take away. */
  readonly busy: boolean;
  /** Milliseconds the database worked for it. The work on the points of a
   * picture is not counted. */
  readonly took: number;
  /** Doors that could not be asked, by the number of the error alone. */
  readonly failed: readonly {
    readonly door: string | null;
    readonly number: string;
  }[];
  /** Why the whole look ended early. */
  readonly broke?: string;
}

/** No further picture of a look is begun after this long, so that no door waits
 * for the hard pictures of another longer than for one of them. */
const BEGIN_WITHIN_MILLISECONDS = 10_000;

const LAST = 'ffffffff-ffff-ffff-ffff-ffffffffffff';
/** The next place in the order of the doors; after the last comes the first. */
const after = (door: string): string => {
  const next = (BigInt(`0x${door.replaceAll('-', '')}`) + 1n) % 2n ** 128n;
  return next
    .toString(16)
    .padStart(32, '0')
    .replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/u, '$1-$2-$3-$4-$5');
};

/**
 * Staff worker, as the login that cleans up for it. Each call is one look: what
 * is to go among at most 500 copies of ONE company, and the pictures without a
 * copy among at most 500 files of ONE door, made one after the other. The next
 * look goes on with the next door, and in each door where it stood.
 *
 * Where it stands is kept here and nowhere else. A worker that starts again
 * begins each door at its first record: nothing is lost or made twice, the
 * round only takes its time once more. A place that is wrong or old shows
 * nothing, for SQL takes only pictures that a door shows (`outside_picture_due`).
 * A picture that was not finished has no row, so the round comes to it again.
 *
 * What SQL cannot set aside itself, such as a time limit of the server, breaks
 * the look. The next one goes on elsewhere, so that one slow door or company
 * never holds up the others: behind the door that was asked, or, where nobody
 * knows which it was, at any place; and one that broke over the copies looks for
 * missing pictures first.
 */
export function outsidePictureLooks(
  workflowWorker: Pick<pg.Pool, 'query'>,
  make: typeof smallPictureOf = smallPictureOf,
  now: () => number = () => performance.now(),
): (signal?: AbortSignal) => Promise<OutsidePictureLook> {
  let turn: string | null = null;
  /** Whether that is a door SQL named, and no place we went on to ourselves. */
  let named = false;
  /** The last look broke over the copies that are to go. */
  let copiesBroke = false;
  const places = new Map<string, Place>();
  let copies:
    Pick<Gone, 'tenant' | 'environment' | 'company' | 'on_after'> | undefined;
  /** What was told, by the step and the door, until that one succeeds. */
  const told = new Set<string>();

  return async (signal) => {
    let took = 0;
    let busy = false;
    const failed: { door: string | null; number: string }[] = [];
    let step: 'copies' | 'door' | 'picture' = 'copies';
    const ask = async <T extends pg.QueryResultRow>(
      text: string,
      values: unknown[],
    ) => {
      const from = now();
      try {
        return (await workflowWorker.query<T>(text, values)).rows;
      } finally {
        took += now() - from;
      }
    };
    const said = (step: string, door: string | null, number: string | null) => {
      const key = `${step} ${String(door)}`;
      if (number === null) told.delete(key);
      else if (!told.has(key)) {
        told.add(key);
        failed.push({ door, number });
      }
    };
    try {
      // First, so that nothing that goes wrong with a picture holds it up.
      if (!copiesBroke) {
        const [gone] = await ask<Gone>(
          'SELECT * FROM platform.outside_picture_gone($1,$2,$3,$4)',
          [
            copies?.tenant ?? null,
            copies?.environment ?? null,
            copies?.company ?? null,
            copies?.on_after ?? null,
          ],
        );
        copies = gone;
        if (gone) {
          if (gone.gone > 0) busy = true;
          if (gone.failed !== null) said('gone', gone.door, gone.failed);
          else
            for (const door of [null, ...gone.doors]) said('gone', door, null);
        }
      }
      copiesBroke = false;
      signal?.throwIfAborted();
      step = 'door';
      const stood = turn === null ? undefined : places.get(turn);
      const due = await ask<Due>(
        'SELECT * FROM platform.outside_picture_due($1,$2,$3)',
        [turn, stood?.on_field ?? null, stood?.on_after ?? null],
      );
      const [first] = due;
      step = 'picture';
      turn = first?.next_door ?? null;
      named = turn !== null;
      if (first) {
        const { door, on_field, on_after } = first;
        if (on_field === null) places.delete(door);
        else places.set(door, { on_field, on_after });
        said('due', door, first.failed);
      } else places.clear();
      const begun = now();
      for (const one of due) {
        if (one.record === null) break;
        busy = true;
        if (now() - begun > BEGIN_WITHIN_MILLISECONDS) break;
        const made = await make(one.bytes, signal);
        try {
          await ask('SELECT platform.outside_picture_keep($1,$2,$3,$4,$5,$6)', [
            one.door,
            one.record,
            one.field,
            one.original,
            'copy' in made ? made.copy : null,
            'why' in made ? made.why : null,
          ]);
          said('keep', one.door, null);
        } catch (error) {
          if (!(error instanceof pg.DatabaseError) || !error.code) throw error;
          said('keep', one.door, error.code);
          // Its pictures are worked on again only after the full rest.
          busy = false;
          break;
        }
      }
      return { busy, took, failed };
    } catch (error) {
      if (step === 'copies') {
        copiesBroke = true;
        // Behind the company it stood in, or behind any tenant.
        copies =
          copies && copies.on_after !== LAST
            ? { ...copies, on_after: LAST }
            : {
                tenant: randomUUID(),
                environment: LAST,
                company: LAST,
                on_after: LAST,
              };
      } else if (step === 'door') {
        turn = turn !== null && named ? after(turn) : randomUUID();
        named = false;
      }
      return {
        busy,
        took,
        failed,
        broke: error instanceof Error ? error.message : String(error),
      };
    }
  };
}
