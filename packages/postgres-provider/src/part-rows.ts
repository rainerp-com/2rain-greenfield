/**
 * PARTS-2: whether an own company has a part, and how it follows one thing by it
 * (migration `part_rows`). Every gateway, engine and page asks here; nobody else
 * reads the two tables, and no caller names a part, a box or a type.
 *
 * What does not answer is never "there": an error goes up as it is, and an answer
 * with a gap in it is an error. A part that nobody knows is `away`.
 *
 * The client is one inside a trusted request transaction. The questions may be asked
 * by the login of the pages, by the module role and by the login of a program.
 */
import type { PoolClient } from 'pg';

type Client = Pick<PoolClient, 'query'>;

export type PartState = 'there' | 'ending' | 'away';

/** A box as the design holds it (PARTS-1): a field with its filler, or a link. */
export interface PartBoxThing {
  readonly fieldId?: string;
  readonly relationId?: string;
  readonly entityId?: string;
  readonly fill?: { readonly kind: 'fixed'; readonly value: string | boolean };
  readonly [more: string]: unknown;
}

/** One thing that was asked about, and one part it is of. */
export interface ThingOfPart {
  /** The ID that was asked: an act, a read, a page, a box or a condition. */
  readonly thing: string;
  readonly sort: 'act' | 'read' | 'page' | 'box' | 'stop';
  readonly part: string;
  /** The part as the design calls it: what a refusal names. */
  readonly label: string;
  readonly width: 'company' | 'item';
  /** Only of an act: it ends something, so it goes on while the part is ending. */
  readonly finishes: boolean;
  /** Only of a box. */
  readonly box: PartBoxThing | null;
}

/**
 * Of which parts are these acts, reads, pages, boxes and conditions? One statement,
 * however many are asked. A thing that is of no part with a width of its own is not
 * in the answer: the release itself says whether it is there. A box may be of two
 * parts, and then it is in the answer twice.
 */
export async function partsOf(
  client: Client,
  things: readonly string[],
): Promise<readonly ThingOfPart[]> {
  if (!things.length) return [];
  const { rows } = await client.query<ThingOfPart>(
    'SELECT thing,sort,part,label,width,finishes,box FROM platform.parts_of($1::text[])',
    [[...new Set(things)]],
  );
  return rows;
}

export interface PartStanding {
  readonly state: PartState;
  /** The number of the newest change of this company and part; '0': none. */
  readonly seen: string;
  /** Away, and it waits for its first act ("Finish adding"). */
  readonly chosen: boolean;
}

/** The states of one request, read once. */
export interface PartStates {
  /** Throws for a company or a part that was not asked: never "there" by silence. */
  readonly of: (company: string, part: string) => PartStanding;
  /** One text of all that was read. Another text behind the fence: somebody began
   * or ended one of these parts since, and the press is done again. */
  readonly seen: string;
}

export class PartStateUnknownError extends Error {
  override readonly name = 'PartStateUnknownError';
  constructor(company: string, part: string) {
    super(`Whether company ${company} has the part ${part} was not answered`);
  }
}

/** How these companies stand to these parts; `thing`: for one thing in them. */
export async function readPartStates(
  client: Client,
  companies: readonly string[],
  parts: readonly string[],
  thing: string | null = null,
): Promise<PartStates> {
  const key = (company: string, part: string) =>
    `${company.toLowerCase()} ${part}`;
  const { rows } =
    companies.length && parts.length
      ? await client.query<
          PartStanding & { readonly company: string; readonly part: string }
        >(
          `SELECT company::text AS company,part,state,seen::text AS seen,chosen
             FROM platform.part_state($1::uuid[],$2::text[],$3::uuid)`,
          [companies, parts, thing],
        )
      : { rows: [] };
  const states = new Map(
    rows.map(({ company, part, state, seen, chosen }) => [
      key(company, part),
      { state, seen, chosen },
    ]),
  );
  const of = (company: string, part: string) => {
    const found = states.get(key(company, part));
    if (!found) throw new PartStateUnknownError(company, part);
    return found;
  };
  for (const company of companies) for (const part of parts) of(company, part);
  return {
    of,
    seen: [...states]
      .map(([one, { state, seen }]) => `${one} ${state} ${seen}`)
      .sort()
      .join('\n'),
  };
}

