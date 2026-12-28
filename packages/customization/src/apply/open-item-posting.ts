import {
  CanonicalModelError,
  PAID_AHEAD_ROLES,
  HELD_MONEY_ROLE,
  PRICE_DIFFERENCE_ROLE,
  loneDeliveryPath,
  postedDeliveryPath,
} from '@north-star/canonical-model';
import { catalogDefinition } from '../document-generation-draft.js';
import type { SingleCustomizationPatch } from '../patch.js';
import {
  LINE_ACCOUNT_LABEL,
  postingCostObjectLinks,
  creditInvoiceLinks,
  postingRoleLabel,
  postingRoles,
  writtenOffRoles,
  WRITE_OFF_WITHOUT_TAX,
  postingPin,
  postingRuleId,
  targetPostingShape,
} from '../open-item-posting.js';
import { addField } from './field.js';
import {
  type Json,
  type Outcome,
  list,
  refusal,
  tierBoundary,
} from './shared.js';

type PostingPatch = Extract<
  SingleCustomizationPatch,
  { kind: 'declareOpenItemPosting' }
>;

// The expense guard reads real line links. Do not let an unrelated
// reference or an arbitrary price masquerade as a receipt or its quantity.
function stockLineMatches(
  authored: Json,
  line: string,
  stock: NonNullable<PostingPatch['stockLines']>,
) {
  let model;
  try {
    model = catalogDefinition(authored);
  } catch (error) {
    if (error instanceof CanonicalModelError) return false;
    throw error;
  }
  if (model.languageVersion !== 'v6') return false;
  const link = (id: string) =>
    model.relations.find(
      (r) =>
        r.relationId === id &&
        r.sourceEntity.targetId === line &&
        r.lifecycle === 'active' &&
        r.required &&
        r.ownership === 'reference' &&
        r.cardinality === 'manyToOne',
    );
  const receipt = link(stock.receiptLink);
  const item = link(stock.itemFieldId);
  if (!receipt || !item || receipt === item) return false;
  const path =
    postedDeliveryPath(model, receipt.targetEntity.targetId) ??
    loneDeliveryPath(model, receipt.targetEntity.targetId);
  if (!path) return false;
  const product = model.relations.find(
    (r) => r.relationId === path.deliveryItemRelationId,
  );
  if (product?.targetEntity.targetId !== item.targetEntity.targetId)
    return false;
  const quantity = model.fields.find(
    (f) =>
      f.fieldId === stock.quantityFieldId &&
      f.entity.targetId === line &&
      f.lifecycle === 'active' &&
      f.presence === 'required',
  )?.fieldType;
  return (
    quantity?.kind === 'exactDecimalFieldType' &&
    quantity.precision === 29 &&
    quantity.scale === 9 &&
    !model.derivedDecimals?.some((d) => d.fieldId === stock.quantityFieldId) &&
    !model.rollups?.some((d) => d.fieldId === stock.quantityFieldId) &&
    !model.derivedTotals?.some((d) => d.fieldId === stock.quantityFieldId)
  );
}

const CASH = 'northstar.ledger:role.cash';
const targetOf = (value: unknown) => (value as Json | undefined)?.targetId;

/**
 * BUILDER-CUSTOMER-REFUND-1: the one place a receivable debit may credit
 * cash. The poster books a receivable debit Dr receivable / Cr counter, so
 * a cash counter pays the customer: a refund. Admitted only for a line-less
 * (hence untaxable: document tax needs lines), untaxed receivable debit
 * asking for cash alone, that some application already declared names as
 * its target, every such application drawing on a posted receivable credit
 * whose customer link names the same record type as the refund's. Every
 * other receivable debit keeps income roles only.
 * DEPOSIT-HOLD-1: the held-money liability alone, under the same rule and
 * only where every such application is a target issue, so money is never
 * shown as held without the credit that funds it.
 * BILL-CONTROL-1: the same rule on the supplier's side, where the change says so
 * (`supplierMoney`): money the supplier paid back on cash, money paid before the
 * bill on the one asset account that was named; always a target issue.
 */
