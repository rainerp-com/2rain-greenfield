import {
  isListChoice,
  standardCostFieldIds,
  sharedRecordFieldIds,
  type RoleChoice,
} from '@north-star/canonical-model';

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
  });

/** The order on the form and in every text. */
export const ROLE_CHOICE_ORDER: readonly RoleChoice[] = Object.freeze([
  'customers',
  'items',
  'locations',
  'takeStock',
  'openFiles',
  'addFiles',
  'reportFigures',
]);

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

/** The fields of a list's own record types that its tick does not show. */
function keptHidden(definition: unknown, choice: string): readonly string[] {
  return rows(definition, 'fields').flatMap((field) => {
    const entityId = String(
      (field.entity as { targetId?: unknown } | undefined)?.targetId,
    );
    return field.lifecycle !== 'retired' &&
      TYPES[choice]!.includes(entityId.split(':entity.')[1] ?? '') &&
      !sharedRecordFieldIds(entityId).has(String(field.fieldId)) &&
      !standardCostFieldIds(entityId).includes(String(field.fieldId))
      ? [String(field.label)]
      : [];
  });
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

/** Beside the boxes: the company's own fields that no box shows. */
export function ownFieldsNotShown(definition: unknown): string | null {
  const said = (['customers', 'items', 'locations'] as const).flatMap(
    (choice) => {
      const hidden = keptHidden(definition, choice);
      return hidden.length
        ? [
            `Own fields of ${choice} are not shown: ${hidden.map((label) => `“${label}”`).join(', ')}.`,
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
): string {
  if (choice === 'takeStock' && !namesTake(definition, permissionIds))
    return TAKE_NEEDS_ITS_BUTTON;
  if (isListChoice(choice)) {
    const hidden = keptHidden(definition, choice);
    const own = hidden.length
      ? ` Fields your company added stay hidden, because they could hold bank details: ${hidden.map((label) => `“${label}”`).join(', ')}.`
      : ' A field your company adds later stays hidden, because it could hold bank details.';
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
      ' Reads only; changes nothing.'
    );
  }
  return {
    takeStock:
      'Takes stock for a record and puts it back, with the buttons this role may press. The system works out what the stock cost and books it; the person confirms the quantities and is told that a cost is recorded, never how much. A role that may also read the books or the bills sees it there.',
    openFiles:
      'Opens and downloads the files and photos on every record of its company that this role may see. Files can show what the page hides. Not the files of customers, items and locations, and not a paper made here from records this role may not read.',
    addFiles:
      'Adds files and photos to every record of its company that this role may see, and makes the PDF of such a record.',
    reportFigures:
      'Reads the figures of reports and totals, only over records and fields this role may see. Not the export to a file, and never an item’s standard cost.',
  }[choice];
}

/** For the approver: every tick of the role, in words. */
export function roleChoicesOpen(
  definition: unknown,
  choices: readonly RoleChoice[],
  permissionIds: readonly string[],
): string {
  return ROLE_CHOICE_ORDER.filter((choice) => choices.includes(choice))
    .map((choice) => roleChoiceOpens(definition, choice, permissionIds))
    .join(' ');
}