/** How a company answers a question about one thing on a day. */
export interface ThingAnswer {
  /** Null: no row was ever written of it. 'none': before its first, or ended. */
  readonly answer: string | null;
  /** The day of the newest row, a beginning or an end; '-infinity': from the
   * beginning. Nothing may be posted before it. */
  readonly firstDay: string | null;
  /** The moment of that row, to the microsecond; '-infinity': from the beginning. */
  readonly since: string | null;
  /** What stood before the rows was carried over in this customer. Not carried, and
   * no row: whoever asks reads the answer where it stood before. */
  readonly carried: boolean;
}

/** One entry for each thing that was asked, in one statement. */
export async function thingAnswers(
  client: Client,
  company: string,
  question: string,
  things: readonly string[],
  day: string,
): Promise<ReadonlyMap<string, ThingAnswer>> {
  if (!things.length) return new Map();
  const { rows } = await client.query<ThingAnswer & { thing: string }>(
    `SELECT thing::text AS thing,answer,first_day::text AS "firstDay",carried,
            CASE WHEN isfinite(since) THEN to_char(since AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')
                 ELSE since::text END AS since
       FROM north_star_internal.thing_answers($1::uuid,$2,$3::uuid[],$4::date)`,
    [company, question, things, day],
  );
  return new Map(rows.map(({ thing, ...answer }) => [thing, answer]));
}

/** Door 1, a go-live: once, after the switch and in its transaction. The database
 * finds what went live, what was approved and which companies there are. */
export async function partsGoLive(client: Client): Promise<void> {
  await client.query('SELECT north_star_internal.part_go_live()');
}

/** Alone with the live version, for whoever counts before a part of a company
 * begins or ends. `addPartRow` takes it by itself. */
export async function aloneWithParts(client: Client): Promise<void> {
  await client.query('SELECT platform.part_alone()');
}

export interface PartRowAsked {
  readonly company: string;
  readonly part: string;
  readonly becomes: 'chosen' | 'begun' | 'ending';
  /** For one thing in the company. Its stock is taken before this is called. */
  readonly thing?: { readonly entityId: string; readonly recordId: string };
  /** Today when it is left out; for a company also '-infinity'. */
  readonly day?: string;
  /** The moment of the newest movement of the thing there. */
  readonly after?: string;
}

/** Door 2, the owner's seat. Gives the number of the change. */
export async function addPartRow(
  client: Client,
  { company, part, becomes, thing, day, after }: PartRowAsked,
): Promise<string> {
  const { rows } = await client.query<{ change: string }>(
    'SELECT platform.part_row_add($1::uuid,$2,$3,$4::uuid,$5,$6::date,$7::timestamptz)::text AS change',
    [
      company,
      part,
      thing?.entityId ?? null,
      thing?.recordId ?? null,
      becomes,
      day ?? null,
      after ?? null,
    ],
  );
  return rows[0]!.change;
}

/** Door 3, in the very write that makes a thing, or that changes the answer in its
 * box while it never moved; not on any other edit. For the module role. Gives how many
 * rows were written: none where no company has a part that answers this question. */
export async function thingMade(
  client: Client,
  thing: { readonly entityId: string; readonly recordId: string },
  question: string,
  answer: string | null,
): Promise<number> {
  const { rows } = await client.query<{ many: number }>(
    'SELECT north_star_internal.part_thing_made($1,$2::uuid,$3,$4) AS many',
    [thing.entityId, thing.recordId, question, answer],
  );
  return rows[0]!.many;
}
