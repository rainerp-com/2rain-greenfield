/**
 * SETUP-CHECK-1: what says nothing of itself yet, and which faults are new in
 * the application we ship and in its ready-made company. Decided from the
 * designs that Customize makes, so nobody keeps a second list of kinds.
 * `node --import tsx test/helpers/config-new-work.ts --write` takes the faults
 * that are there now as known (`config-statements.baseline.json`).
 */
import { readFileSync, writeFileSync } from 'node:fs';

import { NO_BLOCK } from '../../packages/canonical-model/src/config-blocks.js';
import { checkConfig } from '../../packages/canonical-model/src/config-check.js';
import { configBlocks } from '../../packages/canonical-model/src/config-contract.js';
import { VersionedNormalizedApplicationPackageSchema } from '../../packages/canonical-model/src/schemas.js';
import { shippedDesigns } from './config-designs.js';
import { kindsStand, type KindStands } from './config-kinds.js';

const BASELINE = 'test/architecture/config-statements.baseline.json';
export interface NewWork {
  readonly kinds: readonly KindStands[];
  /** Sections, keys and conditions that not even one honest line speaks of. */
  readonly silent: readonly string[];
  /** Those that say “not known, because …”. */
  readonly honest: readonly string[];
  /** Kinds that do not say whether they touch money, stock or a right. */
  readonly unsaid: readonly string[];
  readonly newFaults: readonly string[];
}

/** Every section a design can have, by the schema and not by an example. */
export function sectionsOfDesigns(): readonly string[] {
  const found = new Set<string>();
  const visit = (one: unknown): void => {
    const { shape, options, def } = one as {
      shape?: Record<string, unknown>;
      options?: readonly unknown[];
      def?: { in?: unknown; innerType?: unknown };
    };
    if (shape) for (const key of Object.keys(shape)) found.add(key);
    else if (options) options.forEach(visit);
    else if (def?.innerType ?? def?.in) visit(def?.innerType ?? def?.in);
  };
  visit(VersionedNormalizedApplicationPackageSchema);
  return [...found];
}
/** Of these places, those that no block and no reason speaks of. */
export function silentPlaces(places: readonly string[]): readonly string[] {
  const said = new Set([
    ...configBlocks().flatMap(({ reads }) => reads),
    ...Object.keys(NO_BLOCK),
  ]);
  return [...new Set(places)].filter((place) => !said.has(place)).sort();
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
    silent: silentPlaces([...unknown, ...sectionsOfDesigns()]),
    honest: blocks.flatMap(({ reads, notKnown }) =>
      notKnown === undefined ? [] : reads,
    ),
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
        `Nothing says yet what “${place}” asks for, so the check of a set-up says “not known” of every design that has it. If you can say it: registerConfigBlock beside the kind. If not, that passes too, with one honest line in the list “Places nobody has stated yet” at the end of packages/canonical-model/src/config-blocks.ts:\n  ['${place}', 'why it is not known yet'],`,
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
    line('sections, keys and conditions say nothing at all', silent),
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
