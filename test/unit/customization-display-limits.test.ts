import assert from 'node:assert/strict';
import test from 'node:test';

import type { SurfaceList } from '../../packages/canonical-model/src/index.js';
import {
  compileInSandbox,
  CustomizationPatchSchema,
  parseSerializedRelease,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import {
  LIST_COLUMN_DISPLAY_LIMIT,
  RECORD_FIELD_DISPLAY_LIMIT,
  RECORD_RELATED_DISPLAY_LIMIT,
} from '../../packages/customization/src/apply.js';
import type { CompiledSurfaceDefinition } from '../../apps/web/src/surface-contract.js';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { readUnboundPermissionAcknowledgementFor } from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { serializeRelease } from '../../packages/customization/src/index.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';

// X10: link and column counts are display rules, not storage rules.
const entity = 'northstar.app:entity.custom_work_order';
const parse = (input: unknown): CustomizationPatch => {
  const parsed = CustomizationPatchSchema.safeParse(input);
  if (!parsed.success) throw new Error(JSON.stringify(parsed.error.issues));
  return parsed.data as CustomizationPatch;
};

test('a record type with 10 links and 40 fields compiles and its default list shows the first 16 columns', async () => {
  const field = (index: number) => ({
    label: index === 0 ? 'Name' : `Detail ${index}`,
    type: 'text',
  });
  const targets = ['party', 'item', 'location'];
  const type = parse({
    fields: Array.from({ length: 24 }, (_, index) => field(index)),
    kind: 'addRecordType',
    label: 'Work order',
  });
  const links = Array.from({ length: 10 }, (_, index) =>
    parse({
      entity,
      kind: 'addLink',
      label: `Link ${index + 1}`,
      target: `northstar.app:entity.${targets[index % targets.length]}`,
    }),
  );
  const added = Array.from({ length: 16 }, (_, index) =>
    parse({
      entity,
      field: field(24 + index),
      kind: 'addField',
      screens: 'record',
    }),
  );
  const authoredPath = resolve('apps/web/release/app.authored.json');
  const base = JSON.parse(readFileSync(authoredPath, 'utf8')) as Record<
    string,
    unknown
  >;
  const tip = parseCompiledApplication(
    readCompiledRelease(resolve('apps/web/release/app.compiled')) as unknown,
  ).application;
  const result = await compileInSandbox({
    acknowledgement: readUnboundPermissionAcknowledgementFor(
      authoredPath,
      'northstar.app:package.application',
    ),
    base,
    chain: [
      parse({
        kind: 'changeSet',
        patches: [type, ...links, ...added.slice(0, 5)],
      }),
      parse({ kind: 'changeSet', patches: added.slice(5) }),
    ],
    tip: serializeRelease(tip),
  });
  assert.equal(
    result.status,
    'compiled',
    JSON.stringify(result.status === 'compiled' ? [] : result),
  );
  if (result.status !== 'compiled') return;
  const compiled = parseSerializedRelease(result.steps.at(-1)!.release);
  const definition = JSON.parse(
    new TextDecoder().decode(compiled.normalizedDefinitionBytes),
  ) as {
    fields: { entity: { targetId: string } }[];
    relations: { sourceEntity: { targetId: string } }[];
    surfaces: { surfaceId: string; list?: SurfaceList }[];
  };
  // Storage holds everything.
  assert.equal(
    definition.fields.filter((f) => f.entity.targetId === entity).length,
    40,
  );
  assert.equal(
    definition.relations.filter((r) => r.sourceEntity.targetId === entity)
      .length,
    10,
  );
  // The default list shows a bounded set; the rest stays available.
  const list = definition.surfaces.find(
    (surface) =>
      surface.surfaceId === `${entity.replace('entity.', 'surface.')}_list`,
  )!.list!;
  assert.equal(list.columns.length, LIST_COLUMN_DISPLAY_LIMIT);
  assert.equal(list.columns[0]!.role, 'title');
  // It renders: the compiled surface manifest carries the same list.
  const manifest = result.steps
    .at(-1)!
    .release.artifacts.map(
      (artifact) =>
        JSON.parse(
          Buffer.from(String(artifact.canonicalBytesBase64), 'base64').toString(
            'utf8',
          ),
        ) as { kind: string; surfaces?: CompiledSurfaceDefinition[] },
    )
    .find((artifact) => artifact.kind === 'surfaceManifestPayload')!;
  const surface = manifest.surfaces!.find(
    (s) => s.surfaceId === `${entity.replace('entity.', 'surface.')}_list`,
  )!;
  assert.equal(
    (surface as { list?: SurfaceList }).list!.columns.length,
    LIST_COLUMN_DISPLAY_LIMIT,
  );
  const detail = definition.surfaces.find(
    (s) => s.surfaceId === `${entity.replace('entity.', 'surface.')}_detail`,
  ) as { composition?: { fields: unknown[] } };
  assert.ok(detail.composition!.fields.length <= RECORD_FIELD_DISPLAY_LIMIT);
  assert.equal(
    (detail.composition!.fields as { reference?: unknown }[]).filter(
      (column) => column.reference,
    ).length,
    RECORD_RELATED_DISPLAY_LIMIT,
  );
});
