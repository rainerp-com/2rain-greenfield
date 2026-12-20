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

export const COMBINED_BUSINESS_GAPS: readonly CombinedBusinessGap[] =
  Object.freeze([
    {
      id: 'G01-shared-record-type',
      step: 'compose',
      seenIn: UNIT,
      line: 'Two businesses that each build an Invoice cannot share one: the second is refused as a duplicate, and no "reuse an existing record type" step merges its fields and links (the owner adds the missing link by hand).',
    },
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
      seenIn: RENTAL,
      line: "The quote's approval needs a second person holding the decider right, and the shard asks and decides through the approval service as two demo actors, not through a reviewer the owner named.",
    },
    {
      id: 'G12-rental-not-stock',
      step: 'rental',
      seenIn: RENTAL,
      line: 'A rented unit is a record, not stock: handing it over and taking it back moves no inventory, so the rental fleet never appears in stock on hand or the inventory value.',
    },
  ]);
