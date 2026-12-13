/**
 * Source-only package authoring. A chain starts a shared master, then adds
 * scalar fields and optional self links. Both channels expand the same record,
 * fields and links. Only this build path supplies existing published ids and
 * storage constraints. They are never interpreted from a tenant patch.
 */
import {
  addField,
  addLink,
  addRecordType,
  canonicalId,
  type FieldMember,
  type LinkMember,
  type RecordTypeMember,
} from '../../../canonical-model/src/record-members.js';
import {
  fieldDefinition,
  slug,
} from '../../../canonical-model/src/record-field.js';
import {
  expandRecordType,
  recordLink,
} from '../../../canonical-model/src/record-expansion.js';

type Placement = {
  readonly fieldId: string;
  readonly maximumLength?: number;
  readonly optionIds?: readonly string[];
  readonly defaultOptionId?: string;
  readonly resolve?: {
    readonly localId: string;
    readonly authority: 'identifier' | 'advisory';
  };
};
export interface SourcePackage {
  readonly local: string;
  readonly members: readonly [
    RecordTypeMember,
    ...(FieldMember | LinkMember)[],
  ];
  readonly placement: readonly Placement[];
  // A system instant is a kernel field, not an owner-entered civil time (ADR-0087).
  readonly recordedAt?: { readonly fieldId: string; readonly label: string };
}

const version = 'v6' as const;

// generate-app-authored serializes in insertion order. The published package
// writes field and relation keys in lexical order before attaching defaults.
function publishedOrder(
  value: Record<string, unknown>,
): Record<string, unknown> {
  return Object.fromEntries(
    Object.keys(value)
      .sort()
      .map((key) => [key, value[key]]),
  );
}

