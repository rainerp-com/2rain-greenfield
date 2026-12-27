/**
 * BUTTON-ACTS-1: presses a company's own button of an engine's action, as a
 * person does: the button on its page, the form, the review, the yes. By HTTP
 * (`engineHttp`), or through the gateway the pages use (`engineGateway`).
 * Nothing here knows an engine; `numbersOf` only reads its words back.
 */
import { randomUUID } from 'node:crypto';

import type { EngineActionKind } from '../../packages/canonical-model/src/step-catalog.js';
import type { ComposedApplicationRuntime } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import type {
  EngineActionAnswer,
  EngineActionPress,
} from '../../packages/postgres-provider/src/engine-actions.js';
import type { RequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';

export const N = 'northstar.app:';
/** The ID of a button the change that turns an engine on writes. */
export const placedButton = (
  action: EngineActionKind,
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
  mark: 'ask' | 'review' | 'go-on',
): Record<string, string> => {
  const form = new RegExp(
    `<form method="post" data-engine-${mark}[^>]*>.*?</form>`,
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
      post(path, { engineAction: actionId, ...(on && { engineOn: on }) }),
    /** The review of what was filled in. */
    review: (
      path: string,
      actionId: string,
      typed: Readonly<Record<string, string>>,
      on?: string,
    ) =>
      post(path, {
        engineAction: actionId,
        ...(on && { engineOn: on }),
        engineStep: 'review',
        ...Object.fromEntries(
          Object.entries(typed).map(([id, value]) => [`ask:${id}`, value]),
        ),
      }),
  };
}

/** A list's own button, pressed over HTTP: what it says and what it does. */
export function listPress(
  baseUrl: string,
  headers: Readonly<Record<string, string>>,
  type: string,
  company: string | null,
  action: EngineActionKind = 'giveNumbers',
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
      if (shown.engineDigest) form = shown;
      return form;
    },
    /** The yes. A page with nothing to do has no form: then the last one is
     * sent again, as from a second tab. */
    async yes(more: Readonly<Record<string, string>> = {}, origin?: string) {
      const shown = engineForm((await open()).html, 'review');
      if (shown.engineDigest) form = shown;
      return http.post(
        path,
        { ...form, engineKey: randomUUID(), ...more },
        origin,
      );
    },
    post: (body: Readonly<Record<string, string>>, origin?: string) =>
      http.post(path, body, origin),
  };
}

/** The same through the gateway, for what no page shows. */
export function engineGateway(
  runtime: Pick<ComposedApplicationRuntime, 'engineActions'>,
) {
  const { engineActions } = runtime;
  return {
    read: (
      view: RequestRuntimeView,
      press: EngineActionPress,
      values: Readonly<Record<string, string>> | null,
    ) => engineActions.read(view, press, values),
    /** The yes to a review, and to nothing else. */
    agree: (
      view: RequestRuntimeView,
      press: EngineActionPress,
      values: Readonly<Record<string, string>>,
      seen: { readonly digest: string; readonly proof: string | null },
      requestKey: string = randomUUID(),
    ) =>
      engineActions.confirm(view, press, values, {
        digest: seen.digest,
        proof: seen.proof,
        requestKey,
        carry: null,
      }),
    /** One more part of a yes that goes on. */
    goOn: (
      view: RequestRuntimeView,
      press: EngineActionPress,
      next: { readonly carry: string; readonly digest: string },
    ) =>
      engineActions.confirm(
        view,
        press,
        {},
        { ...next, proof: null, requestKey: randomUUID() },
      ),
  };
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
  runtime: Pick<ComposedApplicationRuntime, 'engineActions'>,
  type: string,
  company: string | null,
) {
  const gateway = engineGateway(runtime);
  const press: EngineActionPress = {
    surfaceId: `${N}surface.${type}_list`,
    actionId: placedButton('giveNumbers', type, 'list'),
    company,
    recordId: null,
    on: null,
  };
  const done = (answer: EngineActionAnswer | null) => {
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
      next: answer.goesOn,
    };
  };
  return {
    press,
    async offer(view: RequestRuntimeView) {
      const seen = await gateway.read(view, press, null);
      if (seen?.kind === 'refused') return seen.reason as 'notAllowed';
      if (seen?.kind !== 'review') return null;
      const becomes = String(seen.changes[0]!.becomes);
      const [, first, last] =
        /^([A-Z][A-Z0-9]*-\d+)(?: to ([A-Z][A-Z0-9]*-\d+),.*)?$/u.exec(
          becomes,
        ) ?? [];
      return {
        count: count(String(seen.about[0]!.value)),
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
