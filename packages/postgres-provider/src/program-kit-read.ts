/**
 * The reading half of the two lists for the programmer of an app
 * (`program-source.ts`, DOOR-1). It is worked out from the running design, by the
 * rules the door itself answers by (`program-lists.ts`): nothing in it is written
 * for one type.
 */
import { mustBeGiven } from '../../canonical-model/src/older-may-lack.js';
import { KIT, NO_MEANS } from '../../canonical-model/src/program-source.js';
import { fieldsNamingRecords } from '../../canonical-model/src/named-records.js';
import { roleSees } from '../../canonical-model/src/role-reads.js';
import { roleReadsOfView } from '../../runtime/src/role-reads.js';
import {
  programAskPermissionId,
  programSharedReadPermissionId,
} from '../../canonical-model/src/program-rights.js';
import {
  PROGRAM_REFUSALS,
  type ProgramRefusal,
} from '../../runtime/src/program-call.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import type { EngineReadAt, EngineRelation } from './engine-source-reads.js';
import {
  columnsNotGiven,
  fieldsClosed,
  listOf,
  type Design,
  type FieldsSigned,
} from './program-lists.js';

const MEANS: Readonly<Record<ProgramRefusal, string>> = {
  malformed:
    'The call has something else in it than the page for programmers says, or something in it is missing.',
  notAccepted:
    'The address or the key is not right, or the app is turned off. The answer does not say which. Ask the owner.',
  fromABrowser:
    'Call it from a program of your own, never from a web page: a key in a page is a key for everybody.',
  notHere:
    'There is no such list or record, or this app was not given it. The answer does not say which. Every ID in a question, also one in a field, has to be of a record in a list that the app reads.',
  needsAPerson:
    'The act is not in what this app does by itself, or not with these fields, or the record is not in its first stage any more. Send the same to “/ask”: a person of the company then reads it and says yes or no.',
  nobodyMay:
    'No person of the company has the right to this act. Tell the owner.',
  changed:
    'The “revision” you sent is older than the record. Read the record again, look whether your change still fits, and send it with a new “key”.',
  unknown:
    'The connection broke, or it took too long. Send exactly the same again: if it was done, you read the first answer; if not, it is done now.',
  sameKey:
    'Send a “key” again only with exactly the same content: then you read the first answer, and nothing is done twice.',
  wrongValue:
    'A value is missing, is not of its kind, or a rule of the company refuses it. Where one field is meant, “field” names it.',
  partAway:
    'The company put away the part that this field, this link or this answer belongs to. The answer names it, and “field” says which one. Leave it out: the program writes by itself what has to stand there.',
  tooLarge: 'What you sent is larger than a call may be.',
  answerTooLarge: 'Ask again with a smaller “most”.',
  tooMany:
    'More than 2 calls at once or 120 in a minute, or 3 at once for all apps of the company. Wait as many seconds as “Retry-After” says.',
  tooManyToday:
    'The owner says how many changes a day this app may make by itself. Nothing was done. The day is that of the company.',
  tooManyAsks:
    'At most 100 questions of one app and 200 of all apps of a company wait at a time, and an app asks at most 100 times in 24 hours. Take back what is not needed any more.',
  failed: 'It went wrong on our side, and nothing was done. Try again later.',
  notNow:
    'The design is just being changed, or it is too busy. Try again in a moment.',
};

