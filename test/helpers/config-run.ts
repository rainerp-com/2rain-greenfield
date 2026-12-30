/**
 * SETUP-CHECK-1: the check over a folder of designs (`config-designs.ts` writes it).
 * `node --import tsx test/helpers/config-run.ts <folder> [json]`
 */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';

import { checkConfig } from '../../packages/canonical-model/src/config-check.js';
import type { FoundDesign } from './config-designs.js';

const [folder, out, alone] = process.argv.slice(2);
/** `alone`: a company of one person, its owner. */
const people = alone
  ? { people: [{ name: 'the owner', seat: 'owner' as const, roles: [] }] }
  : {};
const names = new Map<string, string[]>();
for (const file of readdirSync(folder!).filter((one) => /^found-/u.test(one)))
  for (const { name, hash } of JSON.parse(
    readFileSync(`${folder!}/${file}`, 'utf8'),
  ) as FoundDesign[])
    if (hash) names.set(hash, [...(names.get(hash) ?? []), name]);
const all: unknown[] = [];
const times: number[] = [];
const kinds = new Map<string, Set<string>>();
for (const [hash, called] of names) {
  const design: unknown = JSON.parse(
    readFileSync(`${folder!}/${hash}.json`, 'utf8'),
  );
  const from = performance.now();
  const report = checkConfig(design, people);
  times.push(performance.now() - from);
  for (const one of report.findings) {
    const key = [
      one.answer,
      one.question,
      one.block,
      one.subject,
      one.of ?? '',
      one.story,
    ].join(' | ');
    kinds.set(key, (kinds.get(key) ?? new Set()).add(hash));
  }
  for (const { story } of report.hints)
    kinds.set(
      `hint | ${story}`,
      (kinds.get(`hint | ${story}`) ?? new Set()).add(hash),
    );
  all.push({
    hash,
    called,
    ...report,
    can: report.can.length,
    types: Object.fromEntries(report.types),
  });
}
if (out) writeFileSync(out, JSON.stringify(all, null, 1));
times.sort((a, b) => a - b);
console.log(
  `${String(names.size)} different designs; median ${times[times.length >> 1]!.toFixed(0)} ms, longest ${times.at(-1)!.toFixed(0)} ms`,
);
const verdicts = all.map((one) => (one as { verdict: string }).verdict);
for (const verdict of ['holds', 'doesNotHold', 'notKnown'])
  console.log(verdict, verdicts.filter((one) => one === verdict).length);
for (const [key, where] of [...kinds].sort((a, b) => b[1].size - a[1].size))
  console.log(String(where.size).padStart(4), key);
