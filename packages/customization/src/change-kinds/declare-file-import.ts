import { z } from 'zod';
import {
  fileImportRefusal,
  fileImportsOf,
} from '../../../canonical-model/src/file-import.js';
import { applyFileImport } from '../apply/declare-file-import.js';
import { defineChangeKind } from './descriptor.js';
import { draftId } from './draft-ids.js';

/** A record type a file can fill, and whether its list takes one. */
export interface FileImportOffer {
  readonly entityId: string;
  readonly label: string;
  readonly taken: boolean;
}

/** The persisted member (and the drafter input: the model emits it as is). */
export const FileImportPatch = z.strictObject({
  kind: z.literal('declareFileImport'),
  entity: draftId,
  take: z.boolean(),
});

type Row = Record<string, unknown>;
export function fileImportOffers(
  definition: Readonly<Record<string, unknown>>,
): FileImportOffer[] {
  const taken = fileImportsOf(definition);
  return ((definition.entities ?? []) as readonly Row[])
    .map((entity) => ({
      entityId: String(entity.entityId),
      label: String(entity.label),
      taken: taken.includes(String(entity.entityId)),
    }))
    .filter(
      (one) =>
        one.taken || fileImportRefusal(definition, one.entityId) === null,
    )
    .sort((left, right) => left.label.localeCompare(right.label));
}

/** What the approver reads for each type whose page comes or goes. */
export function fileImportSentences(
  from: Readonly<Row>,
  to: Readonly<Row>,
): string[] {
  const before = fileImportsOf(from);
  const after = fileImportsOf(to);
  const label = (def: Readonly<Row>, id: string) =>
    String(
      ((def.entities ?? []) as readonly Row[]).find((e) => e.entityId === id)
        ?.label ?? id,
    );
  return [
    ...after
      .filter((id) => !before.includes(id))
      .map(
        (id) =>
          `The list of “${label(to, id)}” takes a file of records: whoever may add one of them by hand can add up to 100 from one file, after reading what the file holds. Rows that are wrong are not added; they come back as a file with the reason. For amounts the person says the currency, and nothing is converted. Whoever may also archive these records can take an import back in one press: a record that something uses, or that somebody changed since, stays and is named. The page of each record names the file it came from, who brought it in and when. Nothing is posted, issued, signed or sent by it.`,
      ),
    ...before
      .filter((id) => !after.includes(id))
      .map(
        (id) =>
          `The list of “${label(from, id)}” no longer takes a file of records. The records stay; which file they came from stays stored and is no longer shown.`,
      ),
  ];
}

/** IMPORT-FILE-1 descriptor: one schema for the form and the drafter. */
export const fileImportKind = defineChangeKind({
  kind: 'declareFileImport',
  upgrade: true,
  refusal: {
    code: 'CUSTOMIZE_FILE_IMPORT_INVALID',
    repairable: true,
    rules: [
      'declareFileImport names a listed record type; take true lets its list take a file of records, take false takes that off. Lines, and types whose records are issued, signed, posted or counted, are not listed. It is refused when it changes nothing.',
    ],
  },
  replayEntity: (patch) => patch.entity,
  targets: { key: 'fileImportOffers', offers: fileImportOffers },
  apply: (authored, patch) => applyFileImport(authored, patch),
  drafter: {
    input: FileImportPatch,
    guidance:
      'Use declareFileImport when people must bring many records of one type in from a spreadsheet or CSV file. For example an old customer list, a parts list, the places of a warehouse. The list of the type then has “Import from a file”. Whoever may add one record by hand may use it. Take false takes the page off. Publishing adds no permissions and changes no record.',
    examples: [
      {
        kind: 'declareFileImport',
        entity: 'northstar.app:entity.custom_example',
        take: true,
      },
    ],
  },
  builder: {
    // The Customize page asks for the heading without a name.
    reviewLabel: (label) =>
      label ? `Records from a file: “${label}”` : 'Records from a file',
    fields: [],
    offerInput: (offer) => ({
      entity: (offer as FileImportOffer).entityId,
      take: !(offer as FileImportOffer).taken,
    }),
    offerLabel: (offer) =>
      (offer as FileImportOffer).taken
        ? `${(offer as FileImportOffer).label}: its list no longer takes a file`
        : `${(offer as FileImportOffer).label}: its list takes a file of records`,
    listed: true,
  },
});
