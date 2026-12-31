import { z } from 'zod';

import type { OpenItemOperationBinding } from './open-item.js';

/**
 * BOOKS-HANDS-1: the lists that the use of money and its taking back carry, as
 * whoever plans them writes them. The number of each line is the host's: it is
 * minted when the act is planned, so the same act twice is one act. The engine
 * reads the finished list again by its own rules (`open-item-capability-executor`).
 */
export const OPEN_ITEM_LIST_MAXIMUM = 100;
const UseLines = z.strictObject({
  lines: z
    .array(
      z.strictObject({
        target: z.uuid(),
        amount: z.string().regex(/^(?:0|[1-9]\d{0,19})(?:\.\d{1,18})?$/u),
      }),
    )
    .min(1)
    .max(OPEN_ITEM_LIST_MAXIMUM),
});
const TakenBack = z.strictObject({
  applicationIds: z.array(z.uuid()).min(1).max(OPEN_ITEM_LIST_MAXIMUM),
});

type Of<V> = Extract<OpenItemOperationBinding, { bindingVersion: V }>;
export type OpenItemList =
  | {
      readonly kind: 'use';
      readonly binding: Of<'openItem.apply/v1'>;
      readonly schema: typeof UseLines;
      readonly shape: string;
    }
  | {
      readonly kind: 'takeBack';
      readonly binding: Of<'openItem.unapply/v1'>;
      readonly schema: typeof TakenBack;
      readonly shape: string;
    };

/** The list an operation takes, by what kind of act it is; null: it takes none. */
export function openItemListOf(
  binding: OpenItemOperationBinding | undefined,
): OpenItemList | null {
  switch (binding?.bindingVersion) {
    case 'openItem.apply/v1':
      return {
        kind: 'use',
        binding,
        schema: UseLines,
        shape: `{"lines": [{"target": "<record id of the document it is put on>", "amount": "500.00"}]}, one line for each document, at most ${String(OPEN_ITEM_LIST_MAXIMUM)}`,
      };
    case 'openItem.unapply/v1':
      return {
        kind: 'takeBack',
        binding,
        schema: TakenBack,
        shape: `{"applicationIds": ["<record id of the line that says what was put on a document>"]}, at most ${String(OPEN_ITEM_LIST_MAXIMUM)}`,
      };
    default:
      return null;
  }
}
