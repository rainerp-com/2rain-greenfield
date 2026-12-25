/**
 * FORM-GAPS-1: a record type with two actions into one stage, of which one
 * asks for a reason, and a second type whose own actions do the two as linked
 * steps. Tickets and calls are a test case only (rule 17).
 */
const NS = 'northstar.app';
export const TICKET = 'custom_tickets';
export const CALL = 'custom_calls';
export const TICKETS = `${NS}:entity.${TICKET}`;
export const CALLS = `${NS}:entity.${CALL}`;
export const REASON = `${NS}:field.${TICKET}_reason`;
export const CANCEL = `${NS}:operation.${TICKET}_action_cancel`;
export const EXPIRE = `${NS}:operation.${TICKET}_action_expire`;

/** Everything but the rule and the steps. */
export const ticketTypes = {
  kind: 'changeSet',
  patches: [
    {
      kind: 'addRecordType',
      label: 'Tickets',
      companyOwnership: 'entityOwned',
      fields: [
        { label: 'Name', type: 'text', required: true },
        { label: 'Reason', type: 'text' },
        { label: 'Hours', type: 'number' },
      ],
    },
    {
      kind: 'declareLifecycle',
      entity: TICKETS,
      initial: 'Open',
      states: [
        { label: 'Open' },
        { label: 'Signed off', role: 'inProgress', locked: true },
        { label: 'Closed', role: 'success', locked: true },
      ],
      transitions: [
        { label: 'Cancel', from: 'Open', to: 'Closed' },
        { label: 'Expire', from: 'Open', to: 'Closed' },
        { label: 'Sign off', from: 'Open', to: 'Signed off' },
        { label: 'Withdraw', from: 'Signed off', to: 'Closed' },
      ],
    },
    {
      kind: 'addRecordType',
      label: 'Calls',
      companyOwnership: 'entityOwned',
      fields: [{ label: 'Name', type: 'text', required: true }],
    },
    {
      kind: 'addLink',
      entity: CALLS,
      label: 'Ticket',
      target: TICKETS,
      required: false,
    },
    {
      kind: 'declareLifecycle',
      entity: CALLS,
      initial: 'Planned',
      states: [{ label: 'Planned' }, { label: 'Over' }],
      transitions: [
        { label: 'Call off', from: 'Planned', to: 'Over' },
        { label: 'Let lapse', from: 'Planned', to: 'Over' },
      ],
    },
  ],
} as const;
export const reasonRule = {
  kind: 'guardMove',
  entity: TICKETS,
  action: 'Cancel',
  requires: { kind: 'textGiven', field: REASON },
} as const;
export const callSteps = [
  ['Call off', CANCEL],
  ['Let lapse', EXPIRE],
].map(([action, operation]) => ({
  kind: 'addLinkedStep',
  entity: CALLS,
  action,
  link: `${NS}:relation.${CALL}_ticket`,
  operation,
}));
