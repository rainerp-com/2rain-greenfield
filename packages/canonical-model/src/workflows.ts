export const WORKFLOW_SURFACE_FLOOR = 29;
/**
 * ADR-0073 A1: a release with a general trigger member needs a reader that
 * parses it. Rung 50, assigned at TRAIN-Q (main's highest was 49).
 */
export const RECORD_CREATED_TRIGGER_READER = 50;
/** The platform event type a recordCreated definition persists. */
export const RECORD_CREATED_EVENT_TYPE =
  'northstar.runtime:event.record-created';
/**
 * ADR-0073 A1 recordTransitioned (WORKFLOW-3 s1). Its own rung: a rung-50
 * reader strict-parses the trigger union and would refuse the member without
 * naming it. 55, assigned at TRAIN-Y (main's highest was BILLING's 54).
 */
export const RECORD_TRANSITIONED_TRIGGER_READER = 55;
/** The platform event type a recordTransitioned definition persists. */
export const RECORD_TRANSITIONED_EVENT_TYPE =
  'northstar.runtime:event.record-transitioned';
/**
 * ADR-0073 A1 engineFactChanged (WORKFLOW-3 s1b). Its own rung, never
 * reserved: 58, assigned at TRAIN-AC (main's highest was BILLING's 57).
 */
export const ENGINE_FACT_TRIGGER_READER = 58;
/** The platform event type an engineFactChanged definition persists. */
export const ENGINE_FACT_CHANGED_EVENT_TYPE =
  'northstar.runtime:event.engine-fact-changed';
/** Minimum surface reader for the ADR-0073 A1 scheduledOnField trigger. */
export const SCHEDULED_FIELD_TRIGGER_READER = 74;
/** The platform event type a scheduledOnField definition persists. */
export const SCHEDULED_FIELD_EVENT_TYPE =
  'northstar.runtime:event.field-date-reached';
/**
 * ADR-0073 A1 conditionOnRecord (X4-CONDITION-TRIGGERS). Its own rung, never
 * reserved: 72 on the packet branch (the surface family's top was
 * SCHEDULED_FIELD_TRIGGER_READER 71); renumbered at merge by
 * scripts/renumber-rungs.mjs. Whether a release uses the member is read from
 * its declaration (a trigger of that kind), never from an exact floor.
 */
export const CONDITION_TRIGGER_READER = 76;
/** The platform event type a conditionOnRecord definition persists. */
export const CONDITION_TRUE_EVENT_TYPE =
  'northstar.runtime:event.record-condition-true';
/** START-1: a workflow that a clock of the company starts. Provisional. */
export const CLOCK_TRIGGER_SURFACE_READER = 304;
/** The platform event type a definition that a clock starts persists. */
export const CLOCK_DUE_EVENT_TYPE = 'northstar.runtime:event.clock-due';
/** MAIL-2: a workflow that an email starts. Provisional. */
export const MAIL_TRIGGER_SURFACE_READER = 323;
/** BILL-IN-1: a workflow that may read a paper into a record. Provisional. */
export const WORKFLOW_PAPERS_SURFACE_READER = 324;
/** The platform event type a definition that an email starts persists. */
export const MAIL_RECEIVED_EVENT_TYPE = 'northstar.runtime:event.mail-received';
/** BILL-IN-1: a workflow that a file somebody hands in starts. Provisional. */
export const FILE_TRIGGER_SURFACE_READER = 325;
/** The platform event type a definition that such a file starts persists. */
export const FILE_HANDED_IN_EVENT_TYPE =
  'northstar.runtime:event.file-handed-in';
export const WORKFLOW_PAYLOAD_VERSION = 'northstar.workflow-payload/v1';
export const WORKFLOW_PROJECTION_FAMILY =
  'northstar.compiler:projection-family.workflow';
export const WORKFLOW_RUNTIME_CAPABILITY =
  'northstar.runtime:capability.workflow';
/** A subscribed machine can also be moved by a governed engine writer. */
export const ENGINE_TRANSITION_TRIGGER_READER = 73;
/**
 * HAPPENED-1: an automation that hears a slip or a return prepared by the
 * draft step ("Taken", "Returned"), or a clock started or stopped. An older
 * runtime knows neither the draft step's moves nor the clock's fact, so it
 * refuses the release.
 */
export const ENGINE_HAPPENED_TRIGGER_READER = 172;
/**
 * CODE-FLOW-1: a workflow that may propose acts to a person and wait with
 * branches. An older runtime reads neither the grant nor the calls, so it
 * refuses the release. Provisional; renumbered at merge.
 */
export const WORKFLOW_PROPOSES_SURFACE_READER = 283;
/** RING-1: a workflow that states what it fills in and waits for. An older
 * runtime would not hold it to that, so it refuses the release. Provisional. */
export const WORKFLOW_STATES_SURFACE_READER = 426;
