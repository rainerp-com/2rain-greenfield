/**
 * BULK-1: the button with which an owner of the business stops a change to many
 * records, put on the page of a company as Customize does it.
 */
import assert from 'node:assert/strict';

import type { LayoutDefinition } from '../../packages/canonical-model/src/layout.js';
import { allPopupOptions } from '../../packages/canonical-model/src/popup-actions.js';
import {
  popupCommand,
  popupOptionId,
} from '../../packages/customization/src/popup-revision.js';
import { COMPANY_PAGE } from './not-an-owner.js';

export const STOP_CHANGE = 'Stop it';

export function stopChangeButton(authored: unknown) {
  const offered = allPopupOptions(authored as LayoutDefinition).filter(
    ({ engine }) => engine?.kind === 'stopBulkJob',
  );
  assert.deepEqual(
    offered.map(({ surface }) => surface),
    [COMPANY_PAGE],
    'it is offered on the page of a company and nowhere else',
  );
  return popupCommand(offered, {
    option: popupOptionId(offered[0]!),
    inputs: [],
    label: STOP_CHANGE,
  });
}
