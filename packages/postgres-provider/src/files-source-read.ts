/** PAY-FILE-1, the reading half of `files-source.ts`. */
import {
  FILES,
  FILES_LIMIT,
  FILES_PROVIDER,
  FILES_SOURCE,
  filesPartOf,
} from '../../canonical-model/src/files-source.js';
import {
  registerEngineSourceReader,
  type EngineRelation,
} from './engine-source-reads.js';
import { allFilesOf, inFileWords, type MadeFile } from './list-files.js';
import { asRuntime } from './record-holds.js';
import { factCatalogs } from './record-facts.js';

registerEngineSourceReader({
  provider: FILES_PROVIDER,
  source: async (at, _sourceId, partIds): Promise<EngineRelation> => {
    const entityIds = new Set(
      factCatalogs(at.view).queries.map((query) =>
        String((query as { sourceEntityId?: unknown }).sourceEntityId),
      ),
    );
    const { company } = at.companies[0]!;
    // What the declaration asked about, less what is kept from this person.
    const fields = new Set(
      (at.view.engines?.sources ?? [])
        .filter(({ sourceId }) => sourceId === FILES_SOURCE)
        .flatMap(({ parts }) => parts)
        .flatMap(({ rests }) => rests.nameFieldIds ?? []),
    );
    const sees = (fieldId: string) =>
      fields.has(fieldId) && !at.hidden.has(fieldId);
    const files = await asRuntime(at.client, async () => {
      const found: MadeFile[] = [];
      for (const entityId of entityIds)
        if (partIds.includes(filesPartOf(entityId)))
          found.push(
            ...(await allFilesOf(
              at.client,
              at.view,
              { entityId, company },
              FILES_LIMIT,
              sees,
            )),
          );
      return found;
    });
    // The database gives at most the limit of each type.
    if (files.length >= FILES_LIMIT) return { kind: 'tooMany' };
    return {
      kind: 'rows',
      rows: files.map((file) => ({
        rowId: file.fileId,
        values: {
          [FILES.name]: `${file.viewLabel} ${file.number}`,
          [FILES.view]: file.viewLabel,
          [FILES.number]: file.number,
          [FILES.day]: file.day,
          [FILES.records]: file.records === null ? null : String(file.records),
          [FILES.sums]: inFileWords(file).join(', ') || null,
          [FILES.made]: file.madeAt,
          [FILES.by]: file.by,
          [FILES.counts]: String(file.takenBack === null),
          [FILES.back]: file.takenBack?.moment ?? null,
          [FILES.backBy]: file.takenBack?.by ?? null,
          [FILES.reason]: file.takenBack?.reason ?? null,
        },
      })),
    };
  },
});