interface AppSigned {
  readonly connection_id: string;
  readonly name: string;
  readonly role_key: string;
  readonly fields: FieldsSigned;
  readonly pairs: readonly (readonly [string, string])[];
}
interface Kit extends Design {
  readonly fields: readonly (Design['fields'][number] & {
    readonly label: string;
    readonly fieldType?: {
      readonly kind?: string;
      readonly options?: readonly { readonly optionId: string }[];
    };
    readonly presence?: string;
  })[];
  readonly operations: readonly {
    readonly operationId: string;
    readonly permission: { readonly targetId: string };
    readonly effect: { readonly kind: string };
  }[];
  readonly permissions: readonly {
    readonly permissionId: string;
    readonly label: string;
  }[];
}
/** A value of its kind, as an app sends one. */
const sample = (type: Kit['fields'][number]['fieldType']): unknown => {
  switch (type?.kind) {
    case 'booleanFieldType':
      return true;
    case 'dateFieldType':
      return '2027-01-15';
    case 'dateTimeFieldType':
      return '2027-01-15T09:00:00.000Z';
    case 'enumFieldType':
      return type.options?.[0]?.optionId ?? null;
    case 'exactDecimalFieldType':
    case 'integerFieldType':
      return '1';
    case 'timeFieldType':
      return '09:00:00';
    default:
      return 'Text';
  }
};
interface Query {
  readonly queryId: string;
  readonly sourceEntityId: string;
  readonly permissionId: string;
  readonly selections: readonly { readonly fieldId: string }[];
}

export const refusalsRelation = (): EngineRelation => ({
  kind: 'rows',
  rows: (Object.keys(PROGRAM_REFUSALS) as ProgramRefusal[]).map((refusal) => ({
    rowId: refusal,
    values: {
      [NO_MEANS.status]: String(PROGRAM_REFUSALS[refusal][0]),
      [NO_MEANS.says]: PROGRAM_REFUSALS[refusal][1],
      [NO_MEANS.means]: MEANS[refusal],
    },
  })),
});

