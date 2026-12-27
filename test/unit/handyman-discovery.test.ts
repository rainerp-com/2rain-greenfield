/**
 * GAP DISCOVERY (HANDYMAN-AUDIT-1, 2026-12-10): a handyman / appliance repair
 * business (customer calls or books online; a job with the customer's address and
 * appliance; technician scheduling by skill and area; travel; diagnosis; an
 * estimate the customer approves; parts from the van or ordered; return visit;
 * labour by time clock; photos; customer signature; invoice and payment on site;
 * warranty and callback jobs at no charge; maintenance plans; reminders and
 * reviews; parts sold over the counter) builds it ENTIRELY through Customize,
 * from `origin/main`. Same method as `rental-customize-discovery.test.ts` and
 * `fab-project-discovery.test.ts`: each step runs through the real parser
 * (`parseCustomizationPatch`) and the real apply path (`applyCustomizationPatches`
 * with the publish-time link check); a step marked `compile` also runs the real
 * compiler IN PROCESS (no isolated worker: that one is at its 90 s product limit).
 * A refusal is asserted with its CURRENT text, so the packet that closes it flips
 * one assertion here and one row in docs/execution/audits/HANDYMAN-CUSTOMIZE-GAPS.md.
 * A step that only works by hand-typed JSON is NOT closed (`drafter` records
 * whether the AI drafter can propose it). A RECORD, not a feature test; probes for
 * kinds that do not exist use plausible names only to read the parser's answer.
 *
 * In-process compile: the compiler admits tenant-authored input only under a
 * declared isolated-compile attestation. `ATTESTATION` below declares the caps
 * for this test's own fixed, repository-owned input (never tenant input); it is
 * test-only and the production gate (`customization-sandbox-boundary.test.ts`,
 * which scans `apps/` and `packages/`) is untouched.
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
  CUSTOMIZATION_PATCH_KINDS,
  isDrafterKind,
  parseCustomizationPatch,
  serializeRelease,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import {
  NS,
  rel,
  base,
  tip,
  acknowledgement,
  compileHere,
  type Outcome,
  type Authored,
  type Step,
  STEPS,
} from '../helpers/handyman-discovery-steps.js';

const refusalText = (r: { code: string; message: string }) =>
  `${r.code}: ${r.message}`;

function run(
  step: Step,
  authored: Authored,
  chain: readonly CustomizationPatch[],
) {
  let input: unknown;
  try {
    input = step.build(authored, chain);
  } catch (error) {
    // A drafter helper that refuses in words is a refusal at the owner's screen.
    return { outcome: 'refused' as Outcome, text: (error as Error).message };
  }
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

test('a handyman / appliance repair business, built step by step through Customize', async (t) => {
  let authored: Authored = base;
  const chain: CustomizationPatch[] = [];
  for (const step of STEPS) {
    const idKey = step.id.split(' ')[0]!;
    if ((process.env.HANDY_SKIP ?? '').split(',').includes(idKey)) continue;
    await t.test(step.id, () => {
      const result = run(step, authored, chain);
      if (process.env.HANDY_DUMP)
        appendFileSync(
          process.env.HANDY_DUMP,
          `#### ${step.id}\n   ${result.outcome} | ${result.text}\n`,
        );
      if (process.env.HANDY_DUMP && step.text === 'DUMMY') return;
      assert.equal(
        result.outcome,
        step.expect,
        `${step.id}: expected ${step.expect}, got ${result.outcome} (${result.text})`,
      );
      assert.equal(result.text, step.text, `${step.id}: refusal text changed`);
      const kind = step.kind.startsWith('none exists')
        ? ''
        : step.kind.split(/[ (]/u)[0]!;
      assert.equal(
        kind !== '' && isDrafterKind(kind),
        step.registered ?? step.drafter,
        `${step.id}: drafter coverage of ${kind || 'a missing kind'} changed`,
      );
      let compileFailed = false;
      if (result.outcome === 'accepted' && step.compile) {
        const got = compileHere([...chain, result.patch!]);
        if (process.env.HANDY_DUMP)
          appendFileSync(
            process.env.HANDY_DUMP,
            `   compile: ${got.slice(0, 600)}\n`,
          );
        compileFailed = got !== 'compiled';
        if (step.compile === 'compiled') assert.equal(got, 'compiled', step.id);
        else
          assert.ok(
            got.includes(step.compile),
            `${step.id}: ${got.slice(0, 600)}`,
          );
      }
      if (
        result.outcome === 'accepted' &&
        step.keep !== false &&
        !compileFailed
      ) {
        authored = result.next!;
        chain.push(result.patch!);
      }
    });
  }
  await t.test(
    'H15 why: the Job list shows 16 columns (the cap), and the Technician link, made after the others, is not one of them',
    () => {
      const surface = (authored.surfaces as Authored[]).find(
        (x) => x.surfaceId === `${NS}:surface.custom_job_list`,
      );
      const columns = ((surface?.list as Authored).columns as Authored[]).map(
        (c) => c.field,
      );
      assert.equal(columns.length, 16, 'LIST_COLUMN_DISPLAY_LIMIT');
      assert.ok(!columns.includes(rel('job_technician')));
    },
  );
  await t.test(
    'H43 reminders and review requests: the AI drafter can write a workflow (date and move triggers) but the one member that sends anything emails a document after a person’s yes',
    () => {
      assert.ok(isDrafterKind('saveWorkflow'));
      const sends = CUSTOMIZATION_PATCH_KINDS.filter((kind) =>
        /message|notif|sms|email|remind|review|send/iu.test(kind),
      );
      assert.deepEqual(
        sends,
        // SEND-MAIL-1, H43/H44 looked at again: it sends a document and the
        // reminder of an unpaid one, never a booking reminder, a review request
        // or a message per type. Those are still missing.
        ['declareDocumentEmail'],
        'a member that sends a customer message now exists: re-run H43/H44',
      );
      assert.ok(base.workflows === undefined || Array.isArray(base.workflows));
    },
  );
  await t.test('everything accepted compiles together (in process)', () => {
    assert.equal(compileHere(chain), 'compiled');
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