function creditRefund(
  authored: Json,
  patch: PostingPatch,
  shape: NonNullable<ReturnType<typeof targetPostingShape>>,
): boolean {
  const role = patch.defaultRoleId;
  const supplier = shape.direction === 'payable';
  if (
    shape.side === 'credit' ||
    shape.lineEntityId !== null ||
    patch.lineChoosesAccount ||
    patch.stockLines ||
    patch.receiptComparison ||
    supplier !== (patch.supplierMoney !== undefined) ||
    !(
      patch.supplierMoney === 'ahead'
        ? (PAID_AHEAD_ROLES as readonly string[])
        : supplier
          ? [CASH]
          : [CASH, HELD_MONEY_ROLE]
    ).includes(role) ||
    patch.allowedRoleIds.length !== 1 ||
    ((authored.documentTaxes ?? []) as Json[]).some(
      (tax) => tax.entityId === patch.entity,
    )
  )
    return false;
  const items = (authored.openItems ?? []) as Json[];
  const relation = (id: unknown) =>
    list(authored, 'relations').find(
      (r) => r.relationId === id && r.lifecycle !== 'retired',
    );
  const party = (item: Json | undefined) =>
    targetOf(relation(item?.counterpartyRelationId)?.targetEntity);
  const refund = items.find((i) => i.entityId === patch.entity);
  const customer = party(refund);
  if (!refund || refund.lines || !refund.amountFieldId || !customer)
    return false;
  const end = (application: Json, id: unknown) => {
    const link = relation(id);
    return link?.required === true &&
      targetOf(link.sourceEntity) === application.entityId
      ? targetOf(link.targetEntity)
      : undefined;
  };
  const applications = ((authored.openItemApplications ?? []) as Json[]).filter(
    (a) => end(a, a.targetRelationId) === patch.entity,
  );
  const posted = (entityId: unknown) =>
    ((authored.openItemPostings ?? []) as Json[]).some(
      (rule) => rule.openItemEntityId === entityId,
    );
  return (
    applications.length > 0 &&
    applications.every((application) => {
      const credit = items.find(
        (i) => i.entityId === end(application, application.sourceRelationId),
      );
      return (
        credit !== undefined &&
        credit.direction === shape.direction &&
        credit.side === 'credit' &&
        posted(credit.entityId) &&
        party(credit) === customer &&
        ((role === CASH && !supplier) || application.targetIssue !== undefined)
      );
    })
  );
}

/**
 * PREPAID-SPREAD-1: the company page's one run books costs as well now, so its
 * words say so, in this company only. Without the part they keep their bytes.
 */
function sayCostsToo(authored: Json) {
  const label = 'Book the months that are due';
  for (const operation of list(authored, 'operations'))
    if (String(operation.operationId).endsWith(RUN)) operation.label = label;
  for (const surface of list(authored, 'surfaces'))
    for (const action of ((surface.composition as Json | undefined)?.actions ??
      []) as Json[])
      if (String(action.actionId).endsWith(':action' + RUN.slice(10)))
        Object.assign(action, {
          label,
          description:
            'Prepares one entry with every monthly share that is due: costs paid ahead go to their cost account, revenue over time to income. You read it before anything is booked. When nothing is due, a cost can be ended early here.',
        });
}
const RUN = ':operation.bookkeeping_recognition_run';

/** BILL-ACCOUNT-1: the text the lines say their account in. */
function accountField(
  authored: Json,
  entity: string,
  previous: readonly SingleCustomizationPatch[],
): string | Outcome {
  const refused = addField(
    authored,
    {
      kind: 'addField',
      entity,
      field: { type: 'text', label: LINE_ACCOUNT_LABEL },
    },
    previous,
  );
  return (
    refused ??
    String(
      list(authored, 'fields').find(
        (f) => targetOf(f.entity) === entity && f.label === LINE_ACCOUNT_LABEL,
      )!.fieldId,
    )
  );
}

