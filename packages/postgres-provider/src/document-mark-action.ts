/**
 * MARK-SENT-1 behind the catalogue since BUTTON-ACTS-2: a person says that a
 * paper was sent, or that it was not after all. The application sends nothing
 * here. The write is that of the two operations every document that can be
 * issued has, with the right to issue it and one yes; the database decides
 * again behind the document's lock, and refuses a second mark (0243).
 */
import {
  DOCUMENT_SEND_REFUSALS,
  DOCUMENT_SEND_WAYS,
  DocumentNotSentArguments,
  documentSendNamed,
  DocumentSentArguments,
  isDocumentSendWay,
  sendIsShown,
} from '../../canonical-model/src/document-send.js';
import type { CompanyCivilDays } from '../../runtime/src/civil-date.js';
import {
  documentDay,
  howSent,
  NO_SENDING,
  sendingState,
  sendOperation,
  standingSend,
  takenBackWords,
} from '../../runtime/src/document-send-words.js';
import { personFacingRefusal } from '../../runtime/src/refusal-sentences.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import {
  SEMANTIC_OPERATION_REQUEST_VERSION,
  type SemanticOperationGateway,
  type SemanticOperationMediationAuthority,
} from '../../runtime/src/semantic-operation-gateway.js';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import { designWords } from './design-words.js';
import type { DocumentSendReader } from './document-send.js';
import { readRecordLabels } from './record-labels.js';
import type {
  FormReceipts,
  StepAnswers,
  StepDone,
  StepEngine,
  StepPart,
  StepRefused,
  StepThing,
} from './step-engines.js';
import { stepRecord } from './step-record.js';

const said = (code: string): StepRefused => ({
  kind: 'refused',
  reason: 'said',
  sentence: DOCUMENT_SEND_REFUSALS[code]!,
});

