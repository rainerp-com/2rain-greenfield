import { parseNormalizedApplicationPackageJson } from '@north-star/canonical-model';
import {
  PROJECTION_FAMILY_IDS,
  type StorageTargetPayloadV1,
} from '@north-star/compiler';
import { requireApproval } from '../../customization/src/apply/approval.js';
import type { TrustedRequestContext } from '@north-star/runtime';
import type pg from 'pg';
import type { ParsedRelease } from './composed-application-runtime.js';
import { projectionBinding } from './serving-gateways.js';
import type { ModuleProviderErrorMapping } from './module-runtime-interpreter.js';

const order = 'northstar.app:entity.purchase_order';
const line = 'northstar.app:entity.purchase_order_line';
const placement = 'northstar.app:operation.purchase_order_release';
const switchEntity = 'northstar.app:entity.purchasing_settings';
const frozen =
  'The purchase order approval setting is frozen for the platform upgrade. After activation, change approval in Customize.';

export const legacyApprovalFreezeMapping: ModuleProviderErrorMapping = {
  providerMessage: frozen,
  sqlstate: '55000',
  translate: ({ subjectId }) => ({
    code: 'MODULE_UPGRADE_SETTING_FROZEN',
    details: {},
    message: frozen,
    subjectId,
  }),
};

export function legacyApprovalCutover(
  source: ParsedRelease,
  target: ParsedRelease,
): boolean {
  const operation = (release: ParsedRelease) =>
    parseNormalizedApplicationPackageJson(
      release.normalizedDefinitionBytes,
    ).operations.find((candidate) => candidate.operationId === placement);
  const prior = operation(source)?.effect;
  const successor = operation(target)?.effect;
  return (
    prior?.kind === 'registeredCapabilityEffect' &&
    prior.capability.targetId ===
      'northstar.purchasing:capability.order_approvals' &&
    successor?.kind === 'transitionStateEffect'
  );
}

/** Called on the admin connection already holding the release-scope lock. */
export async function captureLegacyApproval(
  admin: pg.PoolClient,
  context: TrustedRequestContext,
  source: ParsedRelease,
): Promise<boolean> {
  const storage = projectionBinding(
    source.compiled,
    PROJECTION_FAMILY_IDS.storageTarget,
  ).payload as StorageTargetPayloadV1;
  const settings = storage.entities.find(
    ({ entityId }) => entityId === switchEntity,
  );
  const key = settings?.columns.find(
    ({ canonicalFieldId }) =>
      canonicalFieldId === 'northstar.app:field.purchasing_settings_key',
  );
  const enabled = settings?.columns.find(
    ({ canonicalFieldId }) =>
      canonicalFieldId ===
      'northstar.app:field.purchasing_settings_require_approval',
  );
  if (!settings || !key || !enabled)
    throw new Error('The released approval setting has no storage binding.');
  const quote = (name: string) => `"${name.replaceAll('"', '""')}"`;
  const table = `north_star_module.${quote(settings.physicalTableName)}`;
  const exists = await admin.query<{ attached: boolean }>(
    `SELECT EXISTS (SELECT FROM pg_catalog.pg_trigger WHERE tgrelid = $1::regclass AND tgname = 'freeze_legacy_approval_switch' AND NOT tgisinternal) AS attached`,
    [table],
  );
  if (!exists.rows[0]?.attached) {
    await admin.query(`CREATE TRIGGER freeze_legacy_approval_switch BEFORE INSERT OR UPDATE OR DELETE ON ${table}
      FOR EACH ROW EXECUTE FUNCTION north_star_internal.freeze_legacy_approval_switch('${key.physicalName.replaceAll("'", "''")}')`);
  }
  const result = await admin.query<{ required: boolean }>(
    `SELECT ${quote(enabled.physicalName)} AS required FROM ${table}
      WHERE tenant_id = $1 AND environment_id = $2 AND ${quote(key.physicalName)} = 'purchase-orders'
        AND ${quote(settings.archive.archivedAtColumn)} IS NULL`,
    [context.tenantId, context.environmentId],
  );
  if (result.rows.length > 1)
    throw new Error(
      'The released approval setting has more than one current value.',
    );
  return result.rows[0]?.required === true;
}

export function approvalCarryBase(authored: Readonly<Record<string, unknown>>) {
  const base = structuredClone(authored);
  const move = requireApproval(base, {
    kind: 'requireApproval',
    entity: order,
    action: 'Release order',
    requesterMayDecide: true,
  });
  const amendment = requireApproval(base, {
    kind: 'requireApproval',
    entity: line,
    changes: true,
    whileIn: ['Released'],
    requesterMayDecide: true,
  });
  if (move || amendment)
    throw new Error('The approval settings cannot be carried to this release.');
  return base;
}
