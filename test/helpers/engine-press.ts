/**
 * BUTTON-ACTS-1: presses a company's own button of an engine's act, as a
 * person does: the button on its page, the form, the review, the yes. By HTTP
 * (`engineHttp`), or through the gateway the pages use (`engineGateway`).
 * Nothing here knows an engine; `numbersOf` only reads its words back.
 */
import { randomUUID } from 'node:crypto';

import type { StepEngineKind } from '../../packages/canonical-model/src/step-catalog.js';
import type { ComposedApplicationRuntime } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import type {
  StepAnswer,
  StepPart,
  StepPress,
} from '../../packages/postgres-provider/src/step-engines.js';
import type { RequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';

export const N = 'northstar.app:';
/** The ID of a button the change that turns an engine on writes. */
export const placedButton = (
  action: StepEngineKind,
  type: string,
  page: 'list' | 'detail',
): string =>
  `${N}action.custom_${action.replace(/[A-Z]/gu, (c) => `_${c.toLowerCase()}`)}_${type}_${page}`;

const decoded = (value: string) =>
  value
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&');

/** What the form of that mark would send; empty where there is none. */
export const engineForm = (
  html: string,
  mark: 'ask' | 'review' | 'go-on' | 'same-yes',
): Record<string, string> => {
  const form = new RegExp(
    `<form method="post" data-step-${mark}[^>]*>.*?</form>`,
    'su',
  ).exec(html)?.[0];
  return Object.fromEntries(
    [
      ...(form ?? '').matchAll(
        /<input [^>]*?name="([^"]+)"[^>]*? value="([^"]*)"/gu,
      ),
    ].map(([, name, value]) => [name!, decoded(value!)]),
  );
};

export function engineHttp(
  baseUrl: string,
  headers: Readonly<Record<string, string>>,
) {
  const post = async (
    path: string,
    body: Readonly<Record<string, string>>,
    origin = new URL(baseUrl).origin,
  ) => {
    const answer = await fetch(new URL(path, baseUrl), {
      method: 'POST',
      redirect: 'manual',
      headers: {
        ...headers,
        origin,
        'content-type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams(body).toString(),
    });
    return { status: answer.status, html: await answer.text() };
  };
  return {
    post,
    /** Presses the button; `on` is the time entry it stands beside. */
    open: (path: string, actionId: string, on?: string) =>
      post(path, { stepButton: actionId, ...(on && { stepRow: on }) }),
    /** The review of what was filled in. */
    review: (
      path: string,
      actionId: string,
      typed: Readonly<Record<string, string>>,
      on?: string,
    ) =>
      post(path, {
        stepButton: actionId,
        ...(on && { stepRow: on }),
        stepStage: 'review',
        ...Object.fromEntries(
          Object.entries(typed).map(([id, value]) => [`ask:${id}`, value]),
        ),
      }),
  };
}

/** What a page answers to a form that is sent to it. */
export interface PageAnswer {
  readonly status: number;
  readonly html: string;
}
/** A button of a record's page, whoever sends its forms: filled in, read, and
 * given its yes. Without a review the answer is that of the form. */
export async function pressOnPage<A extends PageAnswer>(
  send: (form: Readonly<Record<string, string>>) => Promise<A>,
  actionId: string,
  answers: Readonly<Record<string, string>>,
): Promise<{ readonly asked: A; readonly done: A }> {
  const asked = await send({
    stepButton: actionId,
    stepStage: 'review',
    ...Object.fromEntries(
      Object.entries(answers).map(([id, value]) => [`ask:${id}`, value]),
    ),
  });
  const form = engineForm(asked.html, 'review');
  return { asked, done: form.stepDigest ? await send(form) : asked };
}

/** A list's own button, pressed over HTTP: what it says and what it does. */
export function listPress(
  baseUrl: string,
  headers: Readonly<Record<string, string>>,
  type: string,
  company: string | null,
  action: StepEngineKind = 'giveNumbers',
) {
  const http = engineHttp(baseUrl, headers);
  const path = `/?${new URLSearchParams({
    surface: `${N}surface.${type}_list`,
    ...(company && {
      [`${N}parameter.${type}_list_legal_entity_scope`]: company,
    }),
  }).toString()}`;
  const actionId = placedButton(action, type, 'list');
  let form: Record<string, string> = {};
  const open = () => http.open(path, actionId);
  return {
    path,
    actionId,
    open,
    /** The page as the design draws it. */
    page: async () => (await fetch(new URL(path, baseUrl), { headers })).text(),
    /** The form of the review, kept for a press from an older page. */
    form: async () => {
      const shown = engineForm((await open()).html, 'review');
      if (shown.stepDigest) form = shown;
      return form;
    },
    /** The yes. A page with nothing to do has no form: then the last one is
     * sent again, as from a second tab. */
    async yes(more: Readonly<Record<string, string>> = {}, origin?: string) {
      const shown = engineForm((await open()).html, 'review');
      if (shown.stepDigest) form = shown;
      return http.post(
        path,
        { ...form, stepKey: randomUUID(), ...more },
        origin,
      );
    },
    post: (body: Readonly<Record<string, string>>, origin?: string) =>
      http.post(path, body, origin),
  };
}

/** The same through the gateway, for what no page shows. */
export function engineGateway(
  runtime: Pick<ComposedApplicationRuntime, 'stepButtons'>,
) {
  const { stepButtons } = runtime;
  return {
    read: (
      view: RequestRuntimeView,
      press: StepPress,
      values: Readonly<Record<string, string>> | null,
    ) =>
      stepButtons.read(view, press, values && { answers: values, search: {} }),
    /** The yes to a review, and to nothing else. */
    agree: (
      view: RequestRuntimeView,
      press: StepPress,
      values: Readonly<Record<string, string>>,
      seen: { readonly digest: string; readonly proof: string | null },
      requestKey: string = randomUUID(),
    ) =>
      stepButtons.confirm(view, press, values, {
        digest: seen.digest,
        proof: seen.proof,
        requestKey,
        carry: null,
      }),
    /** One more part of a yes that goes on. */
    goOn: (
      view: RequestRuntimeView,
      press: StepPress,
      next: { readonly carry: string; readonly digest: string },
    ) =>
      stepButtons.confirm(
        view,
        press,
        {},
        {
          ...next,
          proof: null,
          requestKey: randomUUID(),
        },
      ),
  };
}

/** The first part of a kind that stands on what was read. */
export function partOf<K extends StepPart['kind']>(
  answer: { readonly parts: readonly StepPart[] },
  kind: K,
): Extract<StepPart, { readonly kind: K }> {
  const found = answer.parts.find((part) => part.kind === kind);
  if (!found) throw new Error(`nothing of the kind ${kind} was read`);
  return found as Extract<StepPart, { readonly kind: K }>;
}

const LEFT: readonly (readonly [string, RegExp])[] = [
  ['stage', /their stage cannot be changed/u],
  ['approval', /somebody’s approval/u],
  ['changed', /at the same moment/u],
  ['refused', /cannot be saved as they are/u],
];
const count = (said: string) => Number(/^(\d+) record/u.exec(said)?.[1] ?? 0);

/** "Give numbers" of a type, its words read back as figures. */
export function numbersOf(
  runtime: Pick<ComposedApplicationRuntime, 'stepButtons'>,
  type: string,
  company: string | null,
) {
  const gateway = engineGateway(runtime);
  const press: StepPress = {
    surfaceId: `${N}surface.${type}_list`,
    actionId: placedButton('giveNumbers', type, 'list'),
    company,
    recordId: null,
    rowId: null,
  };
  const done = (answer: StepAnswer | null) => {
    if (answer?.kind === 'refused') return answer.reason;
    if (answer?.kind !== 'done') return null;
    const said = answer.says[0]!;
    const [, first, last] = /: (\S+?)(?: to (\S+?))?\.$/u.exec(said) ?? [];
    return {
      given: count(said),
      first: first ?? null,
      last: last ?? first ?? null,
      leftOut: Object.fromEntries(
        (answer.left ?? []).map((one) => [
          LEFT.find(([, words]) => words.test(one))![0],
          count(one),
        ]),
      ),
      stopped: answer.stopped ? (true as const) : undefined,
      next: answer.goesOn
        ? { carry: answer.goesOn, digest: answer.digest }
        : null,
    };
  };
  return {
    press,
    async offer(view: RequestRuntimeView) {
      const seen = await gateway.read(view, press, null);
      if (seen?.kind === 'refused') return seen.reason as 'notAllowed';
      if (seen?.kind !== 'review') return null;
      const becomes = String(partOf(seen, 'changes').rows[0]!.becomes);
      const [, first, last] =
        /^([A-Z][A-Z0-9]*-\d+)(?: to ([A-Z][A-Z0-9]*-\d+),.*)?$/u.exec(
          becomes,
        ) ?? [];
      return {
        count: count(String(partOf(seen, 'facts').rows[0]!.value)),
        first: first ?? null,
        last: last ?? first ?? null,
      };
    },
    /** What stands on the review, and the yes to it. */
    async give(view: RequestRuntimeView) {
      const seen = await gateway.read(view, press, null);
      return seen?.kind === 'review'
        ? done(await gateway.agree(view, press, {}, seen))
        : seen?.kind === 'refused'
          ? seen.reason
          : null;
    },
    goOn: async (
      view: RequestRuntimeView,
      next: { readonly carry: string; readonly digest: string },
    ) => done(await gateway.goOn(view, press, next)),
  };
}
