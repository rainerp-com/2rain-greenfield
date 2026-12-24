/**
 * LOST-UNIT-1A: `declareLossReport` on a record type the owner built, from the
 * form and from the scripted assistant; what it writes, what it refuses and names
 * as missing, what the approver reads, and that it stays closed in the real
 * sign-in. Hires and pumps are a test case only.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  canonicalize,
  normalizeApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import {
  lossReportFit,
  lossReportsOf,
} from '../../packages/canonical-model/src/loss-report.js';
import { lossReportKind } from '../../packages/customization/src/change-kinds/index.js';
import * as customization from '../../packages/customization/src/index.js';
import { renderReleaseDiff } from '../../packages/customization/src/render.js';
import {
  STAFF_KINDS_AFTER_OWN_REVIEW,
  readyFormMember,
} from '../../packages/postgres-provider/src/staff-review-kinds.js';
import {
  FIT_STEPS,
  HIRE,
  INVOICE,
  LINES,
  PRICE,
  PUMP,
  REPORT,
  lossReported,
  op,
} from '../helpers/loss-report-steps.js';
import { entity, relation } from '../helpers/proof-names.js';
import { composeSteps } from '../helpers/three-in-one-setup.js';

type Json = Record<string, unknown>;
type Request = Parameters<customization.DraftingModel['next']>[0];
const fit = composeSteps(FIT_STEPS).authored as Json;
const member = lossReported.draft(fit) as unknown as Json;
const apply = (authored: Json, patch: Json) =>
  customization.applyCustomizationPatches(
    authored,
    [patch as unknown as customization.CustomizationPatch],
    undefined,
    true,
  );
const applied = (authored: Json, patch: Json): Json => {
  const result = apply(authored, patch);
  assert.ok(result.status === 'applied', JSON.stringify(result).slice(0, 600));
  return result.authored as Json;
};
const refused = (authored: Json, patch: Json) => {
  const result = apply(authored, patch) as unknown as {
    status: string;
    code: string;
    message: string;
  };
  assert.equal(result.status, 'refused');
  assert.equal(result.code, 'CUSTOMIZE_LOSS_REPORT_INVALID');
  return result.message;
};
const declared = applied(fit, member);
/** The design with one thing taken away. */
const without = (change: (design: Json) => void) => {
  const design = structuredClone(fit);
  change(design);
  return design;
};
const list = (design: Json, key: string) => design[key] as Json[];
const invoiceItem = (design: Json) =>
  list(design, 'openItems').find((o) => o.entityId === entity(INVOICE))!;

test('it writes the five names and nothing else, and taking it off leaves no trace', () => {
  assert.deepEqual(lossReportsOf(declared), [REPORT]);
  // Any change makes the package the owner's own; that word is no trace of it.
  const rest = (design: Json) =>
    canonicalize({ ...design, lossReports: [], package: {} } as never);
  assert.equal(rest(declared), rest(fit));
  const off = applied(declared, { ...member, who: '-' });
  assert.equal(rest(off), rest(fit));
  assert.equal('lossReports' in off, false);
});

test('it adds no right: what the press uses are actions that were there', () => {
  const found = lossReportFit(fit, REPORT);
  assert.ok('binding' in found);
  const { binding } = found;
  const known = new Set(list(fit, 'operations').map((o) => o.operationId));
  const used = [
    binding.returnOperationId,
    binding.generateOperationId,
    binding.invoice.createOperationId,
    binding.invoice.issueOperationId,
    binding.invoice.voidOperationId,
    binding.stock?.issueOperationId,
    binding.stock?.backOperationId,
  ];
  assert.deepEqual(
    used.filter((id) => !known.has(id)),
    [],
  );
  assert.equal(binding.stock?.issueOperationId, op(`${LINES}_stock_slip_take`));
  assert.deepEqual(
    list(declared, 'permissions').length,
    list(fit, 'permissions').length,
  );
});

