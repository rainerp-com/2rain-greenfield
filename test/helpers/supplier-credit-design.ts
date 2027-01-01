/**
 * SUPPLIER-CREDIT-1: the shipped distribution starter (purchase orders, goods
 * receipts, supplier bills and payments), then the two Customize changes this
 * packet offers: "Goods can go back to the supplier" on the goods receipts, and
 * a credit note against "The goods sent back". Each is drafted by the function
 * the form uses and applied as Save applies it. Installed as the deployment's
 * own application, so a test starts from the finished design.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  applyCustomizationPatches,
  builderStarter,
  createChainApplier,
  createdRecordTypes,
  customPermissionBindings,
  draftLinkedDocument,
  draftReceiptPayable,
  draftRecordAdditions,
  draftSettlement,
  parseCustomizationPatch,
  pinCompiledPostings,
  preparePatchForRecording,
  starterChoices,
  starterNames,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import { DISTRIBUTION_STARTER } from '../../packages/domain/src/starters/index.js';
import { installableRelease } from './combined-business.js';
import { rentalApplication } from './line-totals-fixture.js';

/** The record types of this company, by their local names. */
export const T = {
  order: 'custom_purchase_orders',
  receipt: 'custom_goods_receipts',
  bill: 'custom_supplier_bills',
  payment: 'custom_supplier_payments',
  sent: 'custom_sent_back_to_supplier',
  again: 'custom_taken_in_again',
  credit: 'custom_supplier_credit',
  plain: 'custom_agreed_credit',
  sale: 'custom_sales_orders',
} as const;

type Row = Record<string, unknown>;
const NS = 'northstar.app';
export const PRICE_DIFFERENCE = 'northstar.ledger:role.purchase_price_variance';
export const NAMES = {
  sent: 'Sent back to supplier',
  again: 'Taken in again',
  credit: 'Supplier credit',
  use: 'Use supplier credit',
  /** An ordinary credit: an amount against Expense, knowing no goods. */
  plain: 'Agreed credit',
  usePlain: 'Use agreed credit',
} as const;

export function supplierCreditDesign(
  upTo?: 'starter' | 'goodsBack',
  /** COST-HOME-1: another application than the shipped one. */
  base = JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as Row,
) {
  const applier = createChainApplier();
  const live = new Map<string, readonly string[]>();
  const patches: CustomizationPatch[] = [];
  let authored = base;
  const add = (name: string, change: unknown) => {
    const parsed = parseCustomizationPatch(change);
    assert.ok(parsed.status === 'parsed', name + JSON.stringify(parsed));
    const attempt = (patch: CustomizationPatch) => {
      const result = applyCustomizationPatches(
        base,
        [...patches, patch],
        undefined,
        true,
        undefined,
        applier,
      );
      assert.ok(
        result.status === 'applied',
        name + JSON.stringify(result).slice(0, 900),
      );
      return result.authored as Row;
    };
    const recorded = preparePatchForRecording(parsed.patch);
    const members =
      recorded.kind === 'changeSet' ? recorded.patches : [recorded];
    const patch = members.some((m) => m.kind === 'declareOpenItemPosting')
      ? pinCompiledPostings(
          recorded,
          normalizeApplicationPackage(
            structuredClone(attempt(recorded)) as never,
          ) as never,
        )
      : recorded;
    assert.ok(patch, name + ': posting not pinned');
    authored = attempt(patch);
    patches.push(patch);
  };
  for (const step of builderStarter(DISTRIBUTION_STARTER).steps) {
    const choice = starterChoices(NS, step, starterNames(step), live);
    assert.ok(choice, step.id);
    const { document, charge, receipt } = choice;
    const change = receipt
      ? draftSettlement(authored, choice.label, receipt)
      : charge
        ? draftReceiptPayable(authored, choice.label, {
            ...charge,
            prefix: charge.prefix!,
            product: charge.product!,
          })
        : draftLinkedDocument(
            authored,
            `${NS}:entity.location`,
            choice.label,
            choice.fieldType,
            document!,
          );
    live.set(
      step.id,
      createdRecordTypes(NS, change).map((one) => one.entityId),
    );
    add(step.name, change);
  }
  const types = Object.fromEntries(live) as Record<string, readonly string[]>;
  const arrivals = String(
    (
      (authored.operations as Row[]).find(
        (o) =>
          (o.documentPosting as Row | undefined)?.effect === 'receive' &&
          (o.documentPosting as Row).costing === 'actual',
      )!.documentPosting as { header: { entity: string } }
    ).header.entity,
  );
  const bills = String(
    (authored.openItemPostings as Row[]).find((p) => p.receiptComparison)!
      .openItemEntityId,
  );
  if (upTo !== 'starter')
    add(
      'goods can go back',
      draftRecordAdditions(authored, arrivals, {
        goodsBack: { label: NAMES.sent, againLabel: NAMES.again },
      }),
    );
  if (!upTo) {
    add(
      'an agreed credit',
      draftSettlement(authored, NAMES.plain, {
        target: bills,
        applicationLabel: NAMES.usePlain,
        prefix: 'AC',
        creditRole: 'northstar.ledger:role.expense',
      }),
    );
    add(
      'the goods sent back',
      draftSettlement(authored, NAMES.credit, {
        target: bills,
        applicationLabel: NAMES.use,
        prefix: 'SC',
        creditRole: PRICE_DIFFERENCE,
      }),
    );
  }
  return { base, authored, patches, types, arrivals, bills };
}

let made: { authored: Row; compiled: unknown } | undefined;
/** The finished design, or an earlier step of it, as an installable release. */
export function supplierCreditApplication(upTo?: 'starter' | 'goodsBack') {
  if (!made) {
    const { base, authored, patches } = supplierCreditDesign(upTo);
    const app = structuredClone(authored);
    app.package = base.package;
    made = { authored: app, compiled: installableRelease(patches) };
  }
  return made;
}

/** COST-HOME-1: the finished design on another application, compiled whole. */
export function supplierCreditOn(application: Row) {
  const { authored } = supplierCreditDesign(undefined, application);
  return {
    compiled: rentalApplication(
      authored as never,
      customPermissionBindings(authored),
    ),
  };
}
