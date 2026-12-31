import { createHash } from 'node:crypto';

import { DOCUMENT_PERMISSIONS } from './documents.js';
import { companyLookOf, type CompanyLook } from './company-look.js';
import { dateTimeComponentId } from './date-time-field.js';
import { choiceWordsOf, dayOnlyFieldsOf } from './form-words.js';
import { AGREED_PRICE_TYPES } from './item-costs.js';
import { bindOutsideViews, type BoundOutsideLinks } from './outside-binding.js';
import {
  costPartsOf,
  costsAfter,
  fillsOf,
  type FormerCosts,
} from './outside-costs.js';
import {
  outsideFormNeeds,
  outsideFormSays,
  outsideFormSigned,
  outsideFormsOf,
} from './outside-form.js';
import { outsidePagesOf } from './outside-page.js';
import {
  addressesShown,
  amountsShown,
  outsideTypes,
  outsideViewsOf,
  placeOf,
  type OutsideAudience,
  type OutsideRecordPart,
} from './outside-view.js';
import { pagePartKey, type RecordLayout } from './page-parts.js';

/**
 * OUTSIDE-1, "the door": what a design shows people outside, in single items an
 * owner signs with a passkey. Each says what it is by a digest, so that one that
 * is not the same any more waits for a new yes. The staff worker writes this
 * down for every release that went live (`outside_notes`), and the functions of
 * migration `outside_door` compare it. It opens nothing.
 */
export interface OutsideItem {
  readonly kind:
    | 'page'
    | 'words'
    | 'button'
    | 'records'
    | 'view'
    | 'stage'
    | 'field'
    | 'choice'
    | 'picture'
    | 'linked'
    | 'lines'
    | 'asks'
    | 'form';
  readonly label: string;
  readonly digest: string;
  /** The item it stands on: it goes out only with that one. */
  readonly above?: string;
  readonly fieldId?: string;
  /** The view a page shows here, which goes out only while such a page does;
   * or the page a button leads to: the button goes out only while that does. */
  readonly opens?: string;
  /** Of a form: all it asks and does, in the words an owner signs. */
  readonly says?: string;
  /** Of a button to a page for the other people: by whose door that goes out. */
  readonly through?: OutsideAudience;
  /** Of a page: the last word of its web address, and whether a visit begins
   * with it. */
  readonly address?: string;
  readonly first?: true;
  /** A cost is asked of each. */
  readonly shows?: readonly string[];
  readonly amount?: true;
  /** An address: the terms say who can read it. */
  readonly isAddress?: true;
  /** Of a field that totals the lines beside it, on a page for customers from
   * which some of them can be left out. */
  readonly total?: true;
  /** Of a view, of lines and of a linked record: the record type, and what that
   * is called. */
  readonly entityId?: string;
  readonly type?: string;
  /** Of a view, in words: whose records it shows, and which of them. */
  readonly whose?: string;
  readonly only?: string;
  /** Of a view for customers: the link that says whose a record is, and the
   * type of record a customer is. */
  readonly ofLink?: string;
  readonly ofType?: string;
  /** Of a view, by which of its fields people look further: an order, a choice
   * to narrow it, a search. It shows nothing more, so no yes covers it, as with
   * the order of the parts. */
  readonly orderBy?: string;
  readonly down?: true;
  readonly narrowBy?: readonly string[];
  readonly search?: true;
  /** People may keep its records in a basket: it shows nothing more either. */
  readonly basket?: true;
  /** Of a linked record on a page for customers: it is a customer `itself`, or
   * the links by which it names one; none where no list can say whom. None at
   * all for a type that names no customer. Of lines there the same, and each is
   * asked: `itself` stands among the links then. */
  readonly theirs?: 'itself' | readonly string[];
  /** Of a view or a picture: each right it rests on, and what the right is
   * about. */
  readonly needs?: readonly (readonly [string, string])[];
  /** Of lines, of a linked record and of an amount on a line: the rights this
   * part alone rests on. `all`: to a type that all companies share. */
  readonly asks?: readonly OutsideRight[];
  /** The link that makes these the lines of the record, or that is followed. */
  readonly relationId?: string;
  /** Of lines: the number they are ordered by. */
  readonly numberField?: string;
  /** For the reader of records, by ID, and each of them bound by the digest: of
   * a view the yes-or-no field and the stages' field that say which records; of
   * a stage or a choice itself; of a field the currency or unit of its amount. */
  readonly onlyField?: string;
  readonly stateField?: string;
  readonly of?: string;
  readonly unit?: string;
  /** Or the field of the record that holds the currency. */
  readonly unitField?: string;
  /** Of an amount on a line whose currency its record holds: that type. */
  readonly unitOf?: string;
  /** Of a picture: the field and its kinds of files, as the database asks of
   * each file whether it may stand there (`document_file_policy`). */
  readonly files?: {
    readonly fields: readonly unknown[];
    readonly categories: readonly unknown[];
  };
  /** The place of a field in its view. The order is not signed. */
  readonly at?: number;
  /** Of a part of a page: each place where it stands there, for the same words
   * can stand twice; of a page its place among the pages. And of records whether
   * they are cards or a table. */
  readonly stands?: readonly number[];
  readonly as?: RecordLayout;
  /** Of a date with a time: the part of the value that holds the hour of the
   * place where it was entered, or that a form keeps it as a day alone. */
  readonly local?: string;
  readonly day?: true;
  /** Of a text that a form offers as a choice: what people read of each value.
   * Any other value is left out, for it could be a code. */
  readonly words?: Readonly<Record<string, string>>;
}
type OutsideRight = readonly [right: string, about: string, of?: 'all'];
export type OutsideItems = Readonly<Record<string, OutsideItem>>;
export type OutsideNote = Readonly<Record<OutsideAudience, OutsideItems>> & {
  /** What ever held a cost, of all that is shown, and what put it there. */
  readonly costs: Readonly<Record<string, string>>;
  /** How the company's pages look, which no yes covers; none: as usual. */
  readonly look?: CompanyLook;
};

