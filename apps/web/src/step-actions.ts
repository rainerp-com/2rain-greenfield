import type {
  LinkedActionReviewLine,
  SemanticOperationGateway,
  StepDraft,
} from '../../../packages/runtime/src/semantic-operation-gateway.js';
import type { SemanticQueryGateway } from '../../../packages/runtime/src/semantic-query-gateway.js';
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../../packages/runtime/src/semantic-query-gateway.js';
import type { StepActionKind } from '../../../packages/canonical-model/src/step-catalog.js';
import { escapeHtml } from './html.js';
import { plainRefusalSentence } from './plain-refusals.js';
import {
  readCompiledSurfaceDataBinding,
  type CompiledSurfaceDefinition,
} from './surface-contract.js';
import { loadSurfaceComposition } from './surface-composition.js';
import { timeClockSentence } from './time-clock.js';

/**
 * STEPS-1 (c): what a person reads of an engine action that an action also
 * starts: a sentence, and the draft itself as it will stand, before the yes.
 * The draft is read inside the review's rehearsal through the person's own
 * reads, so a figure they may not see is not shown here either.
 */
export interface StepActionNames {
  readonly kind: StepActionKind;
  /** The button's own label ("Bill lines"). */
  readonly step: string;
  /** What it acts on: "this record", or "Job J-1". */
  readonly target: string;
  /** The record type it drafts ("Customer invoice"), or null. */
  readonly made: string | null;
  readonly typeLabel: string;
}

const minute = (instant: string) =>
  `${instant.slice(0, 10)} ${instant.slice(11, 16)} UTC`;
const cap = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** An engine's own refusal in the page's words; never a key or a code. */
export function stepActionRefusal(
  refusal: unknown,
  names: Pick<StepActionNames, 'kind' | 'step' | 'typeLabel'>,
): string {
  const message = refusal instanceof Error ? refusal.message.trim() : '';
  if (names.kind === 'clockIn' || names.kind === 'clockOut')
    return timeClockSentence(message, {
      name: null,
      typeLabel: names.typeLabel,
    });
  // The slip's own sentences name only lines and slips of its record.
  if (refusal instanceof Error && refusal.name === 'LineStockDraftRefusal')
    return message === 'Unavailable'
      ? `${names.step} is not available here.`
      : message;
  return (
    plainRefusalSentence(refusal) ??
    `${names.step} cannot be done now. Open the record and choose ${names.step} there to see why.`
  );
}

export function stepActionLine(
  line: LinkedActionReviewLine,
  names: StepActionNames,
): string {
  const { step, target, made } = names;
  switch (line.outcome) {
    case 'run':
      break;
    case 'linkEmpty':
      return `This record isn't linked to a ${names.typeLabel.toLowerCase()}.`;
    case 'permission':
      return `You can't use ${step} on ${target}. The whole action waits for somebody who may do every step.`;
    case 'unavailable':
      return `The linked ${names.typeLabel.toLowerCase()} can't be found.`;
    case 'tryAgain':
      return 'Something changed while this was checked; try again.';
    case 'stale':
      return `${cap(target)} changed; check and confirm again.`;
    case 'sameTwice':
      return `Two links of this record name ${target}, and this action would do ${step} on it twice. Change one of the links first.`;
    case 'notOut':
      return `You are not clocked in on ${target}, so there is nothing to clock out of.`;
    default:
      return stepActionRefusal(line.refusal, names);
  }
  const notes = line.notes?.length ? ` ${line.notes.join(' ')}` : '';
  switch (names.kind) {
    case 'makeSlip':
      return `This will also prepare a slip for everything still to be taken for ${target} (${step}). Nothing leaves stock until a person confirms the slip. To take only a part, discard the slip afterwards and choose ${step} on the record.${notes}`;
    case 'makeRecord':
      return `This will also make a ${made ?? 'record'} from ${target} (${step}).${notes}`;
    case 'billLines':
      return `This will also bill the lines of ${target} onto a draft ${made ?? 'invoice'} (${step}). The draft is not issued.${notes}`;
    case 'clockIn':
      return `This will also clock you in on ${target} when you confirm.`;
    case 'clockOut':
      return `This will also clock you out of ${target}${line.clockedInAt ? `, where you are clocked in since ${minute(line.clockedInAt)}` : ''}, without a note. To add a note, clock out on the record instead.`;
  }
}

type Gateways = {
  readonly queryGateway: SemanticQueryGateway;
  readonly operationGateway: SemanticOperationGateway;
};

