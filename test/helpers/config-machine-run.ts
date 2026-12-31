/**
 * CHECK-MACHINE-1, the running: worlds go into one application, many at a time,
 * and are walked there (`config-machine-walk.ts`); what is found is made small,
 * and finds of one cause are put together. By hand alone, from
 * `test/postgres/config-machine.proof.ts`.
 */
import { fork } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import {
  applyCustomizationPatches,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { hireBase, hireRelease, type Row } from './company-rule-fixture.js';
import {
  judged,
  shapeOf,
  type Checker,
  type Find,
} from './config-machine-judge.js';
import {
  changesOf,
  smallerOnes,
  sizeOf,
  standing,
  tagOf,
  whoOf,
  worldOf,
  type Part,
  type World,
} from './config-machine-make.js';
import {
  partsOf,
  Walk,
  type Limits,
  type Map_,
  type Pressed,
} from './config-machine-walk.js';
import { ConfigDriver, withConfigWorld } from './config-world.js';

// ------------------------------------------------------------- one world

/** The design with this world in it, or the part that Customize refuses. */
export function put(
  world: World,
  tag: string,
  base: Row = hireBase(),
): { readonly design: Row } | { readonly refused: Part; readonly why: string } {
  let design = base;
  for (const { part, changes } of changesOf(world, tag)) {
    const applied = applyCustomizationPatches(
      design,
      changes as unknown as CustomizationPatch[],
    );
    if (applied.status !== 'applied')
      return { refused: part, why: JSON.stringify(applied).slice(0, 300) };
    design = applied.authored as Row;
  }
  return { design };
}
const kindOf = (part: Part) =>
  `${part.part}${part.part === 'waits' ? ` ${part.asks.ask}` : part.part === 'check' ? ` ${part.test.test}` : part.part === 'step' ? ` ${part.does.does}` : ''}`;
/** What Customize takes of a world: a part that it refuses is left out, and
 * what stands on that part too. */
export function taken(
  world: World,
  tag: string,
): { readonly world: World; readonly design: Row; readonly refused: string[] } {
  const refused: string[] = [];
  for (let left = world; ;) {
    const made = put(left, tag);
    if ('design' in made) return { world: left, design: made.design, refused };
    refused.push(kindOf(made.refused));
    left = standing({
      ...left,
      parts: left.parts.filter((one) => one !== made.refused),
    });
  }
}
const compiles = (design: Row): boolean => {
  try {
    hireRelease(design);
    return true;
  } catch {
    return false;
  }
};
/** The check of this checkout, or of another one: `folder` is its root. */
export async function checkerOf(folder?: string): Promise<Checker> {
  const { checkConfig } = (await import(
    folder
      ? join(resolve(folder), 'packages/canonical-model/src/config-check.ts')
      : '../../packages/canonical-model/src/config-check.js'
  )) as { checkConfig: Checker };
  return checkConfig;
}

// ----------------------------------------------------------- many worlds

export interface Job {
  readonly tag: string;
  readonly world: World;
}
/** A map as it is written to a file. */
interface Kept {
  readonly tag: string;
  readonly world: World;
  readonly refused?: readonly string[];
  /** Why there is no map. */
  readonly not?: 'the compiler refuses it' | 'it cannot go live';
  readonly why?: string;
  readonly states?: readonly (readonly [
    string,
    Map_['states'] extends ReadonlyMap<string, infer S> ? S : never,
  ])[];
  readonly pressed?: readonly Pressed[];
  readonly open?: readonly string[];
  readonly seconds?: number;
}
export const mapOf = (kept: Kept): Map_ | null =>
  kept.states && kept.pressed && kept.open
    ? {
        states: new Map(kept.states),
        pressed: kept.pressed,
        open: new Set(kept.open),
        presses: kept.pressed.length,
      }
    : null;

/** Walks these worlds in one application. Where that cannot go live, half of
 * them at a time, until the one is found that stops it. */
async function walked(
  jobs: readonly Job[],
  limits: Limits,
  say: (what: string) => void,
): Promise<Kept[]> {
  if (!jobs.length) return [];
  let design: Row = hireBase();
  for (const { world, tag } of jobs) {
    const made = put(world, tag, design);
    if ('refused' in made) throw new Error(`${tag}: ${made.why}`);
    ({ design } = made);
  }
  const kept: Kept[] = [];
  let begun = false;
  const start = performance.now();
  try {
    await withConfigWorld(
      'machine',
      design,
      hireRelease(design),
      async (at) => {
        begun = true;
        say(`open in ${seconds(start)} s for ${String(jobs.length)}`);
        const driver = new ConfigDriver(
          at,
          design,
          { can: [] } as unknown as ConstructorParameters<
            typeof ConfigDriver
          >[2],
          true,
        );
        const left = [...jobs];
        await Promise.all(
          [0, 1, 2].map(async () => {
            for (let one = left.shift(); one; one = left.shift()) {
              const from = performance.now();
              const map = await new Walk(
                one.world,
                one.tag,
                at,
                driver,
                limits,
              ).run();
              kept.push({
                tag: one.tag,
                world: one.world,
                states: [...map.states],
                pressed: map.pressed,
                open: [...map.open],
                seconds: Number(seconds(from)),
              });
            }
          }),
        );
        say(`walked in ${seconds(start)} s`);
      },
    );
  } catch (error) {
    if (begun) throw error;
    if (jobs.length === 1)
      return [
        {
          ...jobs[0]!,
          not: 'it cannot go live',
          why: String((error as Error).message).slice(0, 600),
        },
      ];
    const half = Math.ceil(jobs.length / 2);
    return [
      ...(await walked(jobs.slice(0, half), limits, say)),
      ...(await walked(jobs.slice(half), limits, say)),
    ];
  }
  return kept;
}
const seconds = (from: number) =>
  ((performance.now() - from) / 1000).toFixed(1);

/** What a helper process does: a file with jobs in, a file with maps out. */
interface Order {
  readonly jobs: readonly Job[];
  /** Numbers of worlds that are made there. */
  readonly numbers?: readonly number[];
  readonly limits: Limits;
}
export async function helper(from: string, to: string): Promise<void> {
  const order = JSON.parse(readFileSync(from, 'utf8')) as Order;
  const done: Kept[] = [];
  const jobs: (Job & { refused?: readonly string[] })[] = [];
  const add = (job: Job, design: Row, refused?: readonly string[]) =>
    compiles(design)
      ? jobs.push({ ...job, ...(refused ? { refused } : {}) })
      : done.push({
          ...job,
          ...(refused ? { refused } : {}),
          not: 'the compiler refuses it',
        });
  for (const number of order.numbers ?? []) {
    const tag = tagOf(number);
    const made = taken(worldOf(number), tag);
    add({ tag, world: made.world }, made.design, made.refused);
  }
  for (const job of order.jobs) {
    const made = put(job.world, job.tag);
    if ('design' in made) add(job, made.design);
  }
  const maps = await walked(jobs, order.limits, (what) => {
    console.log(what);
  });
  const refused = new Map(jobs.map((one) => [one.tag, one.refused]));
  writeFileSync(
    to,
    JSON.stringify([
      ...done,
      ...maps.map((one) => ({
        ...one,
        ...(refused.get(one.tag) ? { refused: refused.get(one.tag) } : {}),
      })),
    ]),
  );
}

export interface Setting {
  /** Where maps are kept: a number that has one there is not walked again. */
  readonly folder: string;
  readonly script: string;
  /** Applications that are open at one time, and worlds in each. */
  readonly beside: number;
  readonly together: number;
  readonly limits: Limits;
}
let orders = 0;
/** Orders to helper processes, `beside` at a time. */
async function sent(
  all: readonly Omit<Order, 'limits'>[],
  { folder, script, beside }: Setting,
  limits: Limits,
  each: (kept: readonly Kept[]) => void,
): Promise<void> {
  mkdirSync(folder, { recursive: true });
  const left = [...all];
  await Promise.all(
    Array.from({ length: beside }, async () => {
      for (let one = left.shift(); one; one = left.shift()) {
        orders += 1;
        const name = join(
          folder,
          `order-${String(process.pid)}-${String(orders)}`,
        );
        writeFileSync(`${name}.json`, JSON.stringify({ ...one, limits }));
        const code = await new Promise<number | null>((done) =>
          fork(script, ['helper', `${name}.json`, `${name}.done.json`], {
            stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
          }).once('exit', done),
        );
        if (code !== 0 || !existsSync(`${name}.done.json`))
          console.log(`a helper ended with ${String(code)}: ${name}.json`);
        else
          each(JSON.parse(readFileSync(`${name}.done.json`, 'utf8')) as Kept[]);
      }
    }),
  );
}
const inTens = <T>(all: readonly T[], size: number): T[][] =>
  Array.from({ length: Math.ceil(all.length / size) }, (_, at) =>
    all.slice(at * size, (at + 1) * size),
  );
/** The maps of these numbers: those that are kept, and the others made now. */
export async function mapsOf(
  numbers: readonly number[],
  setting: Setting,
): Promise<ReadonlyMap<number, Kept>> {
  mkdirSync(setting.folder, { recursive: true });
  const file = (number: number) =>
    join(setting.folder, `world-${String(number)}.json`);
  const missing = numbers.filter((one) => !existsSync(file(one)));
  const byTag = new Map(numbers.map((one) => [tagOf(one), one]));
  let done = 0;
  await sent(
    inTens(missing, setting.together).map((some) => ({
      jobs: [],
      numbers: some,
    })),
    setting,
    setting.limits,
    (kept) => {
      for (const one of kept)
        writeFileSync(file(byTag.get(one.tag)!), JSON.stringify(one));
      done += kept.length;
      console.log(`${String(done)} of ${String(missing.length)} worlds walked`);
    },
  );
  return new Map(
    numbers.flatMap((one) =>
      existsSync(file(one))
        ? [[one, JSON.parse(readFileSync(file(one), 'utf8')) as Kept] as const]
        : [],
    ),
  );
}

// ----------------------------------------------------- comparing, shrinking

export interface Found {
  readonly number: number;
  readonly tag: string;
  readonly world: World;
  readonly find: Find;
}
export interface Compared {
  readonly found: readonly Found[];
  /** Worlds with a type that reads “nothing found”. */
  readonly clean: number;
  readonly verdicts: ReadonlyMap<string, number>;
}
const own = (id: string) => id.includes(':entity.custom_');
export function compared(
  maps: ReadonlyMap<number, Kept>,
  check: Checker,
): Compared {
  const found: Found[] = [];
  const verdicts = new Map<string, number>();
  let clean = 0;
  for (const [number, kept] of maps) {
    const map = mapOf(kept);
    if (!map) continue;
    const { tag, world } = kept;
    const made = put(world, tag);
    if ('refused' in made) throw new Error(`${tag}: ${made.why}`);
    const report = check(made.design, whoOf(world, tag));
    const mine = [...report.types].filter(([type]) => own(type));
    for (const [, verdict] of mine)
      verdicts.set(verdict, (verdicts.get(verdict) ?? 0) + 1);
    if (mine.some(([, verdict]) => verdict === 'holds')) clean += 1;
    for (const find of judged(world, tag, map, report))
      found.push({ number, tag, world, find });
  }
  return { found, clean, verdicts };
}

export interface Cause {
  readonly shape: string;
  readonly small: Found;
  /** The numbers of the worlds in which it came. */
  readonly came: readonly number[];
}
const same = (left: Find, right: Find) =>
  left.kind === right.kind && left.of === right.of;
/** Every part of the small shape stands in the large one as well. */
function holdsIn(small: string, large: string): boolean {
  const [head, ...parts] = small.split(' | ');
  const [other, ...left] = large.split(' | ');
  if (
    head!.replace(/ (?:at once|later)/u, '') !==
    other!.replace(/ (?:at once|later)/u, '')
  )
    return false;
  return parts.every((one) => {
    const at = left.indexOf(one);
    if (at < 0) return false;
    left.splice(at, 1);
    return true;
  });
}

/** Makes finds small: whatever can go while the find stays goes, a round for
 * all of them at a time. */
async function shrunk(
  finds: readonly Found[],
  check: Checker,
  setting: Setting,
  count: { tags: number },
): Promise<readonly Found[]> {
  const now = finds.map((found) => ({
    found,
    tried: new Set<string>(),
    next: [] as World[],
    done: false,
  }));
  const stays = (world: World, tag: string, find: Find, map: Map_ | null) => {
    const made = put(world, tag);
    if ('refused' in made) return null;
    const report = check(made.design, whoOf(world, tag));
    if (!map) {
      // Before anything is pressed: does the check still say the same here?
      const verdict = [...report.types].filter(([type]) => own(type));
      return find.kind === 'alarm'
        ? report.findings.some(({ answer }) => answer === 'doesNotHold')
          ? find
          : null
        : verdict.some(([, one]) => one === 'holds')
          ? find
          : null;
    }
    const all = judged(world, tag, map, report).filter((one) =>
      same(one, find),
    );
    return all.find(({ sure }) => sure) ?? all[0] ?? null;
  };
  for (let round = 0; round < 12; round += 1) {
    const jobs: (Job & { of: (typeof now)[number] })[] = [];
    for (const one of now) {
      if (one.done) continue;
      const { world, find } = one.found;
      const some = [...one.next, ...smallerOnes(world)]
        .filter((other) => {
          const key = JSON.stringify(other);
          return !one.tried.has(key) && one.tried.add(key);
        })
        .flatMap((other) => {
          count.tags += 1;
          const tag = tagOf(count.tags);
          return stays(other, tag, find, null) ? [{ tag, world: other }] : [];
        });
      if (!some.length) one.done = true;
      for (const job of some.slice(0, 16)) jobs.push({ ...job, of: one });
      // What did not fit into this round comes in the next one.
      for (const { world: other } of some.slice(16))
        one.tried.delete(JSON.stringify(other));
    }
    if (!jobs.length) break;
    console.log(
      `round ${String(round + 1)}: ${String(jobs.length)} smaller worlds`,
    );
    const went = new Map<(typeof now)[number], Found[]>();
    const byTag = new Map(jobs.map((job) => [job.tag, job]));
    await sent(
      inTens(jobs, setting.together).map((some) => ({
        jobs: some.map(({ tag, world }) => ({ tag, world })),
      })),
      setting,
      { ...setting.limits, presses: 700 },
      (kept) => {
        for (const { tag, world, ...rest } of kept) {
          const map = mapOf({ tag, world, ...rest });
          const { of } = byTag.get(tag)!;
          const find = map && stays(world, tag, of.found.find, map);
          if (find && (find.sure || !of.found.find.sure))
            went.set(of, [
              ...(went.get(of) ?? []),
              { number: of.found.number, tag, world, find },
            ]);
        }
      },
    );
    for (const one of now) {
      const some = went.get(one);
      if (!some) {
        // Nothing of these: the others that were left over, if there are any.
        const left = smallerOnes(one.found.world).filter(
          (other) => !one.tried.has(JSON.stringify(other)),
        );
        if (!left.length) one.done = true;
        one.next = [];
        continue;
      }
      some.sort(
        (left, right) =>
          Number(right.find.sure) - Number(left.find.sure) ||
          sizeOf(left.world) - sizeOf(right.world),
      );
      // All that could go by itself may go together.
      const both = one.found.world.parts.filter((part) =>
        some.every(({ world }) =>
          world.parts.some(
            (other) => JSON.stringify(other) === JSON.stringify(part),
          ),
        ),
      );
      const staff = some.every(({ world }) => world.staff);
      one.next = [
        standing({
          parts: both,
          ...(staff && one.found.world.staff
            ? { staff: one.found.world.staff }
            : {}),
        }),
      ];
      one.found = some[0]!;
    }
  }
  return now.map(({ found }) => found);
}

/** The causes behind these finds. A few of each look are made small; what a
 * small one explains is counted with it, until nothing is left over. */
export async function causesOf(
  finds: readonly Found[],
  check: Checker,
  setting: Setting,
  {
    most = 24,
    rounds = 4,
    known = [],
    tell = () => undefined,
  }: {
    readonly most?: number;
    readonly rounds?: number;
    readonly known?: readonly Found[];
    readonly tell?: (small: readonly Found[]) => void;
  } = {},
): Promise<{
  readonly causes: readonly Cause[];
  readonly left: readonly Found[];
}> {
  const small: Found[] = [...known];
  const count = { tags: 1_000_000 + (process.pid % 1000) * 1000 };
  const explains = (found: Found) => {
    const shape = shapeOf(found.world, found.find);
    return small
      .filter((one) => holdsIn(shapeOf(one.world, one.find), shape))
      .sort(
        (left, right) =>
          shapeOf(right.world, right.find).length -
          shapeOf(left.world, left.find).length,
      )[0];
  };
  const triedAlready = new Set<Found>();
  for (let round = 0; round < rounds; round += 1) {
    const looks = new Map<string, Found[]>();
    for (const found of finds) {
      if (triedAlready.has(found) || explains(found)) continue;
      const { find } = found;
      const look = `${find.kind} ${find.of.replace(/^\S+ /u, '').replace(/^\S+>\S+$/u, 'move')} ${find.said.slice(0, 40)}`;
      looks.set(look, [...(looks.get(look) ?? []), found]);
    }
    if (!looks.size) break;
    // Of each look the smallest worlds, in turns.
    const next: Found[] = [];
    const heaps = [...looks.values()].map((some) =>
      some.sort(
        (left, right) =>
          Number(right.find.sure) - Number(left.find.sure) ||
          sizeOf(left.world) - sizeOf(right.world),
      ),
    );
    for (let at = 0; next.length < most && at < 4; at += 1)
      for (const heap of heaps)
        if (heap[at] && next.length < most) next.push(heap[at]!);
    for (const one of next) triedAlready.add(one);
    console.log(
      `${String(finds.length)} finds, ${String(looks.size)} looks not explained; ${String(next.length)} are made small`,
    );
    small.push(...(await shrunk(next, check, setting, count)));
    tell(small);
  }
  const causes = new Map<string, { small: Found; came: Set<number> }>();
  const add = (one: Found, number: number) => {
    const shape = shapeOf(one.world, one.find);
    const cause = causes.get(shape) ?? { small: one, came: new Set<number>() };
    if (sizeOf(one.world) < sizeOf(cause.small.world)) cause.small = one;
    cause.came.add(number);
    causes.set(shape, cause);
  };
  const left: Found[] = [];
  for (const one of small) add(one, one.number);
  for (const found of finds) {
    const by = explains(found);
    if (by) add(by, found.number);
    else if (!triedAlready.has(found)) left.push(found);
  }
  return {
    causes: [...causes]
      .map(([shape, { small: one, came }]) => ({
        shape,
        small: one,
        came: [...came].sort((a, b) => a - b),
      }))
      .sort((a, b) => b.came.length - a.came.length),
    left,
  };
}
export { partsOf };
