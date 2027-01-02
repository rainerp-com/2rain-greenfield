/**
 * PICK-2: “make a record from another one” on a real application, twice: as the
 * button does it, and as the blocks say it. Both begin from records of their own
 * that say the same, so their rows can be held side by side. What is read for the
 * blocks goes through the lists and pages of a person, never the engine's reading.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { BehaviorRefusal } from '../../packages/canonical-model/src/act-behavior.js';
import type { DocumentGenerationDeclaration } from '../../packages/canonical-model/src/document-generation-schema.js';
import {
  makeRecord,
  recordMakingOf,
  type MadeRecord,
  type ReadForMaking,
  type ReadRecord,
  type RecordMaking,
} from '../../packages/canonical-model/src/record-make-behavior.js';
import {
  parsePinnedOperationCatalog,
  SEMANTIC_OPERATION_REQUEST_VERSION,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import type { Row } from './company-rule-fixture.js';
import { field, id, operation, relation } from './config-made-up.js';
import { option } from './config-flow.js';
import { booksOf } from './config-papers-world.js';
import { ConfigDriver, type ConfigWorld } from './config-world.js';
import { namesOf, type Way } from './record-make-designs.js';

type Values = Readonly<Record<string, string | undefined>>;
/** What is pressed: the record, its lines, and the records that link to it. A
 * value of `ware` is one of two wares; what is undefined stays empty. */
export interface Source {
  readonly n: number;
  readonly way: Way;
  readonly company?: string;
  readonly head: Values;
  readonly rows: readonly Values[];
  readonly linked: readonly {
    readonly head: Values;
    readonly rows: readonly Values[];
    readonly dry?: boolean;
  }[];
}
/** One box of a source, for whoever empties it. */
export interface BoxAt {
  readonly on: 'head' | 'rows' | 'linked' | 'linkedRows';
  readonly key: string;
  /** What a sentence about it says. */
  readonly label: string;
  readonly id: string;
}
export type Plain = Readonly<Record<string, unknown>>;
export interface Seen {
  readonly values: Plain;
  readonly lines: readonly Plain[];
}
export interface Outcome {
  readonly said: string;
  readonly code: string;
  readonly made: readonly Seen[];
  readonly names: (box: BoxAt) => boolean;
}

/** What the blocks said, with the box that they asked for. */
export interface Planned extends Outcome {
  readonly planned: readonly Seen[];
  readonly value?: string;
}

const LINES = '_lines';
const isLinkKey = (key: string) => key === 'ware';
const part = (n: number, more: Values = {}): Values => ({
  ...{ part: `Part ${String(n)}`, mark: `Mark ${String(n)}` },
  ...{ needed: '5', there: '2' },
  ...more,
});
const HEAD: Values = {
  ...{ name: 'A name', word: 'A word', note: 'A note', many: '3' },
  ...{ haste: 'soon', ware: 'ea' },
};

