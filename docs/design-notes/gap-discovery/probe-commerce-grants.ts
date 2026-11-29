// Which first-party commerce operations may a tenant workflow be granted? One workflow per operation,
// each on top of the accepted commerce chain (the counter ticket from K7's first patch is re-added).
import { run, type Step } from './lib.js';
import { commerceSteps } from './commerce.steps.js';

const NS = 'northstar.app';
const k7 = commerceSteps.find((s) => s.id === 'K7')!;
const ops = ['sales_order_create', 'sales_order_line_create', 'sales_order_update', 'sales_order_release', 'reservation_create', 'reservation_reserve',
  'shipment_create', 'shipment_line_create', 'shipment_post', 'customer_invoice_create', 'customer_invoice_line_create', 'customer_invoice_post',
  'customer_payment_create', 'customer_payment_post', 'purchase_order_create', 'goods_receipt_post', 'vendor_bill_create', 'vendor_bill_post', 'vendor_credit_create', 'price_list_entry_create'];
const steps: Step[] = [{ id: 'ticket', title: 'ticket', patches: [k7.patches![0]] },
  ...ops.map((op, i) => ({ id: op, title: op, patches: [{ kind: 'saveWorkflow', workflow: {
    schemaVersion: 'v6', workflowId: `grant-probe-${i}`,
    trigger: { kind: 'recordTransitioned', triggerVersion: 'v1', recordTypeId: `${NS}:entity.custom_counter_ticket`, toStateId: `${NS}:state.custom_counter_ticket_paid` },
    bodyDigest: (i % 10).toString().repeat(64), grants: { operations: [`${NS}:operation.${op}`], queries: [] } } }] }))];
const pre = commerceSteps.filter((s) => ['C1', 'C2', 'C8', 'C10', 'K2'].includes(s.id));
const out = run([...pre, ...steps]);
for (const r of out.results.slice(pre.length)) console.log(r.id.padEnd(30), r.status, r.detail ? JSON.stringify(r.detail).slice(0, 160) : '');
