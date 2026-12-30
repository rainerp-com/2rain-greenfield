/**
 * CONFIG-2: every fault on purpose, live and as an open change, and the cure
 * that is found for it. `node --import tsx test/helpers/config-cure-run.ts
 * [part] [of]` prints one line for each; `all` prints what was refused too.
 */
import { checkConfig } from '../../packages/canonical-model/src/config-check.js';
import {
  cureOf,
  designOf,
  type Cure,
  type CureAnswer,
  type Design,
  type Trial,
} from '../../packages/customization/src/config-cure.js';
import { hireRelease, type Row } from './company-rule-fixture.js';
import { OPEN_FAULTS, openTrial } from './config-cure-faults.js';
import { FAULTS } from './config-faults.js';

/** What today's compiler says; null: it takes the design. */
export function compiles(design: Design): string | null {
  try {
    hireRelease(design as Row);
    return null;
  } catch (error) {
    const { message, diagnostics } = error as Error & { diagnostics?: unknown };
    const words = /"rule":"((?:[^"\\]|\\.)*)"/u.exec(
      message + JSON.stringify(diagnostics ?? ''),
    )?.[1];
    return (words ?? message).slice(0, 200);
  }
}
export interface CureCase {
  readonly name: string;
  readonly road: 'live' | 'open';
  readonly trial: () => Trial;
  readonly expect: {
    readonly question: string;
    readonly subject: string;
    readonly block?: string;
    readonly answer?: string;
  };
}
export const CASES: readonly CureCase[] = [
  ...FAULTS.map(({ name, expect, people, design }): CureCase => ({
    name,
    road: 'live',
    expect,
    trial: () => ({
      live: design(),
      pending: [],
      ...(people ? { people } : {}),
    }),
  })),
  ...OPEN_FAULTS.map((one): CureCase => ({
    name: one.name,
    road: 'open',
    expect: one.expect,
    trial: () => openTrial(one),
  })),
];
export function cureCase(one: CureCase): CureAnswer {
  const trial = one.trial();
  const { findings } = checkConfig(
    designOf(trial),
    trial.people ? { people: trial.people } : {},
  );
  const finding = findings.find(
    ({ question, subject, block, answer }) =>
      answer === (one.expect.answer ?? 'doesNotHold') &&
      question === one.expect.question &&
      subject.includes(one.expect.subject) &&
      (one.expect.block === undefined || block === one.expect.block),
  );
  if (!finding) throw new Error(`${one.name}: the fault is not found`);
  return cureOf(trial, finding, { compiles });
}

/** A cure in one line, with what a person has to know before a yes. */
export const told = ({ says, changes }: Cure): string =>
  [
    says,
    ...Object.entries(changes).flatMap(([what, named]) =>
      (named as string[]).map((one) => `[${what}: ${one}]`),
    ),
  ].join(' ');

if (process.argv[1]?.endsWith('config-cure-run.ts')) {
  const [part = '0', of = '1', all] = process.argv.slice(2);
  for (const one of CASES.filter((_, at) => at % Number(of) === Number(part))) {
    const from = performance.now();
    const { sort, cures, tried, refused } = cureCase(one);
    console.log(
      `${sort} | ${one.road} | ${one.name} | ${cures.map(told).join(' // ')} | ${String(tried)} tried, ${((performance.now() - from) / 1000).toFixed(1)} s`,
    );
    if (all)
      for (const { says, why } of refused)
        console.log(`    no: ${says} (${why.slice(0, 300)})`);
  }
  process.exit(0);
}
