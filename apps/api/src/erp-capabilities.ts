import { CUSTODY_EXECUTOR_FACTORY } from '@north-star/postgres-provider/custody-capability-executor';
import { BILLING_GENERATE_FACTORY } from '@north-star/postgres-provider/billing-generate';
import { BILLING_TERMS_FACTORY } from '@north-star/postgres-provider/billing-terms';
import { LINE_STOCK_DRAFT_FACTORY } from '@north-star/postgres-provider/line-stock-draft';
import { DOCGEN_FACTORY } from '@north-star/postgres-provider/docgen-capability-executor';
import { BOOKING_CAPABILITY_EXECUTOR_FACTORY } from '@north-star/postgres-provider/booking-capability-executor';
import { TIME_CAPABILITY_EXECUTOR_FACTORY } from '@north-star/postgres-provider/time-clock';
import { WORK_LOG_CAPABILITY_EXECUTOR_FACTORY } from '@north-star/postgres-provider/work-log';
import type { PostgresCapabilityOperationExecutorFactory } from '../../../packages/postgres-provider/src/capability-operation-executor-factory.js';
import { INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY } from '@north-star/postgres-provider/inventory-posting-capability-executor';
import { LEDGER_CAPABILITY_EXECUTOR_FACTORIES } from '@north-star/postgres-provider/ledger-capability-executor';
import { OPEN_ITEM_CAPABILITY_EXECUTOR_FACTORIES } from '@north-star/postgres-provider/open-item-capability-executor';
import { DOCUMENT_EMAIL_FACTORY } from '@north-star/postgres-provider/document-email';
import { DOCUMENT_SEND_FACTORY } from '@north-star/postgres-provider/document-send';
import { BILL_AGAIN_FACTORY } from '@north-star/postgres-provider/open-item-voids';
import { FULFILLMENT_CAPABILITY_EXECUTOR_FACTORY } from '@north-star/postgres-provider/fulfillment-capability-executor';
import {
  RECEIVING_CAPABILITY_EXECUTOR_FACTORY,
  SUPPLIER_RETURN_CAPABILITY_EXECUTOR_FACTORY,
} from '@north-star/postgres-provider/receiving-capability-executor';
import { RECEIVABLES_CAPABILITY_EXECUTOR_FACTORY } from '@north-star/postgres-provider/receivables-capability-executor';
import { PAYABLES_CAPABILITY_EXECUTOR_FACTORY } from '@north-star/postgres-provider/payables-capability-executor';

export const CAPABILITY_EXECUTOR_FACTORIES: readonly PostgresCapabilityOperationExecutorFactory[] =
  Object.freeze([
    BILLING_TERMS_FACTORY,
    BILLING_GENERATE_FACTORY,
    BOOKING_CAPABILITY_EXECUTOR_FACTORY,
    // TIME-CLOCK: clock in and clock out on a record (time.entry/v1).
    TIME_CAPABILITY_EXECUTOR_FACTORY,
    // WORK-LOG: add a work log entry on a record (worklog.entry/v1).
    WORK_LOG_CAPABILITY_EXECUTOR_FACTORY,
    // X5-DOCGEN: one record raises another.
    DOCGEN_FACTORY,
    CUSTODY_EXECUTOR_FACTORY,
    INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY,
    LINE_STOCK_DRAFT_FACTORY,
    RECEIVING_CAPABILITY_EXECUTOR_FACTORY,
    SUPPLIER_RETURN_CAPABILITY_EXECUTOR_FACTORY,
    FULFILLMENT_CAPABILITY_EXECUTOR_FACTORY,
    RECEIVABLES_CAPABILITY_EXECUTOR_FACTORY,
    PAYABLES_CAPABILITY_EXECUTOR_FACTORY,
    ...LEDGER_CAPABILITY_EXECUTOR_FACTORIES,
    ...OPEN_ITEM_CAPABILITY_EXECUTOR_FACTORIES,
    // MARK-SENT-1: "Mark as sent" on every document that can be issued.
    DOCUMENT_SEND_FACTORY,
    // MONEY-ASKS-1: "Bill it again" on a voided customer invoice.
    BILL_AGAIN_FACTORY,
    // SEND-MAIL-1: "Send by email" where the app has added it.
    DOCUMENT_EMAIL_FACTORY,
  ]);
