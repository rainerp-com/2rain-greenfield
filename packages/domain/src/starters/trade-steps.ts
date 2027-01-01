/**
 * STARTER-2: what a company that buys, keeps and sells goods adds to its own
 * orders, receipts, bills and invoices, as data. Each step is one or more
 * forms of Customize already filled in; `customization/src/starter-parts.ts`
 * looks the names up and hands them to the functions behind those forms. The
 * steps are written once for the names a starter gives its records, so a
 * company that calls them otherwise uses the same steps.
 */
export interface TradeNames {
  /** The step that makes the orders, receipts or bills, and their name. */
  readonly buy: {
    readonly step: string;
    readonly name: string;
    readonly supplier: string;
    readonly quantity: string;
    readonly price: string;
    readonly amount: string;
  };
  readonly receive: {
    readonly step: string;
    /** The records of goods sent back, and of those taken in again. */
    readonly back: string;
    readonly again: string;
  };
  readonly bill: { readonly step: string; readonly name: string };
  /** The steps that make the payments of bills, and of invoices. */
  readonly pay: { readonly step: string };
  readonly take: { readonly step: string };
  readonly sell: {
    readonly step: string;
    readonly name: string;
    /** One of them, inside a sentence. */
    readonly one: string;
    readonly customer: string;
    readonly item: string;
    readonly quantity: string;
    readonly price: string;
    readonly amount: string;
    readonly invoices: string;
    /** The paper that goes with the goods. */
    readonly slip: string;
  };
}

/** Every document of the Builder that is opened has these. */
const OPEN = 'Open';
const CHANGE = 'Change';
/** The other stages those documents are made with. */
const NOT_TAKEN = ['Draft', 'Closed', 'Cancelled'];
const OWED = ['Name', 'Number', 'Document date', 'Total', 'Balance', 'Status'];
/** What a company calls it; each can be reworded. */
const PAY = 'Pay';
const TAKE = 'Take payment';
const BILL_LINES = 'Bill lines';
/** Called after the company's own word for its lines. */
const TAKES_LINES = { does: 'takesLinesFromStock' } as const;
const PAID_INVOICE = 'For invoice';
const CREDIT_OF_ITS_LINES = 'northstar.openitem:credit.invoice_lines';
const PRICE_DIFFERENCE = 'northstar.ledger:role.purchase_price_variance';