type Row = Readonly<Record<string, unknown>>;
const rows = (def: unknown, key: string): readonly Row[] => {
  const found = (def as Row | null | undefined)?.[key];
  return Array.isArray(found) ? (found as Row[]) : [];
};
const ref = (value: unknown) => String((value as Row | undefined)?.targetId);

/** What a field is made of, by the place its rows stand in. */
const MADE_OF = [
  'fields',
  'calculatedDisplayFields',
  'derivedDecimals',
  'derivedTotals',
  'rollups',
  'relations',
  'documentFields',
  'documentCategories',
] as const;
/** How the application lays a field out for staff is nothing people read. */
const FOR_STAFF = new Set(['orderKey', 'reportable', 'searchable', 'options']);

/** Whoever opens the pages may open the files of a record themselves. */
const FILE_RIGHTS = [
  DOCUMENT_PERMISSIONS.view,
  DOCUMENT_PERMISSIONS.download,
].map((right) => [right, 'northstar.documents:resource.attachments'] as const);

/** The same text for the same value, whatever the order of its keys. */
const plain = (value: unknown): unknown =>
  Array.isArray(value)
    ? value.map(plain)
    : typeof value === 'object' && value !== null
      ? Object.fromEntries(
          Object.entries(value)
            .filter(([key]) => !FOR_STAFF.has(key))
            .sort(([a], [b]) => (a < b ? -1 : 1))
            .map(([key, one]) => [key, plain(one)]),
        )
      : value;
const digestOf = (value: unknown): string =>
  createHash('sha256')
    .update(JSON.stringify(plain(value)))
    .digest('hex');

/** The rows that say what an ID is, and all they are made of: also what the
 * design fills a field with, a starting value, a copy or a value of its own
 * (`fillsOf`). What a person or a company's own code writes there is not known,
 * and the words an owner signs say so. */
