/**
 * CURE-1: every fault in the designs that the repository's own walks make by steps,
 * and its fix on both roads: on the finished design as a company has it, and on
 * the review of the one change that brought it.
 * `node --import tsx test/helpers/config-cure-designs.ts <out.json> <part> <of>`
 * takes each fault once in its part; `all` in the end says why others are not
 * offered.
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

import {
  checkConfig,
  type Finding,
} from '../../packages/canonical-model/src/config-check.js';
import {
  faultKey,
  isFault,
} from '../../packages/canonical-model/src/config-told.js';
import {
  applyChange,
  askedOf,
  cureOf,
  inUse,
  type Change,
  type Design,
} from '../../packages/customization/src/config-cure.js';
import type { Row } from './company-rule-fixture.js';
import { compiles, liveTrial, told } from './config-cure-run.js';
import { composeSteps, type Step } from './three-in-one-setup.js';

const [out, part = '0', of = '1', all] = process.argv.slice(2);
const isSteps = (value: unknown): value is readonly Step[] =>
  Array.isArray(value) &&
  value.length > 0 &&
  value.every(
    (one: unknown) =>
      !!one &&
      typeof (one as Step).name === 'string' &&
      typeof (one as Step).draft === 'function',
  );
interface Line {
  readonly key: string;
  readonly at: string;
  readonly road: 'live' | 'open';
  readonly question: string;
  readonly fixes: readonly string[];
  readonly refused: readonly string[];
  readonly seconds: number;
}
const faultsOf = (design: Design): readonly Finding[] =>
  checkConfig(inUse(design)).findings.filter(isFault);

async function main(): Promise<void> {
  const files = readdirSync('test/helpers')
    .filter((name) => name.endsWith('.ts') && !name.startsWith('config-'))
    .filter((name) => {
      const text = readFileSync(`test/helpers/${name}`, 'utf8');
      return (
        /export const \w*(?:STEPS|SETUP|REPAIRER|KETTLES)\w*/u.test(text) &&
        !/^(?:await |test\(|describe\()/mu.test(text)
      );
    })
    .filter((_, at) => at % Number(of) === Number(part));
  const lines: Line[] = [];
  const seen = new Set<string>();
  for (const file of files) {
    let exported: Record<string, unknown>;
    try {
      exported = (await import(
        pathToFileURL(resolve('test/helpers', file)).href
      )) as Record<string, unknown>;
    } catch {
      continue;
    }
    for (const [name, value] of Object.entries(exported)) {
      if (!isSteps(value)) continue;
      let made: ReturnType<typeof composeSteps>;
      try {
        made = composeSteps(value);
      } catch {
        continue;
      }
      const patches = made.changes.map(({ patch }) => patch);
      const base = made.base as Row;
      const fresh = faultsOf(made.authored).filter(
        (one) => !seen.has(faultKey(one)),
      );
      if (!fresh.length) continue;
      let live: ReturnType<typeof liveTrial>;
      try {
        live = liveTrial({ design: made.authored as Row, base, patches });
      } catch (error) {
        console.log(
          `left: ${file}#${name}, ${String(fresh.length)} faults: ${(error as Error).message}`,
        );
        continue;
      }
      const asked = askedOf(live);
      const before: Design[] = [base];
      const designs = () => {
        for (const patch of patches.slice(before.length - 1)) {
          const next = applyChange(
            {
              design: before.at(-1)!,
              chain: patches.slice(0, before.length - 1),
            },
            patch as unknown as Change,
            undefined,
            true,
          );
          if ('refused' in next) throw new Error(next.refused);
          before.push(next.design);
        }
        return before;
      };
      for (const finding of fresh) {
        const key = faultKey(finding);
        seen.add(key);
        const put = (
          road: Line['road'],
          { cures, refused }: ReturnType<typeof cureOf>,
          from: number,
        ) =>
          lines.push({
            ...{ key, road, question: finding.question },
            at: `${file}#${name}`,
            fixes: cures.map(told),
            refused: refused.map(({ says, why }) => `${says} (${why})`),
            seconds: (performance.now() - from) / 1000,
          });
        let from = performance.now();
        put('live', cureOf(live, finding, { compiles }, asked), from);
        // The change that brings it: the first design that has it.
        let [low, high] = [0, patches.length];
        while (low < high) {
          const middle = (low + high) >> 1;
          if (faultsOf(designs()[middle]!).some((one) => faultKey(one) === key))
            high = middle;
          else low = middle + 1;
        }
        if (!low) continue;
        const open = {
          ...liveTrial({
            design: designs()[low - 1] as Row,
            base,
            patches: patches.slice(0, low - 1),
          }),
          pending: [patches[low - 1] as unknown as Change],
        };
        from = performance.now();
        put('open', cureOf(open, finding, { compiles }), from);
      }
      writeFileSync(out!, JSON.stringify(lines, null, 1));
    }
  }
  for (const { key, road, fixes, refused, seconds, at } of lines) {
    console.log(
      `${String(fixes.length)} | ${road} | ${key} | ${seconds.toFixed(1)} s | ${at}`,
    );
    for (const one of fixes) console.log(`    + ${one}`);
    if (all) for (const one of refused) console.log(`    no: ${one}`);
  }
  process.exit(0);
}
void main();
