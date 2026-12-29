/**
 * BILL-FIRST-1: two other ways of buying, as data, for a company that takes,
 * changes or leaves them. Both begin with what the supplier sent. "The bill
 * comes first": one press makes the order, the arrival on the day the goods came
 * and the supplier's bill, and books them. "No orders": the same without an
 * order, and the bill is compared with the arrival alone. Each part is a form of
 * Customize already filled in; `customization/src/starter-parts.ts` looks the
 * names up, so a company that calls its records otherwise uses the same steps.
 */
export interface BuyingNames {
  readonly buy: {
    readonly step: string;
    readonly name: string;
    readonly supplier: string;
    readonly item: string;
    readonly quantity: string;
    readonly price: string;
    readonly amount: string;
  };
  readonly receive: {
    readonly step: string;
    readonly name: string;
    /** Its link to the order. */
    readonly order: string;
    readonly item: string;
    readonly quantity: string;
  };
  readonly bill: { readonly step: string; readonly name: string };
  /** What the supplier sent, when it is entered before everything else. */
  readonly paper: { readonly name: string };
  /** Goods without an order, and the bills for them. */
  readonly loose: {
    readonly arrivals: string;
    readonly bills: string;
    readonly prefix: string;
  };
}

const COUNT = { type: 'exactDecimal', precision: 29, scale: 9 } as const;
const PRICE = { type: 'exactDecimal', precision: 38, scale: 18 } as const;
const MONEY = {
  type: 'money',
  currency: { kind: 'stored', fieldLabel: 'Currency' },
} as const;
const ITEM = { type: 'item' } as const;
const PLACE = { type: 'location' } as const;
const PARTY = { type: 'party' } as const;

/** Where a name of a form is looked up: a record type, or its lines. */
type On = {
  readonly step?: string;
  readonly own?: 'name' | 'second';
  readonly lines?: true;
};
const linesOf = <const T extends On>(on: T) =>
  ({ ...on, lines: true }) as const;
const type = <const T extends object>(of: T) =>
  ({ ref: 'type', ...of }) as const;
const field = (of: On, name: string) =>
  ({ ref: 'field', name, ...of }) as const;
const link = (of: On, name: string) => ({ ref: 'link', name, ...of }) as const;
const action = (of: On, name: string) =>
  ({ ref: 'action', name, ...of }) as const;
const button = (from: On, to: On) => ({ ref: 'makes', ...from, to }) as const;
const change = <const T extends object>(one: T) =>
  ({ form: 'change', change: one }) as const;
const addLink = (on: On, label: string, target: object, required: boolean) =>
  change({
    kind: 'addLink',
    entity: type(on),
    label,
    target: type(target),
    required,
  });

/** Several forms that only stand as one change. */
const together = <const T extends readonly { readonly change: object }[]>(
  ...of: T
) => change({ kind: 'changeSet', patches: of.map((one) => one.change) });

type Pairs = readonly (readonly [from: string, to: string])[];
/** A button that makes one record out of another, with its lines. */
function makes(
  label: string,
  from: On,
  to: On,
  back: string,
  header: { readonly fields: Pairs; readonly links: Pairs },
  lines: { readonly fields: Pairs; readonly links: Pairs },
  more: {
    readonly lineBack?: string;
    readonly stamp?: string;
    readonly repeat: 'once' | 'eachPress';
  },
) {
  const copied = (a: On, b: On, map: { fields: Pairs; links: Pairs }) => [
    ...map.fields.map(([x, y]) => ({ from: field(a, x), to: field(b, y) })),
    ...map.links.map(([x, y]) => ({ from: link(a, x), to: link(b, y) })),
  ];
  return change({
    kind: 'declareDocumentGeneration',
    schemaVersion: 'v6',
    label,
    source: type(from),
    target: {
      kind: 'create',
      entity: type(to),
      backLink: link(to, back),
      ...(more.stamp && { stamp: field(to, more.stamp) }),
      header: copied(from, to, header),
      lines: {
        from: { ref: 'parent', ...linesOf(from) },
        to: { ref: 'parent', ...linesOf(to) },
        ...(more.lineBack && { backLink: link(linesOf(to), more.lineBack) }),
        map: copied(linesOf(from), linesOf(to), lines),
      },
      repeat: more.repeat,
    },
  });
}
const PLAIN: Pairs = [
  ['Name', 'Name'],
  ['Currency', 'Currency'],
];

