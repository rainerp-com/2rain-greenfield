import {
  UPGRADE_CODES_V1,
  type UpgradeFinding,
} from './upgrade-diagnostics.js';

import { COMPILE_REFERENCE_PATH } from '@north-star/canonical-model';
import type { UntrustedDefinitionSandboxAttestation } from '@north-star/compiler';

import { createChainApplier } from './apply.js';
import { upgradeAsks } from './upgrade-asks.js';
import { compileCustomizationCandidate } from './candidate.js';
import { replayCustomizationPatches } from './upgrade-replay.js';
import {
  parseSerializedRelease,
  serializeRelease,
} from './release-envelope.js';
import type {
  SandboxRequest,
  SandboxResponse,
  SandboxStep,
} from './sandbox.js';

/**
 * One isolated compile request: every chain prefix from `startAt` compiled in
 * order, each against the previous prefix's release. Only the isolated worker
 * (`sandbox-worker.ts`) calls this with a real attestation; it lives in its own
 * module so a profile or benchmark runs exactly this code.
 */
export function compileChain(
  request: SandboxRequest,
  sandbox: UntrustedDefinitionSandboxAttestation,
): SandboxResponse {
  let parent = parseSerializedRelease(request.tip);
  if (request.questions) return asked(request);
  const steps: SandboxStep[] = [];
  const seen = new Map<string, Record<string, unknown>>();
  // COMPILE-PERF-2: each prefix continues the previous prefix's replay
  // instead of replaying the whole chain again (off on the reference path).
  const applier =
    COMPILE_REFERENCE_PATH || request.upgradeBaseRoot
      ? undefined
      : createChainApplier();
  for (
    let length = request.upgradeBaseRoot
      ? request.chain.length
      : (request.startAt ?? 0) + 1;
    length <= request.chain.length;
    length += 1
  ) {
    const result = compileCustomizationCandidate({
      acknowledgement:
        request.stepAcknowledgements?.[steps.length] ?? request.acknowledgement,
      base: request.base,
      chain: request.chain.slice(0, length),
      parent,
      ...(request.historical ? { historical: true } : {}),
      ...(request.recorded ? { recorded: true } : {}),
      ...(request.stepProfiles?.[steps.length]
        ? { compilerSemanticProfileVersion: request.stepProfiles[steps.length] }
        : {}),
      ...(request.origins && { origins: request.origins }),
      upgradeReplay: !!request.upgradeBaseRoot,
      ...(request.activeRoleKeys && { activeRoleKeys: request.activeRoleKeys }),
      ...(request.answers && { answers: request.answers }),
      ...(applier && { applier }),
      ...(request.changeSetPreview &&
        length === request.chain.length && { changeSetPreview: true }),
      ...(request.reviewEndingOn !== undefined &&
        length === request.chain.length && {
          reviewEndingOn: request.reviewEndingOn,
        }),
      sandbox,
    });
    if (result.status === 'replayConflict') {
      const { findings, blocked } = result;
      // Only something that rests on what was left out, and was not listed.
      const code = findings[0]?.code ?? 'RETIRED_TARGET';
      return {
        code,
        message: UPGRADE_CODES_V1[code],
        status: 'rejected',
        replayDiagnostics: { findings, blocked },
        diagnostics: findings.map((finding) => ({
          ...finding,
          firstPartyBase: request.upgradeBaseRoot,
        })),
      };
    }
    if (request.upgradeBaseRoot && result.status === 'rejected') {
      const findings: UpgradeFinding[] = (
        result.diagnostics.length ? result.diagnostics : [null]
      ).map((raw) => {
        const detail = raw as { subjectId?: string; message?: string } | null;
        const subject = detail?.subjectId ?? request.upgradeBaseRoot!;
        const patchIndex = request.chain.findIndex(
          (p) => p.kind === 'addValidation' && p.rule.ruleId === subject,
        );
        const patch = request.chain[patchIndex];
        if (
          patch?.kind === 'addValidation' &&
          /satisfying and violating/u.test(detail?.message ?? '')
        )
          return {
            code: 'UNSATISFIABLE_RULE',
            subject,
            expected: patch.rule.ruleId,
            observed: detail,
            patchIndex,
            patchKind: patch.kind,
            memberIndex: 0,
            editIndex: 0,
            ...(request.origins?.[patchIndex] && {
              patchId: request.origins[patchIndex]!.patchId,
            }),
          };
        return {
          code: 'WHOLE_PACKAGE_FAILURE',
          subject,
          expected: request.upgradeBaseRoot,
          observed: detail ?? result.message,
        };
      });
      return {
        status: 'rejected',
        code: findings[0]!.code,
        message: result.message,
        diagnostics: findings.map((finding) => ({
          ...finding,
          firstPartyBase: request.upgradeBaseRoot,
        })),
        replayDiagnostics: { findings, blocked: [] },
      };
    }
    if (result.status === 'refused') {
      return {
        code: result.code,
        message: result.message,
        patchIndex: result.patchIndex,
        ...memberOf(result),
        status: 'refused',
      };
    }
    if (result.status === 'unsupported') {
      return {
        message: result.message,
        missingCapability: result.missingCapability,
        patchIndex: result.patchIndex,
        ...memberOf(result),
        status: 'unsupported',
      };
    }
    if (result.status === 'rejected') {
      return {
        diagnostics: result.diagnostics,
        message: result.message,
        patchIndex: length - 1,
        status: 'rejected',
      };
    }
    steps.push({
      ...(result.changeSet && { changeSet: result.changeSet }),
      diff: result.diff,
      release: shareUnchangedArtifacts(serializeRelease(result), seen),
      rendered: result.rendered,
    });
    parent = result;
  }
  return { status: 'compiled', steps };
}

