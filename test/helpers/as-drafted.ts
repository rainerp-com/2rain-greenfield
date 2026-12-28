/**
 * IMPORT-BOOKS-1: a change as the form and the assistant draft it on a design:
 * what it brings along (a page for rows, the names of its columns) is written
 * into it here, and applying it only copies that.
 */
import assert from 'node:assert/strict';
import { budgetKind } from '../../packages/customization/src/change-kinds/declare-budget.js';
import {
  fileImportKind,
  fileImportOffers,
} from '../../packages/customization/src/change-kinds/declare-file-import.js';
import { changeKindMembers } from '../../packages/customization/src/change-kinds/builder.js';
import { openingBillsKind } from '../../packages/customization/src/change-kinds/opening-bills.js';
import { openingBillsOffers } from '../../packages/customization/src/apply/opening-bills.js';

type Json = Record<string, unknown>;
export function asDrafted(definition: Json, input: Json): Json {
  const kind = [budgetKind, fileImportKind, openingBillsKind].find(
    (one) => one.kind === input.kind,
  );
  assert.ok(kind, String(input.kind));
  const members = changeKindMembers(kind as never, input, {
    openingBillsOffers: openingBillsOffers(definition),
    fileImportOffers: fileImportOffers(definition),
  } as never);
  assert.equal(members.length, 1);
  return members[0] as Json;
}
