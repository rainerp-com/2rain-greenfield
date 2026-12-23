import {
  billButtonsOf,
  billStop,
  stageFieldOf,
} from '../../../packages/runtime/src/bill-stages.js';
import type { UnbilledLines } from '../../../packages/canonical-model/src/bill-stages.js';
import type { DocumentGenerationDeclaration } from '../../../packages/canonical-model/src/document-generation-schema.js';
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';
import { parsePinnedOperationCatalog } from '../../../packages/runtime/src/semantic-operation-gateway.js';
import type { SemanticRecordDto } from '../../../packages/runtime/src/semantic-query-gateway.js';

export type UnbilledLinesGateway = (
  view: RequestRuntimeView,
  company: string,
  button: DocumentGenerationDeclaration,
  recordId: string,
) => Promise<UnbilledLines>;

type Page = Pick<SemanticRecordDto, 'entityId' | 'values'>;
/** The stage as this person reads it; undefined when they may not. */
function stageOf(view: RequestRuntimeView, record: Page) {
  const field = stageFieldOf(view, record.entityId);
  const value = field === undefined ? undefined : record.values[field];
  return typeof value === 'string' ? value : undefined;
}

/**
 * BILL-LINES-STAGE-1: what the page and the confirmation of a billing button
 * say while the record is in a stage it is not billed in: the sentence of the
 * press itself. The buttons are the ones this person is offered.
 */
export function billStopSentences(
  view: RequestRuntimeView,
  record: Page,
  label: string,
  offered: (operationId: string) => boolean,
): readonly string[] {
  const stage = stageOf(view, record);
  if (stage === undefined) return [];
  return [
    ...new Set(
      billButtonsOf(view, record.entityId)
        .filter((button) => offered(button.operationId))
        .flatMap(
          (button) =>
            billStop(view, button, stage)?.sentence(`This ${label}`) ?? [],
        ),
    ),
  ];
}

/**
 * Before a person confirms a move from a stage a record is billed in to one
 * from which it never is again: what is not billed yet. Nothing is said when
 * nothing is lost; an amount only to a person who may read it. It warns and
 * never refuses.
 */
export async function moveBillStopWarning(
  view: RequestRuntimeView,
  unbilled: UnbilledLinesGateway | undefined,
  move: {
    readonly entityId: string;
    readonly operationId: string | undefined;
    readonly recordId: string | undefined;
    readonly company: string | undefined;
  },
): Promise<string | undefined> {
  const effect = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  ).find(
    (o) => o.lifecycle === 'active' && o.operationId === move.operationId,
  )?.effect;
  if (
    effect?.kind !== 'transitionStateEffect' ||
    effect.entity.targetId !== move.entityId
  )
    return undefined;
  const said: string[] = [];
  for (const button of billButtonsOf(view, move.entityId)) {
    const here = billStop(view, button, effect.fromStateId);
    if (here?.deadEnd || !billStop(view, button, effect.toStateId)?.deadEnd)
      continue;
    const target = button.target as {
      readonly lines?: { readonly kind?: string };
    };
    const time = target.lines?.kind === 'time';
    const open: UnbilledLines =
      !time && unbilled && move.recordId && move.company
        ? await unbilled(view, move.company, button, move.recordId)
        : { status: 'withheld' };
    if (open.status === 'none') continue;
    const name = `“${button.label}”`;
    said.push(
      `${open.status === 'open' ? `Not billed yet: ${open.amount} before tax. ` : ''}` +
        `After this ${name} bills nothing more for this record${time ? ', time clocked on it included' : ''}. ` +
        (here ? '' : `Press ${name} first if something is still owed.`),
    );
  }
  return said.length
    ? `${said.map((s) => s.trim()).join(' ')} You can still confirm.`
    : undefined;
}

/**
 * Before a person issues a draft: the records it bills that are in a stage
 * they are not billed in. `ended`: they were cancelled after it was drafted,
 * and the draft can still be issued. `why`: said when Issue is refused. Only
 * a record this person may open is named.
 */
export function stoppedSources(
  view: RequestRuntimeView,
  documentEntityId: string,
  sources: readonly {
    readonly entityId: string;
    readonly record: SemanticRecordDto | null;
    readonly name: string;
  }[],
): { readonly ended?: string; readonly why?: string } {
  const stops = sources.flatMap(({ entityId, record, name }) => {
    const stage = record ? stageOf(view, record) : undefined;
    if (stage === undefined) return [];
    const stop = billButtonsOf(view, entityId)
      .filter(
        ({ target }) =>
          target.kind === 'bill' &&
          target.documentEntityId === documentEntityId,
      )
      .map((button) => billStop(view, button, stage))
      .find((found) => found !== null);
    return stop ? [{ stop, name }] : [];
  });
  const ended = stops.filter(({ stop }) => stop.ended);
  return {
    ...(ended.length && {
      ended: `${ended.map(({ stop, name }) => stop.stageOnly(name)).join(' ')} This draft was made before that. Issue it only if the customer still owes it.`,
    }),
    ...(stops.length && {
      why: stops.map(({ stop, name }) => stop.sentence(name)).join(' '),
    }),
  };
}
