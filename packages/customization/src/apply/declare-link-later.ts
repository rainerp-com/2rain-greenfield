/**
 * LINK-SET-LATER slice 3: "May be changed later". Each chosen link of a record
 * type the owner built gets one action that sets it on a saved record, under
 * the type's own right to edit. Off retires the action and keeps every record;
 * on again brings the same one back.
 */
import {
  isPlaceOfStock,
  laterLinkClosed,
  laterLinkOf,
  laterLinks,
  linksOf,
  type LinkRest,
} from '../../../canonical-model/src/link-later.js';
import { recordTreeLinks } from '../../../canonical-model/src/record-tree.js';
import { linkReferencePaths } from '../../../canonical-model/src/link-set-dependents.js';
import {
  ownTreeOf,
  roleReadsOf,
  restrictableRoles,
} from '../../../canonical-model/src/role-reads.js';
import type { SingleCustomizationPatch } from '../patch.js';
import { lifecycleStateField } from '../booking-rules.js';
import { relationLabels } from '../relation-labels.js';
import { statePrecondition } from './editor.js';
import {
  type Json,
  type Outcome,
  isTenantId,
  list,
  refusal,
  TENANT_LOCAL_PREFIX,
  version,
} from './shared.js';

type Row = Readonly<Json>;
type Named = { readonly value: string; readonly label: string };
const target = (reference: unknown) =>
  String((reference as { targetId?: unknown } | undefined)?.targetId);
const rows = (def: Row, key: string) =>
  ((def[key] ?? []) as readonly Row[]).filter((r) => r.lifecycle !== 'retired');

/** `northstar.app:operation.<type>_set_<link>`: one-way, whatever it is called. */
export const laterOperationId = (entityId: string, relationId: string) => {
  const local = entityId.split(':entity.')[1] ?? '';
  const [namespace, link = ''] = relationId.split(':relation.');
  const own = link.startsWith(`${local}_`)
    ? link.slice(local.length + 1)
    : link;
  // What a company adds to a built-in type has its own mark in its name.
  const mark = isTenantId(entityId) ? '' : TENANT_LOCAL_PREFIX;
  return `${namespace!}:operation.${mark}${local}_set_${own}`;
};

/**
 * RECORD-TREE-3: on a built-in type only a link that no module of ours goes by:
 * one the company added, or one to the same type, which says what a record
 * stands in. Whom an order is for is not such a link. On its own types: any.
 */
const mayBeAsked = (def: Row, entityId: string, relationId: string) =>
  isTenantId(entityId) ||
  recordTreeLinks(def).some(
    (one) =>
      one.relationId === relationId &&
      target(one.sourceEntity) === entityId &&
      (isTenantId(relationId) || target(one.targetEntity) === entityId),
  );

const updateOf = (def: Row, entityId: string) =>
  rows(def, 'operations').find((op) => {
    const effect = op.effect as Row | undefined;
    return (
      effect?.kind === 'updateRecordEffect' &&
      target(effect.entity) === entityId
    );
  });

/** The stages a condition of "this stage or that" allows; null: any. */
function stagesOf(
  precondition: unknown,
  stateFieldId: string,
): readonly string[] | null {
  const one = precondition as Row | undefined;
  if (one?.kind === 'fieldComparisonPredicate')
    return target(one.field) === stateFieldId && one.operator === 'equals'
      ? [String((one.value as Row).value)]
      : null;
  if (one?.kind === 'anyPredicate') {
    const terms = (one.terms as readonly unknown[]).map((term) =>
      stagesOf(term, stateFieldId),
    );
    return terms.some((term) => term === null)
      ? null
      : (terms.flat() as string[]);
  }
  return null;
}

export interface LinkLaterHost {
  readonly entityId: string;
  readonly label: string;
  /** Every link of the type that may change, and how it stands now. */
  readonly links: readonly {
    readonly value: string;
    readonly label: string;
    readonly now: {
      /** Null: wherever the record may be edited. */
      readonly stages: readonly string[] | null;
      readonly notFor: readonly string[];
    } | null;
  }[];
  /** The stages in which the record may be edited; none without stages. */
  readonly stages: readonly Named[];
  readonly roles: readonly Named[];
}

const lineTypes = (def: Row) =>
  new Set(
    rows(def, 'relations')
      .filter((r) => r.ownership === 'parentScopedChild')
      .map((r) => target(r.sourceEntity)),
  );

/** `only`: these links and no other. Whether a link may change is read from
 * the whole design, so nobody asks for links nobody shows. */
