/**
 * BUTTON-ACTS-1: the one way in for every action of an engine behind a
 * company's own button. A page names a button of its own release and what it
 * was pressed on; the catalogue (`ENGINE_ACTIONS`) and the engine registered
 * for its kind do the rest. This file knows no engine, no page and no record
 * type by name.
 *
 * What a person says yes to is what they read: one digest covers the release,
 * the button, the thing, what was filled in and everything the engine read. At
 * the press the same is read again, and any difference does nothing. The right
 * is asked every time, in the thing's company, before the engine reads.
 */
import {
  ENGINE_ACTIONS,
  type EngineActionKind,
} from '../../canonical-model/src/step-catalog.js';
import type { CompiledPopup } from '../../canonical-model/src/popup-actions.js';
import { canonicalizeAndHash } from '@north-star/canonical-model';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import type { SemanticOperationGateway } from '../../runtime/src/semantic-operation-gateway.js';

const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/u;

/** What a button was pressed on. */
export interface EngineActionPress {
  readonly surfaceId: string;
  readonly actionId: string;
  readonly company: string | null;
  /** The record of the page; null on a list. */
  readonly recordId: string | null;
  /** The time entry; the line itself is the record of its own page. */
  readonly on: string | null;
}
/** What an engine is told: the thing, and nothing about a page. */
export interface EngineActionThing {
  readonly entityId: string;
  readonly company: string | null;
  readonly recordId: string | null;
  readonly on: string | null;
}
/** A record named in what is read; the page may link to it. */
export interface EngineActionRecord {
  readonly entityId: string;
  readonly recordId: string;
  readonly label: string;
}
export type EngineActionValue = string | EngineActionRecord;
export interface EngineActionRow {
  readonly label: string;
  readonly value: EngineActionValue;
}
export interface EngineActionChange {
  readonly label: string;
  readonly now: EngineActionValue;
  readonly becomes: EngineActionValue;
}
export interface EngineActionRefused {
  readonly kind: 'refused';
  readonly reason: string;
  /** The engine's own more exact sentence. */
  readonly sentence?: string;
}
export interface EngineActionAsking {
  readonly kind: 'ask';
  readonly about: readonly EngineActionRow[];
  /** What each ask starts with, by its ID in the catalogue. */
  readonly starts: Readonly<Record<string, string>>;
  /** What a `choice` offers. */
  readonly choices?: Readonly<
    Record<string, readonly { readonly id: string; readonly label: string }[]>
  >;
  readonly hints?: readonly string[];
  /** What is wrong with what was filled in. */
  readonly problem: string | null;
}
export interface EngineActionYes {
  readonly requestKey: string;
  readonly proof: string | null;
  /** Whether what is read again, under the engine's own locks, is the same. */
  readonly stillAgreed: (again: unknown) => boolean;
  /** Where the part before stopped, as this engine wrote it. */
  readonly carry: Readonly<Record<string, string>> | null;
}
export interface EngineActionDone {
  readonly kind: 'done';
  readonly says: readonly string[];
  /** What it had to leave out, a sentence each. */
  readonly left?: readonly string[];
  /** It ended on a fault; what was done before stays. */
  readonly stopped?: string;
  /** One yes that goes on in another part. */
  readonly carry?: Readonly<Record<string, string>>;
  /** There is something left that a new press may try. */
  readonly more?: true;
}
/** What an engine has read; only this can be run. */
export interface EngineActionReading {
  readonly kind: 'review';
  readonly about: readonly EngineActionRow[];
  readonly changes: readonly EngineActionChange[];
  readonly follows: readonly string[];
  /** Everything the yes is given to, in canonical values. */
  readonly agreed: unknown;
  /** A grant for the write, where its operation wants one. */
  readonly proof?: () => string;
  readonly run: (
    yes: EngineActionYes,
  ) => Promise<EngineActionDone | EngineActionRefused>;
}
/** Nothing is to be done here now. */
export interface EngineActionNothing {
  readonly kind: 'nothing';
  readonly says: string;
}
export interface EngineActionEngine {
  readonly kind: EngineActionKind;
  /** What the parts before did, where a yes that goes on is stopped. */
  soFar?(carry: Readonly<Record<string, string>>): readonly string[];
  /** Null: no button here now. A count is told where there are many. */
  offered?(
    view: RequestRuntimeView,
    thing: EngineActionThing,
  ): Promise<{ readonly count: number } | null>;
  read(
    view: RequestRuntimeView,
    thing: EngineActionThing,
    values: Readonly<Record<string, string>>,
    /** False while the form opens: what is missing is asked, not refused. */
    filled: boolean,
  ): Promise<
    | EngineActionRefused
    | EngineActionNothing
    | EngineActionAsking
    | EngineActionReading
  >;
}

