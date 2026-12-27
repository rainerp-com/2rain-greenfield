import {
  fileImportRefusal,
  fileImportsOf,
} from '../../../canonical-model/src/file-import.js';
import type { SingleCustomizationPatch } from '../patch.js';
import { type Json, type Outcome, list, refusal } from './shared.js';

/** IMPORT-FILE-1: one name in `fileImports`, added or taken off. No
 * permission, action, field or stored value is written. */
export function applyFileImport(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'declareFileImport' }>,
): Outcome | null {
  const refuse = (sentence: string) =>
    refusal('CUSTOMIZE_FILE_IMPORT_INVALID', sentence);
  const entity = list(authored, 'entities').find(
    (row) => row.entityId === patch.entity,
  );
  if (!entity)
    return refuse(`Choose a record type that is in use (${patch.entity}).`);
  const type = String(entity.label);
  const has = fileImportsOf(authored).includes(patch.entity);
  if (patch.take === has)
    return refuse(
      has
        ? `The list of “${type}” already takes a file of records.`
        : `The list of “${type}” does not take a file of records.`,
    );
  const why = patch.take ? fileImportRefusal(authored, patch.entity) : null;
  if (why)
    return refuse(
      `The list of “${type}” cannot take a file of records, because ${why}.`,
    );
  const all = (authored.fileImports ?? []) as Json[];
  const next = patch.take
    ? [...all, { entityId: patch.entity }]
    : all.filter((row) => row.entityId !== patch.entity);
  if (next.length) authored.fileImports = next;
  else delete authored.fileImports;
  return null;
}
