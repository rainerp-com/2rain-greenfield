/**
 * GAP DISCOVERY (DIST-AUDIT-1, 2026-12-10): a wholesale distributor (plumbing
 * and electrical supplies) buys and sells inventory, through big contracts and
 * through cash and card counter sales, using ONLY Customize: the screen forms
 * and the AI drafter. Same method as `rental-customize-discovery.test.ts` and
 * `fab-project-discovery.test.ts`: every step runs through the real parser
 * (`parseCustomizationPatch`) and the real apply path
 * (`applyCustomizationPatches`, publish-time link check on). A refused step is
 * asserted with its CURRENT exact text, so the packet that closes it flips one
 * assertion here and one row in docs/execution/audits/DIST-CUSTOMIZE-GAPS.md.
 * A step that only works as hand-typed JSON is NOT closed (`drafter` records
 * whether the AI drafter can propose it).
 *
 * Compiles run IN PROCESS (`compileCustomizationCandidate`), never in the
 * isolated worker (that worker is at its 90 s product limit). The in-process
 * call passes a sandbox attestation shaped like the worker's; this is a test
 * record, not a product path. Much of distribution is FIRST-PARTY on main
 * (purchase order, receipt, sale order, shipment, inventory posting, price
 * lists, stock counts); a `has` step asserts the owner's screen and operation
 * exist in the shipped release, and the patch steps record what the owner can
 * ADAPT. Probes for kinds that do not exist use plausible names only to read
 * the parser's "unsupported" answer.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { appendFileSync } from 'node:fs';
import test from 'node:test';

import {
  assertEveryStepSameAsReferencePath,
  assertSameAsReferencePath,
} from '../helpers/compile-step-identity.js';

import {
  applyCustomizationPatches,
  compileCustomizationCandidate,
  isDrafterKind,
  parseCustomizationPatch,
  serializeRelease,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import {
  NS,
  base,
  tip,
  acknowledgement,
  IN_PROCESS,
  type Outcome,
  type Authored,
  type Step,
  STEPS,
} from '../helpers/dist-discovery-steps.js';

const refusalText = (r: { code: string; message: string }) =>
  `${r.code}: ${r.message}`;

function hasAll(ids: readonly string[]): { missing: string[] } {
  const pool = new Set<string>();
  for (const key of [
    'entities',
    'operations',
    'surfaces',
    'fields',
    'relations',
  ])
    for (const row of base[key] as Authored[])
      for (const v of Object.values(row))
        if (typeof v === 'string' && v.startsWith(`${NS}:`)) pool.add(v);
  return { missing: ids.filter((id) => !pool.has(`${NS}:${id}`)) };
}

function run(
  step: Step,
  authored: Authored,
  chain: readonly CustomizationPatch[],
) {
  if (step.has) {
    const { missing } = hasAll(step.has);
    return missing.length
      ? {
          outcome: 'missing' as Outcome,
          text: `not in the shipped release: ${missing.join(', ')}`,
        }
      : { outcome: 'shipped' as Outcome, text: '' };
  }
  const input = step.build!(authored);
  const parsed = parseCustomizationPatch(input);
  if (parsed.status === 'unsupported')
    return { outcome: 'unsupported' as Outcome, text: parsed.message };
  if (parsed.status === 'invalid')
    return { outcome: 'invalid' as Outcome, text: parsed.issues.join(' | ') };
  const applied = applyCustomizationPatches(
    base,
    [...chain, parsed.patch],
    undefined,
    true,
  );
  if (applied.status === 'applied')
    return {
      outcome: 'accepted' as Outcome,
      text: '',
      next: applied.authored as Authored,
      patch: parsed.patch,
    };
  if (applied.status === 'refused')
    return { outcome: 'refused' as Outcome, text: refusalText(applied) };
  return { outcome: 'unsupported' as Outcome, text: applied.message };
}

function compileInProcess(chain: readonly CustomizationPatch[]): string {
  const result = compileCustomizationCandidate({
    acknowledgement,
    base,
    chain,
    parent: tip,
    sandbox: IN_PROCESS,
  });
  return result.status === 'compiled' ? 'compiled' : JSON.stringify(result);
}

test('a wholesale distributor, built step by step through Customize', async (t) => {
  let authored: Authored = base;
  const chain: CustomizationPatch[] = [];
  for (const step of STEPS) {
    const idKey = step.id.split(' ')[0]!;
    if ((process.env.DIST_SKIP ?? '').split(',').includes(idKey)) continue;
    await t.test(step.id, () => {
      const result = run(step, authored, chain);
      let compiled = '';
      if (
        result.outcome === 'accepted' &&
        (step.compile || process.env.DIST_DUMP)
      ) {
        compiled = compileInProcess([...chain, result.patch!]);
      }
      if (process.env.DIST_DUMP)
        appendFileSync(
          process.env.DIST_DUMP,
          `${JSON.stringify({ id: idKey, outcome: result.outcome, text: result.text, compile: compiled.slice(0, 600), drafter: step.kind === 'has' ? null : kindDrafter(step) })}\n`,
        );
      assert.equal(
        result.outcome,
        step.expect,
        `${step.id}: expected ${step.expect}, got ${result.outcome} (${result.text})`,
      );
      assert.equal(result.text, step.text, `${step.id}: refusal text changed`);
      if (step.kind !== 'has')
        assert.equal(
          kindDrafter(step),
          step.registered ?? step.drafter,
          `${step.id}: drafter coverage of ${kindName(step)} changed`,
        );
      if (step.compile)
        assert.ok(
          compiled === step.compile || compiled.includes(step.compile),
          `${step.id}: ${compiled.slice(0, 600)}`,
        );
      if (
        result.outcome === 'accepted' &&
        step.keep !== false &&
        (!step.compile || compiled === 'compiled')
      ) {
        authored = result.next!;
        chain.push(result.patch!);
      }
    });
  }

  await t.test('everything accepted compiles together, in process', () => {
    assert.equal(compileInProcess(chain), 'compiled');
  });
  await t.test(
    'COMPILE-PERF-2: the whole chain compiles in the isolated worker to the same bytes on the fast and the reference path',
    () =>
      assertSameAsReferencePath({
        acknowledgement,
        base,
        chain,
        startAt: chain.length - 1,
        tip: serializeRelease(tip),
      }),
  );
  await t.test(
    'COMPILE-PERF-3: every step of the whole chain, compiled cold in one isolated request, gives the same bytes on the reference path',
    async () => {
      await assertEveryStepSameAsReferencePath({
        acknowledgement,
        base,
        chain,
        tip: serializeRelease(tip),
      });
    },
  );
});

function kindName(step: Step): string {
  return step.kind.startsWith('none exists')
    ? ''
    : step.kind.split(/[ (]/u)[0]!;
}
function kindDrafter(step: Step): boolean {
  const kind = kindName(step);
  return kind !== '' && isDrafterKind(kind);
}
