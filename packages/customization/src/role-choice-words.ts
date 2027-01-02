import { mustBeGiven } from '../../canonical-model/src/older-may-lack.js';
import {
  isListChoice,
  standardCostFieldIds,
  sharedRecordFieldIds,
  sharedRecordRelationIds,
  tickedFieldsOf,
  pressOfOperation,
  pressTickOf,
  type RoleChoice,
} from '@north-star/canonical-model';
import { unplacedThings } from '../../canonical-model/src/placed-things.js';
import { aloneActs, readsForAct } from '../../canonical-model/src/app-alone.js';
import { relationLabels } from './relation-labels.js';

/**
 * ROLE-CHOICES-1: one wording of every tick on a role: on the form, in its
 * preview and in the text the approver reads.
 */
export const ROLE_CHOICE_LABELS: Readonly<Record<RoleChoice, string>> =
  Object.freeze({
    customers: 'Sees customers and suppliers (contacts), the whole record',
    items: 'Sees items, the whole record without costs',
    locations: 'Sees locations, the whole record',
    takeStock:
      'Takes stock for a record and puts it back, without seeing what it cost',
    openFiles: 'Opens and downloads files and photos',
    makePapers: 'May make and open papers of records it reads whole',
    sendPapers: 'May send customers the papers it can open',
    addFiles: 'Adds files and photos',
    ownResult: 'May read the result of its own shop, department or place only',
    reportFigures: 'Reads figures in reports',
    readBank: 'Reads the bank lists, and matches nothing',
    seeCompany: 'Opens the page of its own company, and the statements there',
    addParties: 'May add customers and suppliers',
    prepareMonth: 'May book the month’s due costs and prepare the bank',
    closeMonth: 'May close the books of its own company',
    holdStock: 'May hold stock, so that it cannot leave',
    releaseStock: 'May release held stock',
    app: 'Is for an app or a workflow, not for a person',
    appAlone:
      'The app does by itself what needs no person; without this box it always asks',
    appShared:
      'The app or workflow reads the whole of lists that all companies share',
    holdErasing: 'May press “Do not erase” on records it reads',
    useBeyond: 'May use more than the list of stock says there is',
    setWorkCost: 'May say another cost of used goods, for one record only',
  });

/** What is offered, in its order on the form and in every text. */
export const ROLE_CHOICE_ORDER: readonly RoleChoice[] = Object.freeze([
  'customers',
  'items',
  'locations',
  'takeStock',
  'openFiles',
  'addFiles',
  'makePapers',
  'sendPapers',
  'reportFigures',
  'ownResult',
  'readBank',
  'seeCompany',
  'prepareMonth',
  'closeMonth',
  'holdStock',
  'releaseStock',
  'useBeyond',
  'setWorkCost',
  'addParties',
  'app',
  'appAlone',
  'appShared',
  'holdErasing',
]);

/** ONE-SHOP-ROLE-1: the kinds whose records name their person. */
const ownKinds = (definition: unknown): readonly string[] =>
  rows(definition, 'ledgerDimensions').flatMap((kind) =>
    kind.personLink === undefined ? [] : [String(kind.label)],
  );

/** The boxes this company can use. One that needs a part the company has not
 * added is not on its form. */
export const offeredRoleChoices = (
  definition: unknown,
): readonly RoleChoice[] =>
  ROLE_CHOICE_ORDER.filter((choice) =>
    choice === 'ownResult'
      ? ownKinds(definition).length > 0
      : (choice !== 'prepareMonth' && choice !== 'closeMonth') ||
        pressesOf(definition, choice),
  );
/** BOOKS-PARTS-1: a page has something this box is for, or a role ticked it. */
const pressesOf = (
  definition: unknown,
  tick: 'prepareMonth' | 'closeMonth',
): boolean => {
  const closed = unplacedThings(definition);
  return (
    rows(definition, 'operations').some(
      (operation) =>
        pressTickOf(pressOfOperation(operation)) === tick &&
        !closed.has(String(operation.operationId)),
    ) ||
    rows(definition, 'staffRoles').some(({ choices }) =>
      (choices as readonly string[] | undefined)?.includes(tick),
    )
  );
};

/** ROLE-SHARED-1: said on the form of every right that names no company. */
export const IDLE_RIGHTS_SENTENCE =
  'These permissions do nothing for this role. A role is held in one company, and they are about records every company shares, or about the company itself. They stay with the owner:';

