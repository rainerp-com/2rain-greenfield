/**
 * LOST-UNIT-2: a record's own page and the presses on it, over HTTP as a
 * browser sends them, for one person or several at once.
 */
import { randomUUID } from 'node:crypto';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import type { LostWorld } from './lost-unit-world.js';

export const pageWords = (html: string) =>
  html
    .replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script[^>]*>/giu, ' ')
    .replace(/<[^>]+>/gu, ' ')
    .replace(/&quot;|&#34;/gu, '"')
    .replace(/&#39;/gu, "'")
    .replace(/&lt;/gu, '<')
    .replace(/&gt;/gu, '>')
    .replace(/&amp;/gu, '&')
    .replace(/\s+/gu, ' ');
/** What a page's form sends along unseen. */
const hiddenIn = (html: string): Record<string, string> =>
  Object.fromEntries(
    [...html.matchAll(/<input\b[^>]*type="hidden"[^>]*>/gu)].flatMap(
      ([input]) => {
        const name = /\bname="([^"]*)"/u.exec(input)?.[1];
        const value = /\bvalue="([^"]*)"/u.exec(input)?.[1] ?? '';
        return name ? [[name, value.replaceAll('&quot;', '"')]] : [];
      },
    ),
  );

export async function lostPages(w: LostWorld) {
  // The application opens on its own limit; the world told it another one.
  await w.backdate(7);
  const app = await startComposedApplication({
    databaseUrl: w.world.databaseUrl,
    tenantSlug: w.world.tenantSlug,
    compiledApplication: w.world.compiledApplication,
    port: 0,
  });
  await w.backdate(90);
  const urlOf = (type: string, recordId: string) => {
    const url = new URL('/', app.baseUrl);
    url.searchParams.set('surface', `${NS}:surface.${type}_detail`);
    url.searchParams.set('record', recordId);
    url.searchParams.set(
      `${NS}:parameter.${type}_get_legal_entity_scope`,
      COMPANY,
    );
    return url;
  };
  const send = async (
    type: string,
    recordId: string,
    form?: Readonly<Record<string, string>>,
    actor = 'manager',
  ) => {
    const url = urlOf(type, recordId);
    const answer = await fetch(url, {
      redirect: 'manual',
      headers: { cookie: `northstar-demo-actor=${actor}`, origin: url.origin },
      ...(form ? { method: 'POST', body: new URLSearchParams(form) } : {}),
    });
    const html = await answer.text();
    return {
      status: answer.status,
      html,
      said: pageWords(html),
      /** The fields of its form, the grant of a confirmation among them. */
      form: hiddenIn(html),
    };
  };
  /** An action pressed on the record as it is, with what it asks. */
  const ask = async (
    type: string,
    recordId: string,
    action: string,
    given: Readonly<Record<string, string>> = {},
    actor?: string,
  ) =>
    send(
      type,
      recordId,
      {
        operationId: `${NS}:operation.${type}_action_${action}`,
        recordId,
        expectedRevision: String(await w.revision(type, recordId)),
        idempotencyKey: randomUUID(),
        ...given,
      },
      actor,
    );
  return {
    send,
    ask,
    /** The yes to a review: its own form, sent back. */
    yes: (
      type: string,
      recordId: string,
      review: { readonly form: Readonly<Record<string, string>> },
      actor?: string,
    ) => send(type, recordId, review.form, actor),
    close: () => app.close(),
  };
}
export type LostPages = Awaited<ReturnType<typeof lostPages>>;
