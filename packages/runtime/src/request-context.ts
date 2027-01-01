import { randomUUID } from 'node:crypto';

export interface AuthenticatedIdentity {
  readonly environmentId: string;
  readonly principalId: string;
  readonly tenantId: string;
}

export interface UntrustedRequestInput {
  readonly arguments?: Readonly<Record<string, unknown>>;
  readonly headers?: Readonly<
    Record<string, string | readonly string[] | undefined>
  >;
}

export interface TrustedRequestContext extends AuthenticatedIdentity {
  readonly requestId: string;
}

/**
 * AI-EMPLOYEE-S1: the request acts as an AI employee (the identity's principal)
 * for the person who asked, under one issuance in one company. Only a host
 * authenticate function returns it; the context it marks keeps its four
 * fields, and the claim is read back with `whoActs`.
 */
export interface AgentDelegationClaim {
  readonly issuanceId: string;
  readonly humanId: string;
  readonly companyId: string;
  /** The person, when they said yes to the plan this request carries out. */
  readonly approvingHumanId: string | null;
}

/**
 * SCHED-3A: the request is scheduled work with nobody present. The identity's
 * principal (a robot, or an AI employee running a routine) acts for the holder
 * of one standing authority, in one company, while the work it was given is
 * leased to it. There is no approving person to name, ever. Only a host
 * authenticate function returns it; it is read back with `whoActs`.
 */
export interface StandingAuthorityClaim {
  readonly authorityId: string;
  readonly holderId: string;
  readonly companyId: string;
  /** The leased work, as the database names it (`occurrence:<schedule>:<date>`). */
  readonly work: string;
  readonly leaseToken: string;
  /** Who carries it out: the schedule's own robot, or an AI employee. */
  readonly executor: 'robot' | 'aiEmployee';
  /** STANDING-YES-1: the operations that this one use may carry out although a
   * person confirms them otherwise. Only for the work `ask:`; absent: none. */
  readonly operations?: readonly string[];
}

/**
 * DOOR-1: the request is one call of a program of the company (the identity's
 * principal), which came through the door for programs. The database gave the
 * handle to the process that took the call and to nobody else; it is shown
 * again at the start of every transaction. There is no person in it.
 */
export interface ProgramCallClaim {
  readonly connectionId: string;
  readonly companyId: string;
  /** Known only to the process that took the call. Never logged or answered. */
  readonly handle: string;
  /** SHA-256 of what was asked, in hex: the handle is good for that alone. */
  readonly requestDigest: string;
}

export type AuthenticateRequest = (request: UntrustedRequestInput) => Promise<
  | (AuthenticatedIdentity & {
      readonly agent?: AgentDelegationClaim;
      readonly standing?: StandingAuthorityClaim;
      readonly program?: ProgramCallClaim;
    })
  | null
>;

export class AuthenticationRequiredError extends Error {
  override readonly name = 'AuthenticationRequiredError';
}

export class InvalidAuthenticatedIdentityError extends Error {
  override readonly name = 'InvalidAuthenticatedIdentityError';
}

export class UntrustedIdentityInputError extends Error {
  override readonly name = 'UntrustedIdentityInputError';
}

const issuedContexts = new WeakSet<object>();
const agentDelegations = new WeakMap<object, AgentDelegationClaim>();
const standingAuthorities = new WeakMap<object, StandingAuthorityClaim>();
const programCalls = new WeakMap<object, ProgramCallClaim>();
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const forbiddenArgumentNames = new Set([
  'environmentId',
  'environment_id',
  'legalEntityId',
  'legal_entity_id',
  'principalId',
  'principal_id',
  'tenantId',
  'tenant_id',
]);
const forbiddenHeaderNames = new Set([
  'environment-id',
  'legal-entity-id',
  'principal-id',
  'tenant-id',
  'x-environment-id',
  'x-legal-entity-id',
  'x-principal-id',
  'x-tenant-id',
]);

export class AuthenticatedRequestEntryAdapter {
  constructor(
    private readonly authenticate: AuthenticateRequest,
    /** STEPS-1: a step of a list has a request identity the host derives. */
    private readonly nextRequestId: () => string = randomUUID,
  ) {}

