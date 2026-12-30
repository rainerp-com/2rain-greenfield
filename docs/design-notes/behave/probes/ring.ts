/** `node --import tsx .../ring.ts`: programs that get past the ring, in the real isolate. */
import type { CodeRing } from '../../../../packages/canonical-model/src/code-ring.js';
import { checkConfig } from '../../../../packages/canonical-model/src/config-check.js';
import { logicBlocksUsedOn } from '../../../../packages/postgres-provider/src/logic-block-binding.js';
import { evaluateApprovedLogicBlock } from '../../../../packages/postgres-provider/src/logic-block-runtime.js';
import { applyInRing, RingStop } from '../../../../test/helpers/code-ring-run.js';
import { hireRelease, type Row } from '../../../../test/helpers/company-rule-fixture.js';
import { check, code, compare, designOf, entity, field, fixed, own, permission, type, V, whole } from '../../../../test/helpers/config-made-up.js';

const f = (n: string) => field(`cask_${n}`);
const without = { permissionId: permission('cask_update') };
interface P { key: string; right: string; fields: Row[]; outputs: Row[]; body: string; sets: Row[]; guards?: Row[]; ring: Omit<CodeRing, 'logicBlockId' | 'without'>; checks?: unknown[]; example: Row; goOn?: boolean }
const text = (n: string, required = false) => ({ label: n, type: 'text', ...(required ? { required } : {}) });
const set = (port: string) => ({ port, fieldId: f(port), when: 'always' });
const is = (n: string, value: string) => compare(own(`cask_${n}`), 'equal', fixed({ kind: 'text', value }));
const programs: P[] = [
  { key: 'two stated answers that never go together', right: 'low and low are each stated; a check refuses the pair; the program always gives the pair',
    fields: [text('grade'), text('place')], outputs: [{ key: 'grade', label: 'G', type: 'text' }, { key: 'place', label: 'P', type: 'text' }],
    body: "return { grade: 'low', place: 'low' };", sets: [set('grade'), set('place')], example: { grade: 'low', place: 'low' },
    ring: { answers: { grade: { kind: 'oneOf', values: ['low', 'high'] }, place: { kind: 'oneOf', values: ['low', 'high'] } }, refuses: [] },
    checks: [check('cask', 'pair', { ...V, kind: 'not', term: { ...V, kind: 'all', terms: [is('grade', 'low'), is('place', 'low')] } })] },
  { key: 'a stated number that no check lets pass', right: 'it states 0 to 5; the check wants above 9',
    fields: [{ label: 'length', type: 'number' }], outputs: [{ key: 'length', label: 'L', type: 'integer' }], body: 'return { length: 3 };', sets: [set('length')], example: { length: 3 },
    ring: { answers: { length: { kind: 'between', least: 0, most: 5 } }, refuses: [] }, checks: [check('cask', 'long', compare(own('cask_length'), 'greaterThan', whole(9)))] },
  { key: 'a no beside the reason port', right: 'the reason stays empty and the guard says no: a refusal nobody stated',
    fields: [text('grade')], outputs: [{ key: 'grade', label: 'G', type: 'text' }, { key: 'why', label: 'W', type: 'text' }, { key: 'ok', label: 'O', type: 'boolean' }],
    body: "return { grade: 'low', why: '', ok: false };", sets: [set('grade')], guards: [{ port: 'ok', message: 'No.' }], example: { grade: 'low', why: '', ok: false },
    ring: { answers: { grade: { kind: 'oneOf', values: ['low'] }, ok: { kind: 'yesNo' } }, reasonPort: 'why', refuses: [] } },
  { key: 'going on without it leaves a must empty', right: 'the program alone writes the must (no box is typed); it breaks; whoever goes on without it has no grade to give', goOn: true,
    fields: [text('grade', true)], outputs: [{ key: 'grade', label: 'G', type: 'text' }], body: "throw new Error('no');", sets: [set('grade')], example: { grade: 'low' },
    ring: { answers: { grade: { kind: 'oneOf', values: ['low'] } }, refuses: [] } },
];
void (async () => {
  for (const p of programs) {
    const block: Row = { logicBlockId: 'cask-one', label: 'Cask one', description: 'A probe.', inputs: [{ key: 'litres', label: 'Litres', type: 'integer' }], outputs: p.outputs, body: p.body,
      examples: [{ label: 'one', input: { litres: 10 }, output: p.example }], uses: [{ entityId: entity('cask'), inputs: [{ port: 'litres', fieldId: f('litres') }], sets: p.sets, guards: p.guards ?? [] }] };
    const plain = designOf([type('Cask', [{ label: 'Litres', type: 'number', required: true }, ...p.fields]), code(block), ...((p.checks ?? []) as unknown[])]);
    const ring: CodeRing = { logicBlockId: 'cask-one', without, ...p.ring };
    const verdict = checkConfig({ ...plain, codeRings: [ring] }).types.get(entity('cask'));
    let compiler = 'compiles'; try { hireRelease(plain); } catch (e) { compiler = `refused: ${(e as Error).message.slice(0, 90)}`; }
    let said: string;
    try {
      const values = { [f('litres')]: '10' };
      const got = await applyInRing({ bound: logicBlocksUsedOn(plain as never, entity('cask')), rings: new Map([['cask-one', ring]]), create: true, values, submitted: values, prior: null,
        hasColumn: () => true, targetProblem: () => null, evaluate: (b, r) => evaluateApprovedLogicBlock(b, r), ...(p.goOn ? { goOnWithout: new Set([without.permissionId]) } : {}) });
      said = `the ring lets through ${JSON.stringify(got)}`;
    } catch (e) { said = `${e instanceof RingStop ? 'RingStop' : 'another error'}: ${(e as { outcome?: { at?: string } }).outcome?.at ?? ''} ${(e as Error).message}`; }
    console.log(`${p.key}: check says ${verdict} | ${compiler}\n   is: ${p.right}\n   ${said}`);
  }
})();
