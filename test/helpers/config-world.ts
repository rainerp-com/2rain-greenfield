/**
 * SETUP-CHECK-1: a design on PostgreSQL with people who really hold its roles, and a
 * script that does what the check calls possible, as the person it names. The
 * script reads the check's own statements and nothing else: it knows no type,
 * field or kind of block by name. Where the check is wrong, the application
 * refuses here.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import pg from 'pg';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { digest } from '../../apps/api/src/staff-protocol.js';
import type {
  Act,
  Need,
} from '../../packages/canonical-model/src/config-contract.js';
import type { ConfigReport } from '../../packages/canonical-model/src/config-check.js';
import { PostgresCurrentPolicyGateway } from '../../packages/postgres-provider/src/current-policy.js';
import { staffRequestEntry } from '../../packages/postgres-provider/src/request-context.js';
import { PostgresRequestRuntimeViewService } from '../../packages/postgres-provider/src/request-runtime-view-service.js';
import { AuthenticatedRequestEntryAdapter } from '../../packages/runtime/src/request-context.js';
import {
  AuthenticatedRequestRuntimeEntryAdapter,
  type ImmutableJsonValue,
  type RequestRuntimeView,
} from '../../packages/runtime/src/request-runtime-view.js';
import {
  parsePinnedOperationCatalog,
  requiresIssueReview,
  SEMANTIC_OPERATION_REQUEST_VERSION,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY, worldOver, type AgentWorld } from '../agent/agent-world.js';
import type { Row } from './company-rule-fixture.js';
import { LINEAGE_INSTALL_VOLUME, withEphemeralPostgres } from './postgres.js';
import { withStaffOwner } from './staff-role-assignment.js';

export type Run = <T>(
  work: (view: RequestRuntimeView) => Promise<T>,
) => Promise<T>;
export interface ConfigWorld {
  readonly pool: pg.Pool;
  readonly world: AgentWorld;
  readonly runtime: Awaited<
    ReturnType<typeof startComposedApplication>
  >['runtime'];
  /** The owner's seat, and somebody for each role, by the check's own words. */
  readonly people: ReadonlyMap<string, Run>;
  /** A second person with the same role, for a yes that another one gives. */
  readonly second: ReadonlyMap<string, Run>;
  /** Takes the role from both people who have it; what the owner reads before
   * the yes. */
  readonly take: (who: string) => Promise<string>;
  /** Customize's own service: drafts, approves and sets live. */
  readonly publish: (change: unknown) => Promise<void>;
  /** The same service, for what else it says and does. */
  readonly customize: <T>(
    run: (
      service: Awaited<ReturnType<typeof openCustomizeService>>['service'],
    ) => Promise<T>,
  ) => Promise<T>;
  /** The last published change is taken back, as the page does it. */
  readonly back: () => Promise<void>;
}

