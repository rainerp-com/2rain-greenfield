/**
 * SCAN-1: the labels of ticked rows, as one paper of each label the type has. It
 * reads as the person who asks and writes nothing. A row that names a batch or a
 * unit gets the label of its thing with the code of that batch or unit.
 */
import { pinnedRecordCodes } from '../../canonical-model/src/record-codes.js';
import type {
  DocumentGateway,
  LabelledThing,
} from '../../runtime/src/document-gateway.js';
import { labelAddress } from '../../runtime/src/label-address.js';
import type { RecordCodesGateway } from '../../runtime/src/record-codes.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import { TickRefusal, type TickPaper } from '../../runtime/src/tick-engine.js';
import { tickedOnly, type StepEngine } from './step-engines.js';

const NO_NUMBER =
  'It names no batch and no unit by its number, so it has no label of its own.';
const NOT_HERE = 'What it stands for is not here, or you cannot open it.';

export function openLabelsEngine({
  codes,
  documents,
  called,
}: {
  readonly called: NonNullable<StepEngine['called']>;
  readonly codes: Pick<RecordCodesGateway, 'meant'>;
  readonly documents: Pick<
    DocumentGateway,
    'labelPapers' | 'labelsLeftOut'
  > | null;
}): StepEngine {
  /** The type whose label a row of this one gets. */
  const labelled = (view: RequestRuntimeView, entityId: string) =>
    pinnedRecordCodes(view.projections.surface.payload).find((type) =>
      type.parts?.some((part) => part.entityId === entityId),
    )?.entityId ?? entityId;
  return tickedOnly('openLabels', {
    papers: {
      called: ({ view, company }, row) =>
        called(view, { ...row, company, rowId: null }),
      may: async ({ view, company }, entityId) =>
        ((
          await documents?.labelPapers?.(
            view,
            company,
            labelled(view, entityId),
          )
        )?.length ?? 0) > 0,
      async open({ view, company, rows }) {
        const left: { recordId: string; why: TickRefusal }[] = [];
        const byType = new Map<
          string,
          { recordId: string; thing: LabelledThing }[]
        >();
        const seen = new Set<string>();
        for (const { entityId, recordId } of rows) {
          const type = labelled(view, entityId);
          // A label may be of a type without codes; then it is of the record.
          const found =
            type === entityId
              ? { recordId, trackingNumber: null }
              : await codes.meant(view, company, { entityId, recordId });
          if (found === null || found === 'noPart') {
            left.push({
              recordId,
              why: new TickRefusal(found ? NO_NUMBER : NOT_HERE),
            });
            continue;
          }
          const trackingNumber = found.trackingNumber ?? null;
          const key = `${type} ${found.recordId} ${trackingNumber ?? ''}`;
          if (seen.has(key)) {
            left.push({
              recordId,
              why: new TickRefusal(
                'Its batch or unit is on the paper already, by another ticked row.',
              ),
            });
            continue;
          }
          seen.add(key);
          byType.set(type, [
            ...(byType.get(type) ?? []),
            { recordId, thing: { recordId: found.recordId, trackingNumber } },
          ]);
        }
        const papers: TickPaper[] = [];
        for (const [entityId, all] of byType) {
          const offered =
            (await documents?.labelPapers?.(view, company, entityId)) ?? [];
          for (const paper of offered) {
            const out =
              (await documents!.labelsLeftOut?.(
                view,
                {
                  surfaceId: paper.surfaceId,
                  companyId: company,
                  of: all.map(({ thing }) => thing),
                  copies: 1,
                  // Only its length counts here: a long one, so that what is
                  // said to fit does.
                  origin: 'https://a-host-of-some-length.example.com',
                },
                paper.templateId,
              )) ?? new Map<number, string>();
            const on = all.filter((_, at) => !out.has(at));
            for (const [at, sentence] of out)
              left.push({
                recordId: all[at]!.recordId,
                why: new TickRefusal(
                  offered.length > 1 ? `${paper.label}: ${sentence}` : sentence,
                ),
              });
            if (on.length)
              papers.push({
                label: paper.label,
                count: on.length,
                href: labelAddress(
                  paper,
                  company,
                  on.map(({ thing }) => thing),
                ),
              });
          }
        }
        return { papers, left };
      },
    },
  });
}
