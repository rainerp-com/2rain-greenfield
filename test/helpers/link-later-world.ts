/**
 * LINK-SET-LATER S3: what the tests press on the page "Change …" of a saved
 * record: look, and say yes to what was read. Test words only (rule 17).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import type {
  LinkChangeAnswer,
  LinkChangeAsk,
  LinkChangeGateway,
} from '../../packages/postgres-provider/src/link-change-gateway.js';
import type { RequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY, NS, type DemoActor } from '../agent/agent-world.js';

type Json = Record<string, unknown>;
/** "May be changed later", as the Customize form saves it. */
export const mayChange = (
  type: string,
  links: readonly string[],
  more: Json = {},
) => ({
  kind: 'declareLinkLater',
  entity: `${NS}:entity.${type}`,
  links: links.map((link) => `${NS}:relation.${type}_${link}`),
  change: 'yes',
  ...more,
});

interface Runs {
  readonly run: <T>(
    actor: DemoActor,
    body: (view: RequestRuntimeView) => Promise<T>,
  ) => Promise<T>;
  readonly gateway: LinkChangeGateway;
}
export type Preview = Extract<LinkChangeAnswer, { kind: 'preview' }>;

export function linkLaterPages({ run, gateway }: Runs) {
  const ask = (
    type: string,
    link: string,
    recordId: string,
    to: string | null | undefined,
    company: string | null = COMPANY,
  ): LinkChangeAsk => ({
    entityId: `${NS}:entity.${type}`,
    recordId,
    relationId: `${NS}:relation.${type}_${link}`,
    company,
    ...(to !== undefined && { to }),
  });
  const look = (
    at: LinkChangeAsk,
    actor: DemoActor = 'manager',
  ): Promise<LinkChangeAnswer> =>
    run(actor, (view) => gateway.preview(view as never, at));
  /** The yes to what `seen` showed. */
  const yes = (
    at: LinkChangeAsk,
    seen: Preview,
    actor: DemoActor = 'manager',
    requestKey: string = randomUUID(),
  ): Promise<LinkChangeAnswer> =>
    run(actor, (view) =>
      gateway.confirm(view as never, {
        ...at,
        ...seen.confirmation,
        requestKey,
      }),
    );
  /** Looked at and confirmed; the answer of whichever refused. */
  const change = async (at: LinkChangeAsk, actor: DemoActor = 'manager') => {
    const seen = await look(at, actor);
    return seen.kind === 'preview' ? yes(at, seen, actor) : seen;
  };
  return { ask, look, yes, change };
}

/** What a person reads of it: "Lines no. 1: Amount" from and to. */
export const effects = (seen: LinkChangeAnswer): Record<string, unknown> => {
  assert.equal(seen.kind, 'preview', JSON.stringify(seen));
  return Object.fromEntries(
    ((seen as Preview).changes?.changes ?? []).flatMap(({ line, what }) =>
      what.kind === 'value'
        ? [
            [
              `${line ? `${line.name}: ` : ''}${what.label}`,
              [what.from, what.to].map((one) =>
                one === null ? null : 'text' in one ? one.text : one.value,
              ),
            ],
          ]
        : [],
    ),
  );
};
/** All of an answer that a person could read, without IDs and the seal. */
export const readIn = (answer: LinkChangeAnswer): string =>
  JSON.stringify({ ...answer, confirmation: null }).replaceAll(
    /[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}/gu,
    'ID',
  );
export const reasonOf = (answer: LinkChangeAnswer): string =>
  answer.kind !== 'refused'
    ? answer.kind
    : answer.reason === 'rests'
      ? answer.rests!.map(({ how }) => how).join(' ')
      : answer.reason;
