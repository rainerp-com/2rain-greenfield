/**
 * READ-RIGHT-1: the LINKED-STEP-MOVE world where the Visit has a line table
 * whose edits need an approval while it is Out, and a calendar that shows its
 * bookings. The calendar gives the Visit a second single-record query
 * (`custom_visit_booking_detail`) that asks the bookings right, not the right
 * to read the Visit, and stands before the Visit's own read in the catalog.
 * Every piece goes through the Customize members.
 */
import assert from 'node:assert/strict';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import {
  applyCustomizationPatches,
  draftResourceRowsRevision,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import type { RequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import { nextPlatformRelease } from './application-before-stock-count-workflow.js';
import { linkedMoveAuthored, visitId } from './linked-move-fixture.js';

const NS = 'northstar.app';
export const visitLinesId = `${NS}:entity.custom_visit_lines`;
export const lineUpdateOp = `${NS}:operation.custom_visit_lines_update`;
export const lineQuantity = `${NS}:field.custom_visit_lines_quantity`;
export const VISIT_GET = `${NS}:query.custom_visit_get`;
export const VISIT_BOOKING_DETAIL = `${NS}:query.custom_visit_booking_detail`;
export const VISIT_READ = `${NS}:permission.custom_visit_read`;
export const VISIT_BOOKINGS = `${NS}:permission.custom_visit_bookings`;
export const APPROVE_LINES = `${NS}:permission.custom_visit_approve_line_changes`;

type Row = Record<string, unknown>;

/** The Visit with lines and its bookings calendar; edits need no approval. */
export function bookedLinesAuthored(): Row {
  const lined = linkedMoveAuthored([
    {
      kind: 'addLineTable',
      entity: visitId,
      label: 'Items',
      fields: [
        { label: 'Item', type: 'text' },
        { label: 'Quantity', type: 'number' },
      ],
    } as CustomizationPatch,
  ]);
  return change(lined, [
    draftResourceRowsRevision(lined, {
      kind: 'addCalendarResourceRowsRevision',
      label: 'Visit day',
      entity: visitId,
    }) as CustomizationPatch,
  ]);
}

export const approveLineChanges = (roleKey?: string) =>
  ({
    kind: 'requireApproval',
    entity: visitLinesId,
    changes: true,
    whileIn: ['Out'],
    ...(roleKey === undefined ? {} : { approver: { kind: 'role', roleKey } }),
  }) as CustomizationPatch;

export function change(from: Row, patches: readonly CustomizationPatch[]): Row {
  const result = applyCustomizationPatches(from, patches);
  assert.equal(result.status, 'applied', JSON.stringify(result).slice(0, 800));
  const { authored } = result as { authored: Row };
  authored.package = from.package;
  return authored;
}

let fixture: ReturnType<typeof nextPlatformRelease> | undefined;
/** The compiled release with the approval (cached per process). */
export function readRightRelease() {
  if (!fixture) {
    const authored = change(bookedLinesAuthored(), [approveLineChanges()]);
    fixture = nextPlatformRelease(
      readCompiledRelease('apps/web/release/app.compiled'),
      authored,
      customPermissionBindings(authored),
    );
  }
  return fixture;
}

/** The pinned projections of a release, for unit tests without a database. */
export function pinnedViewOf(release: unknown): RequestRuntimeView {
  const { applications } = release as {
    applications: {
      artifacts: { contentHash: string; canonicalBytesBase64: string }[];
      releaseManifest: {
        projections: { familyId: string; artifactRoot: string }[];
      };
    }[];
  };
  const head = applications.at(-1)!;
  const decode = (hash: string) =>
    JSON.parse(
      Buffer.from(
        head.artifacts.find(({ contentHash }) => contentHash === hash)!
          .canonicalBytesBase64,
        'base64',
      ).toString('utf8'),
    ) as unknown;
  const projection = (family: string) => {
    const reference = head.releaseManifest.projections.find(
      ({ familyId }) =>
        familyId === `northstar.compiler:projection-family.${family}`,
    )!;
    const { chunks } = decode(reference.artifactRoot) as {
      chunks: { contentHash: string }[];
    };
    return { ...reference, payload: decode(chunks[0]!.contentHash) };
  };
  return {
    projections: {
      operation: projection('operation-catalog'),
      query: projection('query-catalog'),
      surface: projection('surface-manifest'),
    },
  } as unknown as RequestRuntimeView;
}
