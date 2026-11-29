import { CUSTODY_EXECUTOR_FACTORY } from '@north-star/postgres-provider/custody-capability-executor';
import { BILLING_GENERATE_FACTORY } from '@north-star/postgres-provider/billing-generate';
import { BILLING_TERMS_FACTORY } from '@north-star/postgres-provider/billing-terms';
import { BOOKING_CAPABILITY_EXECUTOR_FACTORY } from '@north-star/postgres-provider/booking-capability-executor';
import type { PostgresCapabilityOperationExecutorFactory } from '../../../packages/postgres-provider/src/capability-operation-executor-factory.js';
import { INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY } from '@north-star/postgres-provider/inventory-posting-capability-executor';
import { LEDGER_CAPABILITY_EXECUTOR_FACTORIES } from '@north-star/postgres-provider/ledger-capability-executor';
import { OPEN_ITEM_CAPABILITY_EXECUTOR_FACTORIES } from '@north-star/postgres-provider/open-item-capability-executor';
import { FULFILLMENT_CAPABILITY_EXECUTOR_FACTORY } from '@north-star/postgres-provider/fulfillment-capability-executor';
import { RECEIVING_CAPABILITY_EXECUTOR_FACTORY } from '@north-star/postgres-provider/receiving-capability-executor';
import { RECEIVABLES_CAPABILITY_EXECUTOR_FACTORY } from '@north-star/postgres-provider/receivables-capability-executor';
import { PAYABLES_CAPABILITY_EXECUTOR_FACTORY } from '@north-star/postgres-provider/payables-capability-executor';
import { PURCHASE_ORDER_APPROVAL_EXECUTOR_FACTORY } from '@north-star/postgres-provider/purchase-order-approval-executor';

export const CAPABILITY_EXECUTOR_FACTORIES: readonly PostgresCapabilityOperationExecutorFactory[] =
  Object.freeze([
    BILLING_TERMS_FACTORY,
    BILLING_GENERATE_FACTORY,
    BOOKING_CAPABILITY_EXECUTOR_FACTORY,
    CUSTODY_EXECUTOR_FACTORY,
    INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY,
    RECEIVING_CAPABILITY_EXECUTOR_FACTORY,
    FULFILLMENT_CAPABILITY_EXECUTOR_FACTORY,
    RECEIVABLES_CAPABILITY_EXECUTOR_FACTORY,
    PAYABLES_CAPABILITY_EXECUTOR_FACTORY,
    PURCHASE_ORDER_APPROVAL_EXECUTOR_FACTORY,
    ...LEDGER_CAPABILITY_EXECUTOR_FACTORIES,
    ...OPEN_ITEM_CAPABILITY_EXECUTOR_FACTORIES,
  ]);
