/**
 * BUTTON-ACTS-1: which kinds of change bring buttons of engines' acts, and
 * which acts: said by the descriptor of the kind, or here for a kind that is
 * older than descriptors.
 */
import { changeableLinks } from '../../canonical-model/src/link-set.js';
import type { ChangeKindDescriptor } from './change-kinds/descriptor.js';
import { changeKindDescriptor } from './change-kinds/index.js';
import type { SingleCustomizationPatch } from './patch.js';

type Brings = NonNullable<ChangeKindDescriptor['brings']>;
type PatchOf<K extends SingleCustomizationPatch['kind']> = Extract<
  SingleCustomizationPatch,
  { kind: K }
>;

const OLDER: Readonly<Record<string, Brings>> = {
  /** BOM-1: a record's lines from the record one of its links names. */
  declareLineFill: (member) => ({
    entityId: (member as unknown as PatchOf<'declareLineFill'>).recordType,
    acts: [{ action: 'fillLines' }],
  }),
  /** A link a customer opens is sent and taken back by a button. */
  declareCustomerLink: (member) => ({
    entityId: (member as unknown as PatchOf<'declareCustomerLink'>).entityId,
    acts: [{ action: 'customerAccess' }],
  }),
  /** MARK-SENT-1: a document we give to somebody is marked as sent. */
  declareOpenItem: (member) => ({
    entityId: (member as unknown as PatchOf<'declareOpenItem'>).entity,
    acts: [{ action: 'markSent' }, { action: 'takeBackSent' }],
  }),
  /** MOVE-IN-BOOKS-1: where a booked record sits may be put right. */
  addBookingSlotTasks: (member, design) => {
    const { choices } = member as unknown as PatchOf<'addBookingSlotTasks'>;
    const stock = 'stock' in choices ? choices.stock : null;
    const place =
      stock?.placeChanges &&
      changeableLinks(design).find(
        ({ relationId }) => relationId === stock.location,
      );
    return place
      ? { entityId: place.entityId, acts: [{ action: 'changeLink' }] }
      : null;
  },
};

export const bringsButtons = (kind: string): Brings | undefined =>
  (changeKindDescriptor(kind)?.brings as Brings | undefined) ??
  (Object.hasOwn(OLDER, kind) ? OLDER[kind] : undefined);
