import { checkConfig, together } from '../packages/canonical-model/src/config-check.js';
import { CALENDAR } from '../packages/canonical-model/src/config-contract.js';
import { designOf } from '../test/helpers/config-made-up.js';
import { hireRelease } from '../test/helpers/company-rule-fixture.js';
import { R1, R2, R3, R4, R5, W1, W2, W3, W4, W5, W5_FLOW } from './designs.js';
const all: Record<string, () => readonly unknown[]> = {
  R1: () => R1, R2: () => R2(), R2open: () => R2(false), W1: () => W1(), W1ok: () => W1(false), W1copied: () => W1(true, true), W2: () => W2(), R3: () => R3, R4: () => R4(), R5: () => R5(), R5loose: () => R5(false), R4loose: () => R4(false), W3: () => W3, W4: () => W4, W5: () => W5, W2sees: () => W2(true, false),
};
for (const name of process.argv.slice(2)) {
  let d;
  try { d = designOf(all[name]!()); } catch (e) { console.log(name, 'NOT APPLIED', String(e).slice(0, 1200)); continue; }
  try { hireRelease(d); } catch (e) { console.log(name, 'NOT COMPILED', String((e as Error).message).slice(0, 900)); }
  if (name === 'W5') d = { ...d, workflows: [W5_FLOW] };
  const r = checkConfig(d, { companies: [{ name: 'north', setUp: [CALENDAR.id, 'workflowAnswersOpen'] }] });
  const mine = (x: unknown) => JSON.stringify(x).includes('custom_') ;
  console.log('verdict of the types', name, [...r.types].filter(([t]) => /custom_/.test(t) && !/hire|loader|extra_charge/.test(t)).map((x) => x.join(' = ')).join('; ')); console.log('hints', JSON.stringify([...(r.hints as any)].filter((h: any) => /crate|kiln|glass|Move|shed|cake/i.test(JSON.stringify(h)))).slice(0, 1500));
  const names = new Set((d.entities as any[]).map((e) => e.entityId).filter((e) => /custom_/.test(e) && !/hire|loader|extra_charge/.test(e)));
  console.log('=====', name, Object.keys(r).join(','));
  for (const f of r.findings) if ([...names].some((n) => JSON.stringify(f).includes(n.split('entity.')[1]))) console.log(' -', f.answer, '|', f.block, '|', f.subject, '|', f.story, '|', (f as any).cure ?? '');
  for (const c of r.can) if (/generate|_action|lines_create|workflow/.test(c.act.actId) && (names.has(c.act.entityId) || /workflow/.test(c.act.actId))) console.log('   can', c.act.label, JSON.stringify({ ...c, act: undefined }).slice(0, 400));
  if (name === 'W5') for (const [id, a] of together(d).acts) if (/^workflow/.test(id)) console.log('ACT', id, JSON.stringify(a.by), 'CAN', JSON.stringify([...(r.can as any)].filter((c: any) => c.act.actId === id).map((c: any) => c.by)));
  for (const [id, a] of together(d).acts) if (/_generate$/.test(id) && names.has(a.entityId)) for (const n of a.needs) console.log('      need', a.label, '|', n.says, '|', n.want.kind, n.refusal ?? '');
}
