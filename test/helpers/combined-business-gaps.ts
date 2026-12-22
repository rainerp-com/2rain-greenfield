/**
 * COMBINED-BUSINESS-1: the frozen list of what the combined rental, repair
 * and distribution business could NOT do through owner-configurable blocks.
 * One plain line per gap naming the generic block that is missing. The
 * composing unit test and the PostgreSQL shards observe each gap (the shard
 * named in `seenIn`) and assert this list exactly: closing a gap flips the
 * observation, and the packet that closes it deletes its row here.
 */
export interface CombinedBusinessGap {
  readonly id: string;
  /** The step of the combined business it blocks. */
  readonly step:
    | 'compose'
    | 'publish'
    | 'purchase'
    | 'sale'
    | 'rental'
    | 'repair'
    | 'reconcile';
  /** The test file (under test/) that observes it. */
  readonly seenIn: string;
  readonly line: string;
}

const UNIT = 'unit/combined-business-compose.test.ts';
const STOCK = 'postgres/combined-business-stock.test.ts';
const RENTAL = 'postgres/combined-business-rental.test.ts';
const APPROVAL = 'postgres/combined-business-rental-approval.test.ts';

export const COMBINED_BUSINESS_GAPS: readonly CombinedBusinessGap[] =
  Object.freeze([
    {
      id: 'G02-publish-time',
      step: 'publish',
      seenIn: UNIT,
      line: 'Publishing the combined business takes fifteen reviewed changes (sixteen members each at most) and about a minute of activation each, so the owner waits a quarter of an hour; there is no block to publish a reviewed set of changes as one release.',
    },
    {
      id: 'G03-employee-role',
      step: 'publish',
      seenIn: STOCK,
      line: 'No owner block gives an employee a role over the new record types: each activation hands every new permission to the demo roles, so every step here runs as a fixture actor, never as a narrowly permissioned employee.',
    },
    {
      id: 'G04-stock-books',
      step: 'purchase',
      seenIn: STOCK,
      line: 'The first-party goods receipt and shipment move stock with no journal: turning on stock accounting for them and naming the inventory, clearing and cost-of-sales accounts are operator steps, not an owner block.',
    },
    {
      id: 'G05-sale-invoice-books',
      step: 'sale',
      seenIn: STOCK,
      line: 'The first-party customer invoice posts to the older settlement records, not to the general ledger, so the sale never reaches the trial balance.',
    },
    {
      id: 'G06-books-setup',
      step: 'repair',
      seenIn: STOCK,
      line: 'An owner-built invoice cannot post until the company books are started with receivable and revenue accounts, and the shard sets them through the bookkeeping operations as the demo manager, not as an owner granted that right.',
    },
    {
      id: 'G07-part-cost',
      step: 'repair',
      seenIn: STOCK,
      line: 'A part taken off stock on the repair order moves quantity only: the repair configuration has no cost of the part on the job or in the ledger (the costed take needs the stock accounts of G04).',
    },
    {
      id: 'G08-labour-rate',
      step: 'repair',
      seenIn: STOCK,
      line: 'Labour is billed from an amount typed on the repair line: no block prices clocked hours at a labour rate onto the invoice.',
    },
    {
      id: 'G09-job-stock',
      step: 'repair',
      seenIn: STOCK,
      line: "The repair business's own Job cannot take parts off stock (its lifecycle carries an approval), so the combined business repairs on the rental business's repair order instead.",
    },
    {
      id: 'G10-rental-charges',
      step: 'rental',
      seenIn: RENTAL,
      line: 'The rental out and back bills nothing: the rental configuration keeps no rate-plan binding (each was a one-binding-per-record-type probe), so no block turns the booked or agreed time into invoice lines.',
    },
    {
      id: 'G11-rental-approval',
      step: 'rental',
      seenIn: APPROVAL,
      line: "The owner can name who approves the quote by clicking (Approval of a move, walked in owner-clicks-approval-people) and that person decides on the record page; in this combined business the change is still drafted without clicks, and the role's assignment and both people's sign-in are fixtures.",
    },
    {
      id: 'G12-rental-not-stock',
      step: 'rental',
      seenIn: RENTAL,
      line: 'A rented unit can be stock when its record type is made with required links to its item and its two places (Bookings that move stock). This rental fleet is not: its Equipment was made without them, and it is also reserved by class, which cannot move stock yet. Its hand-overs move no inventory.',
    },
  ]);