export function applyFirstPartyChain(namespace: string, source: SourcePackage) {
  const {
    local,
    members: [head, ...rest],
    placement,
    recordedAt,
  } = source;
  const published = (name: string) => {
    if (!/^[a-z][a-z0-9_]*$/u.test(name) || name.startsWith('custom_'))
      throw new Error('FIRST_PARTY_NAMESPACE: ' + name);
    return name;
  };
  const seen = new Set<string>();
  function mint(kind: string, name = local) {
    const id = namespace + ':' + kind + '.' + published(name);
    if (!canonicalId.safeParse(id).success || namespace.length > 100)
      throw new Error('FIRST_PARTY_NAMESPACE: ' + id);
    if (seen.has(id)) throw new Error('Duplicate package id: ' + id);
    seen.add(id);
    return id;
  }
  const fieldLocal = (fieldId: string) => {
    const name = published(fieldId.slice((namespace + ':field.').length));
    if (fieldId !== mint('field', name) || !name.startsWith(local + '_'))
      throw new Error('FIRST_PARTY_NAMESPACE: ' + fieldId);
    return name;
  };
  const entityId = mint('entity');
  const patch = addRecordType.parse(head);
  if (patch.companyOwnership)
    throw new Error('Company bindings require a package capability.');
  const fields = [...patch.fields];
  const relations = [];
  for (const member of rest) {
    if (member.kind === 'addField') {
      const step = addField.parse(member);
      if (step.entity !== entityId || step.screens)
        throw new Error('Expected a field on ' + entityId);
      fields.push(step.field);
    } else {
      const step = addLink.parse(member);
      if (
        step.entity !== entityId ||
        step.target !== entityId ||
        step.required ||
        step.recipientScope
      )
        throw new Error('Expected an optional self link on ' + entityId);
      const relation = recordLink(
        step,
        mint('relation', local + '_' + slug(step.label)),
        (relations.length + 1) * 10,
      );
      relations.push(
        publishedOrder({
          ...relation,
          foreignKeyActions: {
            onDelete: 'restrict',
            onUpdate: 'restrict',
            schemaVersion: version,
          },
        }),
      );
    }
  }
  if (fields.length !== placement.length)
    throw new Error('Published field count differs for ' + entityId);
  const definitions = fields.map((field, i) => {
    const item = placement[i]!;
    const name = fieldLocal(item.fieldId);
    if (field.type !== 'text' && field.type !== 'choice')
      throw new Error('Unsupported source field: ' + field.label);
    if (
      field.unique &&
      (field.type !== 'text' || field.unique !== 'everywhere')
    )
      throw new Error('Unsupported key for ' + name);
    const result = publishedOrder(
      fieldDefinition(namespace, entityId, name, {
        ...field,
        orderKey: (i + 1) * 10,
        searchable: !!item.resolve,
      }),
    );
    if (item.resolve)
      mint('resolve-key', local + '_' + published(item.resolve.localId));
    const type = result.fieldType as Record<string, unknown>;
    if (field.unique)
      result.businessKey = 'tenantEnvironmentCaseInsensitiveUnique';
    if (item.maximumLength !== undefined) {
      if (field.type !== 'text')
        throw new Error('Length requires text: ' + name);
      type.maximumLength = item.maximumLength;
    }
    if (item.optionIds) {
      const options = type.options as Array<{ optionId: string }>;
      if (options?.length !== item.optionIds.length)
        throw new Error('Published option count differs for ' + name);
      options.forEach((option, index) => {
        const optionId = item.optionIds![index]!;
        if (
          optionId !==
          mint('option', optionId.slice((namespace + ':option.').length))
        )
          throw new Error('FIRST_PARTY_NAMESPACE: ' + optionId);
        option.optionId = optionId;
      });
    }
    if (item.defaultOptionId) {
      if (field.required || !item.optionIds?.includes(item.defaultOptionId))
        throw new Error('Invalid default for ' + name);
      result.defaultSemantics = 'declaredDefault';
      result.defaultValue = {
        kind: 'textValue',
        schemaVersion: version,
        value: item.defaultOptionId,
      };
    }
    return result;
  });
  if (recordedAt) {
    fieldLocal(recordedAt.fieldId);
    definitions.push(
      publishedOrder({
        fieldId: recordedAt.fieldId,
        label: recordedAt.label,
        classification: 'internal',
        collation: 'binary',
        defaultSemantics: 'nullable',
        entity: {
          kind: 'entityReference',
          schemaVersion: version,
          targetId: entityId,
        },
        fieldType: {
          kind: 'dateTimeFieldType',
          precision: 'millisecond',
          schemaVersion: version,
          timezoneSemantics: 'utcInstant',
        },
        kind: 'fieldDefinition',
        orderKey: (definitions.length + 1) * 10,
        presence: 'optional',
        reportable: true,
        schemaVersion: version,
        searchable: false,
      }),
    );
  }
  const contentCapability = mint('capability', 'standard_surface_content');
  const packageId = mint('package');
  return {
    ...expandRecordType(patch, {
      namespace,
      local,
      packageId,
      moduleOrder: 10,
      contentCapability,
      fieldDefinitions: definitions,
      resolveKeys: placement.flatMap(({ fieldId, resolve }) =>
        resolve ? [{ fieldId, ...resolve }] : [],
      ),
      listLabel: patch.label + ' list',
      permissionLabel: local,
    }),
    relations,
    capabilityRequirements: [
      {
        capabilityId: contentCapability,
        capabilityVersion: 1,
        declaredEffects: ['read'],
        kind: 'capabilityRequirement',
        requiredProjections: [
          'storage',
          'policy',
          'query',
          'operation',
          'surface',
          'agent',
          'reporting',
          'verification',
        ],
        schemaVersion: version,
        supportStatus: 'supported',
      },
    ],
    hashAlgorithm: 'sha256',
    impactAnalyses: [],
    kind: 'applicationPackageRevision',
    languageVersion: version,
    normalizationProfileVersion: 'northstar.normalization/v6',
    package: {
      kind: 'packageDefinition',
      namespace,
      packageId,
      provenance: 'firstParty',
      schemaVersion: version,
      version: '1.0.0',
    },
    schemaVersion: version,
    stateMachines: [],
  };
}