function madeOf(def: unknown): (id: string) => readonly unknown[] {
  const known = new Map<string, unknown[]>();
  const add = (id: string, row: unknown) =>
    known.set(id, [...(known.get(id) ?? []), row]);
  for (const section of MADE_OF)
    for (const row of rows(def, section))
      add(String(row.fieldId ?? row.relationId), row);
  for (const { to, by } of fillsOf(def)) add(to, by);
  return (id) => {
    const found = new Map<string, readonly unknown[]>();
    const walk = (value: unknown): void => {
      if (typeof value === 'string') {
        const more = known.get(value);
        if (!more || found.has(value)) return;
        found.set(value, more);
        more.forEach(walk);
      } else if (typeof value === 'object' && value !== null)
        Object.values(value).forEach(walk);
    };
    walk(id);
    return [...found].sort(([a], [b]) => (a < b ? -1 : 1));
  };
}

/** Each right once. */
const once = <T extends OutsideRight>(all: readonly T[]): readonly T[] => [
  ...new Map(all.map((one) => [one.join(' '), one])).values(),
];

const ASKS = {
  form: 'the form',
  dates: 'the dates of the form',
  basket: 'what was kept for the form',
} as const;

/** A part nobody said here how an owner signs it: no note is written, and
 * without one every site stays dark. */
function unknownPart(kind: never): never {
  throw new Error(
    `No owner can sign a part of the kind “${String(kind)}” yet.`,
  );
}

