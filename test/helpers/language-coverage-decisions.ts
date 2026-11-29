import { existsSync, globSync, readFileSync } from 'node:fs';
import { basename, resolve } from 'node:path';

import type {
  LanguageCoverageDecision,
  LanguageCoverageDecisionCategory,
  LanguageCoverageLedger,
  LanguageCoverageObservationSnapshot,
} from './language-conformance-ledger.js';
import {
  regenerateCoverageDecisions,
  type CoverageDecisionsDocument,
  type CoverageRegeneration,
} from './language-coverage-regenerate.js';

/**
 * HOT-FILES-1: the language-coverage decision record in three parts, so two
 * packets that each touch coverage never edit the same file.
 *
 * 1. `coverage-decisions.json` -- the reviewed base: the three decisions'
 *    names, categories, rationale and revisit conditions, the
 *    accepted-but-unhonored inventory and the reviewed obligation kinds. It
 *    carries no digest.
 * 2. `decisions/<packet>.json` -- one small file per packet: the sentence it
 *    adds to a decision's rationale, the obligation kinds it reviewed, and any
 *    accepted-but-unhonored ids it adds. The loader appends them to the base
 *    in file-name order.
 * 3. `coverage-digests.json` -- the generated part (ledger digest, observation
 *    snapshot, each decision's set digests and identity). In build mode
 *    (`languageCoverageDigestRegeneration`) nothing is committed: preflight and
 *    check:language-coverage derive it from the ledger every run, exactly as
 *    BUILD-MODE-1's regeneration rewrote it before. In strict mode the file is
 *    required, and a stale digest or identity is refused as before.
 *
 * A new obligation KIND still fails in both modes until a reviewed list (the
 * base or a packet file) names it.
 */
export const COVERAGE_DECISIONS_BASE_PATH =
  'test/fixtures/g2/language-conformance/coverage-decisions.json';
export const COVERAGE_DECISIONS_PACKET_DIRECTORY =
  'test/fixtures/g2/language-conformance/decisions';
export const COVERAGE_DIGESTS_PATH =
  'test/fixtures/g2/language-conformance/coverage-digests.json';
export const COVERAGE_DIGESTS_VERSION =
  'northstar.language-coverage-digests/v1';

const CATEGORIES: readonly LanguageCoverageDecisionCategory[] = [
  'observedRelationScope',
  'observedOutsideRelationScope',
  'unobserved',
];

export interface ReviewedCoverageDecision {
  readonly category: LanguageCoverageDecisionCategory;
  readonly decisionName: string;
  readonly rationale: string;
  readonly revisitCondition: string;
}

export interface ReviewedCoverageDecisions {
  readonly acceptedButUnhonoredObligationIds: readonly string[];
  readonly decisions: readonly ReviewedCoverageDecision[];
  readonly obligationKinds: readonly string[];
  readonly version: string;
}

export interface PacketCoverageDecision {
  readonly acceptedButUnhonoredObligationIds?: readonly string[];
  readonly obligationKinds?: readonly string[];
  readonly packet: string;
  readonly rationale?: Readonly<
    Partial<Record<LanguageCoverageDecisionCategory, string>>
  >;
}

export interface CoverageDigests {
  readonly decisions: Readonly<
    Record<
      string,
      Pick<
        LanguageCoverageDecision,
        | 'acceptedButUnhonoredSetDigest'
        | 'decisionId'
        | 'ledgerDigest'
        | 'obligationSetDigest'
      >
    >
  >;
  readonly ledgerDigest: string;
  readonly observationSnapshot: LanguageCoverageObservationSnapshot;
  readonly version: string;
}

export interface CoverageDecisionPaths {
  readonly base: string;
  readonly digests: string;
  readonly packets: string;
}

export function coverageDecisionPaths(
  env: Record<string, string | undefined> = process.env,
): CoverageDecisionPaths {
  return {
    base: env.PREFLIGHT_DECISIONS_PATH ?? COVERAGE_DECISIONS_BASE_PATH,
    digests: env.PREFLIGHT_DIGESTS_PATH ?? COVERAGE_DIGESTS_PATH,
    packets:
      env.PREFLIGHT_DECISIONS_DIRECTORY ?? COVERAGE_DECISIONS_PACKET_DIRECTORY,
  };
}