export const ROLE_CHOICES_CLOSED =
  'These boxes decide who sees and does what, so they are not open here yet. The owner can ask whoever set this system up to open them.';

/** Beside the boxes: what they need, and what happens to the other roles. */
export const ROLE_CHOICES_BESIDE =
  'Each box is off until you tick it, and counts for this role only, in the company where a person holds it. Files and figures are opened only on the records whose view permission you also tick. Taking stock also needs the permission of the button itself: without it the box gives nothing. Putting stock back needs its own button too, and the permission to view the returns. A role that already exists changes only when you change it here. A role with all permissions, such as Admin, does not get these boxes: it keeps exactly what it has, and a person who needs one gets a role with chosen permissions.';

const TYPES: Readonly<Record<string, readonly string[]>> = {
  customers: ['party', 'party_address', 'party_role'],
  items: ['item', 'item_alias'],
  locations: ['location'],
};
type Row = Record<string, unknown>;
const rows = (definition: unknown, key: string): readonly Row[] => {
  const list = (definition as Row | null | undefined)?.[key];
  return Array.isArray(list) ? (list as Row[]) : [];
};

/** The fields and links of a list's own record types that its tick does not
 * show: those the company added. */
function keptHidden(definition: unknown, choice: string): readonly string[] {
  const of = (row: Row, key: string) => {
    const entityId = String(
      (row[key] as { targetId?: unknown } | undefined)?.targetId,
    );
    return row.lifecycle !== 'retired' &&
      TYPES[choice]!.includes(entityId.split(':entity.')[1] ?? '')
      ? entityId
      : null;
  };
  const linkLabel = relationLabels(definition);
  return [
    ...rows(definition, 'fields').flatMap((field) => {
      const entityId = of(field, 'entity');
      return entityId !== null &&
        !sharedRecordFieldIds(entityId).has(String(field.fieldId)) &&
        !standardCostFieldIds(entityId).includes(String(field.fieldId))
        ? [String(field.label)]
        : [];
    }),
    ...rows(definition, 'relations').flatMap((link) => {
      const entityId = of(link, 'sourceEntity');
      return entityId !== null &&
        !sharedRecordRelationIds(entityId).has(String(link.relationId))
        ? [linkLabel(String(link.relationId))]
        : [];
    }),
  ];
}

/** ROLE-SHARED-2: what a new contact, its kind or its address needs and this
 * tick does not write. What the system fills in itself is not asked of anybody. */
function neededNotWritten(definition: unknown): readonly string[] {
  const filled = new Set(
    ['resolvedValues', 'derivedValues'].flatMap((key) =>
      rows(definition, key).map((rule) => String(rule.fieldId)),
    ),
  );
  const listed = (entity: unknown) =>
    tickedFieldsOf({
      operationId: '',
      entityId: String(
        (entity as { targetId?: unknown } | undefined)?.targetId,
      ),
      verb: 'create',
    });
  const linkLabel = relationLabels(definition);
  return [
    ...rows(definition, 'fields').flatMap((field) => {
      const may = field.lifecycle !== 'retired' ? listed(field.entity) : null;
      return may &&
        mustBeGiven(field) &&
        field.numbering === undefined &&
        !may.fields.has(String(field.fieldId)) &&
        !filled.has(String(field.fieldId))
        ? [String(field.label)]
        : [];
    }),
    ...rows(definition, 'relations').flatMap((link) => {
      const may =
        link.lifecycle !== 'retired' ? listed(link.sourceEntity) : null;
      return may &&
        mustBeGiven(link) &&
        link.relationId !== may.relationId &&
        !filled.has(String(link.relationId))
        ? [linkLabel(String(link.relationId))]
        : [];
    }),
  ];
}

const TAKE_NEEDS_ITS_BUTTON =
  'This role names no permission to take stock or put it back, so this box gives it nothing. Tick the permission of the button too.';

/** Whether the role names a button that takes stock or puts it back. */
function namesTake(
  definition: unknown,
  permissionIds: readonly string[],
): boolean {
  return rows(definition, 'operations').some(
    (operation) =>
      operation.lifecycle !== 'retired' &&
      ['issue', 'return'].includes(
        String(
          (operation.documentPosting as { effect?: unknown } | undefined)
            ?.effect,
        ),
      ) &&
      permissionIds.includes(
        String((operation.permission as { targetId?: unknown }).targetId),
      ),
  );
}

