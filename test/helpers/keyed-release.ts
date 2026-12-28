/**
 * FIND-AND-NOTICE-1: a next version of the shipped application, compiled as the
 * changes of a company are today, with the stored search key of each type. The
 * other fixtures compile for older readers, which know no key.
 */
import assert from 'node:assert/strict';
import { resolve } from 'node:path';

import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import {
  narrowAcknowledgementToDeclared,
  readUnboundPermissionAcknowledgementFor,
} from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import {
  canonicalize,
  normalizeApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import {
  compileApplicationRelease,
  DEFAULT_COMPILER_LIMITS,
  expectedActiveReleaseFrom,
  MODULE_COMPILER_PROFILE,
} from '../../packages/compiler/src/index.js';
import {
  customPermissionBindings,
  serializeRelease,
} from '../../packages/customization/src/index.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';

export function keyedRelease(authored: Record<string, unknown>) {
  const { application, applications, bootstrap } = parseCompiledApplication(
    readCompiledRelease('apps/web/release/app.compiled'),
  );
  const normalized = normalizeApplicationPackage(authored);
  const normalizedDefinitionBytes = new TextEncoder().encode(
    canonicalize(normalized),
  );
  const acknowledgement = narrowAcknowledgementToDeclared(
    readUnboundPermissionAcknowledgementFor(
      resolve('apps/web/release/app.authored.json'),
      normalized.package.packageId,
    ),
    new Set(normalized.permissions.map((one) => one.permissionId)),
  );
  const compiled = compileApplicationRelease(
    {
      kind: 'compilerInput',
      dependencies: [],
      expectedActiveRelease: expectedActiveReleaseFrom(application.compiled),
      limits: { ...DEFAULT_COMPILER_LIMITS },
      normalizedDefinitionBytes,
      profile: {
        ...MODULE_COMPILER_PROFILE,
        languageVersion: normalized.languageVersion,
        normalizationProfileVersion: normalized.normalizationProfileVersion,
      },
    },
    {
      ...acknowledgement,
      evaluatorBindings: [
        ...(acknowledgement.evaluatorBindings ?? []),
        ...customPermissionBindings(authored),
      ],
    },
  );
  assert.ok(
    compiled.status === 'compiled',
    JSON.stringify(compiled.status === 'compiled' ? [] : compiled.diagnostics),
  );
  return {
    schemaVersion: 'northstar.web:compiled-application-release/v2',
    applications: [
      ...applications.map(serializeRelease),
      serializeRelease({ compiled, normalizedDefinitionBytes }),
    ],
    bootstrap: serializeRelease(bootstrap),
  };
}
