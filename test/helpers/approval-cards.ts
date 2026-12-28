/**
 * SOURCES-MORE-1: what whoever decides reads before the yes, as the act beside a
 * row of a list draws it, and which of the two answers they are offered. The
 * tests of the page "Record approvals", which is a list now, ask it here.
 */
import { stepPage } from '../../apps/web/src/step-button.js';
import type { ComposedApplicationRuntime } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import type { StepAnswer } from '../../packages/postgres-provider/src/step-engines.js';
import type { RequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';

type Runtime = Pick<ComposedApplicationRuntime, 'engines' | 'recordApprovals'>;

export async function answerCard(
  runtime: Runtime,
  view: RequestRuntimeView,
  approvalId: string,
  company: string,
): Promise<{
  /** Both forms as a page writes them, and why one of them is not offered. */
  readonly html: string;
  readonly approve: boolean;
  readonly sendBack: boolean;
}> {
  const read = async (kind: 'approveRequest' | 'sendBackRequest') => {
    const engine = runtime.engines.of(kind)!;
    const thing = {
      entityId: null,
      company,
      recordId: null,
      rowId: approvalId,
    };
    const button = {
      actionId: kind,
      label: kind,
      title: kind,
      yes: kind,
      place: 'row',
    };
    const seen = (await engine.may(view, thing, {}))
      ? await engine.read(view, thing, {}, { filled: false, search: {} })
      : ({ kind: 'refused', reason: 'notAllowed', sentence: '' } as const);
    let answer: StepAnswer;
    if (seen.kind === 'ask') {
      // The way to another act belongs to a button a company placed.
      const { instead, closed, ...shown } = seen;
      void [instead, closed];
      answer = { ...shown, button, asks: [], hints: [] };
    } else
      answer = {
        kind: 'refused',
        button,
        reason: seen.kind,
        sentence: seen.kind === 'refused' ? (seen.sentence ?? seen.reason) : '',
      };
    return {
      offered: seen.kind === 'ask',
      html: stepPage(
        answer,
        { rowId: approvalId, answers: {}, search: {} },
        { url: '/', link: () => null, changes: () => [], requestKey: '' },
      ).html.replaceAll('&#39;', "'"),
    };
  };
  const [yes, no] = [
    await read('approveRequest'),
    await read('sendBackRequest'),
  ];
  return {
    html: yes.html + no.html,
    approve: yes.offered,
    sendBack: no.offered,
  };
}

/** The same of everything that waits for this person. */
export const answerCards = async (
  runtime: Runtime,
  view: RequestRuntimeView,
): Promise<string> =>
  (
    await Promise.all(
      (await runtime.recordApprovals.worklist(view)).map(
        async ({ approvalId, companyId }) =>
          (await answerCard(runtime, view, approvalId, companyId!)).html,
      ),
    )
  ).join('');