/** Beside the boxes: the company's own fields and links that no box shows. */
export function ownFieldsNotShown(definition: unknown): string | null {
  const said = (['customers', 'items', 'locations'] as const).flatMap(
    (choice) => {
      const hidden = keptHidden(definition, choice);
      return hidden.length
        ? [
            `Own fields and links of ${choice} are not shown: ${hidden.map((label) => `“${label}”`).join(', ')}.`,
          ]
        : [];
    },
  );
  return said.length ? said.join(' ') : null;
}

/** One sentence for a tick, true for this release. */
export function roleChoiceOpens(
  definition: unknown,
  choice: RoleChoice,
  permissionIds: readonly string[],
  choices: readonly RoleChoice[] = [],
): string {
  if (choice === 'takeStock' && !namesTake(definition, permissionIds))
    return TAKE_NEEDS_ITS_BUTTON;
  if (choice === 'ownResult') return ownResultOpens(definition);
  if (choice === 'addParties' && !choices.includes('customers'))
    return 'Whoever adds a customer or supplier has to see them. This role does not see customers and suppliers (contacts), so this box gives it nothing. Tick that box too.';
  // Worked out over the whole design, so only for the box that says it.
  if (choice === 'appAlone')
    return `The app does without asking: ${aloneWords(definition, permissionIds, choices)} What a move waits for, a currency, a unit or a tax on a record that is there, money, stock, bookings, a move to another stage and anything sent still wait for the yes of a person. When a change of your design makes one of these count at once, the app asks for that one from then on.`;
  const needed = choice === 'addParties' ? neededNotWritten(definition) : [];
  if (needed.length)
    return `Your company’s own form for a customer or supplier (contact) needs ${needed.map((label) => `“${label}”`).join(' and ')}, which this role does not fill in, so this box gives it nothing: the form opens and says so. Make it optional, or let the owner add contacts.`;
  if (isListChoice(choice)) {
    const hidden = keptHidden(definition, choice);
    const own = hidden.length
      ? ` Fields and links your company added stay hidden, because they could hold bank details: ${hidden.map((label) => `“${label}”`).join(', ')}.`
      : ' A field or link your company adds later stays hidden, because it could hold bank details.';
    return (
      {
        customers:
          'Sees every customer and supplier (contact) of the business, those of your other companies too, because all companies share this list: name and number, contact text, roles, addresses, currency, payment terms, salesperson, tax code, credit limit and credit hold.',
        items:
          'Sees every item, which all companies share: names, codes, description, selling prices and reorder settings. Never the standard cost.',
        locations:
          'Sees every location, which all companies share: code, name, type and status.',
      }[choice] +
      own +
      ' Reads only; but a stock button this role may press (take, put back, receive, send back) then works with this list too.'
    );
  }
  return {
    takeStock:
      'Takes stock for a record and puts it back, with the buttons this role may press. The system works out what the stock cost and books it; the person confirms the quantities and is told that a cost is recorded, never how much. A role that may also read the books or the bills sees it there.',
    openFiles:
      'Opens and downloads the files and photos that people added to the records of its company this role may see, and shows when a link was sent to a customer from such a record and used. Files can show what the page hides. Not the files of customers, items and locations. Not a PDF made here, signed or not: that needs a right of its own. When a PDF was signed is shown with the links sent to customers, and who signed it only where this role may see that contact.',
    addFiles:
      'Adds files and photos to every record of its company that this role may see. It does not make the PDF of such a record.',
    makePapers:
      'Makes the PDF of a record of its company with “Generate PDF”, opens and downloads it, and opens the PDFs others made of such records. Only for record types this role has the view permission for, and only a paper on which this person may read everything: every field, line, amount and name. Otherwise it is not made and does not open; but a person whose role also opens files opens, with this box, a kept paper that prints an amount hidden from them. The paper shows the name of your company, and this role sees nothing else of the company’s own record. Not a signed paper and not a customer’s statement. Sending a paper to a customer needs a right of its own. The role has to be given again after each new record type.',
    sendPapers:
      'Sends a paper this person can open to the customer of that record: by email, also as a reminder of an unpaid document, or by a link to read or to sign, and withdraws such a link. Each time the person reads who it goes to and which paper, and says yes; nothing goes by itself. An email goes only to the address on the customer’s record, never to a typed one, with that paper and nothing else; who may not see the address is told so and is not shown it. At most five a person in 15 minutes. The history names who sent what to whom. A link needs a customer whose passkey was registered before, and registering or replacing one stays with who has that right today. Not a customer’s statement, not a link that asks for files or for a yes or no, not signing for your company, and not one mail to many. When this box is taken off, or a person no longer has this role, what they sent this way and what still waits stops as well: their open links, one that waits for a signature included, and an email that has not left yet. The role has to be given again after each new record type.',
    reportFigures:
      'Reads the figures of reports and totals, only over records and fields this role has the view permission for; a report over a list that only a box above shows stays closed. Not the export to a file, and never an item’s standard cost. The role has to be given again after each new field or report, because each makes a wider version of it.',
    app: 'This role is for an app or a workflow of your company, never for a person. It gives nothing by itself. A workflow that a record starts is given it on the list of clocks, and does nothing beyond what it and whoever approved it may; the rest is said of an app. The owner chooses it for an app in the list of connected apps and signs with the passkey what the app reads and does; a wider version of this role gives the app nothing before the owner signs again, and a narrower one holds at once. For each act above that changes something the app asks, and a person of your company who may do it says yes or no in the list of what waits.',
    appShared:
      'The app or workflow reads the lists above that all companies share as a whole: every record, also those of your other companies, and every field, also those your company added. Never what an item costs. Without this box an app is told that such a list is not there for it, and a workflow finds nothing behind a link to it. A workflow reads it only while whoever approved it may read it whole.',
    seeCompany:
      'Opens the page of the company where the person holds the role, and of no other: its name, code and status. The statements that stand there (trial balance, ledger, income statement, balance sheet) are shown only to a role that may also read the posted books. What else your company wrote on that page stays hidden. It changes nothing and presses nothing there.',
    readBank:
      'Reads the lists the bank gives for the company where the person holds the role: which lines of a statement and which entries of a bank account are not matched yet, with their day, words and amount. Such a list also asks the view permission of the journals. It matches, books, completes, reopens and discards nothing, and brings in no statement.',
    closeMonth:
      'On the page of the company where the person holds the role, and of no other: closes the books through a day that is over, a month or a whole year, after reading what is still missing. After that nothing is posted into those days any more. The books check the same as for the owner. It never opens the books again: that stays with the owner. It writes no journal, books no cost, changes no account and matches nothing at the bank. The page opens with its name, code and status only; what is missing and the statements are shown only to a role that may also read the posted books, and without that right the box closes nothing.',
    addParties:
      'Adds a customer or supplier (contact) for the company where the person holds the role: number, name, contact text (phone and contact person stand there), an address, and that it is a customer or a supplier. All companies share this list, so the new contact stands on the list of your other companies too. Corrects the name, the contact text and the address only of a contact that no other company uses, because another company would see the new name at once. Never the credit limit, the hold, the currency, the payment terms, the tax code or a field your company added, and it archives and merges nothing. A name that is there already is shown before the person says yes. Items and locations stay with the owner.',
    holdStock:
      'Holds a lot, a serial number or a place of the company where the person holds the role, each time with a reason. From then on nothing of it leaves by any way, by nobody, until it is released: not shipped, used, moved, counted off or sent back, unless the hold lets it go back to the supplier. It takes the person’s right to see the stock of that company as well. It releases nothing: that is a box of its own.',
    releaseStock:
      'Releases what is held in the company where the person holds the role, each time with a reason. The stock can then leave again. Who held it and why, and who released it and why, stay to be read. It takes the person’s right to see the stock of that company as well. It holds nothing: that is a box of its own.',
    holdErasing:
      'Sees the list of what is due to go by a signed rule, only of record types and companies this role has the view permission for, and can put “Do not erase” on such a record, with a reason, and take it off again. It then stays until somebody takes that off. The role signs no rule, stops none and erases nothing.',
    useBeyond:
      'Says, on a record of the company where the person holds the role, that more of an item was used than the list of stock has, each time with a reason. What is there is taken as always, on a slip that a person confirms, so the right to take stock is needed as well. The rest is written down on the record at an estimated cost: it moves no stock and stands in no books. It is on a list until somebody with this box settles it: the goods came in after all, the list was counted wrong, or they were not used. Stock never goes below zero. The estimated cost is shown to nobody who may not see what goods cost.',
    setWorkCost:
      'Says, on a record of the company where the person holds the role, that a thing taken for it counts at another cost there, each time with a reason, and takes that back again. Only that record counts it so: the value of the stock and the books stay as they are, and both figures are shown side by side. It works only for a person who may see what goods cost; this box alone shows no cost.',
    prepareMonth:
      'On the page of the company where the person holds the role, and of no other: books the months of prepaid costs that are due (costs spread over months), after reading each amount; brings in the lines of a bank statement; matches them with the entries it is shown, and takes back a match it made itself. The person then sees the lines and balances of the bank statement, the entries of the bank account of this company, and the amounts and accounts of the costs it books. It does not end a cost early, take back a booked month, book revenue or depreciate equipment (that is a run of its own). It does not complete, reopen or discard a reconciliation, book a fee or interest, close or reopen a month, write a journal or change an account: those are not on its page. When revenue is due in the same run, the owner books that run.',
  }[choice];
}

