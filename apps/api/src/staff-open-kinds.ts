import pg from 'pg';
import { CUSTOMIZATION_PATCH_KINDS } from '../../../packages/customization/src/patch.js';
import { changeMemberTitle } from '../../../packages/customization/src/change-member.js';
import {
  STAFF_KINDS_AFTER_OWN_REVIEW,
  STAFF_KINDS_OPENABLE,
  STAFF_KINDS_WITH_TRIPS,
  STAFF_PARTS_OPENABLE,
} from '../../../packages/postgres-provider/src/staff-review-kinds.js';
import type { StaffRealm } from './staff-protocol.js';
import { StaffServicesRefusal } from './staff-services.js';

/**
 * SIGNIN-KINDS-1: `staff open-kinds --ruling "<whose yes, and when>" <kind>...`
 * and `staff close-kinds`, run by the installer on its own login. The only
 * writer of `staff_change_admissions`: nothing in a migration, a starter or a
 * release writes it, and without a named ruling the command refuses.
 */
export interface StaffKindsRequest {
  readonly kinds: readonly string[];
  readonly ruling: string;
}

/** Kinds a set never holds, so the shared titles do not name them. */
const ALONE_TITLES: Readonly<Record<string, string>> = {
  addLayoutRevision: 'Changes the layout of a page',
  addPopupActionRevision: 'Puts an action on a list or page',
  addPresentationRevision: 'Changes how a page is shown',
  finishedGoods: 'What a record makes goes into stock at what it cost',
  goodsBack: 'Goods of an arrival can go back to the supplier',
  directDelivery: 'The supplier delivers straight to the customer',
  pricedBy: 'Prices of a rule can differ by what is billed and for whom',
  fillGaps: 'A price that was left out comes from the price for everyone',
  stockDifferences:
    'Counts, scrap and damage post into the books of a company that keeps its stock there',
  openingStock:
    'The stock a business already had comes into the books at its cost when they start',
  stockTransfers:
    'Stock is moved between places by hand in a company that keeps its stock in the books',
  companyMoves:
    "Goods go from one of the customer's own companies to another at what they cost",
  approvalAmount: 'Who approves depends on the amount',
  approvalLines:
    'A line above what was agreed waits until somebody lets it through',
  approvalSteps:
    'Who has to say yes depends on any field of the record, in steps that follow each other',
  supplierMoney:
    'Money paid to a supplier before the bill stands on its own account, and comes back',
  roleChoices: 'A company ticks what each of its own roles may see and do',
  rolePapers:
    'A company ticks that a role may make and open papers of records it reads whole',
  ownResult:
    'A company lets a role read the result of its own shop, department or place only',
  roleMonthPrepare:
    'A company lets a role book the month’s due costs and prepare the bank',
  roleBankRead:
    'A company lets a role read the bank lists, without matching anything',
  roleCompanyPage:
    'A company lets a role open the page of its own company, to read what stands there',
  roleMonthClose: 'A company lets a role close the books of its own company',
  rolePartiesAdd:
    'A company lets a role add customers and suppliers for its own company',
  roleSends:
    'A company ticks that a role may send customers the papers it can open',
  roleForApps: 'A company makes a role for an app that reads its lists',
  lotExpiry: 'A company gives the lots of an item an expiry date',
  pickList: 'A company adds a list of what is to be taken from stock next',
  stockHold:
    'A company holds lots, numbers and places, so that nothing of them leaves, and ticks who may hold and who may release',
  usedBeyond:
    'Goods that were used and that the list of stock does not have are noted on the record until somebody settles them, and a company ticks who may',
  openPapersHome:
    'Whoever may bring old open papers into a company also sees which currency its books are kept in',
  workCost:
    'A used thing counts at another cost on one record only, and a company ticks who may say so',
  takeOffFiles: 'A file is taken off a record with a reason, and put back',
  moreFiles:
    'People add Word, Excel, text and CSV files, files of up to 100 MB, and a company may keep more than 100 MB of files',
  outsideDoor:
    'An owner may show pages to people outside the company, with a passkey',
  outsideBasket:
    'People outside may keep records of those pages in a basket for 30 days',
  eraseRules:
    'An owner may sign how long words and files are kept, and a company may tick who may press “Do not erase”',
  approvalStock: 'An approval says in which stages goods are taken from stock',
  setCalendar:
    'An owner sets the time zone of the business and the hour its day begins',
  fitIn:
    'A company adds the button “Fit in”: a person puts one piece of work into something that goes out already',
  bookNewTimes:
    'A company adds the button “Book the new times”: what goes along is booked for the time that its plan needs',
  planDay:
    'A company adds the button “Plan a day”: a person puts up to 40 pieces of work into what goes out on one day',
  addStock:
    'A company adds the button “Add”: whoever may post stock puts goods in with a number',
  takeOffStock:
    'A company adds the button “Take off”: whoever may post stock takes goods off with a number',
  reasonAlone:
    'A company can ask for a reason when its stock is corrected by hand, and leave it open whether anything is written',
};
export const kindTitle = (kind: string): string =>
  ALONE_TITLES[kind] ?? changeMemberTitle({ kind });