export function billFirstSteps({
  buy,
  receive,
  bill,
  paper,
  loose,
}: BuyingNames) {
  const papers = { step: 'supplier-papers' } as const;
  const orders = { step: buy.step } as const;
  const arrivals = { step: receive.step } as const;
  const bills = { step: bill.step } as const;
  /** One more way out of "Checked", which does all of it in one press. */
  const pressed = (label: string) => {
    const then = (operation: object, madeBy?: object, more: object = {}) =>
      change({
        kind: 'addLinkedStep',
        entity: type(papers),
        action: label,
        operation,
        ...(madeBy && { madeBy }),
        ...more,
      });
    const day = (on: On, name: string, from: string) => ({
      setField: {
        fieldId: field(on, name),
        value: { kind: 'field', fieldId: field(papers, from) },
      },
    });
    return {
      then,
      action: change({
        kind: 'extendLifecycle',
        entity: type(papers),
        states: [],
        transitions: [{ label, from: 'Checked', to: 'Booked' }],
      }),
      /** The arrival's own day, its goods, then the bill of it, on its date. */
      booked: (arrival: object, on: On, made: object, billed: On) => [
        then(
          { ref: 'edit', ...on },
          arrival,
          day(on, 'Received at', 'Came on'),
        ),
        then(action(on, 'Mark ready'), arrival),
        then(action(on, 'Receive stock'), arrival),
        then(made, arrival),
        then(
          { ref: 'edit', ...billed },
          made,
          day(billed, 'Document date', 'Dated'),
        ),
        then(action(billed, 'Issue'), made),
      ],
    };
  };
  const whole = pressed('Book it');
  const direct = pressed('Book without an order');
  const theOrder = button(papers, orders);
  const theArrival = button(orders, arrivals);

  const own = { own: 'name' } as const;
  const ownBills = { own: 'second' } as const;
  /** The bill of an arrival. It may be made void, and then the arrival makes the
   * next one: two that stand never bill the same goods, issuing sees to it. */
  const makeTheBill = (
    from: On,
    to: On,
    lines: { fields: Pairs; links: Pairs },
  ) =>
    makes(
      'Make the bill',
      from,
      to,
      'Arrival',
      { fields: PLAIN, links: [['Supplier', 'Supplier']] },
      lines,
      { lineBack: 'Delivery', repeat: 'eachPress' },
    );
  const oneReview =
    'One review shows every record, every movement and every entry before you say yes; if one of them cannot be, nothing is done.';
  return [
    {
      id: 'supplier-papers',
      kind: 'parts',
      named: true,
      choice: true,
      name: paper.name,
      about:
        'For a company in which a paper of the supplier comes first. Enter what was sent, with its number, its date, the day the goods came and its lines, and “Check” it; it is then not changed any more, and “Correct” opens it again. By itself it orders, receives and owes nothing: the two steps after it say what one press does with it. “Go by hand” is for a paper you deal with yourself. After its bill was made void, “Take back” says so on the paper; the goods still stand, and their arrival makes the next bill.',
      needs: [],
      parts: [
        // The type comes with all it cannot be without, as one change.
        together(
          change({
            kind: 'addRecordType',
            label: { ref: 'given', name: 'name' },
            companyOwnership: 'entityOwned',
            companyAccessIndex: 'scopeRecordId/v1',
            fields: [
              { label: 'Name', type: 'text', required: true },
              { label: 'Currency', type: 'currency', required: true },
              { label: 'Number', type: 'text', required: true },
              { label: 'Dated', type: 'date', required: true },
              { label: 'Came on', type: 'date', required: true },
            ],
          }),
          addLink(own, 'Location', PLACE, true),
          addLink(own, 'Supplier', PARTY, true),
          change({
            kind: 'addLineTable',
            entity: type(own),
            label: 'Lines',
            fields: [
              { label: 'Description', type: 'text', required: true },
              { label: 'Quantity', ...COUNT, required: true },
              {
                label: 'Unit',
                type: 'code',
                maximumLength: 32,
                required: true,
              },
              { label: 'Unit price', ...PRICE, required: true },
              { label: 'Amount', ...MONEY, required: true },
            ],
          }),
          addLink(linesOf(own), 'Product', ITEM, true),
          addLink(linesOf(own), 'Place', PLACE, true),
          change({
            kind: 'declareLifecycle',
            entity: type(own),
            initial: 'Entered',
            states: [
              { label: 'Entered' },
              { label: 'Checked', locked: true },
              { label: 'Booked', role: 'success', locked: true },
              { label: 'By hand', role: 'success', locked: true },
              { label: 'Bill void', role: 'blocked', locked: true },
            ],
            transitions: [
              { label: 'Check', from: 'Entered', to: 'Checked' },
              { label: 'Correct', from: 'Checked', to: 'Entered' },
              { label: 'Go by hand', from: 'Checked', to: 'By hand' },
              { label: 'Take back', from: 'Booked', to: 'Bill void' },
            ],
          }),
        ),
      ],
    },
    {
      id: 'paper-once',
      kind: 'parts',
      alone: true,
      name: 'The same paper is never taken twice',
      about: `“Check” is refused while another of ${paper.name} with the same supplier and number is checked, booked, dealt with by hand, or stands with its bill made void. It names the other one.`,
      needs: ['supplier-papers'],
      parts: [
        change({
          kind: 'guardMove',
          entity: type(papers),
          action: 'Check',
          requires: {
            kind: 'noOther',
            same: [field(papers, 'Number'), link(papers, 'Supplier')],
            states: ['Checked', 'Booked', 'By hand', 'Bill void'],
          },
        }),
      ],
    },
    {
      id: 'bill-first',
      kind: 'parts',
      choice: true,
      name: 'The bill comes first',
      about: `“Book it” on a checked paper makes all that belongs to it in one press: the record of ${buy.name}, the one of ${receive.name} on the day the goods came, and the one of ${bill.name} on the date of the paper. ${oneReview} If the bill needs somebody’s approval, take its last step off: it then stops at the drafted bill, which is issued by its own button.`,
      needs: ['supplier-papers', buy.step, receive.step, bill.step],
      parts: [
        addLink(orders, 'Paper', papers, false),
        addLink(linesOf(orders), 'Place', PLACE, false),
        addLink(arrivals, 'Supplier', PARTY, false),
        change({
          kind: 'addField',
          entity: type(linesOf(arrivals)),
          field: { label: 'Amount', ...MONEY },
        }),
        addLink(bills, 'Arrival', arrivals, false),
        makes(
          'Make the order',
          papers,
          orders,
          'Paper',
          {
            fields: PLAIN,
            links: [
              ['Location', 'Location'],
              ['Supplier', buy.supplier],
            ],
          },
          {
            fields: [
              ['Description', 'Description'],
              ['Quantity', buy.quantity],
              ['Unit', 'Unit'],
              ['Unit price', buy.price],
              ['Amount', buy.amount],
            ],
            links: [
              ['Product', buy.item],
              ['Place', 'Place'],
            ],
          },
          { repeat: 'once' },
        ),
        makes(
          'Make the arrival',
          orders,
          arrivals,
          receive.order,
          {
            fields: PLAIN,
            links: [
              ['Location', 'Location'],
              [buy.supplier, 'Supplier'],
            ],
          },
          {
            fields: [
              ['Description', 'Description'],
              [buy.quantity, receive.quantity],
              ['Unit', 'Unit'],
              [buy.price, 'Unit cost'],
              [buy.amount, 'Amount'],
            ],
            links: [
              [buy.item, receive.item],
              ['Place', 'Stock location'],
            ],
          },
          { lineBack: 'Origin', stamp: 'Received at', repeat: 'once' },
        ),
        makeTheBill(arrivals, bills, {
          fields: [
            [receive.quantity, 'Billed'],
            ['Unit', 'Unit'],
            ['Unit cost', 'Price'],
            ['Amount', 'Amount'],
          ],
          links: [
            [receive.item, 'Product'],
            ['Origin', 'Request'],
          ],
        }),
        whole.action,
        whole.then(theOrder),
        whole.then(action(orders, 'Open'), theOrder),
        whole.then(theArrival, theOrder),
        ...whole.booked(theArrival, arrivals, button(arrivals, bills), bills),
      ],
    },
    {
      id: 'no-orders',
      kind: 'parts',
      named: true,
      choice: true,
      name: loose.arrivals,
      second: loose.bills,
      secondLabel: 'Name of the bills',
      prefix: loose.prefix,
      about: `No orders. The goods of a checked paper come in at its prices, and their bill is compared with that arrival alone: the supplier, the item, the quantity and the price. “Book without an order” does both in one press. ${oneReview} Where the bill comes later, “Make the arrival” takes the goods in first, and “Make the bill” on the arrival drafts the bill when it is there. More than came is never billed.`,
      needs: ['supplier-papers'],
      parts: [
        {
          form: 'document',
          on: PLACE,
          document: {
            linesLabel: 'Lines',
            valueLabel: 'Received',
            columns: [{ label: 'Amount', format: 'money' }],
            headerReference: { target: type(papers), label: 'Paper' },
            reference: { target: type(ITEM), label: 'Product' },
            stock: 'receiveWithCost',
          },
        },
        addLink(own, 'Supplier', PARTY, false),
        {
          form: 'receiptBill',
          charge: {
            target: type(linesOf(own)),
            account: type(PARTY),
            product: type(ITEM),
            comparison: { arrivalAccountRelationId: link(own, 'Supplier') },
          },
        },
        addLink(ownBills, 'Arrival', own, false),
        makes(
          'Make the arrival',
          papers,
          own,
          'Paper',
          {
            fields: PLAIN,
            links: [
              ['Location', 'Location'],
              ['Supplier', 'Supplier'],
            ],
          },
          {
            fields: [
              ['Description', 'Description'],
              ['Quantity', 'Received'],
              ['Unit', 'Unit'],
              ['Unit price', 'Unit cost'],
              ['Amount', 'Amount'],
            ],
            links: [
              ['Product', 'Product'],
              ['Place', 'Stock location'],
            ],
          },
          { stamp: 'Received at', repeat: 'once' },
        ),
        makeTheBill(own, ownBills, {
          fields: [
            ['Received', 'Billed'],
            ['Unit', 'Unit'],
            ['Unit cost', 'Price'],
            ['Amount', 'Amount'],
          ],
          links: [['Product', 'Product']],
        }),
        direct.action,
        direct.then(button(papers, own)),
        ...direct.booked(
          button(papers, own),
          own,
          button(own, ownBills),
          ownBills,
        ),
      ],
    },
  ] as const;
}
