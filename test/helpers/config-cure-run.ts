/**
 * CURE-1: every fault on purpose and every wrong design of the reader, and the
 * fix that is found for it. `node --import tsx test/helpers/config-cure-run.ts
 * [part] [of] [all]` prints one line for each; `all` what is not offered too.
 */
import { randomUUID } from 'node:crypto';

import {
  canonicalizeNormalized,
  normalizeApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import type { Finding } from '../../packages/canonical-model/src/config-check.js';
import type { Person } from '../../packages/canonical-model/src/config-contract.js';
import {
  faultKey,
  isFault,
} from '../../packages/canonical-model/src/config-told.js';
import {
  applyChange,
  askedOf,
  cureOf,
  type Asked,
  type Change,
  type Cure,
  type CureAnswer,
  type Design,
  type Trial,
  type Worked,
} from '../../packages/customization/src/config-cure.js';
import {
  playedFrom,
  workOutLiveChange,
} from '../../packages/customization/src/live-change.js';
import type { CustomizationPatch } from '../../packages/customization/src/patch.js';
import { authoredOfStored } from '../../packages/customization/src/stored-design.js';
import {
  standingMembers,
  type LiveChange,
} from '../../packages/customization/src/what-stands.js';
import { hireBase, hireRelease, type Row } from './company-rule-fixture.js';
import { OPEN_FAULTS, type OpenFault } from './config-cure-faults.js';
import { FAULTS } from './config-faults.js';
import { designOf, withHistory } from './config-made-up.js';
import { WRONG } from './config-wrong.js';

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
export const storedBytes = (design: Row) =>
  new TextEncoder().encode(
    canonicalizeNormalized(normalizeApplicationPackage(design)),
  );

/** A design that is live with the changes that made it, as the server has both.
 * What a test broke in it by hand is in the design alone. */
export function liveTrial(
  made: {
    readonly design: Row;
    readonly base: Row;
    readonly patches: readonly unknown[];
  },
  people?: readonly Person[],
): Trial {
  const chain = made.patches as readonly CustomizationPatch[];
  const ids = chain.map(() => randomUUID());
  const before: Row[] = [];
  let design: Design = made.base;
  for (const [index, change] of chain.entries()) {
    before.push(design as Row);
    const next = applyChange(
      { design, chain: chain.slice(0, index) },
      change as unknown as Change,
      undefined,
      true,
    );
    if ('refused' in next) throw new Error(next.refused);
    design = authoredOfStored(storedBytes(next.design as Row));
  }
  const tip = storedBytes(made.design);
  const known = new Map<string, Worked>();
  return {
    live: authoredOfStored(tip),
    chain,
    pending: [],
    ...(people ? { people } : {}),
    standing: standingMembers(chain, ids).flatMap((of, index) =>
      of.flatMap((form, member) =>
        form
          ? [{ of: ids[index]!, member, form: form as unknown as Change }]
          : [],
      ),
    ),
    work: (sent) => {
      const key = JSON.stringify(sent);
      const said = known.get(key);
      if (said) return said;
      const change = sent as unknown as LiveChange;
      const held = playedFrom(change, chain, ids);
      const worked = workOutLiveChange(change, {
        chain,
        origins: ids.map((patchId, index) => ({
          patchId,
          differentBase: false,
          ...(index === 0 && { parent: made.base }),
        })),
        answers: [],
        base: before[held]!,
        held,
        tip,
      });
      const is: Worked =
        'patch' in worked
          ? { patch: worked.patch as unknown as Change }
          : { refused: worked.refused };
      known.set(key, is);
      return is;
    },
  };
}

/** The same where the last change is not approved yet. */
export function openTrial({ patches, people, live }: OpenFault): Trial {
  const all = patches() as readonly Change[];
  return live
    ? {
        ...liveTrial(
          withHistory(() => designOf(all.slice(0, -1))),
          people,
        ),
        pending: all.slice(-1),
      }
    : {
        live: hireBase(),
        pending: [{ kind: 'changeSet', patches: all }],
        ...(people ? { people } : {}),
      };
}

export interface CureCase {
  readonly name: string;
  readonly road: 'live' | 'open' | 'reader';
  readonly trial: () => Trial;
  /** Which of the faults it is about. */
  readonly about: (finding: Finding) => boolean;
}
export const CASES: readonly CureCase[] = [
  ...FAULTS.filter(
    ({ expect }) => !expect.compiler && !expect.hint && !expect.answer,
  ).map(({ name, expect, people, design }): CureCase => ({
    name,
    road: 'live',
    about: ({ question, subject, block }) =>
      question === expect.question &&
      subject.includes(expect.subject) &&
      block === expect.block,
    trial: () => liveTrial(withHistory(design), people),
  })),
  ...OPEN_FAULTS.map((one): CureCase => ({
    name: one.name,
    road: 'open',
    about: ({ question, subject }) =>
      question === one.expect.question && subject.includes(one.expect.subject),
    trial: () => openTrial(one),
  })),
  ...WRONG.map(({ key, people, about, design }): CureCase => ({
    name: key,
    road: 'reader',
    about: ({ subject, entityId }) =>
      about.test(subject) || about.test(entityId ?? ''),
    trial: () => liveTrial(withHistory(design), people),
  })),
];
/** Each fault it is about, and its fixes. */
export function cureCase(one: CureCase): {
  readonly trial: Trial;
  readonly asked: Asked;
  readonly answers: readonly CureAnswer[];
} {
  const trial = one.trial();
  const asked = askedOf(trial);
  return {
    trial,
    asked,
    answers: asked.report.findings
      .filter((found) => isFault(found) && one.about(found))
      .map((finding) => cureOf(trial, finding, { compiles }, asked)),
  };
}

/** A fix in one line, with what a person has to know before a yes. */
export const told = ({ says, goes, changes }: Cure): string =>
  [
    `(${goes}) ${says}`,
    ...Object.entries(changes).flatMap(([what, named]) =>
      (named as string[]).map((one) => `[${what}: ${one}]`),
    ),
  ].join(' ');

if (process.argv[1]?.endsWith('config-cure-run.ts')) {
  const [part = '0', of = '1', all] = process.argv.slice(2);
  for (const one of CASES.filter((_, at) => at % Number(of) === Number(part))) {
    const from = performance.now();
    let said: ReturnType<typeof cureCase>;
    try {
      said = cureCase(one);
    } catch (error) {
      console.log(
        `!! | ${one.road} | ${one.name} | ${(error as Error).message.slice(0, 300)}`,
      );
      continue;
    }
    if (!said.answers.length)
      console.log(`no fault | ${one.road} | ${one.name}`);
    for (const { cures, tried, refused, finding } of said.answers) {
      console.log(
        `${String(cures.length)} | ${one.road} | ${one.name} | ${faultKey(finding)}\n${cures.map((cure) => `    + ${told(cure)}`).join('\n')}\n    ${String(tried)} tried, ${((performance.now() - from) / 1000).toFixed(1)} s`,
      );
      if (all)
        for (const { says, why } of refused)
          console.log(`    no: ${says} (${why.slice(0, 300)})`);
    }
  }
  process.exit(0);
}
