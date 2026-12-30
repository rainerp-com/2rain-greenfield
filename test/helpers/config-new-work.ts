/**
 * SETUP-CHECK-1: what says nothing of itself yet, and which faults are new in
 * the application we ship and in its ready-made company. Decided from the
 * designs that Customize makes, so nobody keeps a second list of kinds.
 * `node --import tsx test/helpers/config-new-work.ts --write` takes the faults
 * that are there now as known (`config-statements.baseline.json`).
 */
import { readFileSync, writeFileSync } from 'node:fs';

import { checkConfig } from '../../packages/canonical-model/src/config-check.js';
import { configBlocks } from '../../packages/canonical-model/src/config-contract.js';
import { shippedDesigns } from './config-designs.js';
import { kindsStand, type KindStands } from './config-kinds.js';
import { silentIn, sweep } from './config-sweep.js';

const BASELINE = 'test/architecture/config-statements.baseline.json';
export interface NewWork {
  readonly kinds: readonly KindStands[];
  /** Keys and answers, at any depth, that not even one honest line speaks of. */
  readonly silent: readonly string[];
  /** Those that say “not known, because …”. */
  readonly honest: readonly string[];
  /** Kinds that do not say whether they touch money, stock or a right. */
  readonly unsaid: readonly string[];
  readonly newFaults: readonly string[];
}

export function faultsNow(): readonly string[] {
  return shippedDesigns()
    .flatMap(([name, design]) =>
      checkConfig(design)
        .findings.filter(({ answer }) => answer === 'doesNotHold')
        .map(({ question, block, subject, of }) =>
          [name, question, block, subject, of ?? ''].join(' | '),
        ),
    )
    .sort();
}
export const faultsKnown = (): readonly string[] =>
  (JSON.parse(readFileSync(BASELINE, 'utf8')) as { faults: string[] }).faults;

export function newWork(): NewWork {
  const { kinds, unknown } = kindsStand();
  const known = new Set(faultsKnown());
  const blocks = configBlocks();
  return {
    kinds,
    silent: [...new Set([...unknown, ...silentIn(sweep())])].sort(),
    honest: [...new Set(blocks.flatMap(({ open }) => Object.keys(open ?? {})))],
    unsaid: blocks.filter(({ nature }) => !nature).map(({ block }) => block),
    newFaults: faultsNow().filter((one) => !known.has(one)),
  };
}

/** What a lane is told, or null: with the list green it is only printed. */
export function refusal(
  { silent, newFaults }: Pick<NewWork, 'silent' | 'newFaults'>,
  red: boolean,
): string | null {
  if (!red || (!silent.length && !newFaults.length)) return null;
  return [
    ...silent.map(
      (place) =>
        `Nothing says yet what “${place}” asks for, so the check of a set-up says “not known” of every design that has it. If you can say it: name the key beside the block that reads it (\`reads\`, or \`quiet\` with the reason), or registerConfigBlock beside a new kind. If not, that passes too, with one honest line in the list “Places nobody has stated yet” at the end of packages/canonical-model/src/config-blocks.ts:\n  ['${place}', 'why it is not known yet'],`,
    ),
    ...(newFaults.length
      ? [
          `New faults in what we ship. Cure each in the design; if it was there before and is only seen now, run node --import tsx test/helpers/config-new-work.ts --write and say so in your record:\n  ${newFaults.join('\n  ')}`,
        ]
      : []),
  ].join('\n');
}

/** The list for people, with every name. */
export function listed({
  kinds,
  silent,
  honest,
  unsaid,
  newFaults,
}: NewWork): string {
  const of = (stands: KindStands['stands']) =>
    kinds.filter((one) => one.stands === stands).map(({ kind }) => kind);
  const line = (what: string, some: readonly string[]) =>
    `${String(some.length)} ${what}${some.length ? `: ${some.join(', ')}` : ''}`;
  return [
    line('kinds of change state themselves', of('states itself')),
    line('but for the inside of their engine', of('inside open')),
    line('say “not known” for a part of theirs', of('by hand')),
    line('were not tried, for no part exists', of('not tried')),
    line('places say “not known, because”', honest),
    line('keys and answers, at any depth, say nothing at all', silent),
    line('do not say whether they touch money, stock or a right', unsaid),
    line('new faults in the shipped application and company', newFaults),
  ].join('\n');
}

if (process.argv[1]?.endsWith('config-new-work.ts')) {
  if (process.argv.includes('--write'))
    writeFileSync(
      BASELINE,
      `${JSON.stringify({ faults: faultsNow() }, null, 2)}\n`,
    );
  else console.log(listed(newWork()));
  process.exit(0);
}