/** DOOR-2: the acts of these an app does by itself, with their fields. */
function aloneWords(
  definition: unknown,
  permissionIds: readonly string[],
  choices: readonly RoleChoice[],
): string {
  const chosen = new Set(permissionIds);
  const alone = aloneActs(definition);
  const labels = new Map(
    ['fields', 'permissions'].flatMap((section) =>
      rows(definition, section).map((row) => [
        String(row.fieldId ?? row.permissionId),
        String(row.label),
      ]),
    ),
  );
  const link = relationLabels(definition);
  const acts = rows(definition, 'operations').flatMap((operation) => {
    const permission = String(
      (operation.permission as { targetId?: unknown } | undefined)?.targetId,
    );
    const act = alone.get(String(operation.operationId));
    return act &&
      chosen.has(permission) &&
      readsForAct(act, chosen, choices.includes('appShared'))
      ? [
          `“${labels.get(permission) ?? permission}” (${[
            ...act.fields.map((id) => labels.get(id) ?? id),
            ...act.links.map((id) => link(id)),
          ].join(
            ', ',
          )})${act.while || act.parents ? ', while it is in its first stage' : ''}${act.onlyOwn ? ', under a record that the app made itself and that nobody changed' : ''}${act.setsOff ? `; it starts the workflow ${act.setsOff.join(', ')}` : ''}`,
        ]
      : [];
  });
  return acts.length
    ? `${acts.join('; ')}.`
    : 'nothing of what is ticked above, because each of it counts at once, or needs a list that this role may not read.';
}