/** For a type that posts already: the same rule, and its lines say more. */
function addLineAccounts(
  authored: Json,
  patch: PostingPatch,
  standing: Json,
  shape: NonNullable<ReturnType<typeof targetPostingShape>>,
  previous: readonly SingleCustomizationPatch[],
): Outcome | null {
  const reject = (reason: string) =>
    refusal('CUSTOMIZE_POSTING_CONFLICT', patch.entity + ' — ' + reason);
  const role = standing.counterRole as Json;
  const roles = (ids: unknown) => JSON.stringify([...(ids as string[])].sort());
  if (role.lineAccountFieldId)
    return reject('Its lines say their account already.');
  if (
    role.defaultRoleId !== patch.defaultRoleId ||
    roles(role.allowedRoleIds) !== roles(patch.allowedRoleIds) ||
    (role.lineRoleFieldId !== undefined) !== (patch.lineChoosesAccount === true)
  )
    return reject(
      'It posts already, with other roles than this change names. Send the roles as they stand; only the account of each line is added.',
    );
  if (
    patch.costObjectLink ||
    patch.recognizeOverTime ||
    patch.creditsInvoiceRelationId ||
    patch.spreadCosts ||
    patch.stockLines ||
    patch.receiptComparison
  )
    return reject(
      'It posts already. Only the account of each line can be added to it.',
    );
  const added = accountField(authored, shape.lineEntityId!, previous);
  if (typeof added !== 'string') return added;
  role.lineAccountFieldId = added;
  return null;
}