export interface EngineActionButton {
  readonly actionId: string;
  readonly label: string;
  readonly on: 'record' | 'line' | 'timeEntry' | 'list';
  readonly count?: number;
}
interface Named {
  readonly button: EngineActionButton;
}
export type EngineActionAnswer =
  | (Named & {
      readonly kind: 'refused';
      readonly reason: string;
      readonly sentence: string;
      /** What was done before it was stopped, and stays. */
      readonly before?: readonly string[];
    })
  | (Named & { readonly kind: 'nothing'; readonly says: string })
  | (Named & {
      readonly kind: 'ask';
      readonly about: readonly EngineActionRow[];
      readonly asks: readonly {
        readonly id: string;
        readonly label: string;
        readonly type: 'choice' | 'minute' | 'text';
        readonly required: boolean;
        readonly maximumLength?: number;
        readonly value: string;
        readonly choices?: readonly {
          readonly id: string;
          readonly label: string;
        }[];
      }[];
      readonly hints: readonly string[];
      readonly problem: string | null;
    })
  | (Named & {
      readonly kind: 'review';
      readonly about: readonly EngineActionRow[];
      readonly changes: readonly EngineActionChange[];
      readonly follows: readonly string[];
      readonly digest: string;
      readonly proof: string | null;
    })
  | (Named &
      Omit<EngineActionDone, 'carry'> & {
        readonly goesOn: {
          readonly carry: string;
          readonly digest: string;
        } | null;
      });

export interface EngineActionConfirm {
  readonly digest: string;
  readonly proof: string | null;
  readonly requestKey: string;
  readonly carry: string | null;
}
export interface EngineActionGateway {
  /** The buttons of a page this person may press, in the design's order. */
  offered(
    view: RequestRuntimeView,
    at: Omit<EngineActionPress, 'actionId' | 'on'>,
  ): Promise<readonly EngineActionButton[]>;
  /** The form, or what follows from it; null for no such button. */
  read(
    view: RequestRuntimeView,
    press: EngineActionPress,
    values: Readonly<Record<string, string>> | null,
  ): Promise<EngineActionAnswer | null>;
  confirm(
    view: RequestRuntimeView,
    press: EngineActionPress,
    values: Readonly<Record<string, string>>,
    yes: EngineActionConfirm,
  ): Promise<EngineActionAnswer | null>;
}

const carried = (
  text: string | null,
): Readonly<Record<string, string>> | null => {
  if (!text || text.length > 4_000) return null;
  try {
    const value: unknown = JSON.parse(text);
    return value &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      Object.values(value).every((one) => typeof one === 'string')
      ? (value as Record<string, string>)
      : null;
  } catch {
    return null;
  }
};