export async function kitRelation(at: EngineReadAt): Promise<EngineRelation> {
  const company = at.companies[0]!.company;
  const { rows: apps } = await at.client.query<AppSigned>(
    'SELECT connection_id::text, name, role_key, pairs, fields FROM north_star_internal.program_kit_apps($1)',
    [company],
  );
  if (!apps.length) return { kind: 'rows', rows: [] };
  const { rows: designs } = await at.client.query<{ design: Kit }>(
    'SELECT north_star_internal.program_kit_design($1) AS design',
    [company],
  );
  const { design } = designs[0]!;
  const { rows: open } = await at.client.query<{ open: boolean }>(
    'SELECT north_star_internal.standing_wishes_open() AS open',
  );
  const fields = new Map(design.fields.map((field) => [field.fieldId, field]));
  const { queries } = at.view.projections.query.payload as unknown as {
    readonly queries: readonly Query[];
  };
  const { surfaces } = at.view.projections.surface.payload as unknown as {
    readonly surfaces: readonly {
      readonly label: string;
      readonly dataSourceQueryId?: string;
    }[];
  };
  const titles = new Map(
    [...surfaces].flatMap(({ dataSourceQueryId, label }) =>
      dataSourceQueryId ? [[dataSourceQueryId, label] as const] : [],
    ),
  );
  const named = fieldsNamingRecords({
    surface: at.view.projections.surface.payload,
    queries,
    relations: [],
  });
  /** The acts that the last yes names and the design still lets it do alone. */
  const actsOf = (app: AppSigned) => {
    const held = new Set(app.pairs.map(([permission]) => permission));
    const parts = new Map<string, string[]>();
    for (const one of app.fields.does) {
      const [act, part] = one.split(' ') as [string, string];
      parts.set(act, [...(parts.get(act) ?? []), part]);
    }
    return design.operations.flatMap(({ operationId, permission, effect }) => {
      const may = parts.get(operationId);
      if (!may || !held.has(permission.targetId)) return [];
      const makes = effect.kind === 'createRecordEffect';
      const own = may.filter((id) => fields.has(id));
      const links = may.filter((id) => !fields.has(id));
      const must = own.filter((id) => mustBeGiven(fields.get(id)!));
      const example = {
        act: operationId,
        key: 'your-own-word-for-this-act-0001',
        ...(!makes && { record: '(its id)', revision: 1 }),
        values: Object.fromEntries(
          (must.length ? must : own.slice(0, 1)).map((id) => [
            id,
            sample(fields.get(id)!.fieldType),
          ]),
        ),
        ...(links.length && {
          links: Object.fromEntries(links.map((id) => [id, '(an id)'])),
        }),
      };
      return [
        {
          rowId: `${app.connection_id}:${operationId}`,
          values: {
            [KIT.app]: app.name,
            [KIT.list]:
              design.permissions.find(
                ({ permissionId }) => permissionId === permission.targetId,
              )?.label ?? operationId,
            [KIT.address]: `POST /v1/${app.connection_id}/do`,
            [KIT.send]: `Authorization: Bearer (the key)\n${JSON.stringify(example)}\nNo answer? Send the same again, with the same "key": it is done once, and you read the first answer.`,
            [KIT.gives]: [
              'You read back: act, record, revision',
              'You may send:',
              ...own.map(
                (id) =>
                  `${fields.get(id)!.label}: ${id}${must.includes(id) && makes ? ' (always)' : ''}`,
              ),
              ...links,
            ].join('\n'),
            [KIT.notGiven]: null,
          },
        },
      ];
    });
  };
  const catalog = parsePinnedOperationCatalog(
    at.view.projections.operation.payload,
  );
  /** The acts it may ask a person for: every one of its role, also one that it
   * does by itself, for the fields that it does not write alone. */
  const asksOf = (app: AppSigned, closed: ReadonlySet<string>) => {
    const held = new Set(app.pairs.map(([permission]) => permission));
    const rows = catalog.flatMap((operation) => {
      const { operationId, permissionId, effect, inputContract } = operation;
      if (
        operation.lifecycle !== 'active' ||
        !held.has(programAskPermissionId(permissionId))
      )
        return [];
      const makes = effect.kind === 'createRecordEffect';
      const writes = makes || effect.kind === 'updateRecordEffect';
      const assigned = new Set(
        inputContract?.assignedFields?.map(({ fieldId }) => fieldId),
      );
      const own = (writes ? (inputContract?.fields ?? []) : []).filter(
        ({ fieldId }) => !assigned.has(fieldId) && !closed.has(fieldId),
      );
      const links = makes ? (inputContract?.relationInputs ?? []) : [];
      const must = own.filter(({ required }) => required);
      const example = {
        act: operationId,
        key: 'your-own-word-for-this-question-0001',
        ...(!makes && { record: '(its id)', revision: 1 }),
        ...(writes && {
          values: Object.fromEntries(
            (makes && must.length ? must : own.slice(0, 1)).map(
              ({ fieldId }) => [
                fieldId,
                named.has(fieldId)
                  ? '(an id)'
                  : sample(fields.get(fieldId)?.fieldType),
              ],
            ),
          ),
        }),
        ...(links.some(({ required }) => required) && {
          links: Object.fromEntries(
            links
              .filter(({ required }) => required)
              .map(({ relationId }) => [relationId, '(an id)']),
          ),
        }),
        says: 'Why you ask, in at most 300 signs.',
      };
      return [
        {
          rowId: `${app.connection_id}:ask:${operationId}`,
          values: {
            [KIT.app]: app.name,
            [KIT.list]: `Ask a person: ${
              design.permissions.find(
                (one) => one.permissionId === permissionId,
              )?.label ?? operationId
            }`,
            [KIT.address]: `POST /v1/${app.connection_id}/ask`,
            [KIT.send]: `Authorization: Bearer (the key)\n${JSON.stringify(example)}\nNo answer? Send the same again, with the same "key": it is asked once.`,
            [KIT.gives]: [
              'You read back: ask (its id), stands',
              ...(own.length ? ['You may send:'] : []),
              ...own.map(
                ({ fieldId, required }) =>
                  `${fields.get(fieldId)?.label ?? fieldId}: ${fieldId}${required && makes ? ' (always)' : ''}`,
              ),
              ...links.map(
                ({ relationId, required }) =>
                  `${relationId}${required ? ' (always)' : ''}`,
              ),
            ].join('\n'),
            [KIT.notGiven]: null,
          },
        },
      ];
    });
    if (!rows.length) return [];
    const call = (part: string, list: string, send: string, gives: string) => ({
      rowId: `${app.connection_id}:${part}`,
      values: {
        [KIT.app]: app.name,
        [KIT.list]: list,
        [KIT.address]: `POST /v1/${app.connection_id}/${part}`,
        [KIT.send]: `Authorization: Bearer (the key)\n${send}`,
        [KIT.gives]: gives,
        [KIT.notGiven]: null,
      },
    });
    return [
      ...rows,
      call(
        'asks',
        'Asked: how it stands',
        '{}\nFor one alone: {"ask":"(its id)"}',
        'asks: ask, act, stands (waits, done, declined, withdrawn, lapsed), atOnce (true where it was done under a yes that the owner had signed before you asked), record (what was made or changed), asked, until\nThe 200 newest. Who answered, and why not, is not told. What waits has no answer yet.',
      ),
      call(
        'withdraw',
        'Asked: take it back',
        '{"ask":"(its id)","key":"your-own-word-for-taking-back-0001"}',
        'ask, stands. What was answered before stays answered.',
      ),
      ...(open[0]!.open
        ? [
            call(
              'wishes',
              'Say what it would like to do by itself',
              `${JSON.stringify({ wishes: [{ act: rows[0]!.rowId.split(':ask:')[1], because: 'Why nobody would have to read each one.', aDay: 20, amountFieldId: '(the id of the field)', mostOne: '200.00', mostDay: '1500.00', currency: 'CAD' }] })}\nAll of them each time; an empty list takes back what was said. Where an amount of the record counts, "amountFieldId" names its field, and without it the amounts are not filled in; where nothing but how many counts, leave out all four; of goods, "unit" is the one they are counted in; of a change, "fills" the fields that it fills in.`,
              'wishes: the acts\nIt allows nothing. The owner reads it, chooses the numbers and signs, or does not. Until then, and above the numbers, a person is asked.',
            ),
          ]
        : []),
    ];
  };
  const current = roleReadsOfView(at.view);
  return {
    kind: 'rows',
    rows: apps.flatMap((app) => {
      const may = new Set(app.pairs.map((pair) => pair.join(' ')));
      // What the design hides from its role today, the door withholds today.
      const hidden = new Set(roleSees(design, app.role_key).hidden);
      for (const role of current)
        if (role.roleKey === app.role_key)
          for (const id of role.hiddenFieldIds) hidden.add(id);
      const closed = new Set([
        ...fieldsClosed(design, app.fields, at.view),
        ...hidden,
      ]);
      const lists = queries.flatMap(({ queryId, permissionId, selections }) => {
        const list = listOf(at.view, queryId);
        const title = titles.get(queryId);
        // A list that no page of the company shows is a helper of ours.
        if (!list || !title || !may.has(`${permissionId} ${list.entityId}`))
          return [];
        if (
          list.companyParameter === null &&
          !may.has(
            `${programSharedReadPermissionId(list.entityId)} ${list.entityId}`,
          )
        )
          return [];
        return [
          {
            rowId: `${app.connection_id}:${queryId}`,
            values: {
              [KIT.app]: app.name,
              [KIT.list]: title,
              [KIT.address]: `POST /v1/${app.connection_id}/list`,
              [KIT.send]: `Authorization: Bearer (the key)\n${JSON.stringify({ list: queryId, most: Math.min(50, list.maximumResultCount) })}\nFor the next page the same with "after": what "next" said.`,
              [KIT.gives]: [
                'id, revision',
                ...selections.flatMap(({ fieldId }) => {
                  const field = fields.get(fieldId);
                  return field && !closed.has(fieldId)
                    ? [`${field.label}: ${fieldId}`]
                    : [];
                }),
              ].join('\n'),
              [KIT.notGiven]:
                columnsNotGiven(at.view, queryId, [], closed).join('\n') ||
                null,
            },
          },
        ];
      });
      return [...lists, ...actsOf(app), ...asksOf(app, closed)];
    }),
  };
}