function ownResultOpens(definition: unknown): string {
  const kinds = ownKinds(definition);
  if (kinds.length === 0)
    return 'No list says yet which person a shop, department or place belongs to, so this box gives it nothing. Choose the link in “Result by...” first.';
  const which = kinds.map((kind) => `“${kind}”`).join(' and of the ');
  return `Reads, on a page of its own (“My result”), the income, the costs and the entries of the one ${which} that names the person, by its name, in the company where they hold the role. Never another one, what is not marked, the total of the company, how many there are, the balance sheet, the cash flow or the bank. An entry that names another one too shows only the lines of theirs and says that there are others. Where goods stand in its costs and the role may not read what items cost, the goods, the total cost and the result are not shown. Wages booked for it are a part of its costs: booked in one journal they are shown as one sum, and booked in a journal for each person each one’s pay is seen, as it is when only one person works there. A cost of sales is taken for goods, also one booked by hand. A person whom none names, or two, reads nothing, nor does one who may change that list; look at whom each one names before you give this role. The box takes nothing away: what the role may read besides, invoices or that list, it still reads.`;
}

/** For the approver: every tick of the role, in words. */
export function roleChoicesOpen(
  definition: unknown,
  choices: readonly RoleChoice[],
  permissionIds: readonly string[],
): string {
  return ROLE_CHOICE_ORDER.filter((choice) => choices.includes(choice))
    .map((choice) =>
      roleChoiceOpens(definition, choice, permissionIds, choices),
    )
    .join(' ');
}
