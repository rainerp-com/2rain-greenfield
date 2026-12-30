/**
 * CONFIG-2: every finding of the ready-made designs, and its cure, on both
 * roads: the steps of a set as a change nobody approved yet (`open`), and the
 * finished design as a company has it (`live`).
 * `node --import tsx test/helpers/config-cure-designs.ts <found.json> <designs> <part> <of>`
 * reads what `config-run.ts` wrote; each fault is taken once, from the smallest
 * design that has it.
 */
import { readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

import type { Finding } from '../../packages/canonical-model/src/config-check.js';
import {
  cureOf,
  type Change,
  type Design,
  type Trial,
} from '../../packages/customization/src/config-cure.js';
import { compiles, told } from './config-cure-run.js';
import { composeSteps, type Step } from './three-in-one-setup.js';

interface Found {
  readonly hash: string;
  readonly called: readonly string[];
  readonly findings: readonly Finding[];
}
const [found, folder, part = '0', of = '1', all] = process.argv.slice(2);
const read = (path: string): unknown => JSON.parse(readFileSync(path, 'utf8'));
const size = (one: Found) => statSync(`${folder!}/${one.hash}.json`).size;
const first = new Map<string, { at: Found; finding: Finding }>();
for (const at of (read(found!) as Found[]).sort((a, b) => size(a) - size(b)))
  for (const finding of at.findings) {
    if (finding.answer !== 'doesNotHold') continue;
    const { question, block, subject, of: what } = finding;
    const key = [question, block, subject, what ?? ''].join('|');
    if (!first.has(key)) first.set(key, { at, finding });
  }
/** The steps by which a design was made, where it was made by steps. */
async function opened({ called }: Found): Promise<Trial | null> {
  for (const name of called) {
    const [file, key] = name.split('#');
    if (!key) continue;
    const { [key]: value } = (await import(
      pathToFileURL(resolve('test/helpers', `${file!}.ts`)).href
    )) as Record<string, unknown>;
    if (!Array.isArray(value)) continue;
    const { base, changes } = composeSteps(value as Step[]);
    return {
      live: base,
      pending: changes.map(({ patch }) => patch as unknown as Change),
    };
  }
  return null;
}
async function main(): Promise<void> {
  const mine = [...first.values()].filter(
    (_, at) => at % Number(of) === Number(part),
  );
  for (const { at, finding } of mine) {
    const live: Trial = {
      live: read(`${folder!}/${at.hash}.json`) as Design,
      pending: [],
    };
    const open = await opened(at);
    for (const [road, trial] of [
      ['open', open],
      ['live', live],
    ] as const) {
      if (!trial) {
        console.log(
          `no steps | ${road} | ${finding.question} | ${finding.block} | ${finding.subject}`,
        );
        continue;
      }
      const from = performance.now();
      const answer = cureOf(trial, finding, { compiles });
      console.log(
        `${answer.sort} | ${road} | ${finding.question} | ${finding.block} | ${finding.subject.replace('northstar.app:', '')} | ${(finding.of ?? '').replace('northstar.app:', '')} | ${answer.cures.map(told).join(' // ')} | ${String(answer.tried)} tried, ${((performance.now() - from) / 1000).toFixed(1)} s | ${at.called[0]!}`,
      );
      if (all)
        for (const { says, why } of answer.refused)
          console.log(`    no: ${says} (${why.slice(0, 260)})`);
    }
  }
  process.exit(0);
}
void main();
