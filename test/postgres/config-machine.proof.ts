/**
 * CHECK-MACHINE-1: small set-ups made by chance, pressed in the real program,
 * and held against what the check of a set-up says of them. By hand; it wants
 * PostgreSQL as every test here does, and is not in GitHub's runs:
 *
 *   node --import tsx test/postgres/config-machine.proof.ts <from> <to>
 *
 * The numbers are those of the worlds; the same number is the same world. It
 * ends red when the check and the program do not say the same. The small worlds
 * of a list are pressed again with
 *
 *   node --import tsx test/postgres/config-machine.proof.ts shown \
 *     test/fixtures/config-machine-causes.json
 *
 * More, for both:
 *   --check=<folder>   the check of another checkout, on the same worlds
 *   --keep=<folder>    where the maps are kept (they are of the program and not
 *                      of the check, so another check is compared in a minute)
 *   --beside=4 --together=25   applications at one time, and worlds in each
 *   --presses=200      in one world
 *   --known=<file>     small worlds of an earlier run (`….small.json`), tried first
 *   --only=<words>     make small only finds that look like this
 *   --sure             and only those of walks that came to an end
 *   --most=24 --rounds=4   finds made small at one time, and how often
 *   --only-compare     count, and make nothing small
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { plainSaid, sayPress } from '../helpers/config-machine-judge.js';
import { changesOf, type World } from '../helpers/config-machine-make.js';
import {
  causesOf,
  checkerOf,
  compared,
  helper,
  lookOf,
  mapsOf,
  shownBy,
  type Cause,
} from '../helpers/config-machine-run.js';

const [first = '', second = '', third = ''] = process.argv.slice(2);
const option = (name: string) =>
  process.argv
    .find((one) => one.startsWith(`--${name}=`))
    ?.slice(name.length + 3);

/** A cause for people and for the other lane: the smallest world as ordinary
 * changes of Customize, and the presses that show it. */
function told({ shape, small, came }: Cause, at: number): string {
  const { world, find } = small;
  const title =
    find.kind === 'alarm'
      ? `FALSE ALARM${find.how === 'later' ? ', but only after other acts' : ''}`
      : 'FALSE “NOTHING FOUND”';
  const seen = `${String(came.length)} world${came.length === 1 ? '' : 's'}`;
  return [
    `## ${String(at + 1)}. ${title}${find.sure ? '' : ' (to look at)'}, in ${seen}: ${find.of}`,
    '',
    `- What meets: ${shape.split(' | ').slice(1).join('; ') || 'nothing else'}`,
    `- ${find.kind === 'alarm' ? 'The check' : `The program (${find.kind})`}: ${plainSaid(find.said).slice(0, 420)}`,
    `- Numbers: ${came.slice(0, 8).join(', ')}${came.length > 8 ? ', …' : ''}`,
    ...(world.staff ? [`- Who works there: ${world.staff.join(', ')}`] : []),
    ...find.way.map(
      (one, step) => `${String(step + 1)}. ${sayPress(one).slice(0, 330)}`,
    ),
    '',
    '```json',
    ...changesOf(world, '')
      .flatMap((one) => one.changes)
      .map((one) => JSON.stringify(one).replaceAll('northstar.app:', '')),
    '```',
  ].join('\n');
}
const settings = () => ({
  folder: option('keep') ?? join(tmpdir(), 'config-machine'),
  // The helper processes run this file too.
  script: resolve(process.argv[1]!),
  beside: Number(option('beside') ?? 4),
  together: Number(option('together') ?? 25),
  limits: {
    presses: Number(option('presses') ?? 200),
    milliseconds: 120_000,
    more: 2 as const,
  },
});
const worldsIn = (file: string): readonly World[] =>
  (JSON.parse(readFileSync(file, 'utf8')) as { world: World }[]).map(
    ({ world }) => world,
  );
