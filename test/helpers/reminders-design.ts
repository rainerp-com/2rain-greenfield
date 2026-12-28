/** SEND-MAIL-1: a fee note of a company's own, sent by email with reminders. */
import assert from 'node:assert/strict';

import * as customization from '../../packages/customization/src/index.js';
import { noteEmail, noteEmailTypes } from './document-email-fixture.js';
import { accountFixture } from './open-item-account-fixture.js';

export const reminderPatches = () => [
  ...noteEmailTypes(),
  noteEmail({
    remindDays: '7, 14, 30',
    remindSubject: 'Reminder: {number}',
    remindWords:
      'Hello {customer},\n\n{owed} of {number} is still open. It was due on {due}.',
  }),
];
export function remindersAuthored(): Record<string, unknown> {
  const result = customization.applyCustomizationPatches(
    accountFixture().authored,
    [
      {
        kind: 'changeSet',
        patches: reminderPatches(),
      } as unknown as customization.CustomizationPatch,
    ],
  );
  assert.ok(result.status === 'applied', JSON.stringify(result).slice(0, 900));
  return result.authored as Record<string, unknown>;
}