export async function recordMakeWorld(at: ConfigWorld, design: Row) {
  const driver = new ConfigDriver(at, design, { can: [] } as never, true);
  const owner = driver.owner();
  const books = booksOf(at);
  const invoke = (op: string, input: Record<string, ImmutableJsonValue>) =>
    driver.invoke(owner, op, input, false);
  const create = async (
    local: string,
    values: Values,
    links: Record<string, string>,
    company: string = COMPANY,
  ) => {
    const recordId = randomUUID();
    const said = await invoke(operation(`${local}_create`), {
      ...{ recordId, legalEntityId: company },
      values: Object.fromEntries(
        Object.entries(values).flatMap(([key, value]) =>
          value === undefined || isLinkKey(key)
            ? []
            : [
                [
                  field(`${local}_${key}`),
                  key === 'haste' || key === 'use'
                    ? option(`${local}_${key}_${value}`)
                    : value,
                ] as const,
              ],
        ),
      ),
      relations: {
        ...links,
        ...(values.ware === undefined
          ? {}
          : { [relation(`${local}_ware`)]: wares.get(values.ware)! }),
      },
    });
    assert.equal(said, 'succeeded', `${local} ${JSON.stringify(values)}`);
    return recordId;
  };
  const wares = new Map<string, string>();
  for (const unit of ['ea', 'kg']) {
    const recordId = randomUUID();
    const said = await invoke(id('operation.item_create'), {
      recordId,
      relations: {},
      values: {
        [id('field.item_sku')]: `W-${unit}`,
        [id('field.item_name')]: `A ware by ${unit}`,
        [id('field.item_base_unit')]: unit,
      },
    });
    assert.equal(said, 'succeeded');
    wares.set(unit, recordId);
  }
  const buttons = new Map(
    (
      design.documentGenerations as unknown as DocumentGenerationDeclaration[]
    ).map((one) => [one.operationId, one]),
  );
  const buttonOf = (n: number) => {
    const { from, to } = namesOf(n);
    const button = buttons.get(operation(`${from}_${to}_generate`))!;
    return { button, making: recordMakingOf(design, button) };
  };
  const table = (local: string) =>
    `north_star_module.${physicalNameFor('table', id(`entity.custom_${local}`))}`;
  const column = (fieldId: string) => physicalNameFor('column', fieldId);
  const over = (relationId: string) =>
    physicalNameFor('column', `${relationId}/target-record-id`);
  const localOf = (entityId: string) => entityId.split('custom_')[1]!;
  const ids = async (sql: string, ...values: unknown[]) =>
    (await at.pool.query<{ id: string }>(sql, values)).rows.map((r) => r.id);
  const linksOf = (entityId: string) =>
    (design.relations as Row[]).filter(
      (one) => driver.target(one.sourceEntity) === entityId,
    );
  /** A record as its page shows it, and what its links lead to, as stored. */
  const read = async (local: string, recordId: string): Promise<ReadRecord> => {
    const { values } = await at.world.read(`custom_${local}`, recordId);
    const links = linksOf(id(`entity.custom_${local}`)).map((one) =>
      String(one.relationId),
    );
    const { rows } = await at.pool.query<{ led: (string | null)[] }>(
      `SELECT ARRAY[${links.map((one) => `${over(one)}::text`).join(',') || 'NULL'}]::text[] AS led
         FROM ${table(local)} WHERE record_id = $1`,
      [recordId],
    );
    return {
      recordId,
      values: {
        ...values,
        ...Object.fromEntries(links.map((one, k) => [one, rows[0]!.led[k]])),
      },
    };
  };
  const linesOf = async (relationId: string, recordId: string) => {
    const local = localOf(
      driver.target(
        (design.relations as Row[]).find(
          (one) => one.relationId === relationId,
        )!.sourceEntity,
      ),
    );
    const found = await ids(
      `SELECT record_id::text AS id FROM ${table(local)}
        WHERE ${over(relationId)} = $1 AND archived_at IS NULL
        ORDER BY ${column(field(`${local}_line_number`))}, record_id`,
      recordId,
    );
    return Promise.all(found.map((one) => read(local, one)));
  };

  /** Writes a source down, as a person does; the record that is pressed on. */
  const write = async ({ n, way, head, rows, linked, company }: Source) => {
    const { from, linked: other } = namesOf(n);
    const lines = async (local: string, parent: string, all: typeof rows) => {
      for (const [k, row] of all.entries())
        await create(
          `${local}${LINES}`,
          { line_number: String(k + 1), ...row },
          { [relation(`${local}${LINES}_parent`)]: parent },
          company,
        );
    };
    const recordId = await create(
      from,
      way.madeFor === 'linked' ? { name: head.name } : head,
      {},
      company,
    );
    await lines(from, recordId, rows);
    for (const one of linked) {
      const made = await create(
        other,
        one.head,
        { [relation(`${other}_hall`)]: recordId },
        company,
      );
      await lines(other, made, one.rows);
      if (one.dry !== false) {
        const { revision } = await at.world.read(`custom_${other}`, made);
        assert.equal(
          await invoke(operation(`${other}_action_let_it_dry`), {
            ...{ recordId: made, expectedRevision: revision },
          }),
          'succeeded',
        );
      }
    }
    return recordId;
  };

  /** The tables that a press of this way writes into. */
  const madeIn = (n: number) => {
    const { making } = buttonOf(n);
    return [making.record, ...making.lines].map(({ entityId }) =>
      table(localOf(entityId)),
    );
  };
  /** What a press may not touch: the record with its lines, those that link to
   * it with theirs, each whole; and what is kept of what it made once. */
  const around = async (n: number, recordId: string) => {
    const { from, linked } = namesOf(n);
    const all: unknown[] = [];
    let ids = [recordId];
    for (const [local, by] of [
      [from, 'record_id'],
      ...(from === 'hall'
        ? [
            [linked, over(relation(`${linked}_hall`))],
            [`${linked}${LINES}`, over(relation(`${linked}${LINES}_parent`))],
          ]
        : [[`${from}${LINES}`, over(relation(`${from}${LINES}_parent`))]]),
    ] as const) {
      const { rows } = await at.pool.query<{ id: string; r: unknown }>(
        `SELECT record_id::text AS id, to_jsonb(r) AS r FROM ${table(local!)} r
          WHERE ${by!} = ANY($1::uuid[]) ORDER BY record_id`,
        [ids],
      );
      all.push(rows.map((one) => one.r));
      if (local !== from) ids = rows.map((one) => one.id);
    }
    return all;
  };
  const kept = async (made: readonly string[]) =>
    (
      await ids(
        `SELECT target_record_id::text AS id FROM platform.docgen_raised_records
          WHERE target_record_id = ANY($1::uuid[])`,
        made,
      )
    ).sort();
  const howMany = async (n: number) =>
    Promise.all(
      madeIn(n).map(async (one) =>
        Number((await ids(`SELECT count(*)::text AS id FROM ${one}`))[0]!),
      ),
    );

  /** One press of a way after another: what it made is what was not there. */
  const turns = new Map<number, Promise<unknown>>();
  const press = (...of: Parameters<typeof pressNow>) => {
    const turn = (turns.get(of[0]) ?? Promise.resolve()).then(() =>
      pressNow(...of),
    );
    turns.set(
      of[0],
      turn.catch(() => undefined),
    );
    return turn;
  };
  /** A press on the page of this company. */
  const pressNow = async (
    n: number,
    recordId: string,
    company: string = COMPANY,
  ) => {
    const { from, to } = namesOf(n);
    const { revision } = await worldOver(
      at.runtime,
      ...(['', '', undefined] as const),
      company,
    ).read(`custom_${from}`, recordId);
    const all = () => ids(`SELECT record_id::text AS id FROM ${table(to)}`);
    const before = new Set(await all());
    const [stood, had] = [await around(n, recordId), await howMany(n)];
    const { operationGateway, operationMediation } = at.runtime;
    const operationId = operation(`${from}_${to}_generate`);
    const input = { recordId, expectedRevision: revision };
    const said = await owner(async (view) => {
      const asks = parsePinnedOperationCatalog(
        view.projections.operation.payload,
      ).find((one) => one.operationId === operationId)?.confirmation;
      return String(
        (
          await operationGateway.invoke(
            view,
            {
              schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
              operationId,
              input,
              idempotencyKey: randomUUID(),
              confirmationGrant:
                asks === 'humanRequired'
                  ? operationMediation.issueConfirmationGrant(
                      view,
                      operationId,
                      input,
                    )
                  : null,
            },
            operationMediation.issueInvocation(view, 'UI', company),
          )
        ).outcome,
      );
    }).catch(
      (error: unknown) =>
        `${String((error as { code?: string }).code)}: ${(error as Error).message}`,
    );
    const made = (await all()).filter((one) => !before.has(one));
    // What it was made from stands as it did, to the last column.
    assert.deepEqual(await around(n, recordId), stood);
    const now = await howMany(n);
    if (said !== 'succeeded') assert.deepEqual(now, had, said);
    const { again } = buttonOf(n).making.chosen;
    assert.deepEqual(
      await kept(made),
      again === 'once' ? [...made].sort() : [],
    );
    const { rows } = await at.pool.query<{ of: string }>(
      `SELECT DISTINCT legal_entity_id::text AS of FROM ${table(to)} WHERE record_id = ANY($1::uuid[])`,
      [made],
    );
    assert.deepEqual(
      rows.map((one) => one.of),
      made.length ? [company] : [],
    );
    return {
      ...{ said, made },
      /** New lines, of whichever record. */
      lines: now.slice(1).reduce((sum, one, k) => sum + one - had[k + 1]!, 0),
    };
  };

  // ---------------------------------------- what is new by nature is made alike

  /** The order in which a source was written: its records by their places. */
  const placesOf = async (n: number, way: Way, recordId: string) => {
    const { linked } = namesOf(n);
    const places = new Map([[recordId, 'the record']]);
    if (way.madeFor === 'linked')
      for (const [k, one] of (await linkedTo(linked, recordId)).entries())
        places.set(one.recordId, `linked ${String(k + 1)}`);
    return places;
  };
  const linkedTo = async (linked: string, recordId: string) => {
    const found = await ids(
      `SELECT record_id::text AS id FROM ${table(linked)}
        WHERE ${over(relation(`${linked}_hall`))} = $1 AND archived_at IS NULL
        ORDER BY ${column(field(`${linked}_name`))}`,
      recordId,
    );
    return Promise.all(found.map((one) => read(linked, one)));
  };
  const decimals = new Set(
    (design.fields as Row[])
      .filter(({ fieldType }) => (fieldType as Row).kind !== 'textFieldType')
      .map(({ fieldId }) => String(fieldId)),
  );
  const plain = (
    key: string,
    value: unknown,
    places: ReadonlyMap<string, string>,
  ): unknown => {
    if (typeof value === 'string') {
      const place = places.get(value);
      if (place) return place;
      // A number is the same with more noughts behind it; a text is not.
      return decimals.has(key) && /^-?\d+\.\d+$/u.test(value)
        ? value.replace(/\.?0+$/u, '')
        : value;
    }
    // The moment of the press: two presses are never at the same one.
    if (typeof value === 'object' && value && 'civil' in value) {
      const { civil, offsetSeconds } = value as {
        civil: string;
        offsetSeconds: number;
      };
      const off =
        Date.parse(`${civil.replace(/Z$/u, '')}Z`) -
        offsetSeconds * 1000 -
        Date.now();
      return Math.abs(off) < 120_000
        ? `now, ${String(offsetSeconds)} from there`
        : value;
    }
    return value;
  };
  const alike = (values: Plain, places: ReadonlyMap<string, string>): Plain =>
    Object.fromEntries(
      Object.entries(values)
        .filter(([, value]) => !isNothing(value))
        .map(([key, value]) => [key, plain(key, value, places)] as const)
        .sort(([a], [b]) => (a < b ? -1 : 1)),
    );
  /** By what they say: in which order records are made is the engine's. */
  const sorted = (all: readonly Seen[]) =>
    [...all].sort((a, b) => (JSON.stringify(a) < JSON.stringify(b) ? -1 : 1));
  const seen = async (
    { record, lines }: RecordMaking,
    made: readonly string[],
    places: ReadonlyMap<string, string>,
  ): Promise<readonly Seen[]> =>
    sorted(
      await Promise.all(
        made.map(async (one) => ({
          values: alike(
            (await read(localOf(record.entityId), one)).values,
            places,
          ),
          lines: (
            await Promise.all(
              [...new Set(lines.map(({ parentId }) => parentId!))].map(
                async (parent) =>
                  (await linesOf(parent, one)).map(({ values }) => {
                    const { [parent]: of, ...rest } = values as Plain;
                    assert.equal(of, one);
                    return alike(rest, places);
                  }),
              ),
            )
          ).flat(),
        })),
      ),
    );
  const planned = (
    all: readonly MadeRecord[],
    places: ReadonlyMap<string, string>,
  ) =>
    sorted(
      all.map(({ values, lines }) => ({
        values: alike(values, places),
        // A new line says its place in its table.
        lines: lines.map((one, k) =>
          alike(
            {
              ...one.values,
              [`${one.entityId.replace(':entity.', ':field.')}_line_number`]:
                String(
                  lines
                    .slice(0, k + 1)
                    .filter(({ parentId }) => parentId === one.parentId).length,
                ),
            },
            places,
          ),
        ),
      })),
    );

  const outcome = (
    said: string,
    made: readonly Seen[],
    code = said.split(':')[0]!,
  ): Outcome => ({
    ...{ said, code, made },
    names: (box) => said.includes(box.label),
  });
  /** What the blocks are told: read as the person who presses reads it. */
  const reading = async (
    { n, way }: Source,
    recordId: string,
  ): Promise<ReadForMaking> => {
    const { from, to, linked } = namesOf(n);
    return {
      record: await read(from, recordId),
      linesOf,
      each: async () => {
        const all =
          way.madeFor === 'line'
            ? await linesOf(relation(`${from}${LINES}_parent`), recordId)
            : (await linkedTo(linked, recordId)).filter(({ values }) =>
                Object.values(values).some((one) =>
                  String(one).endsWith('_dry'),
                ),
              );
        const has = new Set(
          await ids(
            way.madeFor === 'line'
              ? `SELECT source_line_id::text AS id FROM platform.docgen_raised_records WHERE source_record_id = $1`
              : `SELECT ${over(relation(`${to}_of`))}::text AS id FROM ${table(to)} WHERE $1::uuid IS NOT NULL`,
            recordId,
          ),
        );
        return all.filter((one) => !has.has(one.recordId));
      },
      ofLinked: async (_link, other, fieldId) =>
        (await at.world.read('item', other)).values[fieldId],
      // What the page of the company says of its calendar.
      zone: async () =>
        (
          await at.pool.query<{ zone: string }>(
            `SELECT v.time_zone AS zone FROM platform.active_release_pointers p,
               north_star_internal.business_calendar_at(p.tenant_id, p.environment_id, $1, now()) v LIMIT 1`,
            [COMPANY],
          )
        ).rows[0]?.zone,
      now: () => new Date().toISOString(),
    };
  };
  /** What the blocks say will stand there, or their no. */
  const planOf = async (source: Source, recordId: string): Promise<Planned> => {
    const { making } = buttonOf(source.n);
    const places = await placesOf(source.n, source.way, recordId);
    try {
      const all = await makeRecord(making, await reading(source, recordId));
      return { ...outcome('planned', []), planned: planned(all, places) };
    } catch (error) {
      if (!(error instanceof BehaviorRefusal)) throw error;
      return {
        ...outcome(error.message, [], error.code),
        ...{ planned: [], value: error.value },
      };
    }
  };
  const pressed = async (source: Source, recordId: string) => {
    const { making } = buttonOf(source.n);
    const places = await placesOf(source.n, source.way, recordId);
    const { said, made, lines } = await press(source.n, recordId);
    const all = await seen(making, made, places);
    // No line stands anywhere else.
    assert.equal(
      all.reduce((sum, one) => sum + one.lines.length, 0),
      lines,
    );
    return outcome(said, all);
  };
  const today = async (source: Source): Promise<Outcome> =>
    pressed(source, await write(source));
  const blocks = async (source: Source): Promise<Planned> => {
    const recordId = await write(source);
    const plan = await planOf(source, recordId);
    return plan.value === undefined
      ? { ...(await pressed(source, recordId)), planned: plan.planned }
      : plan;
  };
  /** Pressed, planned again from what stands there now, and pressed again. */
  const twice = async (source: Source) => {
    const recordId = await write(source);
    return {
      first: await pressed(source, recordId),
      planned: await planOf(source, recordId),
      second: await pressed(source, recordId),
    };
  };

  /** Everything that a way shows is filled in, twice where there can be two. */
  const full = (n: number, way: Way): Source => {
    const has = way.lines === 'copied' || way.lines === 'short';
    const rows = [part(1), part(2, { needed: '4.5', there: '1.25' })];
    return {
      ...{ n, way, head: HEAD },
      rows: has || way.madeFor === 'line' ? rows : [],
      linked:
        way.madeFor === 'linked'
          ? ['One', 'Two'].map((name) => ({
              head: { ...HEAD, name },
              rows: way.lines === 'none' ? [] : rows,
            }))
          : [],
    };
  };
  /** Which box of the source a must stands for; none: nobody can empty it. */
  const boxOf = (way: Way, value: string): BoxAt | undefined => {
    const linked = way.madeFor === 'linked';
    // What an answer becomes is missing where it has none beside it.
    if (/_order, as it becomes there$/u.test(value))
      return {
        ...{ on: linked ? 'linked' : 'head', key: 'haste', id: value },
        label: 'holds an answer that has none beside it on the new record',
      };
    const [, onLine, key] =
      /(?:field|relation)\.custom_(?:kiln|clay)(_lines)?_([a-z]+)$/u.exec(
        value,
      ) ?? [];
    // A record of these types is never without its name.
    if (!key || key === 'name') return undefined;
    return {
      on: linked
        ? onLine
          ? 'linkedRows'
          : 'linked'
        : onLine
          ? 'rows'
          : 'head',
      key,
      label: key === 'ware' ? 'Ware' : key[0]!.toUpperCase() + key.slice(1),
      id: value,
    };
  };
  /** The same with this box left empty, once; an answer gets one that came later. */
  const without = (source: Source, { on, key }: BoxAt): Source => {
    const empty = { [key]: key === 'haste' ? 'never' : undefined };
    const less = (all: readonly Values[]) =>
      all.map((one, k) => (k ? one : { ...one, ...empty }));
    return {
      ...source,
      head: on === 'head' ? { ...source.head, ...empty } : source.head,
      rows: on === 'rows' ? less(source.rows) : source.rows,
      linked: source.linked.map((one, k) =>
        k
          ? one
          : {
              ...one,
              head: on === 'linked' ? { ...one.head, ...empty } : one.head,
              rows: on === 'linkedRows' ? less(one.rows) : one.rows,
            },
      ),
    };
  };
  /** One more company of the same owner. */
  const another = async () => {
    const recordId = randomUUID();
    const said = await invoke(id('operation.legal_entity_create'), {
      recordId,
      relations: {},
      values: {
        [id('field.legal_entity_name')]: 'The other company',
        [id('field.legal_entity_code')]: 'OTHER',
        [id('field.legal_entity_is_default')]: false,
        [id('field.legal_entity_status')]: id(
          'option.legal_entity_status_active',
        ),
      },
    });
    assert.equal(said, 'succeeded');
    return recordId;
  };
  /** Every row there is of what this way reads and makes, by its company. */
  const standing = async (n: number, company: string) => {
    const { from, to } = namesOf(n);
    const all = await Promise.all(
      [from, to].map((local) =>
        at.pool.query(
          `SELECT to_jsonb(r) AS r FROM ${table(local)} r WHERE legal_entity_id = $1 ORDER BY record_id`,
          [company],
        ),
      ),
    );
    return all.map(({ rows }) => rows);
  };
  return {
    ...{ today, blocks, twice, full, boxOf, without, buttonOf, write, press },
    ...{ another, standing, wares, noCalendar: books.noCalendar },
  };
}

const isNothing = (value: unknown) =>
  value === null || value === undefined || value === '';