export function documentMarkEngine(
  act: 'markSent' | 'takeBackSent',
  options: {
    readonly operationGateway: Pick<
      SemanticOperationGateway,
      'invoke' | 'previewTaskEligibility'
    >;
    readonly mediation: SemanticOperationMediationAuthority;
    readonly queryGateway: Pick<SemanticQueryGateway, 'invoke'>;
    readonly receipts: FormReceipts;
    readonly sends: DocumentSendReader;
    readonly companyCivilDays: (
      view: RequestRuntimeView,
      company: string,
      instant: Date,
      offsets: readonly number[],
    ) => Promise<CompanyCivilDays>;
  },
): StepEngine {
  const { mediation, operationGateway, queryGateway } = options;
  const operationOf = (view: RequestRuntimeView, thing: StepThing) =>
    sendOperation(
      view,
      thing.entityId!,
      act === 'markSent' ? 'sent' : 'notSent',
    );

  /** The paper and what was recorded of it, as this person may read both. */
  const paperOf = async (view: RequestRuntimeView, thing: StepThing) => {
    const operation = operationOf(view, thing);
    if (!operation || !thing.company) return null;
    const record = await stepRecord(queryGateway, view, thing);
    if (!record) return null;
    const sending =
      (
        await options.sends(
          view,
          thing.entityId!,
          [thing.company],
          [record.recordId],
        )
      ).get(record.recordId) ?? NO_SENDING;
    return {
      operation,
      record,
      sending,
      state: sendingState(operation.documentSend, record),
      now: standingSend(sending.sends),
    };
  };
  type Paper = NonNullable<Awaited<ReturnType<typeof paperOf>>>;
  /** Why nothing is to be done on it; null: go on. */
  const stops = ({ state, now }: Paper): StepRefused | null => {
    if (act === 'takeBackSent')
      return !now
        ? said('openItem.sendNone')
        : sendIsShown(now)
          ? null
          : said('openItem.sendNotShown');
    if (now) return said('openItem.sendAlready');
    return state === 'issued'
      ? null
      : said(state === 'void' ? 'openItem.sendVoid' : 'openItem.sendDraft');
  };

  const read = async (
    view: RequestRuntimeView,
    thing: StepThing,
    answers: StepAnswers,
    { filled }: { readonly filled: boolean },
  ): ReturnType<StepEngine['read']> => {
    const paper = await paperOf(view, thing);
    if (!paper) return { kind: 'refused', reason: 'notFound' };
    const stopped = stops(paper);
    if (stopped) return stopped;
    const { operation, record, now } = paper;
    const company = thing.company!;
    const about: StepPart = {
      kind: 'facts',
      rows: [
        {
          label: designWords(view, thing.entityId!).own,
          value: {
            entityId: thing.entityId!,
            recordId: record.recordId,
            label: (
              await readRecordLabels(
                queryGateway,
                view,
                thing.entityId!,
                [record.recordId],
                company,
                true,
              )
            ).get(record.recordId)!,
          },
        },
        ...(now && sendIsShown(now)
          ? [{ label: 'Recorded now', value: takenBackWords(now) }]
          : []),
      ],
    };
    const instant = new Date();
    const own =
      act === 'markSent'
        ? await options.companyCivilDays(view, company, instant, [0]).then(
            (days) => days.get(0)?.day,
            () => undefined,
          )
        : undefined;
    const dated = documentDay(operation.documentSend, record);
    const parsed =
      act === 'markSent'
        ? DocumentSentArguments.safeParse({
            sentOn: answers.sentOn,
            way: answers.way,
            sentTo: answers.sentTo,
          })
        : DocumentNotSentArguments.safeParse({
            reason: answers.reason,
            ...(now && sendIsShown(now) && documentSendNamed(now)),
          });
    const day = answers.sentOn ?? '';
    const wrong = !filled
      ? null
      : !parsed.success
        ? 'openItem.sendInput'
        : act !== 'markSent'
          ? null
          : dated && day < dated
            ? 'openItem.sendBeforeDocument'
            : own && day > own
              ? 'openItem.sendFuture'
              : null;
    if (!filled || wrong || !parsed.success)
      return {
        kind: 'ask',
        parts: [about],
        starts: own ? { sentOn: own } : {},
        choices:
          act === 'markSent'
            ? {
                way: Object.entries(DOCUMENT_SEND_WAYS).map(([id, label]) => ({
                  id,
                  label,
                })),
              }
            : {},
        hints:
          act !== 'markSent'
            ? []
            : [
                'The app does not send it for you. Send it, then say here how it went.',
                ...(own
                  ? []
                  : [
                      {
                        ask: 'sentOn',
                        says: `This company’s own day is not known here (it may have no business calendar yet), so enter the day yourself. By UTC it is ${instant.toISOString().slice(0, 10)} now; where you are it may be another day.`,
                      },
                    ]),
              ],
        problem: wrong ? DOCUMENT_SEND_REFUSALS[wrong]! : null,
      };
    const input = {
      recordId: record.recordId,
      expectedRevision: record.revision,
      arguments: { ...parsed.data },
    };
    const { sentOn, way, sentTo } = answers;
    return {
      kind: 'review',
      parts: [
        about,
        {
          kind: 'changes',
          rows: [
            act === 'markSent'
              ? {
                  label: 'Sent',
                  now: 'Not recorded',
                  becomes: `${sentOn!}, ${isDocumentSendWay(way) ? howSent({ way }) : ''}, to ${sentTo!.trim()}`,
                }
              : {
                  label: 'Sent',
                  now: 'Recorded as sent',
                  becomes: 'Not sent',
                },
            ...(act === 'takeBackSent'
              ? [
                  {
                    label: 'Why it was not sent',
                    now: '',
                    becomes: answers.reason!.trim(),
                  },
                ]
              : []),
          ],
        },
        {
          kind: 'follows',
          sentences: [
            act === 'markSent'
              ? 'The app sends nothing itself: this only records what you did.'
              : 'What was recorded before stays in its history, with your name and the reason.',
          ],
        },
      ],
      // The version of the paper, and the send that is taken back in the very
      // words that were read; the write compares both behind its lock.
      agreed: { operation: operation.operationId, input },
      locks: null,
      proof: () =>
        mediation.issueOrdinaryGrant(view, operation.operationId, input),
      run: async ({ proof, requestKey }): Promise<StepDone | StepRefused> => {
        if (proof === null) return { kind: 'refused', reason: 'changed' };
        try {
          const done = await operationGateway.invoke(
            view,
            {
              schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
              operationId: operation.operationId,
              input,
              confirmationGrant: proof,
              idempotencyKey: requestKey,
            },
            mediation.issueInvocation(view, 'UI', company),
          );
          return done.outcome === 'succeeded'
            ? { kind: 'done', says: [DONE] }
            : { kind: 'refused', reason: 'unavailable' };
        } catch (error) {
          const refusal = personFacingRefusal(error);
          if (!refusal) throw error;
          return {
            kind: 'refused',
            reason: 'said',
            sentence: refusal.sentence,
          };
        }
      },
    };
  };
  const DONE =
    act === 'markSent'
      ? 'It was recorded as sent.'
      : 'It was recorded as not sent after all.';

  return Object.freeze({
    kind: act,
    may: async (view: RequestRuntimeView, thing: StepThing) => {
      const operation = operationOf(view, thing);
      return (
        !!operation &&
        (await operationGateway.previewTaskEligibility(
          view,
          [operation.operationId],
          thing.company,
        )) === 'eligible'
      );
    },
    there: async (view: RequestRuntimeView, thing: StepThing) => {
      const paper = await paperOf(view, thing);
      return paper && !stops(paper) ? {} : null;
    },
    read,
    did: async (
      view: RequestRuntimeView,
      thing: StepThing,
      requestKey: string,
    ): Promise<StepDone | null> => {
      const operation = operationOf(view, thing);
      return operation &&
        (await options.receipts(view, [operation.operationId], requestKey))
        ? { kind: 'done', says: [DONE] }
        : null;
    },
  });
}
