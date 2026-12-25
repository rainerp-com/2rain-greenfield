/**
 * GAP DISCOVERY (owner ruling 2026-12-06): the rental + repair walkthrough
 * authored ENTIRELY through Customize. Starting from the first-party authored
 * package (the base every Customize test uses), each step an owner would take
 * is run through the real parser (`parseCustomizationPatch`), the real apply
 * path (`applyCustomizationPatches`) and, for everything accepted together,
 * the real isolated compile (`compileInSandbox`).
 *
 * This is a RECORD, not a feature test. An accepted step is asserted accepted;
 * a step the platform cannot author is asserted refused with its CURRENT
 * refusal text. When a packet adds a member, the matching assertion flips and
 * this file and docs/execution/audits/RENTAL-CUSTOMIZE-GAPS.md are updated
 * together. Probes for kinds that do not exist use plausible names only to read
 * the parser's "unsupported" answer; they are not planned member names.
 */
import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import test from 'node:test';
import { checkDiscoveryStep } from '../helpers/discovery-step.js';

import {
  renderCustomizeScreen,
  type CustomizeScreenService,
} from '../../apps/web/src/customize-screen.js';
import { escapeHtml } from '../../apps/web/src/html.js';
import { assertEveryStepSameAsReferencePath } from '../helpers/compile-step-identity.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  applyCustomizationPatches,
  CustomizationPatchSchema,
  compileInSandbox,
  compileInSandboxWithStepCache,
  createSandboxStepCache,
  customizationTargets,
  draftLineBilling,
  renderReleaseDiff,
  lineBillingKey,
  isDrafterKind,
  parseCustomizationPatch,
  serializeRelease,
  type CustomizationPatch,
  type SandboxResponse,
} from '../../packages/customization/src/index.js';
import {
  NS,
  ent,
  fld,
  rel,
  PARTY,
  base,
  tip,
  acknowledgement,
  type Outcome,
  type Authored,
  type Step,
  money,
  record,
  STEPS,
} from '../helpers/rental-discovery-steps.js';

const refusalText = (r: { code: string; message: string }) =>
  `${r.code}: ${r.message}`;