export function declareOpenItemPosting(
  authored: Json,
  patch: PostingPatch,
  previous: readonly SingleCustomizationPatch[],
): Outcome | null {
  const entity = patch.entity;
  const reject = (reason: string) =>
    refusal('CUSTOMIZE_POSTING_CONFLICT', entity + ' — ' + reason);
  const boundary = tierBoundary(entity);
  if (boundary) return boundary;
  const target = list(authored, 'entities').find(
    (e) => e.entityId === entity && e.lifecycle !== 'retired',
  );
  const shape = targetPostingShape(authored, entity);
  if (!target || !shape)
    return reject('A live issuing type with a document date is required.');
  if (
    patch.shape &&
    (patch.shape.direction !== shape.direction ||
      patch.shape.side !== shape.side ||
      patch.shape.lineEntityId !== shape.lineEntityId)
  )
    return reject('The direction, side or line type changed.');
  const { defaultRoleId, allowedRoleIds, lineChoosesAccount } = patch;
  const creditUse = creditRefund(authored, patch, shape);
  // DEPOSIT-HOLD-1: the same rule admits the held-money liability, alone.
  const held = creditUse && defaultRoleId === HELD_MONEY_ROLE;
  // SUPPLIER-CREDIT-1: a credit for goods sent back books what is between on
  // Price difference, and no other document may.
  const goods = list(authored, 'openItems').some(
    (i) => i.entityId === patch.entity && i.returned !== undefined,
  );
  if (patch.supplierMoney !== undefined && !creditUse)
    return reject(
      'Money paid before a bill, or paid back, needs one entered amount, its own link to the supplier and one posted payment used on it as it is issued. Money paid before the bill stands on one asset account you name; money paid back comes in on cash.',
    );
  // BOOKS-GAPS-1: what is never paid is a cost, and alone too: a credit that
  // may be either would be judged as neither.
  const writtenOff = writtenOffRoles(shape).includes(defaultRoleId);
  const roles = goods
    ? [PRICE_DIFFERENCE_ROLE]
    : patch.supplierMoney !== undefined
      ? [defaultRoleId]
      : held
        ? [HELD_MONEY_ROLE]
        : creditUse
          ? [...postingRoles(shape), CASH]
          : writtenOff
            ? writtenOffRoles(shape)
            : postingRoles(shape);
  if (
    writtenOff &&
    ((authored.documentTaxes ?? []) as Json[]).some(
      (tax) => tax.entityId === entity,
    )
  )
    return reject(WRITE_OFF_WITHOUT_TAX);
  if (
    !allowedRoleIds.includes(defaultRoleId) ||
    new Set(allowedRoleIds).size !== allowedRoleIds.length ||
    allowedRoleIds.some((id) => !roles.includes(id))
  )
    return reject(
      'A counter role is unavailable for this type: ' +
        allowedRoleIds.join(', '),
    );
  if (
    lineChoosesAccount
      ? allowedRoleIds.length < 2 || !shape.lineEntityId
      : allowedRoleIds.length !== 1
  )
    return reject(
      'Use only the default role unless lines choose among at least two roles.',
    );
  if (patch.receiptComparison && !patch.stockLines)
    return reject(
      'A comparison requires stock lines linked to a priced receipt.',
    );
  if (patch.stockLines) {
    if (
      shape.direction !== 'payable' ||
      shape.side !== 'debit' ||
      !shape.lineEntityId ||
      defaultRoleId !== 'northstar.ledger:role.expense' ||
      lineChoosesAccount
    )
      return reject(
        'Stock lines require a payable bill with a single Expense role.',
      );
    if (!stockLineMatches(authored, shape.lineEntityId, patch.stockLines))
      return reject(
        'Choose the required product and receipt links and a stored quantity on these bill lines.',
      );
  }
  if (
    patch.costObjectLink &&
    !postingCostObjectLinks(
      authored as Parameters<typeof postingCostObjectLinks>[0],
      shape.lineEntityId,
    ).some((l) => l.relationId === patch.costObjectLink)
  )
    return reject(
      'Choose a link from these lines to a record type marked as a cost object.',
    );
  if (
    patch.recognizeOverTime &&
    (shape.direction !== 'receivable' ||
      shape.side !== 'debit' ||
      !shape.lineEntityId ||
      patch.stockLines ||
      patch.receiptComparison)
  )
    return reject(
      'Recognition over time needs a lined invoice (a receivable charge).',
    );
  if (
    patch.spreadCosts &&
    (shape.direction !== 'payable' ||
      shape.side !== 'debit' ||
      !shape.lineEntityId ||
      patch.recognizeOverTime ||
      patch.creditsInvoiceRelationId ||
      patch.stockLines ||
      patch.receiptComparison)
  )
    return reject('Costs over several months need a lined supplier bill.');
  if (
    patch.spreadCosts &&
    allowedRoleIds.some((id) => id === patch.spreadCosts)
  )
    return reject(
      `A line cannot choose ${postingRoleLabel(patch.spreadCosts)} itself where costs paid ahead wait there. Take it off the roles, or let them wait in another account.`,
    );
  if (
    patch.creditsInvoiceRelationId &&
    (patch.recognizeOverTime ||
      patch.stockLines ||
      patch.receiptComparison ||
      !creditInvoiceLinks(
        authored as Parameters<typeof creditInvoiceLinks>[0],
        entity,
      ).some((link) => link.relationId === patch.creditsInvoiceRelationId))
  )
    return reject(
      'A credit note names its deferred invoice through a link from this lined credit to an invoice type that recognizes lines over time.',
    );
  // A credit line by line follows its invoice, one for goods sent back them.
  if (
    patch.lineAccounts &&
    (!shape.lineEntityId ||
      goods ||
      ((authored.openItems ?? []) as Json[]).some(
        (i) => i.entityId === entity && i.credits !== undefined,
      ))
  )
    return reject(
      'Only lines a person enters can say their account. A credit that follows its invoice or its goods goes where they were booked.',
    );
  const rules = (authored.openItemPostings ?? []) as Json[];
  const id = postingRuleId(patch);
  if (patch.shape && patch.shape.ruleId !== id)
    return reject('The recorded posting rule ID differs from its roles.');
  const fieldId = postingPin(authored, patch)?.lineRoleFieldId;
  if (patch.shape && patch.shape.lineRoleFieldId !== fieldId)
    return reject('The recorded posting field changed.');
  const standing = rules.find((r) => r.openItemEntityId === entity);
  if (patch.lineAccounts && standing)
    return addLineAccounts(authored, patch, standing, shape, previous);
  if (fieldId && list(authored, 'fields').some((f) => f.fieldId === fieldId))
    return reject('Posting field already exists: ' + fieldId);
  if (
    rules.some((r) => r.openItemEntityId === entity || r.id === id) ||
    list(authored, 'operations').some(
      (op) =>
        ((op.documentPosting as Json | undefined)?.header as Json | undefined)
          ?.entity === entity,
    )
  )
    return reject('This type already declares a posting.');
  let lineRoleFieldId: string | undefined;
  if (lineChoosesAccount && shape.lineEntityId) {
    const label = 'Posting role';
    const result = addField(
      authored,
      {
        kind: 'addField',
        entity: shape.lineEntityId,
        field: { type: 'text', label },
      },
      previous,
    );
    if (result) return result;
    lineRoleFieldId = String(
      list(authored, 'fields').find(
        (f) =>
          (f.entity as Json).targetId === shape.lineEntityId &&
          f.label === label,
      )!.fieldId,
    );
    for (const surface of list(authored, 'surfaces')) {
      const editor = surface.documentEditor as Json | undefined;
      const field = (editor?.lineFields as Json[] | undefined)?.find(
        (f) => f.fieldId === lineRoleFieldId,
      );
      if (field)
        field.presentation = {
          kind: 'choice',
          options: [...allowedRoleIds]
            .sort()
            .map((value) => ({ value, label: postingRoleLabel(value) })),
        };
    }
  }
  let recognition: Json | undefined;
  if ((patch.recognizeOverTime || patch.spreadCosts) && shape.lineEntityId) {
    // The line dates the ledger reads: added here, found by label, so a
    // label already on the lines refuses as any field collision does.
    const lineEntity = shape.lineEntityId;
    const dated: readonly {
      key: string;
      type: 'date' | 'number';
      label: string;
    }[] = [
      {
        key: 'startFieldId',
        type: 'date',
        label: patch.spreadCosts ? 'Cost from' : 'Recognize from',
      },
      patch.recognizeOverTime === 'endDate'
        ? { key: 'endFieldId', type: 'date', label: 'Recognize until' }
        : {
            key: 'periodsFieldId',
            type: 'number',
            label: patch.spreadCosts
              ? 'Number of months'
              : 'Recognition periods',
          },
    ];
    recognition = {};
    for (const { key, type, label } of dated) {
      const result = addField(
        authored,
        { kind: 'addField', entity: lineEntity, field: { type, label } },
        previous,
      );
      if (result) return result;
      recognition[key] = String(
        list(authored, 'fields').find(
          (f) =>
            (f.entity as Json).targetId === lineEntity && f.label === label,
        )!.fieldId,
      );
    }
    if (patch.spreadCosts) {
      recognition.holdingRoleId = patch.spreadCosts;
      sayCostsToo(authored);
    }
  }
  let lineAccountFieldId: string | undefined;
  if (patch.lineAccounts && shape.lineEntityId) {
    const added = accountField(authored, shape.lineEntityId, previous);
    if (typeof added !== 'string') return added;
    lineAccountFieldId = added;
  }
  authored.openItemPostings = [
    ...rules,
    {
      id,
      version: 1,
      openItemEntityId: entity,
      ...(patch.receiptComparison && {
        receiptComparison: { ...patch.receiptComparison },
      }),
      counterRole: {
        defaultRoleId,
        allowedRoleIds: [...allowedRoleIds].sort(),
        ...(lineRoleFieldId ? { lineRoleFieldId } : {}),
        ...(lineAccountFieldId ? { lineAccountFieldId } : {}),
        ...(patch.stockLines ? { stockLines: { ...patch.stockLines } } : {}),
        ...(patch.costObjectLink
          ? { costObjectLink: patch.costObjectLink }
          : {}),
        ...(recognition ? { recognition } : {}),
        ...(patch.creditsInvoiceRelationId
          ? {
              recognition: {
                creditsRelationId: patch.creditsInvoiceRelationId,
              },
            }
          : {}),
      },
    },
  ];
  return null;
}
