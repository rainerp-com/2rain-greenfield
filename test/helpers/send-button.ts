/**
 * AI-SEND-1: the button "Send a message" that a company puts on a page of its
 * own, as Customize makes it.
 */
import assert from 'node:assert/strict';

import type { LayoutDefinition } from '../../packages/canonical-model/src/layout.js';
import { allPopupOptions } from '../../packages/canonical-model/src/popup-actions.js';
import {
  popupCommand,
  popupOptionId,
} from '../../packages/customization/src/popup-revision.js';
import type { Json } from './monthly-books-designs.js';

export function sendButton(authored: Json, surface: string, label: string) {
  const option = allPopupOptions(authored as unknown as LayoutDefinition).find(
    (one) => one.surface === surface && one.engine?.kind === 'send',
  );
  assert.ok(option, `Customize offers no message on ${surface}`);
  return popupCommand([option], {
    option: popupOptionId(option),
    inputs: option.fields.map(({ id }) => ({ binding: id, source: 'entry' })),
    label,
  }) as unknown as Json & { readonly actionId: string };
}
