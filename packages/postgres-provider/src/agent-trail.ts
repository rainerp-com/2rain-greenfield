/**
 * BOOKS-PROOF-1: the proof of what the assistant read and did (migration 0441):
 * written down before an answer is shown and before an act is done, read as the
 * person who looks. It knows no record type and no engine; which values of it
 * somebody may be told is judged by `agent-trail-read.ts`.
 */
import type { Pool } from 'pg';

import type {
  ImmutableJsonValue,
  RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import { trustedContextForRequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import { duringProvenAct } from './agent-proof.js';
import { withTrustedRequestTransaction } from './request-context.js';

/** Under what an act was done. */
export interface TrailUnder {
  /** `yes`: a person read it and agreed; `alone`: no limit asked first;
   * `undo`: a person pressed Undo; `job`: a part of a deed over many records. */
  readonly how: 'yes' | 'alone' | 'undo' | 'job';
  /** The limits of the company that were looked at, as they were then. */
  readonly limits?: readonly ImmutableJsonValue[];
}
export type TrailHead =
  | { readonly kind: 'answer'; readonly runId?: string }
  | {
      readonly kind: 'act';
      readonly runId?: string;
      readonly operationId: string;
      /** None: it is about no record, and told to its own person alone. */
      readonly recordTypeId?: string;
      readonly recordId?: string;
      readonly many?: true;
      readonly under: TrailUnder;
      /** The answer whose reads it rests on, and how many there were. */
      readonly readsOf?: string;
      readonly readsThrough?: number;
    };
/** One row, as the person who looks may know of it. */
export interface TrailRow {
  readonly proofId: string;
  readonly kind: 'answer' | 'act';
  readonly mine: boolean;
  readonly principalId: string;
  readonly name: string | null;
  readonly readsOf: string | null;
  readonly readsThrough: number | null;
  readonly operationId: string | null;
  readonly recordTypeId: string | null;
  readonly recordId: string | null;
  readonly revision: number | null;
  readonly many: boolean;
  readonly under: Omit<TrailUnder, 'how'> & {
    readonly how?: TrailUnder['how'] | 'notWritten';
  };
  readonly at: string;
  readonly reads: number;
}
export interface TrailPart {
  readonly proofId: string;
  readonly part: number;
  readonly body: ImmutableJsonValue;
  readonly erased: boolean;
  readonly at: string;
}

export class AgentTrail {
  constructor(private readonly pool: Pool) {}

  /** The number of the part that was written. `once`: only as the first. */
  async write(
    view: RequestRuntimeView,
    company: string,
    proofId: string,
    head: TrailHead,
    content: ImmutableJsonValue | null,
    once = false,
  ): Promise<number> {
    const { rows } = await this.#ask<{ part: number }>(
      view,
      'SELECT platform.agent_trail_write($1,$2,$3,$4,$5) AS part',
      [
        company,
        proofId,
        JSON.stringify(head),
        content === null ? null : JSON.stringify(content),
        once,
      ],
    );
    return rows[0]!.part;
  }
  /** An act whose proof is written down, done under it. */
  during<T>(proofId: string, work: () => Promise<T>): Promise<T> {
    return duringProvenAct(proofId, work);
  }
  /** What this person may see of it now, the newest first; of `proofIds` those
   * alone, however old they are. */
  async rows(
    view: RequestRuntimeView,
    company: string,
    asked: {
      readonly types: readonly string[];
      readonly most: number;
    } & (
      | { readonly since: string; readonly recordId?: string }
      | { readonly proofIds: readonly string[] }
    ),
  ): Promise<readonly TrailRow[]> {
    const byId = 'proofIds' in asked;
    if (byId && !asked.proofIds.length) return [];
    const { rows } = await this.#ask<{ found: readonly TrailRow[] }>(
      view,
      'SELECT platform.agent_trail_rows($1,$2,$3,$4,$5,$6,$7) AS found',
      [
        company,
        view.release.releaseId,
        asked.types,
        byId ? '-infinity' : asked.since,
        byId ? null : (asked.recordId ?? null),
        byId ? asked.proofIds : null,
        asked.most,
      ],
    );
    return rows[0]!.found;
  }
  async contents(
    view: RequestRuntimeView,
    company: string,
    proofIds: readonly string[],
  ): Promise<readonly TrailPart[]> {
    if (!proofIds.length) return [];
    const { rows } = await this.#ask<{ found: readonly TrailPart[] }>(
      view,
      'SELECT platform.agent_trail_contents_of($1,$2) AS found',
      [company, proofIds],
    );
    return rows[0]!.found;
  }
  #ask<R extends object>(
    view: RequestRuntimeView,
    text: string,
    values: readonly unknown[],
  ) {
    return withTrustedRequestTransaction(
      this.pool,
      trustedContextForRequestRuntimeView(view),
      (client) => client.query<R>(text, [...values]),
    );
  }
}
