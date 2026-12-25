/**
 * EVERY-LINKED-1: projects agreed in phases, a deposit for each, and three
 * kinds of bill for them (a test case only, rule 17): one button bills the
 * phases in shares, one does so onto another kind of bill, one bills whole.
 */
import { readFileSync } from 'node:fs';

import * as customization from '../../packages/customization/src/index.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import { DOCGEN_BILL, docgenBillTypes } from './docgen-fixture.js';
import { compileOpenItems } from './open-item-fixture.js';

export const NS = 'northstar.app:';
const b = DOCGEN_BILL;
const f = b.field;
export const PROJECT = `${NS}entity.custom_project`;
export const PHASES = `${NS}entity.custom_project_lines`;
export const PARENT = `${NS}relation.custom_project_lines_parent`;
export const CLIENT = `${NS}relation.custom_project_client`;
const stored = { kind: 'stored', fieldLabel: 'Currency' };

export const types = () => {
  const invoice = docgenBillTypes().patches.filter(
    (patch) =>
      !JSON.stringify(patch).includes('work_order') &&
      (patch as { label?: string }).label !== 'Work order',
  );
  // Two more kinds of bill, for buttons that do not see the first one's.
  const another = (label: string) =>
    JSON.parse(
      JSON.stringify(
        invoice.filter(
          (patch) =>
            (patch as { label?: string }).label !== 'Client' ||
            (patch as { kind: string }).kind !== 'addRecordType',
        ),
      )
        .replaceAll('custom_invoice', `custom_${label.toLowerCase()}_bill`)
        .replaceAll('"Invoice"', `"${label} bill"`)
        .replaceAll('"FN"', `"${label.slice(0, 2).toUpperCase()}"`),
    ) as object[];
  return {
    kind: 'changeSet',
    patches: [
      ...invoice,
      ...another('Share'),
      ...another('Whole'),
      {
        kind: 'addRecordType',
        label: 'Project',
        companyOwnership: 'entityOwned',
        fields: [
          { label: 'Name', type: 'text', required: true },
          { label: 'Currency', type: 'currency', required: true },
        ],
      },
      {
        kind: 'declareLifecycle',
        entity: PROJECT,
        initial: 'Open',
        states: [{ label: 'Open' }, { label: 'Done' }],
        transitions: [{ label: 'Finish', from: 'Open', to: 'Done' }],
      },
      {
        kind: 'addLink',
        entity: PROJECT,
        label: 'Client',
        target: b.client,
        required: true,
      },
      {
        kind: 'addLineTable',
        entity: PROJECT,
        label: 'Phases',
        fields: [
          { label: 'Phase', type: 'text' },
          { label: 'Agreed', type: 'money', currency: stored },
          { label: 'Deposit', type: 'money', currency: stored },
        ],
      },
    ],
  };
};
export const SHARE = {
  deposit: f('project_lines_deposit'),
  describe: f('invoice_lines_item'),
};
export const button = (
  share: object | undefined,
  label = 'Bill phases',
  document: string = b.invoice,
) => ({
  kind: 'declareDocumentGeneration',
  schemaVersion: 'v6',
  label,
  source: PROJECT,
  target: {
    kind: 'bill',
    document,
    counterparty: CLIENT,
    currency: { fieldId: f('project_currency') },
    lines: {
      kind: 'relation',
      relation: PARENT,
      amount: f('project_lines_agreed'),
      ...(share && { share }),
    },
    earned: { kind: 'pressDay' },
  },
});

/** Shares of the same lines onto another kind of bill. */
export const shareButton = () =>
  button(
    { ...SHARE, describe: f('share_bill_lines_item') },
    'Share phases',
    `${NS}entity.custom_share_bill`,
  );
export const shares = () => ({
  kind: 'changeSet',
  patches: [button(SHARE), shareButton()],
});

/** Customize refuses it beside the others; a design from before may have it. */
export const wholeButton = () =>
  button(undefined, 'Whole phases', `${NS}entity.custom_whole_bill`);

/** The same without a database: what Customize lists, applies and says. */
export function sharesInCustomize() {
  type Json = Record<string, unknown>;
  const base = JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as Json;
  const apply = (on: Json, ...changes: unknown[]) =>
    customization.applyCustomizationPatches(
      on,
      changes.map((change) =>
        customization.preparePatchForRecording(
          customization.CustomizationPatchSchema.parse(change),
        ),
      ),
    );
  const made = apply(base, types());
  if (made.status !== 'applied') throw new Error(JSON.stringify(made));
  const without = made.authored as Json;
  const offers = customization
    .shareBillingTargets(without)
    .filter((t) => t.source === PROJECT && t.document === b.invoice);
  const offered = offers.find(
    (t) => t.amount === f('project_lines_agreed') && t.share?.deposit,
  )!;
  const { member } = customization.draftLineBilling(
    offers,
    customization.lineBillingKey(offered),
    'Bill phases',
  );
  const applied = apply(without, member);
  if (applied.status !== 'applied') throw new Error(JSON.stringify(applied));
  const authored = applied.authored as Json;
  const definition = (of: Json) => normalizeApplicationPackage(of as never);
  /** What saving one more button says, as Customize asks it. */
  const saving = (more: unknown) =>
    customization.applyCustomizationPatches(
      authored,
      [
        customization.preparePatchForRecording(
          customization.CustomizationPatchSchema.parse(more),
        ),
      ],
      undefined,
      true,
    );
  const refusal = (lines: object) => {
    const target = button(SHARE).target;
    const outcome = apply(without, {
      ...button(SHARE),
      target: { ...target, lines: { ...target.lines, ...lines } },
    });
    return JSON.stringify(outcome);
  };
  return {
    offers,
    member,
    without,
    authored,
    definition,
    saving,
    compiled: compileOpenItems(
      authored as never,
      customPermissionBindings(authored as never),
    ),
    refusals: {
      depositIsAmount: refusal({
        share: { ...SHARE, deposit: f('project_lines_agreed') },
      }),
      noText: refusal({ share: { ...SHARE, describe: f('invoice_number') } }),
    },
  };
}