/**
 * The rehearsal is one transaction, so its reads come one after another; a
 * page's loader asks several at once.
 */
function oneAtATime<T extends object>(gateway: T): T {
  let last: Promise<unknown> = Promise.resolve();
  return new Proxy(gateway, {
    get(target, key) {
      const member: unknown = Reflect.get(target, key, target);
      if (typeof member !== 'function') return member;
      return (...args: unknown[]) => {
        const next = last.then(
          () => Reflect.apply(member, target, args) as unknown,
        );
        last = next.catch(() => undefined);
        return next;
      };
    },
  });
}

/** How many records and lines of a draft the review shows. */
const RECORDS = 5;
const LINES = 60;

/** Reads each draft while the rehearsal has it, and keeps what to show. */
export function stepDraftPages(
  view: RequestRuntimeView,
  surfaces: readonly CompiledSurfaceDefinition[],
  gateways: Gateways,
  company: string,
  typeLabel: (entityId: string) => string,
  /** `reviewPairs` of the confirmation page: label and value, on any screen. */
  pairs: (
    columns: readonly string[],
    rows: readonly (readonly string[])[],
  ) => string,
): {
  readonly describe: (draft: StepDraft) => Promise<void>;
  readonly html: () => string;
  readonly made: ReadonlyMap<string, string>;
} {
  const parts: string[] = [];
  const made = new Map<string, string>();
  const serial = {
    queryGateway: oneAtATime(gateways.queryGateway),
    operationGateway: oneAtATime(gateways.operationGateway),
  };
  const page = (entityId: string) =>
    surfaces.find((surface) => {
      if (surface.surfaceRole !== 'record' || !surface.composition)
        return false;
      try {
        const { query } = readCompiledSurfaceDataBinding(view, surface);
        return query.queryType === 'get' && query.sourceEntityId === entityId;
      } catch {
        return false;
      }
    });
  const describe = async (draft: StepDraft): Promise<void> => {
    if (!draft.entityId) return;
    const label = typeLabel(draft.entityId);
    made.set(draft.stepId, label);
    const surface = page(draft.entityId);
    const hidden = `<p data-step-draft="hidden">You may not read the ${escapeHtml(label)} it drafts, so its lines are not shown here.</p>`;
    if (!surface?.composition) {
      parts.push(hidden);
      return;
    }
    const { composition } = surface;
    const { query } = readCompiledSurfaceDataBinding(view, surface);
    for (const recordId of draft.recordIds.slice(0, RECORDS)) {
      const record = await serial.queryGateway
        .invoke(view, {
          schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
          queryId: query.queryId,
          arguments: {
            includeArchived: false,
            recordId,
            ...(query.legalEntityScope && {
              [query.legalEntityScope.operand.parameterId]:
                query.legalEntityScope.cardinality === 'exactlyOne'
                  ? company
                  : [company],
            }),
          },
        })
        .then((result) => result.records[0] ?? null)
        .catch(() => null);
      if (!record) {
        parts.push(hidden);
        return;
      }
      const lines = composition.children.filter(
        ({ parent }) =>
          parent?.ownership === 'parentScopedChild' &&
          parent.value.source === 'record',
      );
      const data = await loadSurfaceComposition(
        view,
        {
          ...surface,
          composition: { ...composition, actions: [], children: lines },
        },
        record,
        '/',
        company,
        serial as never,
      );
      for (const child of data.children) {
        const columns = child.definition.columns;
        const shown = child.rows.slice(0, LINES);
        parts.push(
          `<section data-step-draft="${escapeHtml(draft.entityId)}"><h2>${escapeHtml(label)}: ${escapeHtml(child.definition.label)}</h2>${
            child.status === 'failed'
              ? '<p>These lines could not be shown. Open the record and use its own button instead.</p>'
              : shown.length
                ? pairs(
                    columns.map((column) => column.label),
                    shown.map(({ cells }) =>
                      columns.map((column) => cells[column.columnId] ?? '—'),
                    ),
                  )
                : '<p>No lines.</p>'
          }${child.rows.length > LINES ? `<p>And ${String(child.rows.length - LINES)} more lines.</p>` : ''}</section>`,
        );
      }
    }
    if (draft.recordIds.length > RECORDS)
      parts.push(
        `<p>And ${String(draft.recordIds.length - RECORDS)} more of ${escapeHtml(label)}.</p>`,
      );
  };
  return { describe, html: () => parts.join(''), made };
}
