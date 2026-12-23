import {
  BY_HAND,
  billButtonsOf,
  billStop,
  issueStagesOf,
  stageFieldOf,
  stageRoute,
} from '../../../packages/runtime/src/bill-stages.js';
import type {
  DraftSource,
  LimitedDraft,
  UnbilledLines,
} from '../../../packages/canonical-model/src/bill-stages.js';
import type { DocumentGenerationDeclaration } from '../../../packages/canonical-model/src/document-generation-schema.js';
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';
import { parsePinnedOperationCatalog } from '../../../packages/runtime/src/semantic-operation-gateway.js';
import type { SemanticRecordDto } from '../../../packages/runtime/src/semantic-query-gateway.js';

export interface UnbilledLinesGateway {
  lines(
    view: RequestRuntimeView,
    company: string,
    button: DocumentGenerationDeclaration,
    recordId: string,
  ): Promise<UnbilledLines>;
  drafts(
    view: RequestRuntimeView,
    company: string,
    record: { readonly entityId: string; readonly recordId: string },
  ): Promise<readonly LimitedDraft[]>;
  sources(
    view: RequestRuntimeView,
    company: string,
    invoiceId: string,
  ): Promise<readonly DraftSource[]>;
}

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
  const buttons = billButtonsOf(view, record.entityId).filter((button) =>
    offered(button.operationId),
  );
  if (!buttons.length) return [];
  const stage = stageOf(view, record);
  if (stage === undefined) return [];
  return [
    ...new Set(
      buttons.flatMap(
        (button) =>
          billStop(view, button, stage)?.sentence(`This ${label}`) ?? [],
      ),
    ),
  ];
}

/**
 * Before a person confirms a move: everything it makes impossible to bill.
 * What no button has billed yet, when the move ends their billing for good;
 * and a draft of this record that can no longer be issued after it, because
 * its lines are held to stages the owner chose. Nothing is said when nothing
 * is lost; a number or an amount only to a person who may read it. It advises
 * only what works, warns and never refuses.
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
  const { entityId, recordId, company } = move;
  const effect = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  ).find(
    (o) => o.lifecycle === 'active' && o.operationId === move.operationId,
  )?.effect;
  if (
    effect?.kind !== 'transitionStateEffect' ||
    effect.entity.targetId !== entityId
  )
    return undefined;
  const { fromStateId: from, toStateId: to } = effect;
  const said: string[] = [];
  const buttons = billButtonsOf(view, entityId);
  for (const button of buttons) {
    const here = billStop(view, button, from);
    if (here?.deadEnd || !billStop(view, button, to)?.deadEnd) continue;
    const target = button.target as {
      readonly lines?: { readonly kind?: string };
    };
    const time = target.lines?.kind === 'time';
    const open: UnbilledLines =
      !time && unbilled && recordId && company
        ? await unbilled.lines(view, company, button, recordId)
        : { status: 'withheld' };
    if (open.status === 'none') continue;
    const name = `“${button.label}”`;
    const limit = issueStagesOf(button);
    said.push(
      `${open.status === 'open' ? `Not billed yet: ${open.amount} before tax. ` : ''}` +
        `After this ${name} bills nothing more for this record${time ? ', time clocked on it included' : ''}. ` +
        (here
          ? ''
          : limit && !limit.includes(to)
            ? `Press ${name} and issue the invoice first if something is still owed.`
            : `Press ${name} first if something is still owed.`),
    );
  }
  if (unbilled && recordId && company) {
    const drafts = await unbilled
      .drafts(view, company, { entityId, recordId })
      .catch(() => null);
    for (const { states, shown } of drafts ?? []) {
      if (states.includes(to)) continue;
      const before = stageRoute(view, entityId, from, states).way;
      const after = stageRoute(view, entityId, to, states);
      // It could not be issued before this move either.
      if (!before || (before.length && after.way)) continue;
      const first = before.length
        ? `Press ${before.join(', then ')} and issue it first`
        : 'Issue it first';
      said.push(
        (shown === 'withheld'
          ? 'This record is on a draft invoice that is not issued yet. '
          : `${shown.amount} before tax is on ${
              shown.number
                ? `the draft invoice “${shown.number}”`
                : 'a draft invoice without a number yet'
            }, not issued. `) +
          (after.way
            ? `${first}: after this it cannot be issued until this record is ${after.names} again.`
            : `${first}: after this it can never be issued.`),
      );
    }
    // Never silent about a draft that could not be looked for.
    if (
      !drafts &&
      buttons.some((button) => {
        const limit = issueStagesOf(button);
        return limit?.length && !limit.includes(to);
      })
    )
      said.push(
        'Whether a draft invoice of this record still waits to be issued could not be looked up. Check that first: after this it could not be issued.',
      );
  }
  return said.length
    ? `${said.map((s) => s.trim()).join(' ')} You can still confirm.`
    : undefined;
}

/**
 * Before a person issues a draft, and when Issue is refused: the records it
 * bills that are in a stage they are not billed in now, named with why. Asked
 * of what stands on this draft alone: the stages stored with its own lines,
 * as Issue compares them, and the button that drafted them; never of another
 * button of the same record. One cancelled after it was drafted can still be
 * issued when nothing holds it. A record this person may not open is not
 * named, nor its stage.
 */
export function stoppedSources(
  view: RequestRuntimeView,
  sources: readonly (DraftSource & {
    /** Null when this person may not open the record. */
    readonly name: string | null;
  })[],
): string | undefined {
  const ended: string[] = [];
  const held: string[] = [];
  const never: string[] = [];
  for (const { entityId, stage, parts, name } of sources) {
    const buttons = billButtonsOf(view, entityId);
    const by = (operationId: string | null) =>
      buttons.find((button) => button.operationId === operationId);
    const blocked = parts.filter(
      ({ states }) => states && !states.includes(stage ?? ''),
    );
    if (blocked.length) {
      if (name === null) {
        held.push(
          'A record this bills, which is not shown to you, is not in a stage in which this draft can be issued.',
        );
        continue;
      }
      // One stage has to suit every line of the record on this draft.
      const limits = parts.flatMap(({ states }) => (states ? [states] : []));
      const { is, names, way } = stageRoute(
        view,
        entityId,
        stage,
        limits[0]!.filter((state) =>
          limits.every((states) => states.includes(state)),
        ),
      );
      const time = blocked.every(
        ({ operationId }) =>
          (
            by(operationId)?.target as
              { readonly lines?: { readonly kind?: string } } | undefined
          )?.lines?.kind === 'time',
      );
      if (way)
        held.push(
          `${name} is ${is}; bill ${time ? 'its time' : 'it'} once it is ${names}. Press ${way.join(', then ')} first.`,
        );
      else never.push(`${name} is ${is}.`);
      continue;
    }
    const stop = parts
      .filter(({ states }) => !states)
      .flatMap(({ operationId }) => {
        const button = by(operationId);
        const found = button && billStop(view, button, stage);
        return found?.ended ? [found] : [];
      })[0];
    if (stop)
      ended.push(
        name === null
          ? 'A record this bills, which is not shown to you, is not billed any more.'
          : stop.stageOnly(name),
      );
  }
  return (
    [
      ...ended,
      // Said only of a draft that can still be issued.
      ...(ended.length && !held.length && !never.length
        ? [
            'This draft was made before that. Issue it only if the customer still owes it.',
          ]
        : []),
      ...never,
      ...(never.length
        ? [`This draft can no longer be issued. ${BY_HAND}`]
        : []),
      ...held,
      ...(held.length && !never.length
        ? ['This draft cannot be issued before that.']
        : []),
    ].join(' ') || undefined
  );
}
