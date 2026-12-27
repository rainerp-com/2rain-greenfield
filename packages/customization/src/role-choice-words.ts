import {
  isListChoice,
  standardCostFieldIds,
  sharedRecordFieldIds,
  sharedRecordRelationIds,
  type RoleChoice,
} from '@north-star/canonical-model';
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
    addFiles: 'Adds files and photos',
    reportFigures: 'Reads figures in reports',
    addParties: 'May add customers and suppliers',
    prepareMonth: 'May book the month’s due costs and prepare the bank',
  });

/** What is offered, in its order on the form and in every text. */
export const ROLE_CHOICE_ORDER: readonly RoleChoice[] = Object.freeze([
  'customers',
  'items',
  'locations',
  'takeStock',
  'openFiles',
  'addFiles',
  'reportFigures',
  'prepareMonth',
]);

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
  if (choice === 'addParties' && !choices.includes('customers'))
    return 'Whoever adds a customer or supplier has to see them. This role does not see customers and suppliers (contacts), so this box gives it nothing. Tick that box too.';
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
      'Opens and downloads the files and photos that people added to the records of its company this role may see, and shows when a link was sent to a customer from such a record and used. Files can show what the page hides. Not the files of customers, items and locations. A PDF made here cannot be made or opened by a role yet, nor a signed one; when it was signed is shown with the links sent to customers, and who signed it only where this role may see that contact.',
    addFiles:
      'Adds files and photos to every record of its company that this role may see. It does not make the PDF of such a record.',
    reportFigures:
      'Reads the figures of reports and totals, only over records and fields this role has the view permission for; a report over a list that only a box above shows stays closed. Not the export to a file, and never an item’s standard cost. The role has to be given again after each new field or report, because each makes a wider version of it.',
    addParties:
      'Adds a customer or supplier (contact) for the company where the person holds the role: number, name, contact text (phone and contact person stand there), an address, and that it is a customer or a supplier. All companies share this list, so the new contact stands on the list of your other companies too. Corrects the name, the contact text and the address only of a contact that no other company uses, because another company would see the new name at once. Never the credit limit, the hold, the currency, the payment terms, the tax code or a field your company added, and it archives and merges nothing. A name that is there already is shown before the person says yes. Items and locations stay with the owner.',
    prepareMonth:
      'On the page of the company where the person holds the role, and of no other: books the months of prepaid costs that are due (costs spread over months), after reading each amount; brings in the lines of a bank statement; matches them with the entries it is shown, and takes back a match it made itself. The person then sees the lines and balances of the bank statement, the entries of the bank account of this company, and the amounts and accounts of the costs it books. It does not end a cost early, take back a booked month, book revenue or depreciate equipment (that is a run of its own). It does not complete, reopen or discard a reconciliation, book a fee or interest, close or reopen a month, write a journal or change an account: those are not on its page. When revenue is due in the same run, the owner books that run.',
  }[choice];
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
