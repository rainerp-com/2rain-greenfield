/**
 * SAY-1: goods of a made-up trade that are asked for, come in, and are billed.
 * The product's own drafters write the parts, so that the bill is one that is
 * compared with its order and its arrival; no code names these types.
 */
import assert from 'node:assert/strict';

import { comparisonOfKey } from '../../packages/canonical-model/src/receipt-comparison.js';
import {
  draftLinkedDocument,
  draftReceiptPayable,
  staffChargeTargets,
  staffLineReferenceTargets,
} from '../../packages/customization/src/linked-document-draft.js';
import { draftGoodsBack } from '../../packages/customization/src/supplier-return-draft.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { hireBase, type Row } from './company-rule-fixture.js';
import {
  designOf,
  entity,
  field,
  id,
  link,
  operation,
  relation,
  type,
} from './config-made-up.js';
import type { papersOf } from './config-papers.js';

type Values = Record<string, ImmutableJsonValue>;
/** `back`: goods can be sent back to the seller, and come in again. */
export function goodsBillsDesign(back = false): Row {
  let design = hireBase();
  const add = (drafted: unknown) => {
    assert.ok(drafted);
    const one = drafted as Row;
    design = designOf((one.patches as Row[] | undefined) ?? [one], design);
  };
  const place = id('entity.location');
  const reference = { target: id('entity.item'), label: 'Ware' };
  add(type('Oil seller'));
  const orders = structuredClone(
    draftLinkedDocument(design, place, 'Oil orders', 'exactDecimal', {
      ...{ linesLabel: 'Lines', valueLabel: 'Asked', reference },
      columns: [
        { label: 'Unit', format: 'shortCode' },
        { label: 'Unit price', format: 'exactDecimal' },
      ],
      stock: 'supply',
    }),
  ) as unknown as { patches: Row[] };
  (orders.patches[0]!.fields as Row[]).push({
    ...{ label: 'Currency', type: 'currency', required: true },
  });
  add(orders);
  add(link('oil_orders', 'Seller', 'oil_seller', true));
  add(
    draftLinkedDocument(design, place, 'Oil arrivals', 'exactDecimal', {
      ...{ linesLabel: 'Lines', valueLabel: 'Arrived', reference, columns: [] },
      headerReference: { target: entity('oil_orders'), label: 'Order' },
      stock: 'receiveAgainstSupplyWithCost',
    }),
  );
  const [pick] = staffChargeTargets(design, staffLineReferenceTargets(design));
  const comparison = comparisonOfKey(pick!.comparisons[0]!.target)!;
  add(
    draftReceiptPayable(design, 'Oil bills', {
      ...{ target: pick!.target, account: entity('oil_seller') },
      ...{ product: reference.target, prefix: 'OB', comparison },
    }),
  );
  if (back)
    add(
      draftGoodsBack(design, entity('oil_arrivals'), {
        ...{ label: 'Oil returned', againLabel: 'Oil again' },
      }),
    );
  return design;
}

/** Makes what a bill of goods names, and the bill itself. */
export function goodsOf(papers: ReturnType<typeof papersOf>, place: string) {
  const make = async (local: string, values: Values, links: Values) => {
    const { recordId, said } = await papers.create(
      operation(`${local}_create`),
      Object.fromEntries(
        Object.entries(values).map(([key, one]) => [
          field(`${local}_${key}`),
          one,
        ]),
      ),
      Object.fromEntries(
        Object.entries(links).map(([key, one]) => [
          relation(`${local}_${key}`),
          one,
        ]),
      ),
    );
    assert.equal(said, 'succeeded', local);
    return recordId;
  };
  const line = { line_number: '1', description: 'Oil', unit: 'ea' };
  const head = { name: 'Oil', currency: 'CAD' };
  return {
    seller: () => make('oil_seller', { name: 'Oil & Co' }, {}),
    /** Ten asked for at 3.00, two of them came in, received or not yet. */
    async came(
      seller: string,
      ware: string,
      day: string,
      receive = true,
      /** An order that something came in for already. */
      known?: { readonly order: string; readonly asked: string },
    ) {
      const order =
        known?.order ??
        (await make('oil_orders', head, { seller, location: place }));
      const asked =
        known?.asked ??
        (await make(
          'oil_orders_lines',
          { ...line, asked: '10', unit_price: '3' },
          { parent: order, ware },
        ));
      if (!known)
        assert.equal(
          await papers.act('oil_orders', 'action_open', order),
          'succeeded',
        );
      const arrival = await make(
        'oil_arrivals',
        {
          ...head,
          received_at: {
            schemaVersion: 'northstar.date-time-value/v1',
            civil: `${day}T09:00`,
          },
        },
        { order, location: place },
      );
      const came = await make(
        'oil_arrivals_lines',
        { ...line, arrived: '2', unit_cost: '3' },
        { parent: arrival, ware, stock_location: place, origin: asked },
      );
      for (const does of ['mark_ready', ...(receive ? ['receive_stock'] : [])])
        assert.equal(
          await papers.act('oil_arrivals', `action_${does}`, arrival),
          'succeeded',
          does,
        );
      return { ware, order, asked, came, arrival };
    },
    /** Goods sent back out of an arrival, or taken in again out of a return:
     * a line for each of these, or none. */
    async back(
      type: 'oil_returned' | 'oil_again',
      from: string,
      moment: string,
      rows: readonly (readonly [
        line: string,
        asked: string,
        quantity: string,
      ])[],
    ) {
      const again = type === 'oil_again';
      const id = await make(
        type,
        {
          name: 'Oil',
          [again ? 'taken_in_at' : 'sent_back_at']: {
            schemaVersion: 'northstar.date-time-value/v1',
            civil: moment,
          },
        },
        { [again ? 'return' : 'arrival']: from },
      );
      const lines: string[] = [];
      for (const [of, asked, quantity] of rows)
        lines.push(
          await make(
            `${type}_lines`,
            { ...line, quantity },
            {
              ...{ parent: id, order_line: asked },
              [again ? 'return_line' : 'arrival_line']: of,
            },
          ),
        );
      return { id, lines };
    },
    /** A bill of a delivery: its line says these values, or those of all there. */
    async bill(
      supplier: string,
      day: string,
      { ware, asked, came }: Record<'ware' | 'asked' | 'came', string>,
      more: Values = {},
    ) {
      const bill = await make(
        'oil_bills',
        { ...head, document_date: day },
        { supplier },
      );
      await make(
        'oil_bills_lines',
        {
          ...{ line_number: '1', unit: 'ea', billed: '2', price: '3' },
          ...{ amount: '6', ...more },
        },
        { parent: bill, request: asked, delivery: came, product: ware },
      );
      return bill;
    },
  };
}
