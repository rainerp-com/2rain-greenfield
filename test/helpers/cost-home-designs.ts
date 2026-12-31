/**
 * COST-HOME-1: the shipped application, which has no built-in orders,
 * and two of an owner's own record types that bring goods in at a cost.
 */
import { withAllParts } from './books-design.js';
import { shippedApplication } from './design-in-use.js';
import { draftLinkedDocument } from '../../packages/customization/src/index.js';
import { changed, entity, type Json } from './part-for-record-designs.js';

export const DELIVERY = 'custom_deliveries';
export const withoutOrders = () => shippedApplication() as Json;
/** The same for a company that keeps its books here (BOOKS-PARTS-1): a new one
 * has none of their buttons until it adds them. */
export const withBooks = () => withAllParts(shippedApplication()) as Json;

export const PURCHASE = 'custom_purchases';
/** A second kind of order, whose goods come by a type of arrival of its own. */
export const purchasesChange = (authored: Json, label = 'Purchases') =>
  draftLinkedDocument(authored, entity('location'), label, 'exactDecimal', {
    linesLabel: 'Entries',
    valueLabel: 'Requested',
    columns: [{ label: 'Unit', format: 'shortCode' }],
    headerReference: { label: 'Supplier', target: entity('party') },
    reference: { label: 'Product', target: entity('item') },
    stock: 'supply',
  });
export const withPurchases = (authored: Json): Json =>
  changed(authored, purchasesChange(authored));

/** A second record type that brings goods in at a cost, as the form drafts it. */
export const deliveriesChange = (
  authored: Json,
  label = 'Deliveries',
  order = PURCHASE,
) =>
  draftLinkedDocument(authored, entity('location'), label, 'exactDecimal', {
    linesLabel: 'Entries',
    valueLabel: 'Arrived',
    headerReference: { label: 'Source', target: entity(order) },
    reference: { label: 'Product', target: entity('item') },
    stock: 'receiveAgainstSupplyWithCost',
  });
export const withDeliveries = (authored: Json): Json =>
  changed(authored, deliveriesChange(authored));