export function linkLaterHosts(
  def: Row,
  only?: ReadonlySet<string>,
): LinkLaterHost[] {
  const lines = lineTypes(def);
  const words = relationLabels(def);
  const now = laterLinks(def);
  const pathsOf = linkReferencePaths(def);
  const narrowed = (def.operationRoleNarrowings ?? []) as readonly {
    readonly operationId: string;
    readonly roleKey: string;
  }[];
  return rows(def, 'entities').flatMap((entity): LinkLaterHost[] => {
    const entityId = String(entity.entityId);
    const update = updateOf(def, entityId);
    if (lines.has(entityId) || !update) return [];
    const machine = rows(def, 'stateMachines').find(
      (m) => target(m.entity) === entityId,
    );
    const field = lifecycleStateField(String(machine?.machineId));
    const open = machine ? stagesOf(update.precondition, field) : null;
    const links = linksOf(def, entityId)
      .map((r) => String(r.relationId))
      .filter((id) => {
        if (only && !only.has(id)) return false;
        if (!mayBeAsked(def, entityId, id)) return false;
        const set = now.find((one) => one.relationId === id);
        return (
          set ||
          (!isPlaceOfStock(def, id) &&
            laterLinkClosed(def, id, pathsOf) === null)
        );
      })
      .map((id) => {
        const set = now.find((one) => one.relationId === id);
        const operation =
          set &&
          rows(def, 'operations').find(
            (o) => o.operationId === set.operationId,
          );
        return {
          value: id,
          label: words(id),
          now: operation
            ? {
                stages: stagesOf(operation.precondition, field),
                notFor: narrowed
                  .filter((n) => n.operationId === operation.operationId)
                  .map((n) => n.roleKey),
              }
            : null,
        };
      });
    if (!links.length) return [];
    return [
      {
        entityId,
        label: String(entity.label ?? entityId),
        links,
        stages: ((machine?.states ?? []) as readonly Row[])
          .filter((s) => open === null || open.includes(String(s.stateId)))
          .map((s) => ({ value: String(s.stateId), label: String(s.label) })),
        roles: restrictableRoles(def).map((r) => ({
          value: r.roleKey,
          label: r.label,
        })),
      },
    ];
  });
}

const fail = (sentence: string) =>
  refusal('CUSTOMIZE_LINK_LATER_INVALID', sentence);
const same = (a: readonly string[], b: readonly string[]) =>
  JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());

export function applyLinkLater(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'declareLinkLater' }>,
): Outcome | null {
  const words = relationLabels(authored);
  const type = rows(authored, 'entities').find(
    (e) => e.entityId === patch.entity,
  );
  if (!type || lineTypes(authored).has(patch.entity))
    return fail(
      `Choose a record type, not one of its lines (${patch.entity}).`,
    );
  const label = String(type.label);
  const host = linkLaterHosts(authored).find(
    (one) => one.entityId === patch.entity,
  );
  const stages = [...new Set(patch.stages ?? [])];
  const notFor = [...new Set(patch.notFor ?? [])];
  if (patch.change === 'no' && (stages.length || notFor.length))
    return fail('Say stages and roles only for a link that may change.');
  const links = [...new Set(patch.links)];
  let changed = false;
  for (const relationId of links) {
    const link = host?.links.find((one) => one.value === relationId);
    if (!link) {
      if (
        !linksOf(authored, patch.entity).some(
          (r) => r.relationId === relationId,
        )
      )
        return fail(`${label} has no such link of its own (${relationId}).`);
      if (!mayBeAsked(authored, patch.entity, relationId))
        return fail(
          `“${words(relationId)}” of ${label} is a link of ours and cannot change later. Choose one you added, or one that says in which other ${label} it stands.`,
        );
      if (isPlaceOfStock(authored, relationId))
        return fail(
          `“${words(relationId)}” says where the stock of ${label} is. Let it change on the booking tasks of ${label} (“the place may be changed”), which look at its stock first.`,
        );
      return fail(
        updateOf(authored, patch.entity)
          ? `“${words(relationId)}” of ${label} cannot change on a saved record: ${String(laterLinkClosed(authored, relationId))}. Leave it out; where it is wrong, make a new record.`
          : `${label} cannot be edited, so its links cannot change either.`,
      );
    }
    if (stages.some((id) => !host!.stages.some((s) => s.value === id)))
      return fail(
        host!.stages.length
          ? `Choose stages of ${label} in which it can be edited: ${host!.stages.map((s) => s.label).join(', ')}.`
          : `${label} has no stages to choose from.`,
      );
    if (notFor.some((key) => !host!.roles.some((r) => r.value === key)))
      return fail('Choose roles from the list. The owner keeps every right.');
    const operationId = laterOperationId(patch.entity, relationId);
    if (
      patch.change === 'no'
        ? link.now
        : !link.now ||
          !same(link.now.stages ?? [], stages) ||
          !same(link.now.notFor, notFor)
    )
      changed = true;
    else continue;
    const narrowings = (
      (authored.operationRoleNarrowings ?? []) as readonly Json[]
    ).filter((one) => one.operationId !== operationId);
    const operations = list(authored, 'operations');
    const held = operations.findIndex((op) => op.operationId === operationId);
    if (patch.change === 'no') {
      operations[held]!.lifecycle = 'retired';
    } else {
      if (held >= 0) operations.splice(held, 1);
      const update = updateOf(authored, patch.entity)!;
      const machine = rows(authored, 'stateMachines').find(
        (m) => target(m.entity) === patch.entity,
      );
      const terms = stages.map((id) =>
        statePrecondition(lifecycleStateField(String(machine!.machineId)), id),
      );
      operations.push({
        confirmation: 'humanRequired',
        effect: {
          entity: structuredClone((update.effect as Row).entity),
          kind: 'setRelationEffect',
          later: true,
          relationId,
          schemaVersion: version,
        },
        kind: 'operationDefinition',
        label: `Change ${words(relationId)}`.slice(0, 80),
        module: structuredClone(update.module),
        operationId,
        permission: structuredClone(update.permission),
        ...(terms.length && {
          precondition:
            terms.length === 1
              ? terms[0]
              : { kind: 'anyPredicate', schemaVersion: version, terms },
        }),
        readBack: structuredClone(update.readBack),
        schemaVersion: update.schemaVersion,
        tier: 'o0',
      });
      narrowings.push(...notFor.map((roleKey) => ({ operationId, roleKey })));
    }
    if (narrowings.length) authored.operationRoleNarrowings = narrowings;
    else delete authored.operationRoleNarrowings;
  }
  return changed
    ? null
    : fail(
        patch.change === 'no'
          ? `None of these links of ${label} may change now, so there is nothing to take off.`
          : `These links of ${label} may change like that already.`,
      );
}