export function createEngineActionGateway(options: {
  readonly operationGateway: Pick<
    SemanticOperationGateway,
    'previewTaskEligibility'
  >;
  readonly engines: readonly EngineActionEngine[];
}): EngineActionGateway {
  const engines = new Map(options.engines.map((one) => [one.kind, one]));
  if (engines.size !== options.engines.length)
    throw new Error('An engine action is registered twice');

  const buttonsOf = (view: RequestRuntimeView, surfaceId: string) =>
    (
      view.projections.surface.payload as {
        readonly surfaces?: readonly {
          readonly surfaceId: string;
          readonly lifecycle?: string;
          readonly popupActions?: readonly CompiledPopup[];
        }[];
      }
    ).surfaces
      ?.find(
        (one) => one.surfaceId === surfaceId && one.lifecycle !== 'retired',
      )
      ?.popupActions?.flatMap(({ revision, engine }) =>
        engine && revision.status === 'active' ? [{ revision, engine }] : [],
      ) ?? [];
  type Button = ReturnType<typeof buttonsOf>[number];

  const named = ({ revision, engine }: Button): EngineActionButton => ({
    actionId: revision.actionId,
    label: revision.label.text,
    on: engine.on,
  });
  const mayPress = async (
    view: RequestRuntimeView,
    { revision }: Button,
    company: string | null,
  ) =>
    (await options.operationGateway.previewTaskEligibility(
      view,
      [revision.target.operationId],
      company,
    )) === 'eligible';

  const refused = (
    { revision, engine }: Button,
    { reason, sentence }: Omit<EngineActionRefused, 'kind'>,
  ): EngineActionAnswer => {
    const { refusals } = ENGINE_ACTIONS[engine.action];
    return {
      kind: 'refused',
      button: named({ revision, engine }),
      // An entry that says the same of both does not tell them apart at all.
      reason:
        reason === 'notAllowed' && refusals.notAllowed === refusals.notFound
          ? 'notFound'
          : reason,
      sentence:
        sentence ??
        refusals[reason] ??
        refusals.unavailable ??
        refusals.notFound!,
    };
  };

  const digestOf = (
    view: RequestRuntimeView,
    press: EngineActionPress,
    values: Readonly<Record<string, string>>,
    agreed: unknown,
  ) =>
    canonicalizeAndHash({
      schema: 'northstar.engine-action/v1',
      releaseId: view.release.releaseId,
      press: { ...press },
      values: { ...values },
      agreed,
    }).contentHash;

  /** The button, the right and the engine, before anything is read. */
  const open = async (view: RequestRuntimeView, press: EngineActionPress) => {
    const button = buttonsOf(view, press.surfaceId).find(
      ({ revision }) => revision.actionId === press.actionId,
    );
    const engine = button && engines.get(button.engine.action);
    if (!button || !engine) return null;
    const { on, entityId } = button.engine;
    const named = (value: string | null) => value !== null && UUID.test(value);
    if (
      (press.company !== null && !UUID.test(press.company)) ||
      (on === 'list' ? press.recordId !== null : !named(press.recordId)) ||
      (on === 'timeEntry' ? !named(press.on) : press.on !== null)
    )
      return null;
    const thing: EngineActionThing = {
      entityId,
      company: press.company,
      recordId: press.recordId,
      on: press.on,
    };
    return { button, engine, thing };
  };

  /** What was typed for what is asked, and what the company fixed. */
  const filledIn = (
    { engine }: Button,
    values: Readonly<Record<string, string>>,
  ): Readonly<Record<string, string>> =>
    Object.fromEntries(
      engine.asks.map(({ id, fixed }) => [
        id,
        (fixed ?? values[id] ?? '').trim(),
      ]),
    );

  const asked = (
    button: Button,
    asking: EngineActionAsking,
    values: Readonly<Record<string, string>> | null,
  ): EngineActionAnswer => {
    const entry = ENGINE_ACTIONS[button.engine.action];
    return {
      kind: 'ask',
      button: named(button),
      about: asking.about,
      hints: asking.hints ?? [],
      problem: asking.problem,
      asks: button.engine.asks.flatMap(({ id, label, fixed }) => {
        const ask = entry.asks.find((one) => one.id === id);
        if (!ask || fixed !== undefined) return [];
        const choices = asking.choices?.[id];
        return [
          {
            id,
            label,
            type: ask.type,
            required: ask.required,
            ...(ask.maximumLength && { maximumLength: ask.maximumLength }),
            value:
              values?.[id] ??
              (ask.starts === 'now' ? (asking.starts[id] ?? '') : ''),
            ...(ask.type === 'choice' && { choices: choices ?? [] }),
          },
        ];
      }),
    };
  };

  return Object.freeze({
    async offered(
      view: RequestRuntimeView,
      at: Parameters<EngineActionGateway['offered']>[1],
    ) {
      const found = await Promise.all(
        buttonsOf(view, at.surfaceId).map(async (button) => {
          const engine = engines.get(button.engine.action);
          if (!engine || !(await mayPress(view, button, at.company))) return [];
          if (!engine.offered) return [named(button)];
          const there = await engine.offered(view, {
            entityId: button.engine.entityId,
            company: at.company,
            recordId: at.recordId,
            on: null,
          });
          return there ? [{ ...named(button), count: there.count }] : [];
        }),
      );
      return found.flat();
    },
    async read(
      view: RequestRuntimeView,
      press: EngineActionPress,
      typed: Readonly<Record<string, string>> | null,
    ) {
      const found = await open(view, press);
      if (!found) return null;
      const { button, engine, thing } = found;
      if (!(await mayPress(view, button, press.company)))
        return refused(button, { reason: 'notAllowed' });
      const values = filledIn(button, typed ?? {});
      const seen = await engine.read(view, thing, values, typed !== null);
      if (seen.kind === 'refused') return refused(button, seen);
      if (seen.kind === 'nothing') return { ...seen, button: named(button) };
      if (seen.kind === 'ask') return asked(button, seen, typed);
      const { about, changes, follows, agreed, proof } = seen;
      return {
        kind: 'review' as const,
        button: named(button),
        about,
        changes,
        follows,
        digest: digestOf(view, press, values, agreed),
        proof: proof?.() ?? null,
      };
    },
    async confirm(
      view: RequestRuntimeView,
      press: EngineActionPress,
      typed: Readonly<Record<string, string>>,
      yes: EngineActionConfirm,
    ) {
      const found = await open(view, press);
      if (!found || !UUID.test(yes.requestKey)) return null;
      const { button, engine, thing } = found;
      if (!(await mayPress(view, button, press.company)))
        return refused(button, { reason: 'notAllowed' });
      const values = filledIn(button, typed);
      const carry = ENGINE_ACTIONS[button.engine.action].inParts
        ? carried(yes.carry)
        : null;
      const before = carry ? engine.soFar?.(carry) : undefined;
      const stopped = (why: Omit<EngineActionRefused, 'kind'>) => ({
        ...refused(button, why),
        ...(before?.length && { before }),
      });
      const seen = await engine.read(view, thing, values, true);
      if (seen.kind === 'refused') return stopped(seen);
      if (seen.kind === 'nothing') return { ...seen, button: named(button) };
      if (seen.kind === 'ask')
        return stopped({
          reason: 'changed',
          ...(seen.problem && { sentence: seen.problem }),
        });
      // A part that goes on is agreed to with the yes of the first one, in the
      // same release; what the first part changed is no difference.
      const sameAs = (agreed: unknown) =>
        digestOf(view, press, values, agreed) === yes.digest;
      if (!sameAs(carry ? { carry } : seen.agreed))
        return stopped({ reason: 'changed' });
      const done = await seen.run({
        requestKey: yes.requestKey,
        proof: yes.proof,
        stillAgreed: (again) => !!carry || sameAs(again),
        carry,
      });
      if (done.kind === 'refused') return stopped(done);
      const { carry: next, ...told } = done;
      return {
        ...told,
        button: named(button),
        goesOn: next
          ? {
              carry: JSON.stringify(next),
              digest: digestOf(view, press, values, { carry: next }),
            }
          : null,
      };
    },
  });
}