function itemsFor(def: unknown, audience: OutsideAudience): OutsideItems {
  const items: Record<string, OutsideItem> = {};
  const pages = outsidePagesOf(def).filter((one) => one.audience === audience);
  const shown = new Set<string>();
  const asked = new Set<string>();
  for (const [place, page] of pages.entries()) {
    const above = `page ${page.pageId}`;
    items[above] = {
      kind: 'page',
      label: page.title,
      digest: digestOf([page.address, page.title, page.opensFirst ?? false]),
      address: page.address,
      ...(page.opensFirst && { first: true }),
      stands: [place],
    };
    for (const [at, part] of page.parts.entries()) {
      const kind = part.kind;
      switch (kind) {
        case 'words': {
          const digest = digestOf(part);
          const key = `${above} words ${digest}`;
          items[key] = {
            kind,
            label: part.text,
            digest,
            above,
            stands: [...(items[key]?.stands ?? []), at],
          };
          break;
        }
        // With the words people read there: the name of what it leads to.
        case 'records': {
          shown.add(part.viewId);
          const view = outsideViewsOf(def).find(
            (one) => one.viewId === part.viewId,
          );
          items[`${above} ${pagePartKey(part)}`] = {
            kind,
            label: view?.title ?? part.viewId,
            digest: digestOf([part, view?.title ?? null]),
            above,
            opens: `view ${part.viewId}`,
            stands: [at],
            as: part.as,
          };
          break;
        }
        case 'page': {
          const to = outsidePagesOf(def).find(
            (one) => one.pageId === part.pageId,
          );
          items[`${above} ${pagePartKey(part)}`] = {
            kind: 'button',
            label: to?.title ?? part.pageId,
            digest: digestOf([part, to?.title ?? null]),
            above,
            opens: `page ${part.pageId}`,
            stands: [at],
            ...(to && to.audience !== audience && { through: to.audience }),
          };
          break;
        }
        // OUTSIDE-1-C6: a form, or a part of one. The part goes out also while
        // its form waits, as `records` does: who draws it asks for the form.
        case 'form':
        case 'dates':
        case 'basket': {
          asked.add(part.formId);
          const title =
            outsideFormsOf(def).find(({ formId }) => formId === part.formId)
              ?.title ?? part.formId;
          items[`${above} ${pagePartKey(part)}`] = {
            kind: 'asks',
            label: `${ASKS[kind]} “${title}”`,
            digest: digestOf([part, title]),
            above,
            opens: `form ${part.formId}`,
            stands: [at],
          };
          break;
        }
        default:
          unknownPart(kind);
      }
    }
  }

  const types = new Map(outsideTypes(def).map((one) => [one.entityId, one]));
  const made = madeOf(def);
  // Signed whole: what differs in any of it waits, and no site does for it.
  for (const form of outsideFormsOf(def)) {
    if (!asked.has(form.formId)) continue;
    const { signs, fieldIds } = outsideFormSigned(def, form);
    const says = outsideFormSays(def, form);
    items[`form ${form.formId}`] = {
      kind: 'form',
      label: form.title,
      digest: digestOf([signs, fieldIds.map((id) => [id, made(id)])]),
      entityId: form.entityId,
      says,
      needs: outsideFormNeeds(def, form),
    };
  }
  const typeNames = new Map(
    rows(def, 'entities').map((one) => [one.entityId, String(one.label)]),
  );
  /** The type a link stands on, or leads to. */
  const typeOf = (
    relationId: string,
    end: 'from' | 'to',
  ): { readonly entityId: string; readonly type: string } => {
    const link = rows(def, 'relations').find(
      (one) => one.relationId === relationId,
    );
    const entityId = ref(
      end === 'to' ? link?.targetEntity : link?.sourceEntity,
    );
    return { entityId, type: typeNames.get(entityId) ?? entityId };
  };
  const fields = new Map(
    rows(def, 'fields').map((one) => [String(one.fieldId), one]),
  );
  const surfaces = rows(def, 'surfaces') as Parameters<typeof choiceWordsOf>[0];
  const offered = choiceWordsOf(surfaces);
  const days = dayOnlyFieldsOf(surfaces);
  const moments = new Set(
    rows(def, 'dateTimeFields').map((one) => String(one.fieldId)),
  );
  /** What the reader must know of a value to say it as people read it. */
  const saidOf = (
    fieldId: string,
  ): Pick<OutsideItem, 'day' | 'local' | 'words'> => {
    const words = offered.get(fieldId);
    switch ((fields.get(fieldId)?.fieldType as Row | undefined)?.kind) {
      case 'dateTimeFieldType':
        return moments.has(fieldId)
          ? { local: dateTimeComponentId(fieldId, 'civil') }
          : days.has(fieldId)
            ? { day: true }
            : {};
      case 'textFieldType':
        return words ? { words: Object.fromEntries(words) } : {};
      default:
        return {};
    }
  };
  const choicesOf = (fieldId: string) =>
    rows(fields.get(fieldId)?.fieldType, 'options').map((one) => [
      String(one.optionId),
      String(one.label),
    ]);
  const amountsOf = new Map(
    rows(def, 'entities')
      .flatMap((one) => rows(one.reportSource, 'amounts'))
      .map((one) => [String(one.fieldId), one.currency as Row]),
  );
  const unitNames = new Map(
    rows(def, 'logicalFields').map((one) => [one.fieldId, one.unitLabel]),
  );
  /** In what an amount or a quantity is counted, as people write it and never
   * by our ID: a number without it could be read as another, so the reader
   * leaves out a quantity whose unit has no name. */
  const unitOf = (
    fieldId: string,
    /** Of a line: the link to its record, and the type of that. */
    record?: { readonly relationId: string; readonly entityId: string },
  ): Pick<OutsideItem, 'unit' | 'unitField' | 'unitOf'> => {
    const currency = amountsOf.get(fieldId);
    if (currency?.kind === 'stored') {
      const via = (currency.via ?? []) as readonly string[];
      return {
        unitField: String(currency.fieldId),
        ...(record &&
          via.length === 1 &&
          via[0] === record.relationId && { unitOf: record.entityId }),
      };
    }
    const type = fields.get(fieldId)?.fieldType as Row | undefined;
    const unit =
      currency?.currencyCode ??
      type?.currencyCode ??
      (type?.baseUnit && unitNames.get(fieldId));
    return unit === undefined ? {} : { unit: String(unit) };
  };
  const rights = new Map(
    rows(def, 'permissions').map((one) => [
      String(one.permissionId),
      ref(one.resource),
    ]),
  );
  const queries = rows(def, 'queries');
  /** The right one read rests on. A read or a right the design does not have
   * is no "none is needed". */
  const reads = (queryId: string | null | undefined): [string, string][] => {
    if (queryId === null || queryId === undefined) return [];
    const right = ref(
      queries.find((one) => one.queryId === queryId)?.permission,
    );
    const about = rights.get(right);
    if (about === undefined)
      throw new Error(`The right to read by “${queryId}” is not known.`);
    return [[right, about]];
  };
  /** The same for one part. As staff are asked: a role in one company alone
   * opens nothing of a type that all companies share. */
  const asks = (queryId: string): OutsideRight[] =>
    reads(queryId).map(([right, about]) =>
      queries.find((one) => one.queryId === queryId)?.legalEntityScope
        ? [right, about]
        : [right, about, 'all'],
    );
  const agreedReads = AGREED_PRICE_TYPES.flatMap((type) =>
    queries
      .filter(
        (one) =>
          one.queryType === 'list' &&
          !one.readModel &&
          ref(one.sourceEntity).endsWith(type),
      )
      .flatMap((one) => reads(String(one.queryId))),
  );

  for (const view of bindOutsideViews(def)) {
    if (!shown.has(view.viewId)) continue;
    const type = types.get(view.entityId)!;
    const above = `view ${view.viewId}`;
    const link =
      view.audience.kind === 'customer' ? view.audience.relationId : null;
    const yes = view.only && type.yes.find((f) => f.id === view.only!.fieldId);
    // Found by the type of each field, on the record, on its lines and on what
    // either links to: the same list the approver and the form name.
    const amounts = new Set(amountsShown(type, view).map(({ id }) => id));
    const addresses = new Set(addressesShown(type, view).map(({ id }) => id));
    /** One field, of the record itself or of a record it links to. */
    const addPart = (
      part: OutsideRecordPart,
      at: number,
      above: string,
      from: BoundOutsideLinks | undefined,
      line?: { readonly relationId: string; readonly entityId: string },
    ) => {
      const { kind } = part;
      if (kind !== 'field' && kind !== 'picture' && kind !== 'linked')
        return unknownPart(kind);
      const place = placeOf(part);
      const key = `${above} ${kind} ${place}`;
      const label = view.labels[place] ?? place;
      const amount = amounts.has(place);
      const counted = kind === 'field' ? unitOf(part.fieldId, line) : {};
      const said = kind === 'picture' ? {} : saidOf(part.fieldId);
      const to = part.kind === 'linked' ? typeOf(part.relationId, 'to') : null;
      const whose =
        part.kind === 'linked' ? from?.whose?.[part.relationId] : undefined;
      const says = typeof whose === 'object' ? Object.values(whose) : [];
      const asked = [
        ...(part.kind === 'linked' && from
          ? [from.queryId, from.lists[part.relationId]!].flatMap(asks)
          : []),
        // Whom it names is told by lists of their own.
        ...says.flatMap((list) => (list === null ? [] : asks(list))),
        ...(amount && (line || to) ? agreedReads : []),
      ];
      items[key] = {
        kind,
        label,
        digest: digestOf([
          part,
          label,
          made(part.fieldId),
          part.kind === 'linked' ? made(part.relationId) : null,
          counted,
          ...(Object.keys(said).length > 0 ? [said] : []),
          // What a link leads to, and whose record that must be.
          ...(part.kind === 'linked' ? [to, whose ?? null] : []),
        ]),
        above,
        fieldId: part.fieldId,
        at,
        ...counted,
        ...said,
        shows: [part.fieldId],
        ...(amount && { amount }),
        ...(addresses.has(place) && { isAddress: true as const }),
        ...(kind === 'field' &&
          !line &&
          view.lines?.totals?.includes(part.fieldId) && {
            total: true as const,
          }),
        ...(part.kind === 'linked' && { relationId: part.relationId }),
        ...to,
        ...(whose !== undefined && {
          theirs:
            typeof whose === 'string'
              ? whose
              : says.includes(null)
                ? []
                : Object.keys(whose),
        }),
        ...(asked.length > 0 && { asks: once(asked) }),
        ...(kind === 'picture' && {
          files: {
            fields: rows(def, 'documentFields').filter(
              (one) => one.fieldId === part.fieldId,
            ),
            categories: rows(def, 'documentCategories').filter(
              (one) => one.fieldId === part.fieldId,
            ),
          },
          needs: FILE_RIGHTS,
        }),
      };
      for (const choice of choicesOf(part.fieldId))
        items[`${key} choice ${choice[0]!}`] = {
          kind: 'choice',
          label: choice[1]!,
          digest: digestOf(choice),
          above: key,
          of: choice[0]!,
        };
    };
    for (const [at, part] of view.parts.entries()) {
      if (part.kind !== 'lines') {
        addPart(part, at, above, view.links);
        continue;
      }
      const { label, queryId, numberFieldId, links, whose } = view.lines!;
      const says = Object.values(whose ?? {});
      const { relationId } = part;
      const of = typeOf(relationId, 'from');
      const key = `${above} lines ${relationId}`;
      items[key] = {
        kind: 'lines',
        label,
        // Each of its fields is an item of its own.
        digest: digestOf([
          relationId,
          label,
          of,
          made(relationId),
          numberFieldId ?? null,
          // By which links a line names a customer, and what says whom.
          ...(whose ? [whose] : []),
        ]),
        above,
        relationId,
        ...(numberFieldId && { numberField: numberFieldId }),
        ...of,
        ...(whose && {
          theirs: says.includes(null) ? [] : Object.keys(whose),
        }),
        asks: once(
          [queryId, ...says].flatMap((list) =>
            list === null ? [] : asks(list),
          ),
        ),
      };
      for (const [n, one] of part.parts.entries())
        addPart(one, n, key, links, { relationId, entityId: view.entityId });
    }
    for (const id of view.stateIds ?? []) {
      const label = type.stages.find((one) => one.id === id)?.label ?? id;
      items[`${above} stage ${id}`] = {
        kind: 'stage',
        label,
        digest: digestOf([id, label]),
        above,
        of: id,
      };
    }
    const needs = [view.queryId, view.listQueryId].flatMap(reads);
    items[above] = {
      kind: 'view',
      label: view.title,
      digest: digestOf([
        view.title,
        view.entityId,
        view.typeLabel,
        view.audience,
        link && [made(link), view.customer],
        view.only && made(view.only.fieldId),
        view.stateFieldId ?? null,
      ]),
      entityId: view.entityId,
      type: view.typeLabel,
      ...(view.customer && {
        whose: view.customer.label,
        ...(link && { ofLink: link }),
        ofType: view.customer.typeId,
      }),
      ...(yes && { only: yes.label }),
      ...(view.only && { onlyField: view.only.fieldId }),
      ...(view.stateFieldId && { stateField: view.stateFieldId }),
      ...(view.order && {
        orderBy: view.order.fieldId,
        ...(view.order.direction === 'descending' && { down: true as const }),
      }),
      ...(view.narrowBy && { narrowBy: view.narrowBy }),
      ...(view.search && { search: view.search }),
      ...(view.basket && { basket: view.basket }),
      needs: once([
        ...needs,
        ...(type.fields.some(({ id }) => amounts.has(id)) ? agreedReads : []),
      ]),
    };
  }
  return items;
}

/** `former`: what held a cost in the releases that were live until this one. */
export function outsideNoteOf(def: unknown, former: FormerCosts): OutsideNote {
  const everyone = itemsFor(def, 'everyone');
  const customer = itemsFor(def, 'customer');
  const held = costsAfter(costPartsOf(def), former);
  const look = companyLookOf(def);
  return {
    everyone,
    customer,
    ...(look && { look }),
    costs: Object.fromEntries(
      [...Object.values(everyone), ...Object.values(customer)]
        .flatMap(({ shows }) => shows ?? [])
        .flatMap((id) => {
          const by = held.get(id);
          return by === undefined ? [] : [[id, by] as const];
        }),
    ),
  };
}
