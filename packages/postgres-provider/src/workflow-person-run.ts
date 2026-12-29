/**
 * Whose rights a run has: START-1's ruling (ADR-0073, 11 December 2026) for a run
 * that a clock began, and MAIL-2's for one that an email began. Both have the
 * rights of today of the person whose start it is, cut to what was approved. Any
 * other run has its robot's.
 */
import type { WorkflowEvent } from './workflow-sdk.js';

export const startedForPerson = ({
  kind,
}: {
  readonly kind: string | null;
}): boolean => kind === 'clock' || kind === 'mail';

/** MAIL-2: the email a run began with, asked of the database before every step
 * and kept nowhere; or why it is not to be had any more. */
export type MailOfRun =
  | { readonly why: string }
  | Omit<
      Extract<WorkflowEvent, { readonly type: 'mail' }>,
      'type' | 'eventId' | 'legalEntityId'
    >;