export async function withConfigWorld(
  name: string,
  design: Row,
  compiled: unknown,
  work: (world: ConfigWorld) => Promise<void>,
): Promise<void> {
  await withEphemeralPostgres(
    name,
    async ({ connection, pool }) => {
      const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
      const app = await startComposedApplication({
        compiledApplication: compiled as never,
        databaseUrl,
        tenantSlug: name,
        port: 0,
      });
      const runtimePool = new pg.Pool({
        ...connection,
        max: 6,
        user: 'north_star_runtime',
      });
      try {
        const { runtime } = app;
        const world = worldOver(runtime, String(connection.database));
        const { tenantId, environmentId } = await runtime.entry.run(
          { headers: { cookie: 'northstar-demo-actor=manager' } },
          async (view) => ({
            tenantId: view.tenantId as string,
            environmentId: view.environmentId as string,
          }),
        );
        await withStaffOwner(
          pool,
          connection,
          { tenantId, environmentId },
          async ({ erpHandle, account, give, take, signedIn }) => {
            const views = new PostgresRequestRuntimeViewService(runtimePool);
            const policy = new PostgresCurrentPolicyGateway(runtimePool, []);
            const ownerEntry = new AuthenticatedRequestRuntimeEntryAdapter(
              staffRequestEntry(runtimePool, () => ({
                tenantId,
                environmentId,
                digest: digest(erpHandle),
                foreground: true,
              })),
              views,
              policy,
            );
            const people = new Map<string, Run>([
              ['the owner', (run) => ownerEntry.run({}, run)],
            ]);
            const second = new Map<string, Run>();
            const principals = new Map<string, string[]>();
            for (const { label } of design.staffRoles as { label: string }[]) {
              const words = `somebody with the role “${label}”`;
              for (const [of, who] of [
                [people, `${label} One`],
                [second, `${label} Two`],
              ] as const) {
                const principalId = await account(who);
                await give(principalId, label);
                principals.set(words, [
                  ...(principals.get(words) ?? []),
                  principalId,
                ]);
                const entry = new AuthenticatedRequestRuntimeEntryAdapter(
                  new AuthenticatedRequestEntryAdapter(async () => ({
                    tenantId: tenantId as never,
                    environmentId: environmentId as never,
                    principalId: principalId as never,
                  })),
                  views,
                  policy,
                );
                of.set(words, (run) => entry.run({}, run));
              }
            }
            const customize = async <T>(
              run: (
                service: Awaited<
                  ReturnType<typeof openCustomizeService>
                >['service'],
              ) => Promise<T>,
            ) => {
              const opened = await openCustomizeService({
                compiledApplication: compiled as never,
                databaseUrl,
                tenantSlug: name,
              });
              try {
                return await run(opened.service);
              } finally {
                await opened.close();
              }
            };
            await work({
              customize,
              publish: (change) =>
                customize(async (service) => {
                  const drafted = await service.draft(
                    change as never,
                    'visualBuilder',
                  );
                  assert.equal(
                    drafted.status,
                    'drafted',
                    JSON.stringify(drafted).slice(0, 800),
                  );
                  const { patchId } = drafted as { patchId: string };
                  await service.approve(patchId);
                  const live = await service.activate(patchId);
                  assert.equal(live.status, 'activated', JSON.stringify(live));
                }),
              back: () =>
                customize(async (service) => {
                  await service.rollback();
                }),
              pool,
              world,
              runtime,
              people,
              second,
              take: async (who) => {
                const read: string[] = [];
                for (const principal of principals.get(who)!) {
                  const { terms } = await signedIn.identity.review(
                    {
                      kind: 'revoke',
                      outcome: 'revoke',
                      company: COMPANY,
                      targets: [principal],
                    },
                    signedIn.handle,
                  );
                  read.push(JSON.stringify(terms));
                  await take(principal);
                }
                return read.join('; ');
              },
            });
          },
        );
      } finally {
        await runtimePool.end();
        await app.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
}

export interface Tried {
  readonly act: string;
  readonly stage: string | null;
  readonly who: string;
  readonly said: string;
}
const isDone = (said: string) => said === 'succeeded';
type Values = Record<string, ImmutableJsonValue>;

/** Does acts of the check on real records, as the people it names. */
export class ConfigDriver {
  #count = 0;
  /** Of the last record written: an archived one is read by nobody. */
  revision = 1;
  readonly #fields: ReadonlyMap<string, Row>;
  readonly #relations: ReadonlyMap<string, Row>;
  readonly #shared: ReadonlySet<string>;
  readonly #moments: ReadonlySet<string>;
  /** Currencies and moments: texts that take only certain words. */
  readonly #words: ReadonlyMap<string, string | undefined>;
  readonly #acts: ReadonlyMap<string, ConfigReport['can'][number]>;
  /** What was made with a link to a record: by that record and link. */
  readonly #linking = new Map<string, { type: string; recordId: string }[]>();
  /** The record each link of a made record leads to. */
  readonly #links = new Map<string, string>();
  constructor(
    readonly at: ConfigWorld,
    readonly design: Row,
    readonly report: ConfigReport,
    /** SETUP-CHECK-2, the harder pass: the least a person can give. Boxes that
     * may stay empty stay empty, no value is taken from the check, linked records
     * stay where they stand, and nobody is asked for a yes first. */
    readonly bare = false,
  ) {
    const by = (section: string, key: string) =>
      new Map(
        ((design[section] as Row[] | undefined) ?? []).map((row) => [
          String(row[key]),
          row,
        ]),
      );
    this.#fields = by('fields', 'fieldId');
    this.#relations = by('relations', 'relationId');
    this.#words = new Map([
      ...((design.logicalFields as Row[] | undefined) ?? [])
        .filter(
          (one) =>
            (this.#fields.get(String(one.fieldId))?.fieldType as Row)?.kind ===
            'textFieldType',
        )
        .map(
          (one) =>
            [
              String(one.fieldId),
              (one.allowedValues as string[] | undefined)?.[0],
            ] as const,
        ),
      // The kinds that a line of a paper may say: its form offers them.
      ...((design.openItemPostings as Row[] | undefined) ?? []).flatMap(
        ({ counterRole }) => {
          const { lineRoleFieldId, allowedRoleIds } = counterRole as Row;
          return lineRoleFieldId === undefined
            ? []
            : [
                [
                  String(lineRoleFieldId),
                  (allowedRoleIds as string[])[0],
                ] as const,
              ];
        },
      ),
    ]);
    this.#moments = new Set(
      ((design.dateTimeFields as Row[] | undefined) ?? []).map((one) =>
        String(one.fieldId),
      ),
    );
    this.#shared = new Set(
      (design.entities as Row[])
        .filter((one) => one.companyOwnership !== 'entityOwned')
        .map((one) => String(one.entityId)),
    );
    this.#acts = new Map(report.can.map((one) => [one.act.actId, one]));
  }
  target(value: unknown): string {
    return String((value as { targetId?: string } | undefined)?.targetId ?? '');
  }
  /** A value of the field's own type; `asked` where a condition wants one. */
  value(fieldId: string, asked?: string): ImmutableJsonValue | undefined {
    if (asked === 'empty') return undefined;
    // Each a day after the one before, so that an end follows its start.
    if (this.#moments.has(fieldId))
      return {
        schemaVersion: 'northstar.date-time-value/v1',
        civil: `${new Date(Date.UTC(2027, 0, 1 + (this.#count += 1)))
          .toISOString()
          .slice(0, 10)}T09:00`,
      };
    if (this.#words.has(fieldId)) return asked ?? this.#words.get(fieldId);
    const type = this.#fields.get(fieldId)?.fieldType as Row;
    switch (type.kind) {
      case 'textFieldType':
        // No more letters than its box takes; the last ones tell them apart.
        return (
          asked ??
          `Word ${String((this.#count += 1))}`.slice(
            -Number(type.maximumLength ?? 100),
          )
        );
      case 'enumFieldType':
        return (
          asked ?? String((type.options as { optionId: string }[])[0]!.optionId)
        );
      case 'booleanFieldType':
        return asked === undefined ? true : asked === 'true';
      case 'dateFieldType':
        return asked ?? '2026-12-01';
      case 'dateTimeFieldType':
        return new Date(
          Date.UTC(2027, 0, 1 + (this.#count += 1), 9),
        ).toISOString();
      case 'integerFieldType':
      case 'exactDecimalFieldType':
        return asked ?? '3';
      default:
        return undefined;
    }
  }
  local(entityId: string): string {
    return entityId.split(':entity.')[1]!;
  }
  async stage(entityId: string, recordId: string): Promise<string | null> {
    const { values } = await this.at.world.read(this.local(entityId), recordId);
    const key = Object.keys(values).find((one) =>
      one.includes(':derived_state_field.'),
    );
    return key ? String(values[key]) : null;
  }
  /** SAY-1: money used on a paper is one record to people, with two links and
   * an amount; its engine is asked on the money, for what it is used on. */
  async asEngine(definition: object, input: Values): Promise<Values> {
    const { openItem: of } = definition as {
      openItem?: {
        bindingVersion: string;
        application: Record<string, string>;
        source: { entityId: string };
      };
    };
    const version = of?.bindingVersion;
    if (version !== 'openItem.apply/v1' && version !== 'openItem.unapply/v1')
      return version === undefined ? input : { arguments: {}, ...input };
    const { sourceRelationId, targetRelationId, amountFieldId } = of!
      .application as Record<string, string>;
    const read = (type: string, id: string) =>
      this.at.world.read(this.local(type), id);
    const used = input.relations as Values | undefined;
    const source = String(
      used?.[sourceRelationId!] ??
        this.#links.get(`${sourceRelationId!} of ${String(input.recordId)}`),
    );
    return {
      recordId: source,
      expectedRevision: (await read(of!.source.entityId, source)).revision,
      arguments:
        version === 'openItem.apply/v1'
          ? {
              lines: [
                {
                  applicationId: input.recordId!,
                  target: used![targetRelationId!]!,
                  amount: (input.values as Values)[amountFieldId!] ?? '',
                },
              ],
            }
          : { applicationIds: [input.recordId!] },
    };
  }
  /** One press, reviewed and confirmed where the page would ask for it. */
  async invoke(
    who: Run,
    operationId: string,
    input: Values,
    reviewed: boolean,
  ): Promise<string> {
    const { runtime } = this.at;
    return who(async (view) => {
      const issue = () =>
        runtime.operationMediation.issueInvocation(view, 'UI', COMPANY);
      const definition = parsePinnedOperationCatalog(
        view.projections.operation.payload,
      ).find((one) => one.operationId === operationId);
      assert.ok(definition, `the application has no ${operationId}`);
      let given: ImmutableJsonValue = await this.asEngine(definition, input);
      let grant: string | null = null;
      if (reviewed) {
        const made = await runtime.operationGateway.prepareMoveReview(
          view,
          issue(),
          operationId,
          String(input.recordId),
          COMPANY,
        );
        if (!made.input) return `review: ${JSON.stringify(made.review)}`;
        given = made.input;
        grant = made.grant ?? null;
      } else if (
        definition.effect.kind === 'registeredCapabilityEffect' &&
        requiresIssueReview(view, operationId)
      ) {
        // SAY-1: an act of an engine that shows its figures is read first.
        const made = await runtime.operationGateway.prepareIssueConfirmation(
          view,
          operationId,
          String(input.recordId),
          COMPANY,
          ...([undefined, undefined, true, undefined] as const),
          // What a person says beside it, where all of a billed line comes back.
          (input.arguments as { again?: 'bill' } | undefined)?.again,
        );
        given = made.review.input as ImmutableJsonValue;
        grant = made.grant;
      } else if (definition.confirmation === 'humanRequired')
        grant = runtime.operationMediation.issueConfirmationGrant(
          view,
          operationId,
          given as Values,
        );
      const { outcome, readBack } = await runtime.operationGateway.invoke(
        view,
        {
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          operationId,
          input: given,
          idempotencyKey: randomUUID(),
          confirmationGrant: grant,
        },
        issue(),
      );
      this.revision = readBack?.revision ?? this.revision;
      return String(outcome);
    }).catch((error: unknown) => {
      const { code, cause, details } = error as {
        code?: string;
        cause?: Error;
        details?: unknown;
      };
      return `${String(code)}: ${(error as Error).message}${details ? ` ${JSON.stringify(details)}` : ''}${cause ? ` (${cause.message})` : ''}`;
    });
  }
  /** A record of the type that stands in this stage, made and moved by acts. */
  async standing(
    entityId: string,
    stage: string | null,
    linked: Readonly<Record<string, string>> = {},
    /** What is done with it there, whose conditions its values have to meet. */
    then?: Act,
  ): Promise<string> {
    if (this.bare) return this.#standingBare(entityId, stage);
    const make = this.#maker(entityId);
    const wanted = this.#wanted(entityId, stage, then);
    const recordId = await this.make(
      make,
      this.owner(),
      linked,
      undefined,
      wanted,
    );
    if (stage === null) return recordId;
    const first = await this.stage(entityId, recordId);
    if (first === null || first === stage) return recordId;
    for (const act of this.#way(entityId, first, stage)) {
      const said = await this.perform(act, recordId, 'the owner');
      assert.ok(isDone(said), `on the way to ${stage}: ${act.label}: ${said}`);
    }
    return recordId;
  }
  /** Refused on the way to a stage, with the least a person can give. */
  readonly onTheWay = new Map<string, Tried>();
  /** What stands there without any help; where that is refused, it is written
   * down, and the record is brought there with all the help there is. */
  async #standingBare(entityId: string, stage: string | null): Promise<string> {
    const note = (act: Act, at: string | null, said: string) =>
      this.onTheWay.set(`${act.actId} ${String(at)}`, {
        ...{ act: act.actId, stage: at, who: 'the owner', said },
      });
    const make = this.#maker(entityId);
    let said = '';
    const recordId = await this.make(make, this.owner(), {}, (one) => {
      said = one;
    });
    if (isDone(said)) {
      const first = stage && (await this.stage(entityId, recordId));
      if (!first || first === stage) return recordId;
      let at = first;
      for (const act of this.#way(entityId, first, stage)) {
        said = await this.perform(act, recordId, 'the owner');
        if (!isDone(said)) {
          note(act, at, said);
          break;
        }
        at = act.to!;
      }
      if (isDone(said)) return recordId;
    } else note(make, null, said);
    this.#help ??= new ConfigDriver(this.at, this.design, this.report);
    return this.#help.standing(entityId, stage);
  }
  #help: ConfigDriver | undefined;
  /** The examples the check gives for the acts on the way, put together. */
  #wanted(
    entityId: string,
    stage: string | null,
    then?: Act,
  ): Readonly<Record<string, string>> {
    const first = this.#first(entityId);
    const way =
      stage === null || first === null || stage === first
        ? []
        : this.#way(entityId, first, stage);
    let at = first;
    const wanted: Record<string, string> = {};
    for (const act of [...way, ...(then ? [then] : [])]) {
      Object.assign(wanted, this.#acts.get(act.actId)?.with.get(at) ?? {});
      at = act.to ?? at;
    }
    return wanted;
  }
  #first(entityId: string): string | null {
    const machine = (this.design.stateMachines as Row[]).find(
      (one) => this.target(one.entity) === entityId,
    );
    return machine ? this.target(machine.initialState) : null;
  }
  owner(): Run {
    return this.at.people.get('the owner')!;
  }
  #maker(entityId: string): Act {
    const found = [...this.#acts.values()].find(
      ({ act }) => act.makes && act.entityId === entityId,
    );
    assert.ok(found, `the check names nobody who makes a ${entityId}`);
    return found.act;
  }
  #way(entityId: string, from: string, to: string): readonly Act[] {
    const came = new Map<string, Act | null>([[from, null]]);
    for (const [at] of came)
      for (const { act, stages } of this.#acts.values())
        if (
          act.entityId === entityId &&
          act.to &&
          stages.includes(at) &&
          !came.has(act.to)
        )
          came.set(act.to, act);
    const way: Act[] = [];
    for (let at = to; at !== from;) {
      const act = came.get(at);
      assert.ok(act, `the check knows no way to ${to}`);
      way.unshift(act);
      at = act.from![0]!;
    }
    return way;
  }
  async make(
    act: Act,
    who: Run,
    linked: Readonly<Record<string, string>> = {},
    says?: (said: string) => void,
    wanted: Readonly<Record<string, string>> = {},
  ): Promise<string> {
    const recordId = randomUUID();
    const values: Values = {};
    const relations: Values = {};
    const asked = this.bare
      ? {}
      : { ...(this.#acts.get(act.actId)?.with.get(null) ?? {}), ...wanted };
    for (const { value: id, must: marked } of act.shows) {
      if (this.bare && !marked && !linked[id]) continue;
      const relation = this.#relations.get(id);
      if (relation) {
        const filled = asked[id] !== undefined && asked[id] !== 'empty';
        if (linked[id]) relations[id] = linked[id];
        else if (marked || filled)
          relations[id] = await this.standing(
            this.target(relation.targetEntity),
            null,
          );
        continue;
      }
      const value = this.value(id, asked[id]);
      if (value !== undefined) values[id] = value;
    }
    const said = await this.invoke(
      who,
      act.actId,
      {
        recordId,
        // A record that every company shares names none.
        ...(this.#shared.has(act.entityId) ? {} : { legalEntityId: COMPANY }),
        values,
        relations,
      },
      false,
    );
    if (isDone(said))
      for (const [relationId, other] of Object.entries(relations)) {
        const key = `${relationId} ${String(other)}`;
        this.#linking.set(key, [
          ...(this.#linking.get(key) ?? []),
          { type: act.entityId, recordId },
        ]);
        this.#links.set(`${relationId} of ${recordId}`, String(other));
      }
    if (says) says(said);
    else assert.ok(isDone(said), `${act.label}: ${said}`);
    return recordId;
  }
  /** Brings about what a need asks for, by other acts of the check. */
  async #meet(need: Need, recordId: string): Promise<void> {
    const { want, where } = need;
    if (where.at === 'linked' && want.kind === 'stage') {
      const other = this.#links.get(`${where.relationId} of ${recordId}`);
      if (!other) return;
      const type = this.target(
        this.#relations.get(where.relationId)!.targetEntity,
      );
      const now = await this.stage(type, other);
      if (want.stateIds.includes(now!)) return;
      for (const act of this.#way(type, now!, want.stateIds[0]!)) {
        const said = await this.perform(act, other, 'the owner');
        assert.ok(isDone(said), `${act.label}: ${said}`);
      }
      return;
    }
    if (where.at !== 'here') return;
    const relation = this.#relations.get(where.relationId)!;
    const type = this.target(relation.sourceEntity);
    if (want.kind === 'none') {
      const archive = [...this.#acts.values()].find(
        ({ act }) => act.entityId === type && /_archive$/u.test(act.actId),
      )?.act;
      for (const one of this.#linking.get(`${where.relationId} ${recordId}`) ??
        []) {
        const said = await this.perform(archive!, one.recordId, 'the owner');
        assert.ok(isDone(said), `${archive!.label}: ${said}`);
      }
      return;
    }
    const linked = { [where.relationId]: recordId };
    if (want.kind === 'stage')
      await this.standing(type, want.stateIds[0]!, linked);
    else if (want.kind === 'some' || want.kind === 'answer') {
      const maker = this.#maker(type);
      const line = await this.make(maker, this.owner(), linked);
      if (want.kind === 'answer') {
        const edit = [...this.#acts.values()].find(
          ({ act }) =>
            act.entityId === type &&
            !act.makes &&
            act.shows.some(({ value }) => value === want.value),
        )!.act;
        const { revision } = await this.at.world.read(this.local(type), line);
        const said = await this.invoke(
          this.owner(),
          edit.actId,
          {
            recordId: line,
            expectedRevision: revision,
            patch: { [want.value]: want.values[0]! },
          },
          false,
        );
        assert.ok(isDone(said), `${edit.label}: ${said}`);
      }
    }
  }
  /** What the steps of an act move has to stand where they begin. */
  async #steps(act: Act, recordId: string): Promise<void> {
    for (const step of act.also ?? []) {
      if (step.where.at !== 'linked') continue;
      const other = this.#acts.get(step.actId)?.act;
      if (!other?.from) continue;
      await this.#meet(
        {
          block: 'step',
          says: '',
          where: step.where,
          want: { kind: 'stage', stateIds: other.from },
          otherwise: 'refuse',
          cure: '',
        },
        recordId,
      );
    }
  }
  /** One act on one record, as the person with these words. */
  async perform(act: Act, recordId: string, words: string): Promise<string> {
    const who = this.at.people.get(words)!;
    if (!this.bare) {
      for (const need of act.needs)
        if (need.otherwise === 'refuse') await this.#meet(need, recordId);
      await this.#steps(act, recordId);
    }
    const read = () => this.at.world.read(this.local(act.entityId), recordId);
    const input = async (): Promise<Values> => ({
      recordId,
      expectedRevision: (await read()).revision,
    });
    if (!this.bare && act.needs.some(({ want }) => want.kind === 'yes')) {
      const { want } = act.needs.find((need) => need.want.kind === 'yes')!;
      const { permissionId } = want as Extract<Need['want'], { kind: 'yes' }>;
      const said = await this.approve(act, await input(), words, [
        this.#mayDecide(permissionId, words),
      ]);
      return said ?? this.invoke(who, act.actId, await input(), false);
    }
    const later = (this.design.operations as Row[]).find(
      ({ operationId, effect }) =>
        operationId === act.actId && (effect as Row).later === true,
    );
    if (later) {
      const relationId = act.shows[0]!.value;
      const to = await this.standing(
        this.target(this.#relations.get(relationId)!.targetEntity),
        null,
      );
      return this.setLink(who, act.entityId, relationId, recordId, to);
    }
    const editing = act.shows.length > 0 && !act.to;
    if (editing) {
      const patch: Values = {};
      const asked = this.#acts.get(act.actId)?.with;
      const example = asked ? [...asked.values()][0] : undefined;
      for (const { value: id, must: marked } of act.shows) {
        if (this.#relations.has(id)) continue;
        // One box at least is changed, or it is no edit.
        if (this.bare && !marked && Object.keys(patch).length) continue;
        const value = this.value(id, this.bare ? undefined : example?.[id]);
        if (value !== undefined) patch[id] = value;
      }
      return this.invoke(who, act.actId, { ...(await input()), patch }, false);
    }
    return this.invoke(
      who,
      act.actId,
      await input(),
      act.to !== undefined && act.also !== undefined,
    );
  }
  /** Somebody asks, and these give the yes; what was said, if not that. */
  async approve(
    act: Act,
    given: Values,
    words: string,
    decide: readonly Run[],
  ): Promise<string | null> {
    const { recordApprovals } = this.at.runtime;
    let asked = await this.at.people.get(words)!((view) =>
      recordApprovals.submit(view, act.actId, given, COMPANY),
    );
    // A step that is asked only in some cases may not be asked in this one.
    let said = 'nobody was asked';
    for (const one of decide) {
      said = await one((view) =>
        recordApprovals.decide(view, asked, 'APPROVED', 'I looked at it'),
      );
      if (said !== 'nextStep') break;
      // Each step is asked for as a request of its own.
      const { rows } = await this.at.pool.query<{ id: string }>(
        `SELECT approval_id::text AS id FROM platform.record_move_approvals
          WHERE record_id = $1 AND status = 'PENDING' AND withdrawn_at IS NULL`,
        [given.recordId],
      );
      asked = rows[0]!.id;
    }
    return said === 'decided' ? null : `decide: ${said}`;
  }
  actOf(actId: string): Act {
    return this.#acts.get(actId)!.act;
  }
  linkTo(id: string): string | undefined {
    const link = this.#relations.get(id);
    return link && this.target(link.targetEntity);
  }
  isField(id: string): boolean {
    return this.#fields.has(id);
  }
  shared(entityId: string): boolean {
    return this.#shared.has(entityId);
  }
  /** What a person does on the page “Change …”: looks, and says yes. */
  async setLink(
    who: Run,
    entityId: string,
    relationId: string,
    recordId: string,
    to: string,
  ): Promise<string> {
    const { linkChanges } = this.at.runtime;
    const at = { entityId, relationId, recordId, company: COMPANY, to };
    return who(async (view) => {
      const seen = await linkChanges.preview(view as never, at);
      if (seen.kind !== 'preview') return JSON.stringify(seen);
      const said = await linkChanges.confirm(view as never, {
        ...at,
        ...seen.confirmation,
        requestKey: randomUUID(),
      });
      return said.kind === 'changed' ? 'succeeded' : JSON.stringify(said);
    });
  }
  /** A copy, by its ready-made button: what it asks for first is chosen, then it is
   * read and said yes to. */
  async copy(who: Run, entityId: string, recordId: string): Promise<string> {
    const { stepButtons } = this.at.runtime;
    const local = this.local(entityId);
    const surfaceId = `northstar.app:surface.${local}_detail`;
    const at = {
      surfaceId,
      actionId: String(
        (this.design.surfaces as Row[])
          .flatMap((page) =>
            page.surfaceId === surfaceId
              ? ((page.popupActions as Row[] | undefined) ?? [])
              : [],
          )
          .find(({ target }) => (target as Row).action === 'copyRecord')
          ?.actionId,
      ),
      ...{ company: COMPANY, recordId, rowId: null },
    };
    const requestKey = randomUUID();
    return who(async (view) => {
      let answers: Record<string, string> = {};
      const read = () =>
        stepButtons.read(
          ...([view, at, { answers, search: {} }, false] as const),
          ...([undefined, requestKey] as const),
        );
      let seen = await read();
      if (seen?.kind === 'ask') {
        answers = Object.fromEntries(
          seen.asks.flatMap((one) =>
            one.type === 'choice' ? [[one.id, one.choices![0]!.id]] : [],
          ),
        );
        seen = await read();
      }
      if (seen?.kind !== 'review') return JSON.stringify(seen);
      const said = await stepButtons.confirm(view, at, answers, {
        ...{ digest: seen.digest, proof: seen.proof ?? null },
        ...{ requestKey, carry: null },
      });
      return said?.kind === 'done' ? 'succeeded' : JSON.stringify(said);
    }).catch(
      (error: unknown) =>
        `${String((error as { code?: string }).code)}: ${(error as Error).message}`,
    );
  }
  /** The lines of a fill, read and then added. */
  async fillLines(
    who: Run,
    operationId: string,
    recordId: string,
  ): Promise<string> {
    const { operationGateway, operationMediation } = this.at.runtime;
    return who(async (view) => {
      const { input } = await operationGateway.previewLineFill(
        view,
        operationId,
        recordId,
      );
      const { outcome } = await operationGateway.invoke(
        view,
        {
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          operationId,
          input,
          idempotencyKey: randomUUID(),
          confirmationGrant: operationMediation.issueOrdinaryGrant(
            view,
            operationId,
            input,
          ),
        },
        operationMediation.issueInvocation(view, 'UI', COMPANY),
      );
      return String(outcome);
    }).catch(
      (error: unknown) =>
        `${String((error as { code?: string }).code)}: ${(error as Error).message}`,
    );
  }
  #mayDecide(permissionId: string, asker: string): Run {
    for (const role of this.design.staffRoles as {
      label: string;
      applicationPermissions: 'all' | string[];
    }[]) {
      const words = `somebody with the role “${role.label}”`;
      if (
        role.applicationPermissions !== 'all' &&
        role.applicationPermissions.includes(permissionId)
      )
        return (words === asker ? this.at.second : this.at.people).get(words)!;
    }
    return asker === 'the owner'
      ? [...this.at.people.values()][1]!
      : this.owner();
  }

  /** Every act the check calls possible on these types, in every stage it
   * names, by everybody it names; what the application said to each. */
  async everything(
    entityIds: readonly string[],
    /** These acts alone. */
    only?: ReadonlySet<string>,
  ): Promise<readonly Tried[]> {
    const tried: Tried[] = [];
    for (const { act, stages, by } of this.#acts.values()) {
      if (!entityIds.includes(act.entityId) || act.by.kind === 'step') continue;
      if (only && !only.has(act.actId)) continue;
      // To propose a change is a page of its own, and no operation.
      if (act.actId.startsWith('propose ')) continue;
      for (const stage of stages)
        for (const who of by) {
          let said = '';
          try {
            if (act.makes)
              await this.make(act, this.at.people.get(who)!, {}, (one) => {
                said = one;
              });
            else {
              const recordId = await this.standing(
                act.entityId,
                stage === '*' ? null : stage,
                {},
                act.shows.length && !act.to ? undefined : act,
              );
              const restoring = act.actId.endsWith('_restore');
              if (restoring) {
                const archive = this.#acts.get(
                  act.actId.replace(/_restore$/u, '_archive'),
                )!.act;
                const gone = await this.perform(archive, recordId, 'the owner');
                if (this.bare && !isDone(gone)) {
                  // Nothing was archived, so there is nothing to restore.
                  this.onTheWay.set(`${archive.actId} ${String(stage)}`, {
                    ...{ act: archive.actId, stage, who, said: gone },
                  });
                  continue;
                }
                assert.ok(isDone(gone), `Archive: ${gone}`);
              }
              said = restoring
                ? await this.invoke(
                    this.at.people.get(who)!,
                    act.actId,
                    { recordId, expectedRevision: this.revision },
                    false,
                  )
                : await this.perform(act, recordId, who);
              if (isDone(said) && act.to)
                assert.equal(
                  await this.stage(act.entityId, recordId),
                  act.to,
                  'it went elsewhere',
                );
            }
          } catch (error) {
            const { message } = error as Error;
            // Not to be reached with all the help there is either: what was
            // refused on the way is written down, and nothing was pressed here.
            if (this.bare && message.startsWith('on the way to')) continue;
            said = `could not be tried: ${message.slice(0, 500)}`;
          }
          tried.push({ act: act.actId, stage, who, said });
        }
    }
    return tried;
  }
}
export const refused = (tried: readonly Tried[]) =>
  tried.filter(({ said }) => !isDone(said));

/** What the check said of an act that was refused: a fault, a hint, or that it
 * is not known; null where it said nothing. */
export function toldOf(
  { act: actId }: Tried,
  { can, findings, hints }: ConfigReport,
): string | null {
  const entityId = can.find(({ act }) => act.actId === actId)?.act.entityId;
  const about = findings.filter(({ subject }) => subject === actId);
  const fault = about.find(({ answer }) => answer === 'doesNotHold');
  if (fault) return `fault: ${fault.story}`;
  const [hint] = hints.filter(({ subject }) => subject === actId);
  if (hint)
    return `hint: ${hints
      .filter(({ subject }) => subject === actId)
      .map(({ story }) => story)
      .join(' ')}`;
  const open =
    about[0] ??
    findings.find(
      (one) =>
        one.answer === 'notKnown' &&
        [one.entityId, ...(one.entityIds ?? [])].includes(entityId),
    );
  return open ? `not known: ${open.story}` : null;
}
