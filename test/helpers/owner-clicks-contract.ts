import assert from 'node:assert/strict';
import type { CreditUseDesign } from './owner-clicks-deposit.js';
import type { OwnerClicks } from './owner-clicks.js';
import {
  BOOKED_RECORD_DESIGN,
  DAILY_RULE_DESIGN,
  FEE_RULE_DESIGN,
  RENTAL_DESIGNS,
  type RentalDesign,
} from './owner-clicks-rental-designs.js';

/**
 * BOOKED-STAGES-1, the whole journey. The designs of one booked record with
 * stages, a named approver, amounts, stock and a document to sign, and of
 * what bills it, as the owner clicks them on Customize. Tools and visits are
 * a test case only (rule 17).
 */
type FormDesign = Extract<RentalDesign, { kind: 'form' }>;

export const AGREEMENT = Object.freeze({
  title: 'Service agreement',
  consent: {
    title: 'Service agreement consent',
    text: 'I agree to the terms of this service agreement.',
  },
});

/** The one form. The role named to approve is one nobody holds. */
export const VISIT_DESIGN: FormDesign = {
  ...BOOKED_RECORD_DESIGN,
  entry: 'Visit',
  name: 'Tool',
  title: 'Tool and Visit: new record types and 16 more changes',
  fields: [
    ['Booking record name', 'Visit'],
    ['Customer record type', 'Party'],
    ['Customer link name', 'Customer'],
    ['Name of what is booked', 'Tool'],
    ['Stages', 'Quote, approval, contract, close'],
    ['Who approves the quote', 'Admin'],
    ['May the person who asks also approve it', 'No, somebody else decides'],
    ['Amount 1 name (optional)', 'Agreed price'],
    ['Amount 2 name (optional)', 'Deposit'],
    ['Stock', 'Hand over and Return move one unit of stock'],
    [
      'Document to sign',
      'Contract waits until the customer has signed a document',
    ],
    ['Document name', AGREEMENT.title],
    ['Text printed under the name', 'We provide what is named here.'],
    [
      'Fields to print, one name on each line',
      'Name\nCurrency\nStarts at\nEnds at\nAgreed price\nDeposit',
    ],
    ['The document’s number, printed at the top', 'Name'],
    [
      'The customer signs as, such as Customer for a private person or Authorized representative for a company',
      'Customer',
    ],
    ['Consent title', AGREEMENT.consent.title],
    [
      'What the customer agrees to when signing, in your own words (20 to 4000 characters)',
      AGREEMENT.consent.text,
    ],
  ],
  says: [
    'Each of the Visit can also carry these amounts, in its own currency: Agreed price, Deposit.',
    'given by somebody in the staff role “Admin”. The person who asks cannot give it.',
    'while nobody holds it, requests wait, unless the owner is the only person who may approve.',
    'Tool can be held, confirmed or moved only while the record is Contracted.',
    'Contract is refused until Customer signature is signed on a document made from the record as it is then.',
  ],
};

/** The rental's own rules, for this record and what it books. */
const retold = (design: FormDesign): FormDesign => {
  const said = (text: string) =>
    text.replace('Rental orders', 'Visit').replace('of Machines', 'of Tool');
  return {
    ...design,
    entry: said(design.entry),
    section: said(design.section),
    fields: design.fields.map(([label, value]) => [label, said(value)]),
    says: design.says.map(said),
  };
};

const SIGNING = VISIT_DESIGN.fields.findIndex(([label]) => label === 'Stock');
/** The same form without stock and without a document to sign. */
export const VISIT_MONEY_DESIGN: FormDesign = {
  ...VISIT_DESIGN,
  title: 'Tool and Visit: new record types and 8 more changes',
  fields: VISIT_DESIGN.fields.slice(0, SIGNING),
  says: VISIT_DESIGN.says.filter((text) => !text.includes('signature')),
};

/** In the order they are made; the money designs follow. */
export const VISIT_DESIGNS: readonly RentalDesign[] = [
  VISIT_DESIGN,
  retold(DAILY_RULE_DESIGN),
  retold(FEE_RULE_DESIGN),
  RENTAL_DESIGNS[3]!,
];

export const VISIT_HOLD: Pick<CreditUseDesign, 'use'> = {
  use: 'Hold it for a Visit (owed back, not income)',
};

/** Wall time in the business calendar, `minutes` from now. */
export const wall = (minutes: number) =>
  new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'America/Edmonton',
    dateStyle: 'short',
    timeStyle: 'short',
  })
    .format(new Date(Date.now() + minutes * 60_000))
    .replace(' ', 'T');

/** A refused page is answered 422 and nothing else is wrong in the browser. */
export const assertRefusals = (o: OwnerClicks, count: number, who: string) =>
  assert.deepEqual(
    o
      .problems()
      .map((problem) => problem.replace(/: https:.*$/u, ''))
      .sort(),
    Array.from({ length: count }, () => [
      'answered 422 (Document)',
      'answered 422 (document)',
      'console error: Failed to load resource: the server responded with a status of 422 (Unprocessable Entity)',
    ])
      .flat()
      .sort(),
    'the browser reported other problems for ' + who,
  );

export const [VISIT, CUSTOMER] = ['Visit 1', 'Customer A'];
export const BOOKING = ['Hold Tool', 'Confirm Tool', 'Hand over Tool'];

/** The clicks both journeys share, on one browser page. */
export function visitClicks(o: OwnerClicks) {
  const visitOn = async (clicks: OwnerClicks) => {
    await clicks.home();
    await clicks.sidebar('Visit');
    await clicks.open(VISIT);
  };
  const open = () => visitOn(o);
  const stands = async (stage: string) =>
    assert.match(
      await o.text(),
      new RegExp(`${VISIT} is ${stage}\\.`, 'u'),
      'the record is not ' + stage,
    );
  /** The page of this stage has none of these buttons. */
  const withheld = async (stage: string, names: readonly string[]) => {
    await open();
    await stands(stage);
    for (const name of names)
      assert.ok(!(await o.offers(name)), `${stage} offers ${name}`);
  };
  // ---- Approve: a named role nobody holds, so the sole owner decides,
  // and the page says that nobody else checked it.
  const approve = async (reason: string) => {
    await open();
    await o.press('Approve');
    assert.equal(
      await o.heading(),
      'Approve needs an approval',
      'an approval given before still counts',
    );
    await o.press('Ask for approval');
    assert.equal(await o.heading(), 'Approval asked for');
    await o.press('Back to record');
    await o.account('Record approvals');
    await o.fill('Reason', reason);
    await o.press('Approve');
    assert.match(await o.text(), /Decision recorded\./u);
    await open();
    await o.press('Approve');
    assert.equal((await o.preview()).title, 'Confirm Approve');
    await o.press('Confirm Approve');
    assert.match(
      await o.text(),
      /Approved by the person who asked; nobody else checked it\./u,
    );
  };
  const task = async (
    label: string,
    fields: readonly (readonly [string, string])[] = [],
  ) => {
    await open();
    await o.press(label);
    for (const [name, value] of fields) await o.fill(name, value);
    await o.press('Review ' + label);
    const review = await o.text();
    await o.press('Confirm ' + label);
    assert.match(await o.text(), new RegExp(label + ': done', 'u'));
    return review;
  };
  return { approve, open, stands, task, visitOn, withheld };
}