test('what is missing is named, and a wrong name is refused', () => {
  assert.match(
    refused(
      without((d) => {
        delete invoiceItem(d).void;
      }),
      member,
    ),
    /cannot work on Hires yet\. Missing: .*[Vv]oid/u,
  );
  assert.match(
    refused(fit, { ...member, price: PRICE.replace('replacement', 'other') }),
    /money field with two decimals/u,
  );
  assert.match(
    refused(fit, { ...member, who: 'nobody_made_this' }),
    /no staff role/u,
  );
  assert.match(refused(fit, { ...member, entity: entity(PUMP) }), /Missing/u);
  assert.match(
    refused(fit, { ...member, entity: entity('party') }),
    /record type you built/u,
  );
  assert.match(
    refused(fit, {
      ...member,
      customer: relation(`${HIRE}_nobody`),
    }),
    /Missing/u,
  );
  assert.match(refused(declared, member), /these choices already/u);
  assert.match(refused(fit, { ...member, who: '-' }), /to take off/u);
});

test('a design that lost what it needs still parses, and says what is missing', () => {
  // A new refusal is for the change being saved, never for a live design.
  const later = structuredClone(declared);
  list(later, 'fields').find((f) => f.fieldId === PRICE)!.lifecycle = 'retired';
  assert.doesNotThrow(() => normalizeApplicationPackage(later));
  assert.ok('missing' in lossReportFit(later, REPORT));
});

test('the approver reads the whole press, and that it adds no right', () => {
  const words = (from: Json, to: Json) =>
    renderReleaseDiff({
      diff: { changes: [] } as never,
      from: normalizeApplicationPackage(from) as never,
      to: normalizeApplicationPackage(to) as never,
      storage: [],
    }).text;
  const on = words(fit, declared);
  assert.match(on, /“Hires” gets “Report lost”/u);
  assert.match(on, /Anybody who has every right it needs may press it/u);
  assert.match(on, /It adds no right/u);
  assert.match(on, /All of it, or none/u);
  assert.match(on, /refused when a payment or a credit rests on it/u);
  assert.match(words(declared, fit), /no longer has “Report lost”/u);
});

test('the Customize form and the assistant propose the same member', async () => {
  const targets = customization.customizationTargets(
    normalizeApplicationPackage(fit) as unknown as Parameters<
      typeof customization.customizationTargets
    >[0],
  );
  const offers = customization.changeKindOffers(lossReportKind, targets);
  assert.equal(offers.length, 1, 'only a record type that books one unit');
  const input = customization.changeKindFormInput(lossReportKind, offers[0], {
    customer: REPORT.customerRelationId,
    price: REPORT.priceFieldId,
    who: '*',
  });
  assert.deepEqual(input, member);
  const [built] = customization.changeKindMembers(
    lossReportKind,
    input,
    targets,
  );
  const seen: Request[] = [];
  const answers = [
    {
      name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
      input: { kinds: ['declareLossReport'] },
    },
    { name: customization.DRAFT_CUSTOMIZATION_TOOL, input },
  ];
  const result = await customization.draftPatchFromRequest(
    {
      modelId: 'declare-loss-report',
      next(request) {
        seen.push(request);
        const answer = answers[seen.length - 1];
        return Promise.resolve({
          text: answer ? '' : 'no tool',
          toolCalls: answer
            ? [{ id: `c${String(seen.length)}`, ...answer }]
            : [],
        });
      },
    },
    'Let us report that a pump on hire is lost',
    targets,
    { maximumRepairs: 0 },
  );
  assert.ok(
    'status' in result && result.status === 'parsed',
    JSON.stringify(result).slice(0, 400),
  );
  assert.deepEqual(result.patch, built);
});

test('it stays closed for a signed-in owner until a review of its own', () => {
  assert.ok(STAFF_KINDS_AFTER_OWN_REVIEW.includes('declareLossReport'));
  assert.equal(readyFormMember(member as never), false);
  // The press itself is handed to the demonstration sign-in's pages alone: a
  // page without it neither offers, reads nor makes a report.
  const root = (name: string) =>
    readFileSync(`apps/api/src/${name}.ts`, 'utf8').includes('lossReports');
  assert.equal(root('composition-root'), true);
  assert.equal(root('pilot-composition-root'), false);
});