const and = (all: readonly string[], word = 'and') =>
  all.length < 2
    ? all.join('')
    : `${all.slice(0, -1).join(', ')} ${word} ${all.at(-1)!}`;
/** What stops a change of the link, as the approver reads it. */
const RESTS_SAID: Readonly<Record<LinkRest, string>> = {
  from: 'a button made it out of another record and wrote this link',
  made: 'another record was made out of it, or belongs to it and names the same one',
  billed: 'it is billed',
  paid: 'money is held for it',
  posted: 'it stands in the books',
  sent: 'it was sent by email',
  signed: 'the customer signed or decided on it',
  booked: 'something is booked, out or held for it',
  stock: 'stock was taken or is kept for it',
};

/** What the approver reads when a link may change, may no longer, or differs. */
export function linkLaterSentences(from: Row, to: Row): string[] {
  // Told for every change of every design: most let no link change at all.
  const told = new Set(
    [from, to].flatMap((def) => laterLinks(def).map((one) => one.relationId)),
  );
  if (!told.size) return [];
  const before = new Map(
    linkLaterHosts(from, told).flatMap((host) =>
      host.links.map((link) => [link.value, link.now] as const),
    ),
  );
  return linkLaterHosts(to, told).flatMap((host) => {
    const own = roleReadsOf(to).filter((one) => one.entityId === host.entityId);
    const passing = new Set(
      roleReadsOf(to).flatMap((one) =>
        (ownTreeOf(to, one)?.links ?? []).map(({ relationId }) => relationId),
      ),
    );
    return host.links.flatMap(({ value, label, now }) => {
      const was = before.get(value) ?? null;
      if (JSON.stringify(was) === JSON.stringify(now)) return [];
      const name = `“${label}” of ${host.label}`;
      if (!now)
        return [
          `${name} can no longer be changed on a saved record. What was changed stays, with its line in the history.`,
        ];
      const stage = now.stages?.map(
        (id) => host.stages.find((s) => s.value === id)?.label ?? id,
      );
      const role = now.notFor.map(
        (key) => host.roles.find((r) => r.value === key)?.label ?? key,
      );
      const { asks } = laterLinkOf(to, value);
      const required = rows(to, 'relations').some(
        (r) => r.relationId === value && r.required === true,
      );
      return [
        `${name} may be changed on a saved record, on its own page: by whoever may edit ${host.label}${role.length ? `, but not by the role ${and(role.map((r) => `“${r}”`))} (somebody with a second role that may edit it still can)` : ''}${stage ? `, while it is ${and(stage, 'or')}` : ', wherever it may be edited'}. ${required ? 'It must name one, so it goes to another record and is never left empty.' : 'It may also be filled in where it is empty, or left empty.'} This holds for the records that are there already. No permission is added.`,
        `A person reads first what changes with it, old and new, and says yes. The assistant, an import, an automation and a company rule cannot do it. Fields and prices that nobody typed over follow; what was typed stays. Open customer links of the record stop, and approvals that wait for it have to be asked for again.`,
        asks.length
          ? `It is refused, with the reason, once ${and(
              asks.map((one) => RESTS_SAID[one]),
              'or',
            )}, for as long as that stands.`
          : 'Nothing that is billed, booked or taken from stock goes by this link, so it may also change after that.',
        // RECORD-TREE-6: a link of a tree in which it passes down moves all of
        // what stands under the record as well.
        ...(passing.has(value)
          ? [
              `Access change: what a role sees as its own passes down by this link. Whoever changes it may take the record, with everything that stands under it, out of one person’s sight and put it into another’s.`,
            ]
          : []),
        ...own
          .filter((one) => one.ownRelationId === value)
          .map(
            () =>
              `Access change: this link decides whose records a role sees. Whoever changes it takes the record out of one person’s sight and puts it into another’s.`,
          ),
      ];
    });
  });
}
