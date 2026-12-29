/**
 * CHAT-BLOCK-1: the engine half of `form-acts.ts`, by the provider of a source.
 * It is asked only for an act the source says it takes, by somebody who may read
 * the source in this company and open the record it is about, and for rows they
 * were given: the one it is done to, and the one it is put before
 * (`live-door.ts` proves all of it, so no engine can forget to).
 * It changes a talk or a list of things to do, never a record: a half is handed
 * no gateway of operations.
 */
import type { Pool } from 'pg';

import type { FormActKind } from '../../canonical-model/src/form-acts.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';

export interface FormActAt {
  readonly view: RequestRuntimeView;
  readonly company: string;
  readonly sourceId: string;
  /** The record the talk is about, where the source is asked about one. */
  readonly record: {
    readonly entityId: string;
    readonly recordId: string;
  } | null;
  readonly pool: Pool;
}
export interface FormActAsk {
  readonly rowId?: string;
  readonly text?: string;
  /** An answer, and the fingerprint of the question it was given to. */
  readonly yes?: boolean;
  readonly digest?: string;
  /** Before which row; null: at the end. */
  readonly before?: string | null;
  /** Of a tick: done, or open again. */
  readonly done?: boolean;
}
/** Null: it is done. Else one of the act's refusals. */
export type FormActHalf = (
  at: FormActAt,
  ask: FormActAsk,
) => Promise<{ readonly refused: string } | null>;

const halves = new Map<
  string,
  Partial<Readonly<Record<FormActKind, FormActHalf>>>
>();
export function registerFormActs(
  provider: string,
  acts: Partial<Readonly<Record<FormActKind, FormActHalf>>>,
): void {
  if (halves.has(provider))
    throw new Error(`The acts of ${provider} are registered twice`);
  halves.set(provider, acts);
}
export const formActHalf = (
  provider: string,
  act: FormActKind,
): FormActHalf | undefined => halves.get(provider)?.[act];
/** The acts, with the database they write to filled in. */
export type FormActs = (
  provider: string,
  act: FormActKind,
) =>
  | ((at: Omit<FormActAt, 'pool'>, ask: FormActAsk) => ReturnType<FormActHalf>)
  | undefined;
export const formActsOver =
  (pool: Pool): FormActs =>
  (provider, act) => {
    const half = formActHalf(provider, act);
    return half && ((at, ask) => half({ ...at, pool }, ask));
  };
