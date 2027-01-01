import type {
  ImmutableJsonValue,
  RequestRuntimeView,
} from './request-runtime-view.js';

/** NEXT-STEP-1: one record that a press of a button made. */
export interface MadeRecord {
  readonly entityId: string;
  readonly recordId: string;
}
/** The records one press of this person made, by what it answered and its own
 * receipt; none where it cannot be told. */
export type MadeByPressGateway = (
  view: RequestRuntimeView,
  operationId: string,
  requestKey: string,
  result: ImmutableJsonValue | null | undefined,
) => Promise<readonly MadeRecord[]>;
