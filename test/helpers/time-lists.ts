/**
 * SOURCES-MORE-1: the lists of clocked time as part of a design. It opens no
 * database, so a unit test may use a fixture that has them.
 */
import assert from 'node:assert/strict';

import { TIME_SOURCES } from '../../packages/canonical-model/src/index.js';
import {
  applyCustomizationPatches,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { readyList } from './source-lists.js';

type Row = Record<string, unknown>;

/** A design with the ready lists of clocked time, as one press adds each. */
export const withTimeLists = (
  authored: Row,
  sources: readonly (keyof typeof TIME_SOURCES)[] = ['entries', 'shifts'],
): Row => {
  let design = authored;
  for (const source of sources) {
    const made = applyCustomizationPatches(design, [
      readyList(TIME_SOURCES[source])(design) as unknown as CustomizationPatch,
    ]);
    assert.ok(made.status === 'applied', JSON.stringify(made));
    design = made.authored as Row;
  }
  return { ...design, package: authored.package };
};