export function tradeSteps({
  buy,
  receive,
  bill,
  pay,
  take,
  sell,
}: TradeNames) {
  const orders = { step: sell.step } as const;
  const orderLines = { step: sell.step, lines: true } as const;
  const invoices = { step: sell.step, second: true } as const;
  const purchases = { step: buy.step } as const;
  const purchaseLines = { step: buy.step, lines: true } as const;
  const bills = { step: bill.step } as const;
  const receipts = { step: take.step } as const;
  const type = <const T extends object>(of: T) =>
    ({ ref: 'type', ...of }) as const;
  const field = <const T extends object>(of: T, name: string) =>
    ({ ref: 'field', name, ...of }) as const;
  const link = <const T extends object>(of: T, name: string) =>
    ({ ref: 'link', name, ...of }) as const;
  /** The currency of an order cannot change once its amounts are looked up. */
  const currencyStays = {
    form: 'change',
    change: {
      kind: 'addDerivedValue',
      schemaVersion: 'v6',
      entity: type(orders),
      value: {
        kind: 'createOnly',
        fieldId: field(orders, 'Currency'),
        // COPY-LEFT-1: a company that has records takes the step as well.
        savedRecords: 'keep',
      },
    },
  } as const;
  const paper = <const T extends object>(
    on: T,
    label: string,
    documentKind: string,
    heading: string,
    number: string,
    fields: readonly string[],
    columns: readonly string[],
  ) =>
    ({
      form: 'paper',
      on,
      edit: {
        label,
        documentKind,
        heading,
        identityField: field(on, number),
        fields: fields.map((name) => field(on, name)),
        currencyField: field(on, 'Currency'),
        table: {
          relation: { ref: 'parent', ...on, lines: true },
          columns: columns.map((name) => field({ ...on, lines: true }, name)),
        },
      },
    }) as const;
  /** One stage of a list, as a saved view and its number on Today. */
  const card = <const T extends object>(
    on: T,
    view: string,
    list: string,
    stage: string,
    columns: readonly string[],
  ) =>
    ({
      form: 'card',
      on,
      label: `${view}: ${list}`,
      view,
      stage,
      columns,
    }) as const;
  /** What is dated in the last days, the same way. */
  const week = <const T extends object>(on: T, list: string) =>
    ({
      form: 'card',
      on,
      label: `This week: ${list}`,
      view: 'This week',
      since: { field: 'Document date', days: 7 },
      columns: OWED,
    }) as const;
  const limit = {
    kind: 'guardMove',
    entity: type(orders),
    action: OPEN,
  } as const;
  const creditLimit = {
    kind: 'creditLimit',
    customer: link(orders, sell.customer),
    limit: field({ type: 'party' }, 'Credit limit'),
    amount: {
      field: field(orderLines, sell.amount),
      lines: { ref: 'parent', ...orderLines },
    },
    agreed: [OPEN],
  } as const;
  const OVER = 'Open over the limit';
  const REASON = 'Reason over the limit';

  return [
    {
      id: 'hold-stock',
      kind: 'parts',
      name: 'Hold stock for open lines',
      about: `Opening ${sell.one} holds what is there for its lines, the oldest first, and says what is short. What comes in later goes to the line that waits longest. It is let go when the goods are taken, or when ${sell.one} is closed or cancelled. What is short can be ordered for the line on ${buy.name}. The stages where goods are taken stay as you chose them; if you chose none, it is from then on every stage but ${NOT_TAKEN.join(', ')}.`,
      needs: [buy.step, sell.step],
      parts: [
        {
          form: 'additions',
          on: orders,
          boxes: { orderedOn: { recordType: type(purchases), expected: true } },
        },
        {
          form: 'holds',
          on: orders,
          holds: [OPEN],
          releases: ['Close', 'Cancel', CHANGE],
          notTaken: NOT_TAKEN,
          waitsFrom: OPEN,
        },
      ],
    },
    {
      id: 'list-price',
      kind: 'parts',
      name: 'Lines start at the list price',
      about: `The ${sell.price.toLowerCase()} of a new line starts as the item’s own price in Canadian dollars when it is left empty. A person may type another one, and a later change of the item changes no saved line. In another currency it stays empty. The currency of ${sell.one} can then no longer change after it is made.`,
      needs: [sell.step],
      parts: [
        currencyStays,
        {
          form: 'change',
          change: {
            kind: 'declareStartingValue',
            entity: type(orderLines),
            fieldId: field(orderLines, sell.price),
            from: {
              ref: 'pair',
              of: [
                link(orderLines, sell.item),
                field({ type: 'item' }, 'Price CAD'),
              ],
            },
          },
        },
      ],
    },
    {
      id: 'buying-list',
      kind: 'parts',
      name: 'Order from the buying list',
      about: `Adds the list “What to order” with its button “Order”: the items ticked there become drafts of ${buy.name}, one for each supplier: the item’s preferred supplier, else the last one, at the last price paid. A person reads and may change every draft before it is made. Nothing is sent or received.`,
      needs: [buy.step],
      parts: [
        {
          form: 'change',
          change: {
            kind: 'declareBuyingOrders',
            entity: type(purchases),
            ordering: 'fromList',
            supplier: link(purchases, buy.supplier),
            price: field(purchaseLines, buy.price),
            lineAmount: field(purchaseLines, buy.amount),
          },
        },
        { form: 'readyList', source: 'northstar.buying:source.to_order' },
      ],
    },
    {
      id: 'approve-changes',
      kind: 'parts',
      name: 'A change after opening needs an approval',
      about: `Adds the action “${CHANGE}”: ${sell.one} that is open goes back to a draft, and only after somebody who may approve it says yes. One whose invoice is issued stays as it is until that is void or credited. What was held for it is let go. Changed and opened again, it holds stock and is asked for the credit limit as a new one is. Holding and taking wait for this approval never, and for one you have already as before. If you never chose the stages where goods are taken, it is from then on every stage but ${NOT_TAKEN.join(', ')}.`,
      needs: [sell.step],
      parts: [
        {
          form: 'action',
          on: orders,
          action: CHANGE,
          from: OPEN,
          to: 'Draft',
          does: 'releases',
          notTaken: NOT_TAKEN,
          approval: true,
        },
      ],
    },
    {
      id: 'over-limit',
      kind: 'parts',
      name: 'Let one through over the credit limit',
      about: `Adds the action “${OVER}” beside “${OPEN}”, with a right of its own, and a text for the reason. With the credit limit it shows how much the customer is over and lets this one through; without it, it opens like “${OPEN}”. Where “${OPEN}” needs an approval you add this action yourself, with its own. It has to come before the credit limit.`,
      needs: [sell.step],
      before: 'credit-limit',
      parts: [
        {
          form: 'change',
          change: {
            kind: 'addField',
            entity: type(orders),
            field: { label: REASON, type: 'text' },
          },
        },
        {
          form: 'action',
          on: orders,
          action: OVER,
          from: 'Draft',
          to: OPEN,
          does: 'holds',
        },
      ],
    },
    {
      id: 'credit-limit',
      kind: 'parts',
      name: 'Stop at the customer’s credit limit',
      about: `“${OPEN}” is refused when the customer’s unpaid invoices, what is agreed and not billed, and this one together go over the credit limit on the customer. Without a limit there is none; 0.00 is nothing on credit.`,
      needs: [sell.step],
      alone: true,
      parts: [
        {
          form: 'change',
          with: 'over-limit',
          change: {
            ...limit,
            requires: {
              ...creditLimit,
              letThrough: { action: OVER, reason: field(orders, REASON) },
            },
          },
        },
        {
          form: 'change',
          without: 'over-limit',
          change: { ...limit, requires: creditLimit },
        },
      ],
    },
    {
      id: 'billed-and-open',
      kind: 'parts',
      name: 'What is billed and what is open',
      about: `Each ${sell.one.replace(/^an? /u, '')} shows its total, what its issued invoices came to less credits, and how much of the total is not billed (what was credited counts there again), on its page and in the list. The currency of ${sell.one} can then no longer change after it is made.`,
      needs: [sell.step],
      parts: [
        currencyStays,
        {
          form: 'change',
          change: {
            kind: 'addDerivedValue',
            schemaVersion: 'v6',
            entity: type(orders),
            value: {
              kind: 'total',
              label: 'Order total',
              relationId: { ref: 'parent', ...orderLines },
              aggregandFieldId: field(orderLines, sell.amount),
              showOn: ['page', 'list'],
            },
          },
        },
        {
          form: 'made',
          on: orders,
          made: invoices,
          label: 'Billed so far',
          leftOf: 'Order total',
          leftLabel: 'Not billed',
        },
      ],
    },
    {
      id: 'customer-returns',
      kind: 'parts',
      name: 'Customers bring part of it back',
      about:
        'Part of what was taken for a customer can come back, line by line. It goes into stock again at the cost it left with.',
      needs: [sell.step],
      parts: [{ form: 'additions', on: orders, boxes: { partReturns: true } }],
    },
    {
      id: 'credit-notes',
      kind: 'parts',
      about:
        'A credit takes back chosen lines of one invoice, never more than was billed. It lowers what the customer owes; it moves no goods and no money.',
      name: 'Credit notes',
      second: 'Credit note uses',
      prefix: 'CN',
      needs: [sell.step],
      parts: [
        {
          form: 'settlement',
          target: invoices,
          creditRole: CREDIT_OF_ITS_LINES,
        },
      ],
    },
    {
      id: 'return-credit',
      kind: 'parts',
      name: 'Draft the credit for what came back',
      about:
        'After goods came back, a button drafts the credit note for them: how many are not credited yet, at the price they were billed at. A person reads and issues it.',
      needs: [sell.step, 'customer-returns', 'credit-notes'],
      parts: [{ form: 'additions', on: orders, boxes: { returnCredit: true } }],
    },
    {
      id: 'customer-refunds',
      kind: 'parts',
      about:
        'Money you pay back to a customer from a credit note, never more than is left on it.',
      name: 'Customer refunds',
      second: 'Refund uses',
      prefix: 'RF',
      needs: ['credit-notes'],
      parts: [{ form: 'refund', credit: { step: 'credit-notes' } }],
    },
    {
      id: 'goods-back',
      kind: 'parts',
      name: 'Goods go back to the supplier',
      about: `Goods of an arrival can be sent back at the cost they came in with, and taken in again. This adds the records ${receive.back} and ${receive.again}. What was billed already waits for the supplier’s credit.`,
      needs: [buy.step, receive.step],
      parts: [
        {
          form: 'additions',
          on: { step: receive.step },
          boxes: {
            goodsBack: {
              label: receive.back,
              againLabel: receive.again,
            },
          },
        },
      ],
    },
    {
      id: 'supplier-credits',
      kind: 'parts',
      about:
        'The supplier’s credit for goods you sent back: it names the return and lowers what you owe. A difference to their cost goes to the account for price differences, which the company sets up first.',
      name: 'Supplier credits',
      second: 'Supplier credit uses',
      prefix: 'SC',
      needs: [bill.step, 'goods-back'],
      parts: [
        { form: 'settlement', target: bills, creditRole: PRICE_DIFFERENCE },
      ],
    },
    {
      id: 'papers',
      kind: 'parts',
      name: 'Papers to print',
      about: `Four papers: ${sell.name} with prices, ${sell.slip} with the lines as they were typed and no prices, ${sell.invoices} and ${buy.name}. A paper prints the texts and numbers of the record itself, not the names of the customer or the item it links to.`,
      needs: [buy.step, sell.step],
      parts: [
        paper(
          orders,
          `${sell.name} paper`,
          'quote',
          sell.name,
          'Name',
          ['Name', 'Currency'],
          ['Description', sell.quantity, sell.price, sell.amount],
        ),
        paper(
          orders,
          sell.slip,
          'workOrder',
          sell.slip,
          'Name',
          ['Name'],
          ['Description', sell.quantity],
        ),
        paper(
          invoices,
          `${sell.invoices} paper`,
          'invoice',
          'Invoice',
          'Number',
          ['Number', 'Name', 'Document date', 'Total', 'Balance'],
          ['Item', 'Amount'],
        ),
        paper(
          purchases,
          `${buy.name} paper`,
          'purchaseOrder',
          'Purchase order',
          'Name',
          ['Name', 'Currency'],
          ['Description', buy.quantity, 'Unit', buy.price, buy.amount],
        ),
      ],
    },
    {
      id: 'approvals-list',
      kind: 'parts',
      name: 'What waits for an approval',
      about: `Adds the list “Approvals” with its buttons “Approve” and “Send back”: whoever may say yes to a change of ${sell.one} finds it there, and answers one or several at once, with a reason. Everybody sees only what they may open.`,
      needs: ['approve-changes'],
      parts: [
        { form: 'readyList', source: 'northstar.approvals:source.waiting' },
      ],
    },
    {
      id: 'sent-papers',
      kind: 'parts',
      name: 'Which papers you sent',
      about: `Adds the list “Issued papers”: every one of ${sell.invoices} that was issued, whether it was sent, on which day and how, as people recorded it. Its first view shows those that were not sent.`,
      needs: [sell.step],
      parts: [{ form: 'readyList', source: 'northstar.papers:source.issued' }],
    },
    {
      id: 'this-week',
      kind: 'parts',
      name: 'What came in and went out this week',
      about: `Two numbers on Today, each opening its list: ${sell.invoices} and ${bill.name} with a document date of today or the last 7 days.`,
      needs: [sell.step, bill.step],
      parts: [week(invoices, sell.invoices), week(bills, bill.name)],
    },
    {
      id: 'today',
      kind: 'parts',
      name: 'Your lists on Today',
      about: `Six numbers on Today, each opening its list: open ${sell.name}, open ${buy.name}, and what is unpaid and paid in part of ${sell.invoices} and ${bill.name}.`,
      needs: [buy.step, sell.step, bill.step],
      parts: [
        card(orders, 'Open', sell.name, OPEN, [
          'Name',
          sell.customer,
          'Status',
        ]),
        card(purchases, 'Open', buy.name, OPEN, [
          'Name',
          buy.supplier,
          'Status',
        ]),
        card(invoices, 'Unpaid', sell.invoices, OPEN, OWED),
        card(
          invoices,
          'Paid in part',
          sell.invoices,
          'Partially settled',
          OWED,
        ),
        card(bills, 'Unpaid', bill.name, OPEN, OWED),
        card(bills, 'Paid in part', bill.name, 'Partially settled', OWED),
      ],
    },
    {
      id: 'what-comes-next',
      kind: 'parts',
      name: 'What comes next on each page',
      about: `The page of a record marks its next step. On ${sell.name} goods are taken and then billed. “${PAY}” stands over the ticked rows of ${bill.name}, and on the page of one it begins with that one. “${TAKE}” on one of ${sell.invoices} drafts the customer’s payment of what is still open; you change the amount where less came, issue it and use it on the invoice. Pressed twice it leaves two drafts. Nothing is marked where only closing or making void is left. After a button that makes one record you stand on that record. It gives nobody a right, and every press is read and confirmed as before.`,
      needs: [buy.step, sell.step, bill.step, pay.step, take.step],
      parts: [
        {
          form: 'tickedButton',
          on: bills,
          label: PAY,
          does: 'settle',
          by: { step: pay.step },
        },
        {
          form: 'change',
          change: {
            kind: 'addLink',
            entity: type(receipts),
            label: PAID_INVOICE,
            target: type(invoices),
            required: false,
          },
        },
        {
          form: 'change',
          change: {
            kind: 'declareDocumentGeneration',
            schemaVersion: 'v6',
            label: TAKE,
            source: type(invoices),
            gate: {
              states: ['Open', 'Partially settled'].map((name) => ({
                ref: 'stage',
                name,
                ...invoices,
              })),
            },
            target: {
              kind: 'create',
              entity: type(receipts),
              backLink: link(receipts, PAID_INVOICE),
              header: [
                ...[
                  ['Name', 'Name'],
                  ['Currency', 'Currency'],
                  ['Balance', 'Amount'],
                ].map(([from, to]) => ({
                  from: field(invoices, from!),
                  to: field(receipts, to!),
                })),
                {
                  from: link(invoices, 'Customer'),
                  to: link(receipts, 'Customer'),
                },
              ],
              repeat: 'eachPress',
            },
          },
        },
        {
          form: 'nextSteps',
          on: purchases,
          // “Make the arrival” is there where the bill comes first.
          stages: { Draft: [OPEN], [OPEN]: ['Make the arrival'] },
        },
        {
          form: 'nextSteps',
          on: orders,
          stages: {
            Draft: [OPEN],
            [OPEN]: [TAKES_LINES, BILL_LINES],
          },
          goesTo: [TAKES_LINES, BILL_LINES],
        },
        ...[
          { on: bills, label: PAY, goesTo: [] },
          { on: invoices, label: TAKE, goesTo: [TAKE] },
        ].map(
          ({ on, label, goesTo }) =>
            ({
              form: 'nextSteps',
              on,
              stages: {
                Draft: ['Issue'],
                [OPEN]: [label],
                'Partially settled': [label],
              },
              goesTo,
            }) as const,
        ),
      ],
    },
  ] as const;
}