function run(
  step: Step,
  authored: Authored,
  chain: readonly CustomizationPatch[],
) {
  const input = step.build(authored, chain);
  if ((input as { kind?: string }).kind === 'drafterRefused')
    return {
      outcome: 'refused' as Outcome,
      text: String((input as { message: string }).message),
    };
  const parsed = parseCustomizationPatch(input);
  if (parsed.status === 'unsupported')
    return { outcome: 'unsupported' as Outcome, text: parsed.message };
  if (parsed.status === 'invalid')
    return { outcome: 'invalid' as Outcome, text: parsed.issues.join(' | ') };
  // The publish path replays the chain and checks the last change's links
  // (`checkLinksOnLastChange`), so a later link is refused as it is in the app.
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

test('the rental + repair walkthrough, built step by step through Customize', async (t) => {
  let authored: Authored = base;
  const chain: CustomizationPatch[] = [];
  /** Accepted probes not applied to the tenant, by step ID prefix. */
  const probes = new Map<string, CustomizationPatch>();
  for (const step of STEPS) {
    await t.test(step.id, async () => {
      const result = run(step, authored, chain);
      assert.equal(
        result.outcome,
        step.expect,
        `${step.id}: expected ${step.expect}, got ${result.outcome} (${result.text})`,
      );
      assert.equal(result.text, step.text, `${step.id}: refusal text changed`);
      // The drafter proposes exactly the kinds in its registry (two-stage
      // drafter, ai-draft-kinds.ts); a step with no kind cannot be proposed.
      const kind = step.kind.startsWith('none exists')
        ? ''
        : step.kind.split(/[ (]/u)[0]!;
      checkDiscoveryStep(t, step, kind, kind !== '' && isDrafterKind(kind));
      if (step.id.startsWith('S36b ')) {
        const targets = customizationTargets(
          normalizeApplicationPackage(authored) as never,
        );
        assert.deepEqual(
          targets.lineBilling,
          customizationTargets(authored as never).lineBilling,
          'Live billing catalog differs from authored choices',
        );
        const mapping = targets.lineBilling?.find(
          (t) =>
            t.source === ent('repair_order') &&
            t.document === ent('invoice') &&
            t.customer === rel('repair_order_customer') &&
            t.amount === fld('repair_order_lines_amount'),
        );
        assert.ok(mapping, 'Repair amount was not offered for billing');
        const drafted: unknown[] = [];
        const service = {
          targets: () => Promise.resolve(targets),
          status: () =>
            Promise.resolve({
              activeChain: [],
              activeFence: 1,
              upgrades: [],
              upgradeRefusal: null,
              activeReleaseId: 'r',
              patches: [],
              rollbackAvailable: false,
            }),
          draft: (input: unknown) => {
            drafted.push(input);
            return Promise.resolve({
              status: 'drafted',
              canonicalDiffDigest: 'c'.repeat(64),
              patchId: '11111111-1111-4111-8111-111111111111',
              releaseId: 'r',
              releaseRoot: 'b'.repeat(64),
              renderedDigest: 'd'.repeat(64),
              renderedDiff: 'drafted',
              revisionId: 'v',
              reused: false,
            });
          },
        } as unknown as CustomizeScreenService;
        const url = 'http://local/?customize';
        const overview = await renderCustomizeScreen(service, url, null);
        assert.match(
          overview.html,
          /Bill lines on an invoice/u,
          'Missing owner billing form',
        );
        const billMapping = lineBillingKey(mapping);
        assert.ok(
          overview.html.includes(escapeHtml(billMapping)),
          'Unselectable billing rule',
        );
        const submit = (key: string) =>
          renderCustomizeScreen(service, url, {
            action: 'draft',
            kind: 'declareDocumentGeneration',
            billMapping: key,
            // INVOICE-WORDS-1: the walkthrough's rule was chosen without words.
            billWords: 'none',
            label: 'Bill repair lines',
          });
        await submit(
          lineBillingKey({ ...mapping, amount: fld('repair_order_lines_qty') }),
        );
        assert.equal(drafted.length, 0, 'Accepted an unlisted billing amount');
        const page = await submit(billMapping);
        assert.equal(page.statusCode, 200, page.html.slice(-300));
        assert.match(page.html, /separate invoice for this record/u);
        assert.deepEqual(
          drafted,
          [result.patch],
          'Owner form must draft the exact compiled invoice rule',
        );
      }
      if (result.outcome === 'accepted' && step.keep !== false) {
        authored = result.next!;
        chain.push(result.patch!);
      } else if (result.outcome === 'accepted')
        probes.set(step.id.split(' ')[0]!, result.patch!);
    });
  }

  await t.test('first-party prerequisites the walkthrough relies on', () => {
    // X6-W2: the party already carries a Worker role, so a technician is a
    // party, not a tenant record type; the account link itself is made by the
    // identity process (S15), never by Customize.
    const roleKind = (base.fields as Authored[]).find(
      (f) => f.fieldId === `${NS}:field.party_role_kind`,
    )!;
    const labels = (
      (roleKind.fieldType as Authored).options as { label: string }[]
    ).map((o) => o.label);
    assert.ok(labels.includes('Worker'), 'party role Worker is gone');
    // The base has no booking operation of its own: only the class
    // declarations (S11, S12) and the truck role (S13) create them.
    assert.ok(
      !JSON.stringify(base).includes('"booking"'),
      'the base now declares a booking binding',
    );
  });

  let whole: SandboxResponse | undefined;
  // COMPILE-PERF-2: the whole chain compiles from the tip in one request
  // (an empty cache); each probe then compiles only its own new steps on top
  // of the cached chain, as the service's step cache does.
  const steps = createSandboxStepCache(256);
  await t.test(
    'everything accepted compiles in the isolated worker',
    async () => {
      const result = await compileInSandboxWithStepCache(
        {
          acknowledgement,
          base,
          chain,
          tip: serializeRelease(tip),
        },
        steps,
      );
      whole = result;
      assert.equal(
        result.status,
        'compiled',
        JSON.stringify(result.status === 'compiled' ? '' : result).slice(
          0,
          2000,
        ),
      );
    },
  );

  await t.test(
    'LINKED-STEP-S2: the Return linked step (unit check-in) compiles beside the Hand over step',
    async () => {
      // A probe in its own compile, so the shared chain (and every other
      // probe's compile) stays the size it was before slice 2.
      const result = await compileInSandboxWithStepCache(
        {
          acknowledgement,
          base,
          chain: [...chain, probes.get('S42')!],
          tip: serializeRelease(tip),
        },
        steps,
      );
      assert.equal(
        result.status,
        'compiled',
        JSON.stringify(result.status === 'compiled' ? '' : result).slice(
          0,
          2000,
        ),
      );
    },
  );

  await t.test(
    'BILLING-BINDINGS: the quote binding compiles; Generate charges onto the invoice made in an earlier change compiles, its Name relaxed in place',
    async () => {
      const compile = (probe: string) =>
        compileInSandboxWithStepCache(
          {
            acknowledgement,
            base,
            // Exercise return and invoice drafting on one release, alongside
            // the inspection, repair order and confirmed parts withdrawal.
            chain: [
              ...chain,
              ...(probe === 'S22' ? [probes.get('S42')!] : []),
              probes.get(probe)!,
            ],
            tip: serializeRelease(tip),
          },
          steps,
        );
      const quote = await compile('S18');
      assert.equal(
        quote.status,
        'compiled',
        JSON.stringify(quote.status === 'compiled' ? '' : quote).slice(0, 2000),
      );
      // S19 created the invoice in its own change, so it is live by S22.
      // BILLING-BINDINGS-1B: making its Name optional is planned as one
      // `relaxNotNull` (DROP NOT NULL; stored names are kept), not refused.
      const drafts = await compile('S22');
      assert.equal(
        drafts.status,
        'compiled',
        JSON.stringify(drafts.status === 'compiled' ? '' : drafts).slice(
          0,
          2000,
        ),
      );
    },
  );

  await t.test(
    'COMPILE-PERF-1: the last step of the whole walkthrough compiles to identical bytes on the reference path',
    async () => {
      // The reference path is the pre-COMPILE-PERF-1 composition (no native
      // canonicalize, no normalize or canonical-text cache, the original
      // derivation check, no shared artifact entries), switched on in the
      // isolated worker's own environment only.
      assert.equal(whole?.status, 'compiled');
      const steps = whole.status === 'compiled' ? whole.steps : [];
      assert.equal(steps.length, chain.length);
      const reference = await compileInSandbox(
        {
          acknowledgement,
          base,
          chain,
          startAt: chain.length - 1,
          tip: steps.at(-2)!.release,
        },
        {
          launch: (path, execArgv, environment) =>
            fork(path, [], {
              env: { ...environment, NORTH_STAR_COMPILE_REFERENCE_PATH: '1' },
              execArgv: [...execArgv],
              serialization: 'advanced',
              stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
            }),
        },
      );
      assert.equal(reference.status, 'compiled');
      const [step] = reference.status === 'compiled' ? reference.steps : [];
      assert.equal(
        JSON.stringify(step!.release),
        JSON.stringify(steps.at(-1)!.release),
        'the release bytes differ between the reference and the fast path',
      );
      assert.deepEqual(step, steps.at(-1));
    },
  );

  await t.test(
    'COMPILE-PERF-3: every step of the whole chain, compiled cold in one isolated request, gives the same bytes on the reference path',
    async () => {
      assert.equal(whole?.status, 'compiled');
      await assertEveryStepSameAsReferencePath(
        { acknowledgement, base, chain, tip: serializeRelease(tip) },
        whole.status === 'compiled' ? whole.steps : undefined,
      );
    },
  );
});

test('invoice picker and approval distinguish customer links beyond the list columns', () => {
  const labels = [
    'Agent',
    'Insurer',
    'Receiver',
    'Supervisor',
    'Bill to',
    'Ship to',
  ];
  const setup = STEPS.filter((s) => /^S(19|20|21) /u.test(s.id)).map((s) =>
    CustomizationPatchSchema.parse(s.build(base, [])),
  );
  const input = CustomizationPatchSchema.parse({
    kind: 'changeSet',
    patches: [
      record('Repair', [
        { label: 'Currency', type: 'currency' },
        ...Array.from({ length: 14 }, (_, i) => ({
          label: 'Note ' + String(i + 1),
          type: 'text',
        })),
      ]),
      {
        kind: 'addLineTable',
        entity: ent('repair'),
        label: 'Lines',
        fields: [
          { label: 'Part', type: 'text' },
          { label: 'Amount', ...money },
        ],
      },
      ...labels.map((label) => ({
        kind: 'addLink',
        entity: ent('repair'),
        label,
        target: PARTY,
        required: false,
      })),
    ],
  });
  const ready = applyCustomizationPatches(base, [...setup, input]);
  assert.equal(ready.status, 'applied');
  const from = normalizeApplicationPackage(ready.authored);
  const targets = customizationTargets(from as never).lineBilling ?? [];
  const colliding = JSON.parse(
    JSON.stringify(from).replaceAll('"Ship to"', '"Bill to"'),
  ) as never;
  const remaining = customizationTargets(colliding).lineBilling ?? [];
  assert.ok(
    remaining.some((t) => t.customer === rel('repair_agent')),
    'Unrelated customer choice was hidden',
  );
  assert.ok(
    !remaining.some((t) =>
      [rel('repair_bill_to'), rel('repair_ship_to')].includes(t.customer),
    ),
    'Indistinguishable customers were listed',
  );
  for (const label of ['Bill to', 'Ship to']) {
    const id = rel('repair_' + label.toLowerCase().replace(' ', '_'));
    const choice = targets.find((t) => t.customer === id);
    assert.ok(choice, 'Missing customer option ' + label);
    assert.ok(
      choice.description.includes(label),
      'Billing picker lost the customer link label',
    );
    const { member } = draftLineBilling(
      targets,
      lineBillingKey(choice),
      'Bill repair',
    );
    const applied = applyCustomizationPatches(base, [...setup, input, member]);
    assert.equal(applied.status, 'applied');
    const review = renderReleaseDiff({
      diff: { changes: [] } as never,
      from: from as never,
      to: normalizeApplicationPackage(applied.authored) as never,
      storage: [],
    }).text;
    assert.ok(
      review.includes('for its “' + label + '”'),
      'Billing approval lost the customer link label',
    );
  }
});

test('one billing picker handles project milestones and freight charges in the same workspace', () => {
  const setup = STEPS.filter((s) => /^S(19|20|21) /u.test(s.id)).map((s) =>
    CustomizationPatchSchema.parse(
      JSON.parse(
        JSON.stringify(s.build(base, []))
          .replaceAll('custom_invoice', 'custom_fee_note')
          .replaceAll('"Invoice"', '"Fee note"'),
      ),
    ),
  );
  const sources = [
    ['Project', 'Milestones', 'Client', 'Fee'],
    ['Consignment', 'Charges', 'Shipper', 'Freight'],
  ] as const;
  const declarations = sources.map(([label, lines, customer, amount]) =>
    CustomizationPatchSchema.parse({
      kind: 'changeSet',
      patches: [
        record(label, [{ label: 'Settlement', type: 'currency' }]),
        {
          kind: 'addLink',
          entity: ent(label.toLowerCase()),
          label: customer,
          target: PARTY,
          required: true,
        },
        {
          kind: 'addLineTable',
          entity: ent(label.toLowerCase()),
          label: lines,
          fields: [
            { label: 'Description', type: 'text' },
            {
              label: amount,
              type: 'money',
              currency: { kind: 'stored', fieldLabel: 'Settlement' },
            },
          ],
        },
      ],
    }),
  );
  const chain = [...setup, ...declarations];
  for (const [label, lines, customer, amount] of sources) {
    const ready = applyCustomizationPatches(base, chain);
    assert.equal(ready.status, 'applied');
    const targets =
      customizationTargets(normalizeApplicationPackage(ready.authored) as never)
        .lineBilling ?? [];
    const source = label.toLowerCase();
    const table = source + '_lines';
    const chosen = targets.find(
      (t) => t.source === ent(source) && t.document === ent('fee_note'),
    );
    assert.ok(chosen, 'Missing billing choice for ' + label);
    assert.equal(chosen.customer, rel(source + '_' + customer.toLowerCase()));
    assert.equal(chosen.amount, fld(table + '_' + amount.toLowerCase()));
    assert.equal(chosen.lines, rel(table + '_parent'));
    assert.deepEqual(chosen.currency, { fieldId: fld(source + '_settlement') });
    const { member } = draftLineBilling(
      targets,
      lineBillingKey(chosen),
      'Bill ' + lines,
    );
    chain.push(member);
  }
  const both = applyCustomizationPatches(base, chain, undefined, true);
  assert.equal(both.status, 'applied');
});
