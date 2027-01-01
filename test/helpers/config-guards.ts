/**
 * What can refuse an act of an engine, read from the database as it stands
 * (`db/schema.snapshot.json`, which CI holds to the migrations): the functions
 * the act runs, the tables they write, every trigger that stands on one of
 * those, and every code that is raised or handed back. `gapsOf` names whatever
 * of that no statement tells and no line of a list explains. SAY-LEDGER-CURE
 * wrote it for the books; the bookings and the clocks have their list beside it.
 */
import { readFileSync } from 'node:fs';

export interface Snapshot {
  readonly routines: readonly { name: string; definition: string }[];
  readonly triggers: readonly {
    schema: string;
    relation: string;
    name: string;
    definition: string;
  }[];
}
export const theDatabase = (): Snapshot =>
  JSON.parse(readFileSync('db/schema.snapshot.json', 'utf8')) as Snapshot;

export interface Reach {
  /** Each refusal by its code, and the function that gives it. */
  readonly codes: ReadonlyMap<string, string>;
  /** Triggers it can set off: `table trigger`, and the function of each. */
  readonly guards: ReadonlyMap<string, string>;
  /** It writes into the journal. */
  readonly books: boolean;
  /** Every function that it can come through. */
  readonly runs: ReadonlySet<string>;
}
const CODE = /'([a-z][A-Za-z]+\.[a-z][A-Za-z]+)[':]/gu;
const BACK = /'([a-z][A-Za-z]+\.[a-z][A-Za-z]+)'/gu;
/** All that an act can meet, from the functions it runs. */
export function reachFrom(
  { routines, triggers }: Snapshot,
  roots: readonly string[],
  /** Functions that these acts never come into, whatever their name stands in. */
  never: Readonly<Record<string, string>> = {},
): Reach {
  const bodies = new Map<string, string>();
  for (const { name, definition } of routines)
    bodies.set(
      name,
      `${bodies.get(name) ?? ''}\n${definition.replaceAll(/--[^\n]*/gu, '')}`,
    );
  const codes = new Map<string, string>();
  const guards = new Map<string, string>();
  const seen = new Set<string>();
  const run = (root: string) => {
    const todo = [root];
    for (let one = todo.pop(); one !== undefined; one = todo.pop()) {
      const body = bodies.get(one);
      if (seen.has(one) || body === undefined || Object.hasOwn(never, one))
        continue;
      seen.add(one);
      for (const [raised] of body.matchAll(/RAISE\s+EXCEPTION[^;]*;/giu))
        for (const [, code] of raised.matchAll(CODE)) codes.set(code!, one);
      // It raises what another function answers (`ledger_start_held` since batch
      // 304): then each code in that answer is a refusal of this one.
      for (const [, held] of body.matchAll(
        /RAISE\s+EXCEPTION\s+'%'\s*,\s*(\w+)\s*;/giu,
      ))
        for (const [, asked] of body.matchAll(
          new RegExp(
            `\\b${held!}\\s*:=\\s*(?:north_star_internal|platform)\\.(\\w+)\\s*\\(`,
            'gu',
          ),
        ))
          for (const [, code] of (bodies.get(asked!) ?? '').matchAll(CODE))
            codes.set(code!, asked!);
      // Handed back instead of raised, so that what came due stays written.
      for (const [back] of body.matchAll(
        /RETURN\s+(?:jsonb_build_object\(\s*'refused'[^;]*|'[a-z]\w*\.\w+'\s*);/gu,
      ))
        for (const [, code] of back.matchAll(BACK)) codes.set(code!, one);
      for (const [, called] of body.matchAll(
        /(?:north_star_internal|platform)\.(\w+)\s*\(/gu,
      ))
        todo.push(called!);
      for (const [, does, table, rest] of body.matchAll(
        /(INSERT INTO|UPDATE|DELETE FROM)\s+platform\.(\w+)([^;]*)/gu,
      ))
        for (const { schema, relation, name, definition } of triggers) {
          if (schema !== 'platform' || relation !== table) continue;
          const [, events] = / (?:BEFORE|AFTER) (.*?) ON /u.exec(definition)!;
          // An insert that meets a row that is there changes it.
          const updates =
            does === 'UPDATE' || /ON CONFLICT.*DO UPDATE/su.test(rest!);
          const columns = /UPDATE OF ([^)]*?)(?= OR |$)/u.exec(events!)?.[1];
          const sets = (updates ? rest!.split(/\bWHERE\b/u)[0] : '')!;
          const fires =
            (does === 'INSERT INTO' && /INSERT/u.test(events!)) ||
            (does === 'DELETE FROM' && /DELETE/u.test(events!)) ||
            (updates &&
              /UPDATE/u.test(events!) &&
              (columns === undefined ||
                columns.split(', ').some((one) => sets.includes(one))));
          if (!fires) continue;
          const guard = /EXECUTE FUNCTION \w+\.(\w+)\(/u.exec(definition)![1]!;
          guards.set(`${relation} ${name}`, guard);
          todo.push(guard);
        }
    }
  };
  roots.forEach(run);
  for (const root of roots)
    if (!bodies.has(root)) throw new Error(`The database has no ${root}`);
  return { codes, guards, books: seen.has('ledger_write_entry'), runs: seen };
}

export const all = (
  why: string,
  codes: string,
): Readonly<Record<string, string>> =>
  Object.fromEntries(codes.split(/\s+/u).map((code) => [code, why]));

/** All but these, which this act does meet. */
export const but = (
  lines: Readonly<Record<string, string>>,
  ...codes: readonly string[]
) =>
  Object.fromEntries(
    Object.entries(lines).filter(([code]) => !codes.includes(code)),
  );
/** Told as “not known”: by the subject of what the check says so of. */
export type Unknown = Readonly<Record<string, string>>;
export interface Look {
  /** The functions of the database that it runs. */
  readonly runs: readonly string[];
  /** Functions that stand on its way and that it never comes into, and why. */
  readonly never?: Readonly<Record<string, string>>;
  /** Codes that it does not meet, and why. */
  readonly not?: Readonly<Record<string, string>>;
  /** Codes that are “not known”, by the subject the check gives them. */
  readonly unknown?: Unknown;
  /** Each account it books on, and by which code it stops where that one was
   * switched off since; null: it takes the account as it is. */
  readonly accounts?: Readonly<Record<string, string | null>>;
}
/** What the check says of an act: its codes by the needs of the act and what it
 * asks inside, and what stands under “not known”, by its subject. */
export interface Said {
  readonly stated: string;
  readonly open: ReadonlyMap<string, string>;
}
/** What a list says of all its acts at once: every function that stands as a
 * trigger on a table they write, and the refusals that nobody meets who presses
 * a button on a page. */
export interface List {
  readonly guards: Readonly<Record<string, string>>;
  readonly nobody: Readonly<Record<string, string>>;
}
/** All that refuses this act and is told by nobody; and lines of the list that
 * say something that is not so any more. */
export function gapsOf(
  db: Snapshot,
  look: Look,
  said: Said,
  list: List,
): string[] {
  const { codes, guards, books } = reachFrom(db, look.runs, look.never);
  const named = (code: string, words: string) =>
    words.includes(`"${code}"`) ||
    new RegExp(`[ (](?:\\w+\\.)?${code.split('.')[1]!}[,);]`, 'u').test(words);
  const unknown = new Map(
    Object.entries(look.unknown ?? {}).flatMap(([subject, all]) =>
      all.split(/\s+/u).map((code) => [code, subject] as const),
    ),
  );
  const stated = (code: string) => said.stated.includes(`"${code}"`);
  const out: string[] = [];
  for (const [guard, does] of guards)
    if (!(does in list.guards)) out.push(`a new guard: ${guard} (${does})`);
  for (const [code, by] of codes) {
    if (stated(code) || code in list.nobody || look.not?.[code]) continue;
    const subject = unknown.get(code);
    if (subject !== undefined) {
      // Of a section or a key that no design here has, it is asked by itself.
      if (
        !/^(?:operations\.|readyBefore|rule )/u.test(subject) &&
        !said.open.has(subject)
      )
        out.push(
          `${code} is said to be “${subject}”, which the check does not say`,
        );
      continue;
    }
    if (![...said.open.values()].some((why) => named(code, why)))
      out.push(`${code} (${by}) is told by nobody`);
  }
  if (books !== (look.accounts !== undefined))
    out.push(books ? 'it books, and names no account' : 'it books nothing');
  for (const [account, code] of Object.entries(look.accounts ?? {}))
    if (code !== null && !stated(code))
      out.push(`${account}, switched off since: ${code} is not stated`);
  return out;
}

/** STANDING-YES-1 (batch 305): what an owner signed for beforehand is done by a
 * robot with nobody there. These guards ask only while such work runs
 * (`north_star.standing_work` is `ask:…`), or of an answer that the robot gave
 * (`is_standing_robot`): whoever presses a button on a page meets none of them. */
const SIGNED =
  'only of work that is done alone by a yes an owner signed for beforehand; nobody presses it';
export const SIGNED_GUARDS = all(
  SIGNED,
  'standing_ask_guard standing_yes_kept',
);
export const SIGNED_CODES = all(
  SIGNED,
  `standing.afterTheCount standing.otherRequest standing.otherStep
   standing.otherRecord standing.otherField standingYes.notCounted
   standingYes.otherFigure standingYes.otherWords standingYes.notMeasured
   standingYes.noFigure standingYes.otherCurrency standingYes.noField
   standingYes.belowZero standingYes.otherUnit standingYes.otherDay
   standingYes.otherCompany`,
);