/** Pure: the base with every packet file appended, in the order given. */
export function composeCoverageDecisions(
  base: ReviewedCoverageDecisions,
  packets: readonly PacketCoverageDecision[],
): ReviewedCoverageDecisions {
  const kinds = new Set(base.obligationKinds);
  const accepted = [...base.acceptedButUnhonoredObligationIds];
  const additions = new Map<LanguageCoverageDecisionCategory, string[]>();
  for (const packet of packets) {
    for (const kind of packet.obligationKinds ?? []) kinds.add(kind);
    accepted.push(...(packet.acceptedButUnhonoredObligationIds ?? []));
    for (const category of CATEGORIES) {
      const sentence = packet.rationale?.[category];
      if (sentence !== undefined) {
        additions.set(category, [...(additions.get(category) ?? []), sentence]);
      }
    }
  }
  return {
    ...base,
    acceptedButUnhonoredObligationIds: accepted,
    decisions: base.decisions.map((decision) => ({
      ...decision,
      rationale: [
        decision.rationale,
        ...(additions.get(decision.category) ?? []),
      ].join(' '),
    })),
    obligationKinds: [...kinds].sort(),
  };
}

/** Pure: the full evaluator document, its generated part taken from `digests`. */
export function applyCoverageDigests(
  reviewed: ReviewedCoverageDecisions,
  digests: CoverageDigests,
): CoverageDecisionsDocument {
  return {
    acceptedButUnhonoredObligationIds:
      reviewed.acceptedButUnhonoredObligationIds,
    decisions: reviewed.decisions.map((decision) => {
      const generated = digests.decisions[decision.decisionName];
      if (generated === undefined) {
        throw new Error(
          `LANGUAGE_COVERAGE_DIGESTS_MISSING_DECISION: ${decision.decisionName} has no entry in the digests`,
        );
      }
      return {
        acceptedButUnhonoredSetDigest: generated.acceptedButUnhonoredSetDigest,
        category: decision.category,
        decisionId: generated.decisionId,
        ledgerDigest: generated.ledgerDigest,
        obligationSetDigest: generated.obligationSetDigest,
        rationale: decision.rationale,
        revisitCondition: decision.revisitCondition,
      };
    }),
    ledgerDigest: digests.ledgerDigest,
    obligationKinds: reviewed.obligationKinds,
    observationSnapshot: digests.observationSnapshot,
    version: reviewed.version,
  };
}

/** Pure: the generated part of a full document. */
export function extractCoverageDigests(
  document: CoverageDecisionsDocument,
): CoverageDigests {
  return {
    decisions: Object.fromEntries(
      document.decisions.map((decision) => [
        decision.decisionId.slice(0, decision.decisionId.lastIndexOf('@')),
        {
          acceptedButUnhonoredSetDigest: decision.acceptedButUnhonoredSetDigest,
          decisionId: decision.decisionId,
          ledgerDigest: decision.ledgerDigest,
          obligationSetDigest: decision.obligationSetDigest,
        },
      ]),
    ),
    ledgerDigest: document.ledgerDigest,
    observationSnapshot: document.observationSnapshot,
    version: COVERAGE_DIGESTS_VERSION,
  };
}

/**
 * Pure: the document with every digest derived from the ledger and the
 * observed set (BUILD-MODE-1's regeneration; refuses a new obligation kind).
 */
export function deriveCoverageDecisions(
  reviewed: ReviewedCoverageDecisions,
  ledger: LanguageCoverageLedger,
  observed: ReadonlySet<string>,
): CoverageRegeneration {
  const placeholder: CoverageDecisionsDocument = {
    acceptedButUnhonoredObligationIds:
      reviewed.acceptedButUnhonoredObligationIds,
    decisions: reviewed.decisions.map((decision) => ({
      acceptedButUnhonoredSetDigest: '',
      category: decision.category,
      decisionId: `${decision.decisionName}@pending`,
      ledgerDigest: '',
      obligationSetDigest: '',
      rationale: decision.rationale,
      revisitCondition: decision.revisitCondition,
    })),
    ledgerDigest: '',
    obligationKinds: reviewed.obligationKinds,
    observationSnapshot: {} as LanguageCoverageObservationSnapshot,
    version: reviewed.version,
  };
  return regenerateCoverageDecisions(placeholder, ledger, observed);
}

export function readReviewedCoverageDecisions(
  root: string,
  paths: CoverageDecisionPaths = coverageDecisionPaths(),
): ReviewedCoverageDecisions {
  const base = validateBase(readJson(resolve(root, paths.base)), paths.base);
  const packets = globSync('*.json', { cwd: resolve(root, paths.packets) })
    .sort()
    .map((file) =>
      validatePacket(
        readJson(resolve(root, paths.packets, file)),
        `${paths.packets}/${file}`,
      ),
    );
  return composeCoverageDecisions(base, packets);
}

