/**
 * GATE-1: every warning a person would be shown, over a folder of designs
 * (`config-designs.ts` writes it) and over every chain of changes that a helper
 * of the repository drafts step by step. By hand:
 * `node --import tsx test/helpers/config-told-run.ts <folder> <out> [part] [of]`
 * `node --import tsx test/helpers/config-told-run.ts chains <out> [part] [of]`
 * Both take a design as it is kept, and not as it was written.
 */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

import {
  checkedSetUp,
  toldChange,
  toldDesign,
  type CheckedSetUp,
} from '../../packages/canonical-model/src/config-told.js';
import type { FoundDesign } from './config-designs.js';
import { composeSteps, normalized, type Step } from './three-in-one-setup.js';

type Design = Record<string, unknown>;
const [from, out, part = '0', of = '1'] = process.argv.slice(2);
const mine = (_: unknown, at: number) => at % Number(of) === Number(part);
const times: number[] = [];
const known = new Map<string, CheckedSetUp>();
const check = (design: Design): CheckedSetUp => {
  const text = JSON.stringify(normalized(design));
  const key = createHash('sha256').update(text).digest('hex');
  const had = known.get(key);
  if (had) return had;
  const start = performance.now();
  const said = checkedSetUp(JSON.parse(text));
  times.push(performance.now() - start);
  known.set(key, said);
  return said;
};
const told: unknown[] = [];
const missed: string[] = [];

async function main(): Promise<void> {
  if (from === 'chains') {
    const files = readdirSync('test/helpers')
      .filter((name) => name.endsWith('.ts'))
      .filter((name) => {
        const text = readFileSync(`test/helpers/${name}`, 'utf8');
        return (
          /export (?:const|function) \w*steps\w*/iu.test(text) &&
          !/^(?:await |test\(|describe\()/mu.test(text)
        );
      })
      .filter(mine);
    for (const file of files) {
      const all = (await import(
        pathToFileURL(resolve('test/helpers', file)).href
      ).catch(() => ({}))) as Record<string, unknown>;
      for (const [key, steps] of Object.entries(all)) {
        const isSteps =
          Array.isArray(steps) &&
          steps.length > 0 &&
          steps.every((one: Step) => typeof one?.draft === 'function');
        if (!isSteps) continue;
        const name = `${file}#${key}`;
        try {
          // The design after each step is caught as the next step is handed it.
          const designs: Design[] = [];
          const { authored, base } = composeSteps(
            (steps as Step[]).map((step) => ({
              name: step.name,
              draft: (at) => {
                designs.push(structuredClone(at));
                return step.draft(at);
              },
            })),
          );
          designs.push(authored);
          let before = check(base);
          (steps as Step[]).forEach((step, at) => {
            const after = check(designs[at + 1]!);
            const { brings, cannotFollow, hints } = toldChange(before, after);
            told.push({
              name: `${name} ${String(at + 1)}. ${step.name}`,
              ...{ brings, cannotFollow: cannotFollow.length },
              hints: hints.length,
            });
            before = after;
          });
          console.log(`${name}: ${String((steps as Step[]).length)} steps`);
        } catch (error) {
          missed.push(`${name}: ${(error as Error).message.slice(0, 160)}`);
        }
      }
    }
  } else {
    const names = new Map<string, string[]>();
    for (const file of readdirSync(from!).filter((one) => /^found-/u.test(one)))
      for (const { name, hash } of JSON.parse(
        readFileSync(`${from!}/${file}`, 'utf8'),
      ) as FoundDesign[])
        if (hash) names.set(hash, [...(names.get(hash) ?? []), name]);
    for (const [hash, called] of [...names].sort().filter(mine))
      try {
        const said = check(
          JSON.parse(readFileSync(`${from!}/${hash}.json`, 'utf8')) as Design,
        );
        const { stood, couldNotFollow } = toldDesign(said);
        told.push({
          ...{ name: called[0], hash, stood },
          couldNotFollow: couldNotFollow.length,
          hints: said.hints.length,
        });
      } catch (error) {
        missed.push(`${called[0]!}: ${(error as Error).message.slice(0, 160)}`);
      }
  }
  writeFileSync(out!, JSON.stringify({ told, missed, times }, null, 1));
  console.log(
    `${String(told.length)} told, ${String(missed.length)} missed, longest ${Math.max(0, ...times).toFixed(0)} ms`,
  );
  process.exit(0);
}
void main();