/** UPGRADE-REPAIR-1: what the company is asked. */
function asked(request: SandboxRequest): SandboxResponse {
  const { base, retained, chain, origins = [], activeRoleKeys } = request;
  const live = request.answers?.live ?? [];
  const asks =
    retained && base !== 'tip'
      ? upgradeAsks({ base, retained, chain, origins, activeRoleKeys, live })
      : null;
  if (asks)
    return {
      code: 'CUSTOMIZE_ASKED',
      message: 'The company is asked.',
      status: 'refused',
      asks,
    };
  // A design that a change was drafted on may be wanted first: the report says
  // which, as in the compile itself.
  const made =
    base === 'tip'
      ? null
      : replayCustomizationPatches(base, chain, origins, activeRoleKeys, {
          live,
          all: live,
        });
  return {
    code: 'CUSTOMIZE_ANSWER_NOT_ASKED',
    message:
      'What stops this version is a fault of ours, and no answer changes it.',
    status: 'refused',
    ...(made?.status === 'replayConflict' && {
      replayDiagnostics: { findings: made.findings, blocked: made.blocked },
    }),
  };
}

/**
 * Consecutive steps of one chain repeat most of their content-addressed
 * artifacts. An artifact entry equal in every field to one an earlier step
 * returned is replaced by that same entry, so the answer's structured clone
 * sends it once and refers to it after (the values the parent receives are
 * unchanged; only repeated entries become one shared object).
 */
function shareUnchangedArtifacts(
  release: SandboxStep['release'],
  seen: Map<string, Record<string, unknown>>,
): SandboxStep['release'] {
  if (COMPILE_REFERENCE_PATH) return release;
  return {
    ...release,
    artifacts: release.artifacts.map((artifact) => {
      const key = String(artifact.contentHash);
      const earlier = seen.get(key);
      if (earlier && sameEntry(earlier, artifact)) return earlier;
      seen.set(key, artifact);
      return artifact;
    }),
  };
}

function sameEntry(
  left: Record<string, unknown>,
  right: Record<string, unknown>,
): boolean {
  const keys = Object.keys(left);
  return (
    keys.length === Object.keys(right).length &&
    keys.every((key) => Object.hasOwn(right, key) && left[key] === right[key])
  );
}

function memberOf(result: {
  readonly memberIndex?: number;
  readonly memberTitle?: string;
}) {
  return result.memberIndex === undefined
    ? {}
    : {
        memberIndex: result.memberIndex,
        ...(result.memberTitle !== undefined && {
          memberTitle: result.memberTitle,
        }),
      };
}