/** Small worlds of a list, pressed again: which still show a find. */
async function shown(file: string): Promise<number> {
  const worlds = worldsIn(file);
  const found = await shownBy(
    worlds,
    await checkerOf(option('check')),
    settings(),
  );
  worlds.forEach((world, at) => {
    const mine = found.filter(({ number }) => number === at);
    console.log(
      `${String(at + 1)}. ${mine.length ? mine.map(({ find }) => `${find.kind}${find.sure ? '' : ' (to look at)'} ${find.of}`).join('; ') : 'the check and the program say the same'}`,
    );
  });
  return found.length ? 1 : 0;
}

const main = async (): Promise<number> => {
  if (first === 'helper') {
    await helper(second, third);
    return 0;
  }
  if (first === 'shown') return shown(second);
  const from = Number(first);
  const to = Number(second);
  if (!first || !second || !(to > from))
    throw new Error('Say from which number to which one: 0 25');
  const setting = settings();
  const { folder } = setting;
  const numbers = Array.from({ length: to - from }, (_, at) => from + at);
  const start = performance.now();
  const maps = await mapsOf(numbers, setting);
  const check = await checkerOf(option('check'));
  const { found, clean, verdicts } = compared(maps, check);
  const all = [...maps.values()];
  const count = (of: (one: (typeof all)[number]) => boolean) =>
    String(all.filter(of).length);
  const kinds = new Map<string, number>();
  for (const { find } of found) {
    const key = `${find.kind}${find.how ? ` ${find.how}` : ''}${find.sure ? '' : ' (to look at)'}`;
    kinds.set(key, (kinds.get(key) ?? 0) + 1);
  }
  const refused = all.flatMap((one) => one.refused ?? []).length;
  console.log(
    [
      `${String(maps.size)} worlds; the compiler refuses ${count((one) => one.not === 'the compiler refuses it')}, ${count((one) => one.not === 'it cannot go live')} cannot go live, ${count((one) => one.not === 'the walk broke off')} broke off; Customize refused ${String(refused)} parts`,
      `${count((one) => one.open?.length === 0)} were walked to the end, ${String(all.reduce((sum, one) => sum + (one.pressed?.length ?? 0), 0))} presses`,
      `types: ${[...verdicts].map(([word, many]) => `${word} ${String(many)}`).join(', ')}; ${String(clean)} worlds have one that reads “nothing found”`,
      `finds: ${[...kinds].map(([word, many]) => `${word} ${String(many)}`).join(', ') || 'none'}, in ${String(new Set(found.map(({ number }) => number)).size)} worlds`,
    ].join('\n'),
  );
  if (process.argv.includes('--only-compare')) return found.length ? 1 : 0;
  mkdirSync(folder, { recursive: true });
  const out = join(folder, option('out') ?? `causes-${first}-${second}`);
  const before = option('known');
  // A small world has no number of its own any more.
  const known = before
    ? (await shownBy(worldsIn(before), check, setting)).map((one) => ({
        ...one,
        number: -1,
      }))
    : [];
  const only = new RegExp(option('only') ?? '', 'u');
  const wanted = found.filter(
    (one) =>
      only.test(lookOf(one)) &&
      (one.find.sure || !process.argv.includes('--sure')),
  );
  const { causes, left } = await causesOf(wanted, check, setting, {
    known,
    most: Number(option('most') ?? 24),
    rounds: Number(option('rounds') ?? 4),
    tell: (small) => {
      writeFileSync(`${out}.small.json`, JSON.stringify(small));
    },
  });
  const text = causes.map(told).join('\n\n');
  writeFileSync(`${out}.md`, `${text}\n`);
  writeFileSync(`${out}.json`, JSON.stringify(causes, null, 1));
  console.log(
    `${text}\n\n${String(causes.length)} causes, ${String(left.length)} finds not made small; ${((performance.now() - start) / 60_000).toFixed(1)} minutes; ${out}.md`,
  );
  return found.length ? 1 : 0;
};
void main().then(
  (code) => process.exit(code),
  (error: unknown) => {
    console.error(error);
    process.exit(2);
  },
);