export function readCoverageDigests(
  root: string,
  paths: CoverageDecisionPaths = coverageDecisionPaths(),
): CoverageDigests | undefined {
  const path = resolve(root, paths.digests);
  if (!existsSync(path)) return undefined;
  const value = readJson(path);
  if (value.version !== COVERAGE_DIGESTS_VERSION) {
    throw new Error(
      `LANGUAGE_COVERAGE_DIGESTS_VERSION_INVALID: ${paths.digests} is ${String(value.version)}`,
    );
  }
  return value as unknown as CoverageDigests;
}

function validateBase(
  value: Record<string, unknown>,
  source: string,
): ReviewedCoverageDecisions {
  for (const generated of ['ledgerDigest', 'observationSnapshot']) {
    if (Object.hasOwn(value, generated)) {
      throw new Error(
        `LANGUAGE_COVERAGE_BASE_CARRIES_DIGEST: ${source} has ${generated}; digests live in ${COVERAGE_DIGESTS_PATH} (strict mode) or are derived (build mode)`,
      );
    }
  }
  const decisions = value.decisions;
  if (
    !Array.isArray(decisions) ||
    decisions.length !== CATEGORIES.length ||
    !decisions.every(
      (decision: unknown) =>
        isRecord(decision) &&
        Object.keys(decision).sort().join() ===
          'category,decisionName,rationale,revisitCondition' &&
        CATEGORIES.includes(
          decision.category as LanguageCoverageDecisionCategory,
        ) &&
        typeof decision.decisionName === 'string' &&
        typeof decision.rationale === 'string' &&
        typeof decision.revisitCondition === 'string',
    ) ||
    new Set(
      decisions.map((decision: { category: string }) => decision.category),
    ).size !== CATEGORIES.length
  ) {
    throw new Error(
      `LANGUAGE_COVERAGE_BASE_INVALID: ${source} must hold one decision per category, each exactly {category, decisionName, rationale, revisitCondition}`,
    );
  }
  requireStrings(
    value.acceptedButUnhonoredObligationIds,
    `${source}#acceptedButUnhonoredObligationIds`,
  );
  requireStrings(value.obligationKinds, `${source}#obligationKinds`);
  if (typeof value.version !== 'string') {
    throw new Error(`LANGUAGE_COVERAGE_BASE_INVALID: ${source} has no version`);
  }
  return value as unknown as ReviewedCoverageDecisions;
}

function validatePacket(
  value: Record<string, unknown>,
  source: string,
): PacketCoverageDecision {
  const name = basename(source, '.json');
  const allowed = new Set([
    'acceptedButUnhonoredObligationIds',
    'obligationKinds',
    'packet',
    'rationale',
  ]);
  const unknown = Object.keys(value).filter((key) => !allowed.has(key));
  if (unknown.length > 0 || value.packet !== name) {
    throw new Error(
      `LANGUAGE_COVERAGE_PACKET_DECISION_INVALID: ${source} must be {packet: "${name}", rationale?, obligationKinds?, acceptedButUnhonoredObligationIds?}${unknown.length ? `; unknown ${unknown.join(', ')}` : ''}`,
    );
  }
  if (value.rationale !== undefined) {
    if (!isRecord(value.rationale)) {
      throw new Error(
        `LANGUAGE_COVERAGE_PACKET_DECISION_INVALID: ${source}#rationale is not an object`,
      );
    }
    for (const [category, sentence] of Object.entries(value.rationale)) {
      if (
        !CATEGORIES.includes(category as LanguageCoverageDecisionCategory) ||
        typeof sentence !== 'string' ||
        sentence.trim() === ''
      ) {
        throw new Error(
          `LANGUAGE_COVERAGE_PACKET_DECISION_INVALID: ${source}#rationale.${category} must be a non-empty sentence for one of ${CATEGORIES.join(', ')}`,
        );
      }
    }
  }
  if (value.obligationKinds !== undefined) {
    requireStrings(value.obligationKinds, `${source}#obligationKinds`);
  }
  if (value.acceptedButUnhonoredObligationIds !== undefined) {
    requireStrings(
      value.acceptedButUnhonoredObligationIds,
      `${source}#acceptedButUnhonoredObligationIds`,
    );
  }
  return value as unknown as PacketCoverageDecision;
}

function requireStrings(value: unknown, source: string): void {
  if (
    !Array.isArray(value) ||
    !value.every((entry) => typeof entry === 'string')
  ) {
    throw new Error(`LANGUAGE_COVERAGE_INVALID_STRING_ARRAY: ${source}`);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readJson(path: string): Record<string, unknown> {
  const value = JSON.parse(readFileSync(path, 'utf8')) as unknown;
  if (!isRecord(value)) {
    throw new Error(`LANGUAGE_COVERAGE_INVALID_JSON_OBJECT: ${path}`);
  }
  return value;
}
