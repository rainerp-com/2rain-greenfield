/**
 * BILL-PRICE-1: the finished purchase design (`supplier-credit-design`), whose
 * sales orders also count what they take on themselves, as a job does, and whose
 * supplier bill may say another price than its goods came in at.
 */
import { draftRecordAdditions } from '../../packages/customization/src/index.js';
import { customPermissionBindings } from '../../packages/customization/src/index.js';
import { rentalApplication } from './line-totals-fixture.js';
import { changed, type Json } from './part-for-record-designs.js';
import { supplierCreditDesign } from './supplier-credit-design.js';

export const BILLS = 'northstar.app:entity.custom_supplier_bills';
export const JOBS = 'northstar.app:entity.custom_sales_orders';
export const ADD_COST =
  'northstar.app:permission.custom_supplier_bills_stock_cost_add';

let jobs: Json | undefined;
/** The design before the choice, its sales orders holding their own costs. */
export function withJobs(): Json {
  jobs ??= (() => {
    const { authored } = supplierCreditDesign();
    return changed(
      authored,
      draftRecordAdditions(authored, JOBS, { recordCost: true }),
    );
  })();
  return structuredClone(jobs);
}

/** `chosen`: another price follows the goods; else a bill's costs only. */
export const billPriceDesign = (chosen = true): Json =>
  changed(withJobs(), {
    kind: 'declareStockCosts',
    entity: BILLS,
    ...(chosen && { billPrice: true }),
  });

export const billPriceApplication = (authored = billPriceDesign()) => ({
  compiled: rentalApplication(
    authored as never,
    customPermissionBindings(authored),
  ),
});