const refuse = (sentence: string): never => {
  throw new StaffServicesRefusal(sentence);
};

export function staffKindsRequest(
  mode: 'open-kinds' | 'close-kinds',
  args: readonly string[],
): StaffKindsRequest {
  const at = args.indexOf('--ruling');
  const ruling = at < 0 ? '' : (args[at + 1] ?? '').trim();
  if (ruling.length < 8 || ruling.length > 500 || ruling.startsWith('--'))
    return refuse(
      `staff ${mode} needs the owner's ruling by name: --ruling "<whose yes, where it is written, and when>" (8 to 500 characters). Nothing was changed.`,
    );
  const kinds = args.filter((_, index) => index !== at && index !== at + 1);
  if (!kinds.length)
    return refuse(
      `staff ${mode} needs at least one change kind. Nothing was changed.`,
    );
  if (new Set(kinds).size !== kinds.length)
    return refuse('A change kind is named twice. Nothing was changed.');
  for (const kind of kinds) {
    // BATCH-267: a part of a ready form that has a name of its own.
    if ((STAFF_PARTS_OPENABLE as readonly string[]).includes(kind)) continue;
    if (!(CUSTOMIZATION_PATCH_KINDS as readonly string[]).includes(kind))
      return refuse(
        `"${kind}" is not a change kind of this version. Nothing was changed.`,
      );
    if (STAFF_KINDS_WITH_TRIPS.kinds.includes(kind))
      return refuse(
        `"${kind}" has no word of its own: it is open while one of ${STAFF_KINDS_WITH_TRIPS.words.join(', ')} is. Nothing was changed.`,
      );
    // Closing is never refused for what a kind is.
    if (mode === 'close-kinds') continue;
    if (STAFF_KINDS_AFTER_OWN_REVIEW.includes(kind))
      return refuse(
        `"${kind}" can be opened only after its own full review, which is not done. Nothing was changed.`,
      );
    if (!STAFF_KINDS_OPENABLE.includes(kind))
      return refuse(
        `"${kind}" stays closed: this command cannot open it. Nothing was changed.`,
      );
  }
  return { kinds, ruling };
}

/** Writes the rows in one transaction and returns what is open afterwards. */
export async function recordStaffKinds(
  pool: pg.Pool,
  realm: Pick<StaffRealm, 'tenantId' | 'environmentId'>,
  opened: boolean,
  { kinds, ruling }: StaffKindsRequest,
): Promise<{
  readonly changed: readonly string[];
  readonly login: string;
  readonly open: readonly string[];
}> {
  const scope = [realm.tenantId, realm.environmentId];
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const installed = await client.query(
      `SELECT FROM platform.staff_relying_parties
        WHERE (tenant_id,environment_id)=($1,$2) FOR UPDATE`,
      scope,
    );
    if (installed.rowCount !== 1)
      refuse('No staff sign-in is installed here. Nothing was changed.');
    const openNow = async () =>
      (
        await client.query<{ kinds: string[] }>(
          'SELECT north_star_internal.staff_open_change_kinds($1,$2) AS kinds',
          scope,
        )
      ).rows[0]!.kinds;
    const before = await openNow();
    const changed = kinds.filter((kind) => before.includes(kind) !== opened);
    await client.query(
      `INSERT INTO north_star_internal.staff_change_admissions
         (tenant_id,environment_id,change_kind,opened,ruling)
       SELECT $1,$2,kind,$3,$4 FROM unnest($5::text[]) kind`,
      [...scope, opened, ruling, changed],
    );
    const open = await openNow();
    const { rows } = await client.query<{ login: string }>(
      'SELECT session_user::text AS login',
    );
    await client.query('COMMIT');
    return { changed, open, login: rows[0]!.login };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

export async function runStaffKindsCommand(
  mode: 'open-kinds' | 'close-kinds',
  realm: StaffRealm,
  args: readonly string[],
  databaseUrl: () => Promise<string>,
  write: (text: string) => unknown = (text) => process.stdout.write(text),
): Promise<void> {
  const request = staffKindsRequest(mode, args);
  const pool = new pg.Pool({ connectionString: await databaseUrl(), max: 1 });
  try {
    const { changed, open, login } = await recordStaffKinds(
      pool,
      realm,
      mode === 'open-kinds',
      request,
    );
    const word = mode === 'open-kinds' ? 'Opened' : 'Closed';
    write(
      [
        changed.length
          ? `${word} for staff review at ${realm.erpOrigin}, by the ruling "${request.ruling}" (typed, not verified), database login ${login}:`
          : `Nothing changed: every kind named was already ${word.toLowerCase()}.`,
        ...changed.map((kind) => `  ${kind}: ${kindTitle(kind)}`),
        open.length
          ? `Open now, beside what the ready forms send: ${open.join(', ')}`
          : 'Open now: nothing beside what the ready forms send.',
        '',
      ].join('\n'),
    );
  } finally {
    await pool.end();
  }
}