  async enter(request: UntrustedRequestInput): Promise<TrustedRequestContext> {
    rejectCallerSuppliedIdentity(request);
    const identity = await this.authenticate(request);
    if (!identity) {
      throw new AuthenticationRequiredError(
        'authenticated request identity is required',
      );
    }
    const { agent, standing, program, ...principal } = identity;
    validateAuthenticatedIdentity(principal);
    if ([agent, standing, program].filter(Boolean).length > 1)
      throw new InvalidAuthenticatedIdentityError(
        'a request acts for a person who asked, under a standing authority or as a program, never two of them',
      );
    const delegation = agent ? validatedAgentClaim(agent, principal) : null;
    const authority = standing
      ? validatedStandingClaim(standing, principal)
      : null;
    const call = program ? validatedProgramClaim(program) : null;

    const context: TrustedRequestContext = Object.freeze({
      environmentId: principal.environmentId,
      principalId: principal.principalId,
      requestId: this.nextRequestId(),
      tenantId: principal.tenantId,
    });
    issuedContexts.add(context);
    if (delegation) agentDelegations.set(context, delegation);
    if (authority) standingAuthorities.set(context, authority);
    if (call) programCalls.set(context, call);
    return context;
  }
}

export function assertTrustedRequestContext(
  value: unknown,
): asserts value is TrustedRequestContext {
  if (
    typeof value !== 'object' ||
    value === null ||
    !issuedContexts.has(value)
  ) {
    throw new TypeError(
      'trusted request context must be issued by AuthenticatedRequestEntryAdapter',
    );
  }
}

/**
 * DOOR-1: the one closed answer to "who acts". Every place that treats anybody
 * other than a person differently asks this and answers for all of them, so that
 * a fifth kind does not compile until each place has ruled on it. Nothing else
 * reads a claim back (`test/architecture/who-acts.test.ts`).
 *
 * A workflow's own run is no kind of its own here: it acts as the principal of
 * its workflow, through a gateway of its own, and the database knows it.
 */
export type WhoActs =
  | { readonly kind: 'person' }
  | { readonly kind: 'aiEmployee'; readonly claim: AgentDelegationClaim }
  | { readonly kind: 'scheduledRun'; readonly claim: StandingAuthorityClaim }
  | { readonly kind: 'program'; readonly claim: ProgramCallClaim };

export function whoActs(context: TrustedRequestContext): WhoActs {
  assertTrustedRequestContext(context);
  const agent = agentDelegations.get(context);
  if (agent) return { kind: 'aiEmployee', claim: agent };
  const standing = standingAuthorities.get(context);
  if (standing) return { kind: 'scheduledRun', claim: standing };
  const program = programCalls.get(context);
  if (program) return { kind: 'program', claim: program };
  return { kind: 'person' };
}

/** One ruling for each kind of actor; a missing one does not compile. */
export interface ActorRulings<T> {
  readonly person: () => T;
  readonly aiEmployee: (claim: AgentDelegationClaim) => T;
  readonly scheduledRun: (claim: StandingAuthorityClaim) => T;
  readonly program: (claim: ProgramCallClaim) => T;
}

export function ruleByActor<T>(
  context: TrustedRequestContext,
  rulings: ActorRulings<T>,
): T {
  const who = whoActs(context);
  switch (who.kind) {
    case 'person':
      return rulings.person();
    case 'aiEmployee':
      return rulings.aiEmployee(who.claim);
    case 'scheduledRun':
      return rulings.scheduledRun(who.claim);
    case 'program':
      return rulings.program(who.claim);
  }
}

/** STANDING-YES-1: the one use of a standing yes this request is, or null. The step of
 * an action works under a copy of its request with an ID of its own: that is no such
 * use, and what a use alone may do is refused there. */
export function leasedAsk(
  context: TrustedRequestContext,
): StandingAuthorityClaim | null {
  if (!issuedContexts.has(context)) return null;
  const who = whoActs(context);
  return who.kind === 'scheduledRun' && who.claim.work.startsWith('ask:')
    ? who.claim
    : null;
}

