/**
 * EXT-FIELDS-1: an owner adds decimal, quantity, currency, money and
 * long-text fields to the built-in item, location, party, purchase order and
 * sales order, as to a record type they built. The fields are optional and
 * the owner's own: no built-in field changes meaning, and posting records and
 * built-in lines stay refused. The shared item and location also take an
 * optional link to a shared record type the owner built.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  renderCustomizeScreen,
  type CustomizeScreenService,
} from '../../apps/web/src/customize-screen.js';
import {
  CUSTOMIZABLE_FIRST_PARTY_ENTITY_LOCALS,
  normalizeApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import { compileLogicalFields } from '../../packages/compiler/src/logical-fields.js';
import {
  CHOOSE_CUSTOMIZATION_KINDS_TOOL,
  CustomizationPatchSchema,
  DRAFT_CUSTOMIZATION_TOOL,
  applyCustomizationPatches,
  customizationTargets,
  draftPatchFromRequest,
  parseCustomizationPatch,
  preparePatchForRecording,
  renderReleaseDiff,
  type CustomizationTargets,
  type DraftingModel,
} from '../../packages/customization/src/index.js';
import {
  builtins,
  extensionFields,
  extensionPatches,
} from '../helpers/builtin-extension-kinds.js';
import { compileOpenItems } from '../helpers/open-item-fixture.js';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;
const NS = 'northstar.app';
const entity = (local: string) => `${NS}:entity.${local}`;
const base = JSON.parse(
  readFileSync('apps/web/release/app.authored.json', 'utf8'),
) as Row;
const apply = (on: Row, ...members: unknown[]) =>
  applyCustomizationPatches(
    on as never,
    members.map((member) =>
      preparePatchForRecording(CustomizationPatchSchema.parse(member)),
    ),
  );
function applied(on: Row, ...members: unknown[]) {
  const outcome = apply(on, ...members);
  assert.equal(outcome.status, 'applied', JSON.stringify(outcome));
  return outcome as Extract<typeof outcome, { status: 'applied' }>;
}
const every = () =>
  builtins.map((local) => ({
    kind: 'changeSet',
    patches: extensionPatches(local),
  }));

test('the five built-in records an owner may extend take every logical field kind, optional, and compile', () => {
  assert.deepEqual([...CUSTOMIZABLE_FIRST_PARTY_ENTITY_LOCALS], [...builtins]);
  const outcome = applied(base, ...every());
  const added = (outcome.authored.fields as Row[]).filter((f) =>
    builtins.some((local) =>
      String(f.fieldId).startsWith(`${NS}:field.custom_${local}_`),
    ),
  );
  assert.equal(added.length, builtins.length * extensionFields.length);
  assert.ok(
    added.every(
      (f) => f.presence === 'optional' && f.defaultSemantics === 'nullable',
    ),
  );
  // Nothing built in changed: only fields the owner added are declared.
  const own = new Set(added.map((f) => f.fieldId));
  for (const f of base.fields as Row[])
    assert.deepEqual(
      (outcome.authored.fields as Row[]).find((g) => g.fieldId === f.fieldId),
      f,
    );
  const declared = (outcome.authored.logicalFields as Row[]).filter((d) =>
    builtins.some((local) => d.entityId === entity(local)),
  );
  assert.equal(declared.length, own.size);
  assert.ok(declared.every((d) => own.has(d.fieldId)));
  const compiled = compileOpenItems(
    outcome.authored as never,
    outcome.permissionBindings,
  ) as { status: string };
  assert.equal(
    compiled.status,
    'compiled',
    JSON.stringify(compiled).slice(0, 2000),
  );
});

test('a field marked required on a built-in record is still optional, so the built-in forms and engines keep creating it', () => {
  const [thickness] = extensionPatches('item');
  const outcome = applied(base, {
    ...thickness,
    field: { ...thickness!.field, required: true },
  });
  const field = (outcome.authored.fields as Row[]).find(
    (f) => f.fieldId === `${NS}:field.custom_item_thickness`,
  )!;
  assert.equal(field.presence, 'optional');
});

test('posting records and built-in lines stay refused, for every field kind', () => {
  const targets = customizationTargets(base as never).recordTypes.map(
    (t) => t.entityId,
  );
  for (const local of [
    'inventory_movement',
    'inventory_transaction',
    'reservation',
    'customer_invoice',
    'goods_receipt',
    'goods_receipt_line',
    'shipment',
    'shipment_line',
    'purchase_order_line',
    'sales_order_line',
  ]) {
    if (!(base.entities as Row[]).some((e) => e.entityId === entity(local)))
      continue;
    assert.ok(!targets.includes(entity(local)), local);
    for (const field of extensionFields) {
      const outcome = apply(base, {
        kind: 'addField',
        entity: entity(local),
        field,
      });
      assert.equal(
        outcome.status === 'refused' && outcome.code,
        'CUSTOMIZE_TARGET_IN_TIER_B_DEPENDENCY_SET',
        `a posting record took a field: ${local} ${field.label}`,
      );
    }
  }
});

test('the compiler refuses a forged declaration on a posting record, on a built-in field, or on a required field', () => {
  const outcome = applied(base, ...extensionPatches('item'));
  const forge = (change: (def: Row) => void) => {
    const def = structuredClone(
      normalizeApplicationPackage(outcome.authored),
    ) as Row;
    change(def);
    const result = compileLogicalFields(def as never);
    return result && 'message' in result ? result.message : 'admitted';
  };
  const thickness = `${NS}:field.custom_item_thickness`;
  const own = (def: Row, id = thickness) =>
    (def.logicalFields as Row[]).find((d) => d.fieldId === id)!;
  const only =
    /only when Customize may extend it and the field is an optional one the owner added/u;
  assert.match(
    forge((def) => {
      own(def).entityId = entity('customer_invoice');
    }),
    only,
    'the compiler let a posting record hold an owner field',
  );
  assert.match(
    forge((def) => {
      own(def).fieldId = `${NS}:field.item_standard_cost_cad`;
    }),
    only,
    'the compiler let a built-in field change meaning',
  );
  assert.match(
    forge((def) => {
      (def.fields as Row[]).find((f) => f.fieldId === thickness)!.presence =
        'required';
    }),
    only,
    'the compiler let a required field onto a built-in record',
  );
  // Stored money never reads a built-in currency an engine writes.
  assert.match(
    forge((def) => {
      def.logicalFields = (def.logicalFields as Row[]).filter(
        (d) => d.fieldId !== `${NS}:field.custom_item_quote_currency`,
      );
    }),
    /reads a currency field the owner added to that record/u,
    'the compiler let money read a currency that is not the owner’s',
  );
});

// ---- slice 3: links from the shared item and location ----
const category = (companyOwnership?: string) => ({
  kind: 'addRecordType',
  label: 'Category',
  ...(companyOwnership ? { companyOwnership } : {}),
  fields: [{ label: 'Name', type: 'text', required: true }],
});
const categoryLink = (local: string) => ({
  kind: 'addLink',
  entity: entity(local),
  label: 'Group',
  target: entity('custom_category'),
});

test('an item, a location and both orders link to a shared owner record: compiled with no company in the key', () => {
  const sources = ['item', 'location', 'purchase_order', 'sales_order'];
  const typed = applied(base, category()).authored as Row;
  const outcome = applied(typed, ...sources.map(categoryLink));
  const compiled = compileOpenItems(
    outcome.authored as never,
    outcome.permissionBindings,
  ) as unknown as Row;
  assert.equal(
    compiled.status,
    'compiled',
    JSON.stringify(compiled).slice(0, 2000),
  );
  const storage = (compiled.bundle.artifacts as Row[])
    .map((a) => JSON.parse(new TextDecoder().decode(a.canonicalBytes)) as Row)
    .find((a) => a.kind === 'storageTargetPayload')!;
  for (const local of sources) {
    const relation = (storage.relations as Row[]).find(
      (r) => r.relationId === `${NS}:relation.custom_${local}_group`,
    )!;
    assert.equal(relation.relationColumn.nullable, true);
    assert.deepEqual(relation.foreignKey.targetColumns, [
      'tenant_id',
      'environment_id',
      'record_id',
    ]);
  }
});

test('a shared record never links to a company record, a built-in record, or as required', () => {
  const owned = applied(base, category('entityOwned')).authored as Row;
  const shared = applied(base, category()).authored as Row;
  for (const local of ['item', 'location']) {
    const outcome = apply(owned, categoryLink(local));
    assert.equal(
      outcome.status === 'unsupported' && outcome.missingCapability,
      'a link from a shared record to a company record',
      'a shared record linked to one company’s record',
    );
    for (const change of [{ target: entity('party') }, { required: true }]) {
      const refused = apply(shared, { ...categoryLink(local), ...change });
      assert.equal(
        refused.status === 'unsupported' && refused.missingCapability,
        'this link on a built-in record type',
      );
    }
  }
});

test('the compiler refuses a forged link from a shared record to a company record', () => {
  const outcome = applied(
    applied(base, category()).authored as Row,
    categoryLink('item'),
  );
  const forged = structuredClone(outcome.authored) as Row;
  (forged.entities as Row[]).find(
    (e) => e.entityId === entity('custom_category'),
  )!.companyOwnership = 'entityOwned';
  const compiled = compileOpenItems(
    forged as never,
    outcome.permissionBindings,
  ) as { status: string };
  assert.notEqual(
    compiled.status,
    'compiled',
    'a shared record compiled a link into one company',
  );
  assert.match(
    JSON.stringify(compiled),
    /INVENTORY_RELATION_ENTITY_SEMANTICS_UNDECLARED/u,
  );
});

test('the compiler refuses a forged link from a posting record, and a built-in record as lines of an owner type', () => {
  const outcome = applied(
    applied(base, category()).authored as Row,
    categoryLink('item'),
  );
  const compiled = (change: (relation: Row) => void) => {
    const forged = structuredClone(outcome.authored) as Row;
    const relations = forged.relations as Row[];
    const extra = structuredClone(
      relations.find(
        (r) => r.relationId === `${NS}:relation.custom_item_group`,
      )!,
    );
    extra.relationId = `${NS}:relation.custom_item_forged`;
    extra.orderKey = 900_001;
    change(extra);
    relations.push(extra);
    return JSON.stringify(
      compileOpenItems(forged as never, outcome.permissionBindings),
    );
  };
  const undeclared = /INVENTORY_RELATION_ENTITY_SEMANTICS_UNDECLARED/u;
  assert.match(
    compiled((relation) => {
      relation.sourceEntity.targetId = entity('goods_receipt');
    }),
    undeclared,
    'a posting record took an owner link',
  );
  // The canonical model refuses this one before the compiler sees it.
  assert.throws(
    () =>
      compiled((relation) => {
        relation.ownership = 'parentScopedChild';
        relation.required = true;
      }),
    /CANON_RELATION_PARENT_TOPOLOGY_INVALID/u,
  );
});

test('the approver reads who will see an added field and what going live does to the table', () => {
  const typed = applied(base, category()).authored as Row;
  const diff = (...members: unknown[]) =>
    renderReleaseDiff({
      diff: {
        changes: (
          normalizeApplicationPackage(
            applied(typed, ...members).authored,
          ) as unknown as Row
        ).fields
          .filter(
            (f: Row) =>
              !(typed.fields as Row[]).some((g) => g.fieldId === f.fieldId),
          )
          .map((f: Row) => ({
            changeKind: 'added',
            subjectId: f.fieldId,
            constructKind: 'fieldDefinition',
          })),
      } as never,
      from: normalizeApplicationPackage(typed) as never,
      to: normalizeApplicationPackage(
        applied(typed, ...members).authored,
      ) as never,
      storage: [],
    }).text;
  const field = (local: string, rest: Row) => ({
    kind: 'addField',
    entity: entity(local),
    field: rest,
  });
  const rate = {
    label: 'Own hourly rate',
    type: 'money',
    currency: { kind: 'fixed', code: 'CAD' },
  };
  const money = diff(field('party', rate));
  assert.match(
    money,
    /Only people who may read price lists see it, and what formulas and totals work out from it or a button copies onto a record of yours\. Whoever may open an invoice or an order sees the prices on it, and a value that a calculation of your own writes is seen by whoever opens that record\./u,
  );
  assert.doesNotMatch(money, /rewrite the whole/u);
  assert.doesNotMatch(
    diff(field('sales_order', rate)),
    /Only people who may read price lists/u,
    'an order shows its amounts to whoever reads it',
  );
  assert.match(
    diff(field('item', { label: 'Handling', type: 'longText' })),
    /Everybody who may open a .+ sees it, in every company\. It is searched, so going live may rewrite the whole .+ table of every company while nobody can use it\. That is refused above 10,000 records/u,
  );
  assert.match(
    diff(categoryLink('item')),
    /Going live checks the whole .+ table of every company, however many records it has/u,
  );
});

// ---- the Customize form and the AI drafter draft the same change ----
function screen(targets: CustomizationTargets, drafted: unknown[]) {
  const service = {
    draft: (input: unknown) => {
      drafted.push(input);
      return Promise.resolve({
        canonicalDiffDigest: 'c'.repeat(64),
        patchId: '11111111-1111-4111-8111-111111111111',
        releaseId: 'r',
        releaseRoot: 'b'.repeat(64),
        renderedDigest: 'd'.repeat(64),
        renderedDiff: 'drafted',
        revisionId: 'v',
        reused: false,
        status: 'drafted',
      });
    },
    status: () =>
      Promise.resolve({
        rollbackAvailable: false,
        activeChain: [],
        activeFence: 1,
        upgrades: [],
        upgradeRefusal: null,
        activeReleaseId: 'r',
        patches: [],
      }),
    targets: () => Promise.resolve(targets),
  } as unknown as CustomizeScreenService;
  return (form: Record<string, string> | null) =>
    renderCustomizeScreen(
      service,
      'http://local/?customize',
      form && { action: 'draft', ...form },
    );
}
function scripted(kind: string, input: unknown): DraftingModel {
  const answers = [
    { tool: CHOOSE_CUSTOMIZATION_KINDS_TOOL, input: { kinds: [kind] } },
    { tool: DRAFT_CUSTOMIZATION_TOOL, input },
  ];
  let index = 0;
  return {
    modelId: 'ext-fields-scripted',
    next() {
      const answer = answers[index++];
      return Promise.resolve({
        text: answer ? '' : 'no tool',
        toolCalls: answer
          ? [
              {
                id: `c${String(index)}`,
                input: answer.input,
                name: answer.tool,
              },
            ]
          : [],
      });
    },
  };
}

test('the Customize form offers every kind and drafts the same bytes as the AI drafter', async () => {
  const targets = customizationTargets(base as never);
  const drafted: unknown[] = [];
  const page = screen(targets, drafted);
  const { html } = await page(null);
  for (const { type } of extensionFields)
    assert.match(
      html,
      new RegExp(
        `<select name="field_1_type"[^>]*>(?:(?!</select>).)*value="${type}"`,
        'su',
      ),
    );
  assert.match(html, /shown only to people who may read price lists/u);
  const form: Record<string, string> = {
    kind: 'addField',
    entity: entity('item'),
  };
  extensionFields.forEach((field: Row, index) => {
    const key = `field_${String(index + 1)}`;
    form[`${key}_label`] = field.label;
    form[`${key}_type`] = field.type;
    if (field.scale !== undefined) form[`${key}_scale`] = String(field.scale);
    if (field.unit) form[`${key}_unit`] = field.unit;
    if (field.currency) {
      form[`${key}_currency`] = field.currency.code ?? 'stored';
      form[`${key}_currencyField`] = field.currency.fieldLabel ?? '';
    }
  });
  const response = await page(form);
  assert.equal(response.statusCode, 200, response.html);
  const change = { kind: 'changeSet', patches: extensionPatches('item') };
  const proposal = await draftPatchFromRequest(
    scripted('addField', change),
    'Record thickness, tolerance, a quoted fee, a deposit and handling notes on items',
    targets,
  );
  assert.equal(proposal.status, 'parsed', JSON.stringify(proposal));
  assert.deepEqual(
    parseCustomizationPatch(drafted[0]),
    parseCustomizationPatch((proposal as { patch: unknown }).patch),
  );
  applied(base, drafted[0]);
  // Money without a currency is refused, never given a guessed one.
  await page({
    kind: 'addField',
    entity: entity('item'),
    field_1_label: 'Fee',
    field_1_type: 'money',
  });
  const blank = parseCustomizationPatch(drafted[1]);
  assert.equal(blank.status, 'invalid');
  assert.match(JSON.stringify(blank), /a money field declares its currency/u);
});
