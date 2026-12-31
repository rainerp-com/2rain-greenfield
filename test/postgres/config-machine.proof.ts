/**
 * CHECK-MACHINE-1: small set-ups made by chance, pressed in the real program,
 * and held against what the check of a set-up says of them. By hand; it wants
 * PostgreSQL as every test here does, and is not in GitHub's runs:
 *
 *   node --import tsx test/postgres/config-machine.proof.ts <from> <to>
 *
 * The numbers are those of the worlds; the same number is the same world. It
 * ends red when the check and the program do not say the same. More:
 *   --check=<folder>   the check of another checkout, on the same worlds
 *   --keep=<folder>    where the maps are kept (they are of the program and not
 *                      of the check, so another check is compared in a minute)
 *   --beside=4 --together=25   applications at one time, and worlds in each
 *   --presses=200      in one world
 *   --only-compare     count, and make nothing small
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { sayPress } from '../helpers/config-machine-judge.js';
import { changesOf } from '../helpers/config-machine-make.js';
import {
  causesOf,
  checkerOf,
  compared,
  helper,
  mapsOf,
  type Cause,
} from '../helpers/config-machine-run.js';

const [first = '', second = '', third = ''] = process.argv.slice(2);
const option = (name: string) =>
  process.argv
    .find((one) => one.startsWith(`--${name}=`))
    ?.slice(name.length + 3);

function told({ shape, small, came }: Cause, at: number): string {
  const { world, find, number } = small;
  const changes = changesOf(world, '').flatMap((one) => one.changes);
  return [
    `## ${String(at + 1)}. ${find.kind === 'alarm' ? `FALSE ALARM${find.how === 'later' ? ' (after other acts)' : ''}` : 'FALSE “NOTHING FOUND”'}${find.sure ? '' : ', TO LOOK AT'}: ${find.of}, in ${String(came.length)} worlds (${came.slice(0, 6).join(', ')}${came.length > 6 ? ', …' : ''})`,
    `   ${shape}`,
    `   ${find.kind === 'alarm' ? 'the check' : 'the program'}: ${find.said.slice(0, 500)}`,
    ...find.way.map(
      (one, step) => `   ${String(step + 1)}. ${sayPress(one).slice(0, 400)}`,
    ),
    ...(world.staff ? [`   who works there: ${world.staff.join(', ')}`] : []),
    `   the changes (from number ${String(number)}):`,
    ...changes.map((one) => `     ${JSON.stringify(one)}`),
  ].join('\n');
}

const main = async (): Promise<number> => {
  if (first === 'helper') {
    await helper(second, third);
    return 0;
  }
  const from = Number(first);
  const to = Number(second);
  if (!first || !second || !(to > from))
    throw new Error('Say from which number to which one: 0 25');
  const folder = option('keep') ?? join(tmpdir(), 'config-machine');
  const setting = {
    folder,
    script: fileURLToPath(new URL(import.meta.url)),
    beside: Number(option('beside') ?? 4),
    together: Number(option('together') ?? 25),
    limits: {
      presses: Number(option('presses') ?? 200),
      milliseconds: 120_000,
      more: 2 as const,
    },
  };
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
  const { causes, left } = await causesOf(found, check, setting, {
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