function validatedProgramClaim(program: ProgramCallClaim): ProgramCallClaim {
  const claim = Object.freeze({
    connectionId: program.connectionId,
    companyId: program.companyId,
    handle: program.handle,
    requestDigest: program.requestDigest,
  });
  for (const [name, value] of Object.entries(claim))
    if (
      typeof value !== 'string' ||
      !(
        name === 'handle' || name === 'requestDigest'
          ? /^[0-9a-f]{64}$/u
          : uuidPattern
      ).test(value)
    )
      throw new InvalidAuthenticatedIdentityError(
        `program call ${name} is malformed`,
      );
  return claim;
}

function validatedStandingClaim(
  standing: StandingAuthorityClaim,
  principal: AuthenticatedIdentity,
): StandingAuthorityClaim {
  const claim = Object.freeze({
    authorityId: standing.authorityId,
    holderId: standing.holderId,
    companyId: standing.companyId,
    work: standing.work,
    leaseToken: standing.leaseToken,
    executor: standing.executor,
    ...(standing.operations && {
      operations: Object.freeze([...standing.operations]),
    }),
  });
  const { operations = [], ...named } = claim;
  if (
    (operations.length > 0 && !claim.work.startsWith('ask:')) ||
    operations.length > 64 ||
    operations.some(
      (one) => typeof one !== 'string' || !/^[a-z][\w.:-]{0,199}$/u.test(one),
    )
  )
    throw new InvalidAuthenticatedIdentityError(
      'standing authority operations are malformed',
    );
  for (const [name, value] of Object.entries(named))
    if (
      typeof value !== 'string' ||
      !(
        name === 'work'
          ? /^[a-z]+:[0-9a-f:-]{1,120}$/u
          : name === 'executor'
            ? /^(?:robot|aiEmployee)$/u
            : uuidPattern
      ).test(value)
    )
      throw new InvalidAuthenticatedIdentityError(
        `standing authority ${name} is malformed`,
      );
  if (claim.holderId === principal.principalId)
    throw new InvalidAuthenticatedIdentityError(
      'a standing authority names its holder, never the one that acts for them',
    );
  return claim;
}

function validatedAgentClaim(
  agent: AgentDelegationClaim,
  principal: AuthenticatedIdentity,
): AgentDelegationClaim {
  const claim = Object.freeze({
    issuanceId: agent.issuanceId,
    humanId: agent.humanId,
    companyId: agent.companyId,
    approvingHumanId: agent.approvingHumanId,
  });
  for (const [name, value] of Object.entries(claim))
    if (
      !(name === 'approvingHumanId' && value === null) &&
      (typeof value !== 'string' || !uuidPattern.test(value))
    )
      throw new InvalidAuthenticatedIdentityError(
        `agent delegation ${name} must be a UUID`,
      );
  if (
    claim.humanId === principal.principalId ||
    (claim.approvingHumanId !== null &&
      claim.approvingHumanId !== claim.humanId)
  )
    throw new InvalidAuthenticatedIdentityError(
      'agent delegation must name the asking person, never the agent',
    );
  return claim;
}

function rejectCallerSuppliedIdentity(request: UntrustedRequestInput): void {
  for (const headerName of Object.keys(request.headers ?? {})) {
    if (forbiddenHeaderNames.has(headerName.toLowerCase())) {
      throw new UntrustedIdentityInputError(
        `caller-supplied identity header is forbidden: ${headerName}`,
      );
    }
  }

  for (const argumentName of Object.keys(request.arguments ?? {})) {
    if (forbiddenArgumentNames.has(argumentName)) {
      throw new UntrustedIdentityInputError(
        `caller-supplied identity argument is forbidden: ${argumentName}`,
      );
    }
  }
}

function validateAuthenticatedIdentity(identity: AuthenticatedIdentity): void {
  for (const [name, value] of Object.entries(identity)) {
    if (!uuidPattern.test(value)) {
      throw new InvalidAuthenticatedIdentityError(
        `authenticated ${name} must be a UUID`,
      );
    }
  }
}
