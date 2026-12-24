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
 * fields, and the claim is read back with `agentDelegationOf`.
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
 * authenticate function returns it; it is read back with `standingAuthorityOf`.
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
}

export type AuthenticateRequest = (request: UntrustedRequestInput) => Promise<
  | (AuthenticatedIdentity & {
      readonly agent?: AgentDelegationClaim;
      readonly standing?: StandingAuthorityClaim;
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
    const { agent, standing, ...principal } = identity;
    validateAuthenticatedIdentity(principal);
    if (agent && standing)
      throw new InvalidAuthenticatedIdentityError(
        'a request acts for a person who asked or under a standing authority, never both',
      );
    const delegation = agent ? validatedAgentClaim(agent, principal) : null;
    const authority = standing
      ? validatedStandingClaim(standing, principal)
      : null;

    const context: TrustedRequestContext = Object.freeze({
      environmentId: principal.environmentId,
      principalId: principal.principalId,
      requestId: this.nextRequestId(),
      tenantId: principal.tenantId,
    });
    issuedContexts.add(context);
    if (delegation) agentDelegations.set(context, delegation);
    if (authority) standingAuthorities.set(context, authority);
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
 * The AI-employee delegation an issued context acts under, or null when the
 * context is a person's (or any other principal acting as itself).
 */
export function agentDelegationOf(
  context: TrustedRequestContext,
): AgentDelegationClaim | null {
  assertTrustedRequestContext(context);
  return agentDelegations.get(context) ?? null;
}

/**
 * SCHED-3A: the standing authority an issued context acts under, or null when
 * a person is present (or asked). A check that wants a person refuses on it.
 */
export function standingAuthorityOf(
  context: TrustedRequestContext,
): StandingAuthorityClaim | null {
  assertTrustedRequestContext(context);
  return standingAuthorities.get(context) ?? null;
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
  });
  for (const [name, value] of Object.entries(claim))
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
