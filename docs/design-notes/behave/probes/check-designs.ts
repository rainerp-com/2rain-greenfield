/** `node --import tsx docs/design-notes/behave/probes/check-designs.ts [key]`:
 * what the check says of each wrong design, and whether today's compiler takes it. */
import { checkConfig } from '../../../../packages/canonical-model/src/config-check.js';
import { hireBase, hireRelease } from '../../../../test/helpers/company-rule-fixture.js';
import { entity } from '../../../../test/helpers/config-made-up.js';
import { WRONG } from './designs.js';

const key = (f: { answer: string; question: string; block: string; subject: string; of?: string }) =>
  [f.answer, f.question, f.block, f.subject, f.of ?? ''].join('|');
const base = new Set(checkConfig(hireBase()).findings.map(key));
const only = process.argv[2];
let missed = 0;
for (const one of WRONG) {
  if (only && one.key !== only) continue;
  let design;
  try { design = one.design(); } catch (e) {
    console.log(`\n${one.key}: CUSTOMIZE REFUSES: ${(e as Error).message.slice(-420)}`); continue;
  }
  const report = checkConfig(design, one.people ? { people: one.people } : {});
  const fresh = report.findings.filter((f) => !base.has(key(f)) && (one.about.test(f.subject) || one.about.test(f.entityId ?? '') || f.answer === 'notKnown'));
  const types = one.types.map((t) => `${t}=${report.types.get(entity(t)) ?? '?'}`).join(' ');
  const bad = fresh.filter((f) => f.answer === 'doesNotHold');
  const held = one.types.every((t) => report.types.get(entity(t)) === 'holds');
  if (held) missed += 1;
  let compiler = 'compiles';
  try { hireRelease(design); } catch (e) { compiler = `compiler refuses: ${((/"rule":"([^"]*)"/u.exec((e as Error).message + JSON.stringify((e as { diagnostics?: unknown }).diagnostics ?? ''))?.[1]) ?? (e as Error).message).slice(0, 200)}`; }
  console.log(`\n${one.key}: ${held ? '*** FALSE HOLDS' : bad.length ? 'noticed' : 'not known'} | ${types} | ${compiler}\n   is: ${one.right}`);
  for (const f of fresh.slice(0, 4)) console.log(`   ${f.answer} ${f.question} ${f.block}: ${f.story.slice(0, 230)}`);
}
console.log(`\ncalled good: ${missed}`);
