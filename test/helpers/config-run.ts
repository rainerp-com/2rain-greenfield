/**
 * SETUP-CHECK-1: the check over a folder of designs (`config-designs.ts` writes it).
 * `node --import tsx test/helpers/config-run.ts <folder> [json]`
 */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';

import {
  checkConfig,
  together,
  verdictsOf,
  type Finding,
} from '../../packages/canonical-model/src/config-check.js';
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
/** What “not known” hangs on, in one word for each piece of work to come. */
const causeOf = ({ block, story, subject }: Finding): string =>
  /business calendar/u.test(story)
    ? 'the business calendar'
    : /is (?:worked out|counted|added up|looked up|written by|put in by)|becomes the day|is copied from/u.test(
          story,
        )
      ? 'a value the system works out, counts or copies'
      : block === 'engine act' || /engine/u.test(story)
        ? `engine: ${/engine “([^”]+)”/u.exec(story)?.[1] ?? block}`
        : block === 'the check' && /says who makes/u.test(story)
          ? 'who makes a record'
          : `${block}${block === 'own code' ? ` ${subject}` : ''}`;
const causes = new Map<string, { types: number; clear: number }>();
const because = new Map<string, number>();
const own = (id: string) => id.includes(':entity.custom_');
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
  for (const [one, many] of report.because)
    because.set(one, (because.get(one) ?? 0) + many);
  const whole = together(design);
  const waits = new Set(report.waiting.keys());
  const open = report.findings.filter(({ answer }) => answer === 'notKnown');
  const unclear = [...report.types].filter(
    ([id, said]) => own(id) && said === 'notKnown',
  );
  for (const cause of new Set(open.map(causeOf))) {
    const said = causes.get(cause) ?? { types: 0, clear: 0 };
    causes.set(cause, said);
    const without = (keep: (one: Finding) => boolean) =>
      verdictsOf(design, whole, report.findings.filter(keep), waits);
    const [only, others] = [
      without((one) => one.answer !== 'notKnown' || causeOf(one) === cause),
      without((one) => causeOf(one) !== cause),
    ];
    for (const [id] of unclear) {
      if (only.get(id) === 'notKnown') said.types += 1;
      if (others.get(id) === 'holds') said.clear += 1;
    }
  }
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
console.log('why something counts as met:');
for (const [one, many] of [...because].sort((a, b) => b[1] - a[1]))
  console.log(String(many).padStart(7), one);
console.log(
  'what “not known” hangs on: types of a company, and clear without it',
);
for (const [one, { types, clear }] of [...causes].sort(
  (a, b) => b[1].clear - a[1].clear || b[1].types - a[1].types,
))
  console.log(String(types).padStart(7), String(clear).padStart(6), one);
for (const [key, where] of [...kinds].sort((a, b) => b[1].size - a[1].size))
  console.log(String(where.size).padStart(4), key);
