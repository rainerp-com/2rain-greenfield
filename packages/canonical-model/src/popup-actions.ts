import { neededByCode } from './code-ring.js';
import { mustBeGiven } from './older-may-lack.js';
import { z } from 'zod';
import { neverAnswered } from './booking-kind.js';
import {
  conditionProblem,
  PlainBoundConditionSchema,
  type ConditionValue,
} from './condition.js';
import { listConditionValues } from './list-conditions.js';
import { PAPER_CODE_SURFACE_READER } from './label-paper.js';
import { PART_ID } from './record-parts.js';
import {
  baseLayout,
  layoutDigest,
  LayoutTextSchema,
  type LayoutDefinition,
  type SurfaceLayout,
} from './layout.js';
import { TickedRowsTarget, tickButtonsProblem } from './tick-actions.js';
import {
  buttonEntry,
  buttonOffers,
  type OfferedStep,
  type StepAsk,
  type StepAskLines,
  type StepButtonEntry,
  type StepOn,
} from './step-catalog.js';
import { engineSourceIndex, type EngineSourceIndex } from './engine-sources.js';
import type {
  CanonicalId,
  CompiledPopupSchema,
  SurfaceComposition,
  SurfaceForm,
  SurfaceDocumentEditor,
} from './schemas.js';

export const POPUP_READER = 40;
/** BUTTON-ACTS-1: a button that starts an engine's action from the catalogue. */
export const ENGINE_ACTION_SURFACE_READER = 272;
/** BUTTON-ACTS-2, SOURCES-MORE-1: one whose engine asks the whole right itself,
 * so it may rest on no operation, or more buttons in one place than three; a
 * lower runtime refuses the release. */
export const OWN_RIGHT_ACTION_SURFACE_READER = 289;
/** SCAN-1: a lower runtime knows no button that a scan starts. The number of the
 * code on a paper, for both come with one release. */
export const SCAN_START_SURFACE_READER = PAPER_CODE_SURFACE_READER;
/** BOOKS-PARTS-1: more buttons in one place than sixteen, which a lower runtime
 * refuses to compile again. */
export const FULL_PAGE_SURFACE_READER = 314;
/** BOOKS-EASE-1: a question that a company lets be picked from a list, which a
 * lower runtime does not know. */
export const PICKED_ASK_SURFACE_READER = 315;
const FULL_BEFORE = 16;
/** The most buttons in one place of a page. Those beside a line or a row do
 * not count against the page's own. */
export const MOST_IN_A_PLACE = 32;
/**
 * Where a button of a company stands, whatever it starts: a Task, an edit or an
 * act of an engine. Absent is the page of a record. `tickedRows` (over the
 * ticked rows) and `part` (in a part of a record page, `part` names which) are
 * places of this same member; TICK-ACT-1 and RECORD-PARTS-1 bring what belongs
 * to them, and take them into `STANDING_PLACES`. `everyPage`: at the edge of
 * every page, for an act on nothing of a page (`StepButton.window`); its own page
 * is where it is kept and changed.
 */
export const BUTTON_PLACES = [
  'record',
  'line',
  'row',
  'list',
  'tickedRows',
  'part',
  'everyPage',
] as const;
export type ButtonPlace = (typeof BUTTON_PLACES)[number];
/** The places a button can be put in today, by what it starts. */
const STANDING_PLACES: Readonly<
  Record<
    'task' | 'record' | 'line' | 'row' | 'anyRow' | 'list' | 'page',
    readonly ButtonPlace[]
  >
> = {
  task: ['record'],
  record: ['record', 'part'],
  line: ['line'],
  row: ['row', 'part'],
  anyRow: ['row', 'record'],
  list: ['list'],
  page: ['record', 'part', 'list', 'everyPage'],
};
const version = z.literal('v6');
const id = z
  .string()
  .min(5)
  .max(180)
  .regex(
    /^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+:[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/u,
  );
const digest = z.string().regex(/^[a-f0-9]{64}$/u);
const source = z.discriminatedUnion('kind', [
  z.strictObject({ schemaVersion: version, kind: z.literal('userEntry') }),
  z.strictObject({
    schemaVersion: version,
    kind: z.literal('recordField'),
    fieldId: id,
    contractVersion: digest,
  }),
  z.strictObject({
    schemaVersion: version,
    kind: z.literal('constant'),
    type: z.literal('text'),
    value: z.string().max(2000),
  }),
]);
/**
 * SCAN-1: the button is also started by a scan. `page`: on this very page, and
 * what was scanned answers one of its questions. `record`: a record of this
 * type was scanned, on any page or by a link on a tag or a QR code; `when`
 * keeps it to records that meet a condition. A scan opens what the button opens
 * and no more: whatever writes still waits for the one press.
 */
export const ScanStartSchema = z.discriminatedUnion('on', [
  z.strictObject({
    schemaVersion: version,
    on: z.literal('page'),
    fills: id,
  }),
  z.strictObject({
    schemaVersion: version,
    on: z.literal('record'),
    at: z
      .array(z.enum(['anyPage', 'link']))
      .min(1)
      .max(2)
      .refine((all) => new Set(all).size === all.length),
    when: PlainBoundConditionSchema.optional(),
  }),
]);
export type ScanStart = z.infer<typeof ScanStartSchema>;
/** BUTTON-ACTS-1: an entry of `STEP_CATALOG` that has a `button`. The name
 * stays readable when the entry is gone: the button is idle then. */
export const EngineActionTarget = z.strictObject({
  schemaVersion: version,
  kind: z.literal('engineAction'),
  action: z.string().regex(/^[a-z][A-Za-z0-9]{0,59}$/u),
  /** The operations it rests on; their rights are asked at every press. */
  operationIds: z.array(id).max(64),
  /** Absent, all of them. `any`: the engine asks the exact right of what was
   * answered, and there may be no operation at all. */
  needs: z.literal('any').optional(),
  /** What the entry was when the company agreed to it. */
  contractVersion: digest,
});
export const PopupRevisionSchema = z.strictObject({
  schemaVersion: version,
  surface: id,
  slot: id,
  actionId: id.regex(/:action\.custom_/u),
  revisionId: z.uuid(),
  predecessor: z.uuid().nullable(),
  status: z.enum(['active', 'retired']),
  /** The words on the button. */
  label: LayoutTextSchema,
  /** BUTTON-ACTS-1: where it stands; absent is the page of the record. */
  place: z.enum(BUTTON_PLACES).optional(),
  /** The part of the record page it stands in: with the place `part`, and only
   * then. It is idle with its part. */
  part: z.string().regex(PART_ID).optional(),
  /** BUTTON-ACTS-1: the heading of its page, and the words of the yes. */
  words: z
    .strictObject({
      title: LayoutTextSchema.optional(),
      yes: LayoutTextSchema.optional(),
    })
    .optional(),
  /** SCAN-1: a scan starts it too. */
  scan: ScanStartSchema.optional(),
  target: z.discriminatedUnion('kind', [
    z.strictObject({
      schemaVersion: version,
      kind: z.literal('operation'),
      operationId: id,
      taskId: id,
      contractVersion: digest,
    }),
    z.strictObject({
      schemaVersion: version,
      kind: z.literal('update'),
      operationId: id,
      contractVersion: digest,
    }),
    z.strictObject({
      schemaVersion: version,
      kind: z.literal('workflowStart'),
      operationId: id,
      workflowId: id,
      contractVersion: digest,
    }),
    // TICK-ACT-1: the button stands over the ticked rows of a list.
    TickedRowsTarget,
    EngineActionTarget,
  ]),
  inputs: z
    .array(
      z.strictObject({
        schemaVersion: version,
        binding: id,
        contractVersion: digest,
        source,
        /** BUTTON-ACTS-1: the company's own words for what is asked. */
        label: LayoutTextSchema.optional(),
        /** A fixed value or one of the record is what it starts with: the
         * person still may change it. */
        asked: z.literal(true).optional(),
        /** BOOKS-EASE-1: what is asked as text is picked from a list instead:
         * a source of an engine, or the records of a list of the company. Only
         * what is on it is taken. */
        from: z
          .strictObject({
            schemaVersion: version,
            sourceId: id,
            /** The column that is the answer. */
            columnId: id,
            /** What stands beside it, so that people know which one it is. */
            beside: id.optional(),
          })
          .optional(),
      }),
    )
    .max(24),
});
export type PopupRevision = z.infer<typeof PopupRevisionSchema>;
/** A button of an engine's act alone. */
export const EngineButtonSchema = PopupRevisionSchema.extend({
  target: EngineActionTarget,
});
/** Such a button as an engine's own change brings it: new, and asking for
 * everything. */
export const BroughtButtonSchema = PopupRevisionSchema.omit({
  words: true,
  scan: true,
}).extend({
  target: EngineActionTarget,
  predecessor: z.null(),
  status: z.literal('active'),
  inputs: z
    .array(
      z.strictObject({
        schemaVersion: version,
        binding: id,
        contractVersion: digest,
        source: z.strictObject({
          schemaVersion: version,
          kind: z.literal('userEntry'),
        }),
      }),
    )
    .max(24),
});
type Task = SurfaceComposition['actions'][number];
type Row = Record<string, unknown>;
type Field = {
  id: string;
  label: string;
  contractVersion: string;
  type: string;
  required: boolean;
  /** RING-1: no must of the design, and a program of the company needs it. */
  readonly needed?: true;
  automatic: boolean;
  /** Asked again in each line of this group. */
  within?: string;
  maximumLength?: number;
  /** SCAN-1: a scanned record may answer it. */
  scanned?: true;
};
/** SCAN-1: what a condition can go by, worked out when somebody asks. Options of
 * two designs that are alike stay alike, and it is no part of what is sent. */
export class ComparedValues {
  readonly #read: () => readonly ConditionValue[];
  constructor(read: () => readonly ConditionValue[]) {
    this.#read = read;
  }
  values(): readonly ConditionValue[] {
    return this.#read();
  }
  toJSON(): undefined {
    return undefined;
  }
}
/** BOOKS-EASE-1: the lists a text question can be picked from, worked out when
 * somebody looks; no part of what is sent. */
export class PickLists {
  readonly #index: EngineSourceIndex;
  #all: readonly PickList[] | undefined;
  constructor(definition: unknown) {
    this.#index = engineSourceIndex(definition);
  }
  /** Every list by name. */
  get names(): readonly { readonly id: string; readonly label: string }[] {
    return this.#index.names.map(({ sourceId, label }) => ({
      id: sourceId,
      label,
    }));
  }
  of(sourceId: string): PickList | null {
    const source = this.#index.of(sourceId);
    if (source?.speaksOf !== 'now') return null;
    const shown = source.columns.map(({ columnId, label, value }) => ({
      id: columnId,
      label,
      kind: value.kind,
    }));
    const answers = shown.filter(({ kind }) => kind === 'text');
    return answers.length
      ? {
          id: sourceId,
          label: source.label,
          answers,
          beside: shown.filter(
            ({ kind }) => kind !== 'page' && kind !== 'record',
          ),
        }
      : null;
  }
  all(): readonly PickList[] {
    return (this.#all ??= this.names.flatMap(({ id }) => this.of(id) ?? []));
  }
  toJSON(): undefined {
    return undefined;
  }
}
export interface PickList {
  readonly id: string;
  readonly label: string;
  /** The columns whose text can be the answer. */
  readonly answers: readonly { readonly id: string; readonly label: string }[];
  /** Those that can stand beside it. */
  readonly beside: readonly { readonly id: string; readonly label: string }[];
}
export interface PopupOption {
  surface: string;
  page: string;
  slot: string;
  label: string;
  target: Exclude<
    PopupRevision['target'],
    { kind: 'workflowStart' | 'tickedRows' }
  >;
  fields: Field[];
  sources: Field[];
  existing: PopupRevision[];
  task?: Task;
  engine?: StepButtonEntry;
  /** Where its button stands. */
  place?: ButtonPlace;
  /** SCAN-1: it can stand on every page. */
  everyPage?: true;
  /** RECORD-PARTS-1: the parts of this page it can stand in: every part for an
   * act on the record, else the ones that show the rows it acts on. */
  parts?: readonly { readonly id: string; readonly label: string }[];
  /** SCAN-1: what a condition on a scanned record of this page can go by; worked
   * out when somebody looks. Absent: a scanned record does not start it. */
  compared?: ComparedValues;
  /** BOOKS-EASE-1: what its text questions can be picked from. */
  lists?: PickLists;
  /** Why its buttons do nothing now; they can only be taken off. */
  idle?: string;
  /** Its place on the page has the most buttons it can have. */
  full?: true;
}
const ref = (v: unknown) => (v as { targetId?: string } | undefined)?.targetId;
const canon = (value: string) => value as CanonicalId;
const systemBindings: Task['steps'][number]['bindings'] = [
  { path: ['recordId'], value: { source: 'record', field: 'recordId' } },
  {
    path: ['expectedRevision'],
    value: { source: 'record', field: 'revision' },
  },
];

/** Where a stored button stands. */
export const buttonPlace = ({
  place,
}: Pick<PopupRevision, 'place'>): ButtonPlace => place ?? 'record';

const placeKey = ({ place, part }: Pick<PopupRevision, 'place' | 'part'>) =>
  `${place ?? 'record'} ${part ?? ''}`;
/** Whether one more button can stand where this one would. */
export const hasRoomForButton = (
  buttons: readonly PopupRevision[],
  button: Pick<PopupRevision, 'place' | 'part'>,
): boolean =>
  buttons.filter(
    (one) => one.status === 'active' && placeKey(one) === placeKey(button),
  ).length < MOST_IN_A_PLACE;

/** Where what an entry acts on is found on a page. */
export const placeOf = (
  on: StepOn,
  role: unknown,
): 'record' | 'line' | 'row' | 'list' =>
  typeof on !== 'string'
    ? 'row'
    : on === 'row'
      ? role === 'list'
        ? 'row'
        : 'record'
      : on !== 'page'
        ? on
        : role === 'list'
          ? 'list'
          : 'record';

/** What a company agrees to with a button: what it acts on and asks for. The
 * words of the entry are ours to better, and are not in it. */
export const buttonContract = ({ kind, button }: StepButtonEntry): string => {
  const shape = (ask: StepAsk | StepAskLines): Row =>
    ask.type === 'lines'
      ? {
          id: ask.id,
          type: ask.type,
          ...(ask.optional && { optional: true }),
          asks: ask.asks.map(shape),
        }
      : { id: ask.id, type: ask.type, required: ask.required };
  return layoutDigest({
    kind,
    version: button.version,
    on: button.on,
    asks: button.asks.map(shape),
  });
};

const snake = (value: string) =>
  value.replace(/[A-Z]/gu, (c) => `_${c.toLowerCase()}`);
export const stepAskId = (surfaceId: string, ...path: string[]): string =>
  `${surfaceId.split(':')[0]!}:ask.${path.map(snake).join('.')}`;

/** Every ask of an entry, those of a group after it, with its path. */
export const flatAsks = (
  asks: readonly (StepAsk | StepAskLines)[],
): readonly {
  readonly path: readonly string[];
  readonly ask: StepAsk | StepAskLines;
}[] =>
  asks.flatMap((ask) => [
    { path: [ask.id], ask },
    ...(ask.type === 'lines'
      ? ask.asks.map((one) => ({ path: [ask.id, one.id], ask: one }))
      : []),
  ]);

/** BOOKS-EASE-1: the sources the buttons of these pages read: those their
 * questions are picked from, which they cannot be asked without; and with
 * `offers` also those an engine only betters its offers by. */
export const askedSources = (
  surfaces: readonly {
    readonly lifecycle?: string;
    readonly popupActions?: readonly unknown[];
  }[],
  offers = false,
): readonly string[] =>
  surfaces.flatMap(({ lifecycle, popupActions = [] }) =>
    lifecycle === 'retired'
      ? []
      : (popupActions as readonly PopupRevision[]).flatMap(
          ({ status, target, inputs }) => {
            const button =
              status === 'active' && target.kind === 'engineAction'
                ? buttonEntry(target.action)?.button
                : undefined;
            return button
              ? [
                  ...((offers && button.offersFrom) || []),
                  ...flatAsks(button.asks).flatMap(({ ask }) =>
                    ask.type !== 'lines' && ask.from ? [ask.from.sourceId] : [],
                  ),
                  ...inputs.flatMap(({ from }) => from?.sourceId ?? []),
                ]
              : [];
          },
        ),
  );

/** What a company may fill in beforehand. A choice, a record and a company are
 * filled in by what they are called, so a design names no ID of a record. */
const FILLED_IN: ReadonlySet<string> = new Set([
  'text',
  'quantity',
  'amount',
  'day',
  'yesNo',
  'choice',
  'record',
  'company',
]);
/** The field types of a record whose value an ask of a type can take. */
const FROM_FIELD: Readonly<Record<string, readonly string[]>> = {
  text: ['textFieldType'],
  quantity: ['exactDecimalFieldType', 'integerFieldType'],
  amount: ['exactDecimalFieldType'],
  day: ['dateFieldType'],
};

/** Whether an ask of a button can take the value of a field of the record. */
export const takesFrom = (
  ask: Pick<Field, 'type'>,
  source: Pick<Field, 'type'>,
): boolean => FROM_FIELD[ask.type]?.includes(source.type) === true;

export type ButtonOffers = ReturnType<typeof buttonOffers>;

/** BUTTON-ACTS-1: the entries of the catalogue that can stand on this page, and
 * the buttons on it whose entry is there no more. */
export function stepOptions(
  def: LayoutDefinition,
  surface: Row,
  offers: ButtonOffers,
  /** Values of the record are offered from a normalized design only. */
  withSources = true,
  lists = new PickLists(def),
): PopupOption[] {
  const role = surface.surfaceRole;
  if (role !== 'record' && role !== 'list') return [];
  const entity = ref(
    def.queries.find((q) => q.queryId === ref(surface.dataSource))
      ?.sourceEntity,
  );
  const slot = (surface.slots as { slot: string; slotId: string }[]).find(
    (s) => s.slot === (role === 'list' ? 'title' : 'commandBar'),
  )?.slotId;
  if (!entity || !slot) return [];
  const surfaceId = String(surface.surfaceId);
  const buttons = ((surface.popupActions ?? []) as PopupRevision[]).filter(
    (r) => r.target.kind === 'engineAction',
  );
  const existingOf = (kind: string) =>
    buttons.filter(
      (r) => r.target.kind === 'engineAction' && r.target.action === kind,
    );
  const common = {
    surface: surfaceId,
    page: String(surface.label),
    slot,
    sources: [] as Field[],
    lists,
  };
  const compared = comparedOf(def, entity);
  const { source } = (surface.list ?? {}) as {
    readonly source?: { readonly sourceId?: string };
  };
  const there = [
    ...(offers.get(entity) ?? []).filter(
      ({ entry }) =>
        entry.button.on === 'page' ||
        (entry.button.on === 'list') === (role === 'list'),
    ),
    // SOURCES-MORE-1: beside the rows an engine gives, what acts on such a row;
    // MAIL-1: and above them, what acts on the whole of the source.
    ...(role === 'list' && source?.sourceId
      ? (offers.get(source.sourceId) ?? []).filter(({ entry }) =>
          ['row', 'list'].includes(placeOf(entry.button.on, role)),
        )
      : []),
  ];
  const sources =
    withSources && role === 'record' && there.length
      ? def.fields
          .filter((f) => ref(f.entity) === entity && f.lifecycle !== 'retired')
          .map((f) => fieldOf(f, entity))
      : [];
  const all = (surface.popupActions ?? []) as PopupRevision[];
  const arranged =
    ((surface.layouts ?? []) as SurfaceLayout[]).find(
      ({ body }) => body.mode === 'detail',
    )?.body.parts ?? [];
  const partsFor = (on: StepOn) =>
    arranged
      .filter(
        ({ entries }) =>
          (on === 'page' && role === 'record') ||
          on === 'record' ||
          (typeof on === 'object' &&
            entries.some(({ source: shown }) => shown === on.row)),
      )
      .map((part) => ({ id: part.id, label: part.label.text }));
  const option = ({ entry, offer }: OfferedStep): PopupOption => ({
    ...common,
    ...(!hasRoomForButton(all, { place: placeOf(entry.button.on, role) }) && {
      full: true as const,
    }),
    label: entry.button.label,
    sources: sources.filter(({ type }) =>
      // Only what is asked once can take a value of the record.
      entry.button.asks.some((ask) => FROM_FIELD[ask.type]?.includes(type)),
    ),
    existing: existingOf(entry.kind),
    engine: entry,
    ...(entry.button.on === 'record' && { compared }),
    place: placeOf(entry.button.on, role),
    ...(entry.button.window && { everyPage: true as const }),
    parts: partsFor(entry.button.on),
    target: {
      kind: 'engineAction',
      schemaVersion: 'v6',
      action: entry.kind,
      operationIds: [...offer.operationIds],
      ...(offer.needs && { needs: offer.needs }),
      contractVersion: buttonContract(entry),
    },
    fields: flatAsks(entry.button.asks).map(({ path, ask }) => ({
      id: stepAskId(surfaceId, ...path),
      label: ask.label,
      type: ask.type,
      required: ask.type === 'lines' ? !ask.optional : ask.required,
      automatic: path.length === 1 && FILLED_IN.has(ask.type),
      contractVersion: layoutDigest({
        id: ask.id,
        type: ask.type,
        required: ask.type === 'lines' ? !ask.optional : ask.required,
      }),
      ...(path.length > 1 ? { within: stepAskId(surfaceId, path[0]!) } : {}),
      ...(ask.type !== 'lines' && ask.scanned && { scanned: ask.scanned }),
      ...(ask.type !== 'lines' && ask.maximumLength
        ? { maximumLength: ask.maximumLength }
        : {}),
    })),
  });
  const gone = new Map(
    buttons
      .filter(
        (r) =>
          r.status === 'active' &&
          r.target.kind === 'engineAction' &&
          !there.some(({ entry }) => entry.kind === engineOf(r)),
      )
      .map((r) => [engineOf(r)!, r.target] as const),
  );
  return [
    ...there.map(option),
    ...[...gone].map(([kind, target]): PopupOption => ({
      ...common,
      label: buttonEntry(kind)?.button.label ?? kind,
      existing: existingOf(kind),
      target: target as Extract<
        PopupRevision['target'],
        { kind: 'engineAction' }
      >,
      fields: [],
      idle: 'What it does is not there for these records any more, so it is not shown to anybody. It comes back with it. Take it off if you do not want it back.',
    })),
  ];
}

/** The operation a Task's button runs; a button of an engine has none. */
export const popupOperationId = ({
  target,
}: Pick<PopupRevision, 'target'>): string | undefined =>
  target.kind === 'engineAction' ? undefined : target.operationId;

const engineOf = ({ target }: PopupRevision): string | null =>
  target.kind === 'engineAction' ? target.action : null;

/** Whether what a button was agreed to is what its entry still is. */
export const buttonStands = ({ target }: PopupRevision): boolean => {
  if (target.kind !== 'engineAction') return false;
  const entry = buttonEntry(target.action);
  return entry !== null && buttonContract(entry) === target.contractVersion;
};

/** `offers` is one walk of the design (`buttonOffers`): whoever asks for many
 * pages of one design walks it once and hands it over. */
export function popupOptions(
  def: LayoutDefinition,
  surface: Row,
  offers: ButtonOffers = buttonOffers(def),
  lists?: PickLists,
): PopupOption[] {
  return [
    ...taskOptions(def, surface),
    ...stepOptions(def, surface, offers, true, lists),
  ];
}

/** The stored values of a record, as a condition asks of them. */
const comparedOf = (def: LayoutDefinition, entity: string | undefined) =>
  new ComparedValues(() =>
    entity ? listConditionValues(def as never, entity, []) : [],
  );

const fieldOf = (field: Row, entity: string | undefined): Field => {
  const type = field.fieldType as Row;
  const id = String(field.fieldId);
  return {
    id,
    label: String(field.label),
    type: String(type.kind),
    required: mustBeGiven(field),
    contractVersion: layoutDigest({
      entity,
      id,
      type,
      presence: field.presence,
      classification: field.classification,
    }),
    automatic:
      type.kind === 'textFieldType' &&
      !['item_base_unit', 'item_lifecycle', 'location_lifecycle'].includes(
        id.split(':field.')[1] ?? '',
      ),
    ...(typeof type.maximumLength === 'number'
      ? { maximumLength: type.maximumLength }
      : {}),
  };
};

/**
 * The options of every page of a design, in one walk of its steps, as Customize
 * offers them. COUNT-BUTTON-2: an operation that refuses every answer is no
 * choice for a new button. One that is there can be read and taken off. What
 * binds a stored button (`popupOptions`) still knows it, so it stops no change
 * and no upgrade.
 */
export function allPopupOptions(def: LayoutDefinition): PopupOption[] {
  const offers = buttonOffers(def);
  const lists = new PickLists(def);
  const refused = new Set(neverAnswered(def));
  return def.surfaces
    .flatMap((surface) => popupOptions(def, surface, offers, lists))
    .flatMap((option) =>
      option.target.kind === 'engineAction' ||
      !refused.has(option.target.operationId)
        ? [option]
        : option.existing.some(({ status }) => status === 'active')
          ? [
              {
                ...option,
                idle: 'Every answer to it is refused on these records, so it is not shown to anybody. Take it off if you do not want it.',
              },
            ]
          : [],
    );
}

function taskOptions(def: LayoutDefinition, surface: Row): PopupOption[] {
  if (surface.surfaceRole !== 'record' || !baseLayout(def, surface, 'detail'))
    return [];
  const slot = (surface.slots as { slot: string; slotId: string }[]).find(
    (s) => s.slot === 'commandBar',
  )?.slotId;
  if (!slot) return [];
  const query = def.queries.find((q) => q.queryId === ref(surface.dataSource))!;
  const entity = ref(query.sourceEntity);
  const selected = new Set(
    (query.selections as { field: { targetId: string } }[]).map(
      (s) => s.field.targetId,
    ),
  );
  const composition = surface.composition as SurfaceComposition | undefined;
  // RING-1: what a program has to have is asked for here as on the form.
  const needed = neededByCode(def);
  const describe = (field: Row): Field => ({
    ...fieldOf(field, entity),
    ...(needed.has(String(field.fieldId)) && { needed: true as const }),
  });
  const sources = def.fields
    .filter(
      (f) =>
        ref(f.entity) === entity &&
        selected.has(String(f.fieldId)) &&
        f.lifecycle !== 'retired',
    )
    .map(describe)
    .filter((f) => f.automatic);
  const common = {
    surface: String(surface.surfaceId),
    page: String(surface.label),
    slot,
    sources,
    existing: (surface.popupActions ?? []) as PopupRevision[],
    compared: comparedOf(def, entity),
  };
  const options: PopupOption[] = [];
  const ops = def.operations ?? [];
  for (const op of ops) {
    if (op.lifecycle === 'retired') continue;
    const operationId = String(op.operationId);
    const effect = op.effect as Row;
    const contract = {
      operationId,
      effect,
      permission: op.permission,
      readBack: op.readBack,
      tier: op.tier,
      confirmation: op.confirmation,
      guard: op.precondition ?? {
        kind: 'booleanPredicate',
        schemaVersion: 'v6',
        value: true,
      },
      capabilityVersion:
        (
          (def as LayoutDefinition & { capabilityRequirements?: Row[] })
            .capabilityRequirements ?? []
        ).find((c) => c.capabilityId === ref(effect.capability))
          ?.capabilityVersion ?? null,
      entity,
      query: query.queryId,
      scope: query.legalEntityScope ?? null,
    };
    if (effect.kind === 'updateRecordEffect' && ref(effect.entity) === entity) {
      const form = def.surfaces.find(
        (s) =>
          s.surfaceRole === 'form' &&
          def.queries.some(
            (q) =>
              q.queryId === ref(s.dataSource) && ref(q.sourceEntity) === entity,
          ),
      );
      const layout = form && baseLayout(def, form, 'edit');
      const editor = def.surfaces
        .map((s) => s.documentEditor as SurfaceDocumentEditor | undefined)
        .find((e) => form && e?.headerFormSurfaceId === form.surfaceId);
      const editable = new Set(
        layout?.sections.flatMap((s) =>
          s.fields.filter((f) => !editor || f.editorInput).map((f) => f.id),
        ) ?? [],
      );
      const fields = def.fields
        .filter(
          (f) =>
            editable.has(String(f.fieldId)) &&
            !f.numbering &&
            !(form?.form as SurfaceForm | undefined)?.references?.some(
              (r) => r.field === f.fieldId,
            ) &&
            !editor?.headerFields.find((h) => h.fieldId === f.fieldId)
              ?.reference,
        )
        .map(describe)
        .filter((f) =>
          [
            'textFieldType',
            'integerFieldType',
            'exactDecimalFieldType',
            'dateFieldType',
          ].includes(f.type),
        );
      if (fields.length)
        options.push({
          ...common,
          label: 'Update ' + String(surface.label),
          target: {
            kind: 'update',
            schemaVersion: 'v6',
            operationId,
            contractVersion: layoutDigest(contract),
          },
          fields,
        });
    }
    for (const task of composition?.actions ?? []) {
      // A single record Task already owns the full argument contract, state guards and effects preview.
      if (
        task.steps.length !== 1 ||
        task.steps[0]!.operation.targetId !== operationId ||
        task.rows ||
        task.datasetId ||
        task.presentation ||
        task.navigate
      )
        continue;
      const bindings = task.steps[0]!.bindings;
      if (
        !systemBindings.every((b) =>
          bindings.some((c) => layoutDigest(c) === layoutDigest(b)),
        )
      )
        continue;
      const fields = task.inputs.map((input) => ({
        id: String(input.inputId),
        label: input.label,
        type: input.type,
        required: input.required,
        contractVersion: layoutDigest(input),
        automatic:
          input.type === 'text' &&
          !input.presentation &&
          !task.stockImpacts &&
          bindings.some(
            (b) =>
              b.path.length === 2 &&
              b.path[0] === 'arguments' &&
              b.value.source === 'input' &&
              b.value.inputId === input.inputId,
          ) &&
          bindings
            .filter(
              (b) =>
                b.value.source === 'input' && b.value.inputId === input.inputId,
            )
            .every((b) => b.path[0] === 'arguments'),
      }));
      options.push({
        ...common,
        label: task.label,
        task,
        target: {
          kind: 'operation',
          schemaVersion: 'v6',
          operationId,
          taskId: task.actionId,
          contractVersion: layoutDigest({ contract, task }),
        },
        fields,
      });
    }
  }
  return options.map((o) => ({
    ...o,
    existing: o.existing.filter(
      (r) => r.target.contractVersion === o.target.contractVersion,
    ),
  }));
}

export function boundPopupOption(
  options: readonly PopupOption[],
  revision: PopupRevision,
) {
  const target = revision.target;
  return options.find(
    (o) =>
      o.surface === revision.surface &&
      o.slot === revision.slot &&
      o.target.kind === target.kind &&
      (target.kind === 'engineAction'
        ? o.target.kind === 'engineAction' && o.target.action === target.action
        : o.target.kind !== 'engineAction' &&
          o.target.operationId === target.operationId) &&
      (target.kind !== 'operation' || o.task?.actionId === target.taskId),
  );
}
export function resolvePopup(
  options: readonly PopupOption[],
  revision: PopupRevision,
): Task {
  return checkedPopup(options, revision, (option) => {
    if (option.engine) throw new Error('This button starts no Task.');
    return taskOfPopup(option, revision);
  });
}

/**
 * A button of a catalogue's entry, checked as it is drafted or added. Nothing
 * is compiled from the entry: what a release holds is what the company said, so
 * an entry that goes or changes later makes the button idle and breaks nothing.
 */
export function checkEngineButton(
  options: readonly PopupOption[],
  revision: PopupRevision,
): void {
  checkedPopup(options, revision, (option) => {
    const { engine, fields, sources, target, lists } = option;
    if (!engine || target.kind !== 'engineAction')
      throw new Error('This button starts no engine action.');
    if (
      revision.target.kind !== 'engineAction' ||
      // A button from before they stood in one order is the same button.
      [...revision.target.operationIds].sort().join() !==
        [...target.operationIds].sort().join() ||
      revision.target.needs !== target.needs
    )
      throw new Error('The operation contract changed.');
    for (const { binding, source, asked, from } of revision.inputs) {
      const field = fields.find((f) => f.id === binding)!;
      if (from) {
        if (field.type !== 'text' || source.kind !== 'userEntry')
          throw new Error(
            'Only a question that a person answers in text can be picked from a list.',
          );
        const list = lists?.of(from.sourceId);
        if (
          !list?.answers.some(({ id }) => id === from.columnId) ||
          (from.beside && !list.beside.some(({ id }) => id === from.beside))
        )
          throw new Error(
            `The list or the column that “${field.label}” is picked from is not there. Choose another one.`,
          );
      }
      if (source.kind === 'userEntry') {
        if (asked) throw new Error('This input is asked already.');
        continue;
      }
      if (!field.automatic)
        throw new Error('This input requires a value entered by the person.');
      if (source.kind === 'constant') {
        if (
          source.value.length > (field.maximumLength ?? Infinity) ||
          !source.value.trim()
        )
          throw new Error('The constant does not fit the field.');
      } else if (
        !sources.some(
          (f) =>
            f.id === source.fieldId &&
            f.contractVersion === source.contractVersion &&
            takesFrom(field, f),
        )
      )
        throw new Error(
          'The record field is unavailable or has an incompatible contract.',
        );
    }
  });
}

/** What a stored button is by itself, whatever its action is by now. */
export function checkButtonShape(surface: Row, revision: PopupRevision): void {
  if (
    !(surface.slots as { slotId: string }[] | undefined)?.some(
      ({ slotId }) => slotId === revision.slot,
    )
  )
    throw new Error('The page has no such place for a button.');
  if ((buttonPlace(revision) === 'part') !== (revision.part !== undefined))
    throw new Error('Say which part of the page the button stands in.');
  // Without an operation nothing would ask a right: only an engine may say that
  // it asks the whole of it itself.
  if (
    revision.target.kind === 'engineAction' &&
    !revision.target.operationIds.length &&
    revision.target.needs !== 'any'
  )
    throw new Error('The button names no operation whose right is asked.');
  const { scan, target } = revision;
  const asked =
    scan?.on === 'page' &&
    revision.inputs.find(({ binding }) => binding === scan.fills);
  if (
    scan &&
    (scan.on === 'page'
      ? target.kind !== 'engineAction' ||
        !asked ||
        asked.source.kind !== 'userEntry'
      : target.kind === 'tickedRows' ||
        !['record', 'part'].includes(buttonPlace(revision)))
  )
    throw new Error('A scan cannot start this button in that way.');
  if (
    !revision.actionId.startsWith(
      revision.surface.split(':')[0] + ':action.custom_',
    )
  )
    throw new Error('Use an action ID in this application.');
  if (
    new Set(revision.inputs.map((i) => i.binding)).size !==
    revision.inputs.length
  )
    throw new Error('A Task input is bound twice.');
}

function checkedPopup<T>(
  options: readonly PopupOption[],
  revision: PopupRevision,
  resolved: (option: PopupOption) => T,
): T {
  const target = revision.target;
  const option = boundPopupOption(options, revision);
  if (!option)
    throw new Error(
      'The record, action position or target operation is unavailable.',
    );
  if (option.target.contractVersion !== target.contractVersion)
    throw new Error('The operation contract changed.');
  checkButtonShape({ slots: [{ slotId: option.slot }] }, revision);
  const place = buttonPlace(revision);
  const on = option.engine?.button.on;
  if (
    !STANDING_PLACES[
      !on
        ? 'task'
        : on === 'row'
          ? 'anyRow'
          : typeof on === 'string'
            ? on
            : 'row'
    ].includes(place) ||
    // Of a page, the place that page has; a row stands in a list, or is the
    // record of the page.
    ((on === 'page' || on === 'row') &&
      ['record', 'list', 'row'].includes(place) &&
      place !== option.place) ||
    (place === 'everyPage' && !option.everyPage)
  )
    throw new Error('A button of this action does not stand in that place.');
  if (
    option.task || option.engine
      ? option.fields.some(
          (f) => !revision.inputs.some((i) => i.binding === f.id),
        )
      : !revision.inputs.length
  )
    throw new Error('The Task is missing an input binding.');
  if (
    revision.inputs.some((input) => {
      const field = option.fields.find((f) => f.id === input.binding);
      return !field || field.contractVersion !== input.contractVersion;
    })
  )
    throw new Error('A bound input was removed or changed.');
  const problem = scanProblem(option, revision);
  if (problem) throw new Error(problem);
  return resolved(option);
}

/** Why a scan cannot start a button of this option, in words, or null. */
function scanProblem(
  option: PopupOption,
  { scan }: PopupRevision,
): string | null {
  if (!scan) return null;
  if (scan.on === 'page')
    return option.fields.some(({ id, scanned }) => id === scan.fills && scanned)
      ? null
      : 'What this button asks cannot be answered by a scan.';
  if (!option.compared)
    return 'A scanned record does not start a button that stands beside a line, a row or a list.';
  return scan.when
    ? conditionProblem(scan.when.where, option.compared.values(), {
        rowLabel: option.page,
        ofCompany: true,
      })
    : null;
}
/** Two buttons that a scan would start alike, or null: neither would be the one
 * that is meant. Buttons with other conditions may stand beside each other; where
 * a record meets several, the person is asked. */
export function sameScanStart(
  buttons: readonly PopupRevision[],
): readonly [PopupRevision, PopupRevision] | null {
  const live = buttons.filter(
    ({ status, scan }) => status === 'active' && scan,
  );
  for (const [at, one] of live.entries())
    for (const other of live.slice(at + 1)) {
      const [a, b] = [one.scan!, other.scan!];
      if (
        a.on === 'record' &&
        b.on === 'record' &&
        a.at.some((where) => b.at.includes(where)) &&
        layoutDigest(a.when ?? null) === layoutDigest(b.when ?? null)
      )
        return [one, other];
      if (
        a.on === 'page' &&
        b.on === 'page' &&
        one.target.kind === 'engineAction' &&
        other.target.kind === 'engineAction' &&
        one.target.action === other.target.action
      )
        return [one, other];
    }
  return null;
}
/** The buttons that stand on every page: of each act the first, wherever it is
 * kept, while the release has what it opens. */
export function everyPageButtons(
  surfacePayload: unknown,
): readonly { readonly revision: PopupRevision; readonly address: string }[] {
  const found = new Map<
    string,
    { readonly revision: PopupRevision; readonly address: string }
  >();
  for (const surface of ((surfacePayload as Row | null)?.surfaces ??
    []) as readonly Row[])
    for (const { revision } of (surface.lifecycle === 'retired'
      ? []
      : (surface.popupActions ?? [])) as readonly CompiledPopup[]) {
      const kind = engineOf(revision);
      const window =
        kind === null ? undefined : buttonEntry(kind)?.button.window;
      if (
        kind !== null &&
        window &&
        revision.status === 'active' &&
        buttonPlace(revision) === 'everyPage' &&
        !found.has(kind) &&
        buttonStands(revision) &&
        window.there(surfacePayload)
      )
        found.set(kind, { revision, address: window.address });
    }
  return [...found.values()];
}
/** Whether any page has a button that a scan starts, or one for every page. */
export const hasScanStart = (surfaces: readonly unknown[]): boolean =>
  surfaces.some((surface) =>
    ((surface as Row).popupActions as PopupRevision[] | undefined)?.some(
      ({ scan, place }) => scan ?? place === 'everyPage',
    ),
  );

function taskOfPopup(option: PopupOption, revision: PopupRevision): Task {
  // Nothing would read them: a Task is worded where it is made.
  if (
    revision.words ||
    revision.inputs.some(({ label, asked, from }) => label ?? asked ?? from)
  )
    throw new Error(
      'A button of a Task has no words of its own but its label.',
    );
  const inputs: Task['inputs'] = [];
  const bindings: Task['steps'][number]['bindings'] = [];
  for (const [order, input] of revision.inputs.entries()) {
    const field = option.fields.find((f) => f.id === input.binding)!;
    const value = input.source;
    const inputId = canon(input.binding);
    if (value.kind === 'userEntry') {
      const inherited = option.task?.inputs.find((i) => i.inputId === inputId);
      inputs.push(
        inherited
          ? { ...inherited, orderKey: order }
          : {
              inputId,
              label: field.label,
              type: 'text',
              orderKey: order,
              required: field.required || field.needed === true,
            },
      );
      bindings.push({
        path: ['patch', field.id],
        value: { source: 'input', inputId },
      });
    } else {
      if (!field.automatic)
        throw new Error('This input requires a value entered by the person.');
      if (value.kind === 'recordField') {
        const from = option.sources.find(
          (f) =>
            f.id === value.fieldId &&
            f.contractVersion === value.contractVersion,
        );
        if (
          !from ||
          (from.type !== field.type &&
            !(field.type === 'text' && from.type === 'textFieldType')) ||
          (field.required && !from.required) ||
          (from.maximumLength ?? Infinity) > (field.maximumLength ?? Infinity)
        )
          throw new Error(
            'The record field is unavailable or has an incompatible contract.',
          );
        bindings.push({
          path: ['patch', field.id],
          value: { source: 'record', field: from.id },
        });
      } else {
        if (
          value.value.length > (field.maximumLength ?? Infinity) ||
          (field.required && !value.value.trim())
        )
          throw new Error('The constant does not fit the field.');
        bindings.push({
          path: ['patch', field.id],
          value: { source: 'literal', value: value.value },
        });
      }
    }
  }
  return {
    ...option.task,
    actionId: canon(revision.actionId),
    label: revision.label.text,
    description: option.task?.description ?? option.label,
    orderKey: 0,
    conditions: option.task?.conditions ?? [],
    inputs,
    steps: option.task?.steps.map((step) => ({
      ...step,
      bindings: step.bindings.map((b) => {
        const value = b.value;
        if (value.source !== 'input') return b;
        const replacement = bindings.find(
          (binding) => binding.path[1] === value.inputId,
        );
        return replacement ? { ...b, value: replacement.value } : b;
      }),
    })) ?? [
      {
        stepId: canon(revision.actionId),
        operation: {
          schemaVersion: 'v6',
          kind: 'operationReference',
          targetId: canon(popupOperationId(revision)!),
        },
        bindings: [...systemBindings, ...bindings],
      },
    ],
  };
}
/** Every other button is read by what it names: an entry of the catalogue, or
 * the ticked rows' action, which rides the manifest beside the lists. */
const startsTask = ({ kind }: PopupRevision['target']): boolean =>
  kind !== 'engineAction' && kind !== 'tickedRows';

/** The reader the engine buttons of one page need; 0 where it has none. */
export const engineButtonReader = (buttons: readonly PopupRevision[]) => {
  const acts = buttons.filter(({ target }) => target.kind === 'engineAction');
  if (!acts.length) return 0;
  // The highest is answered first: a full page with such a question needs both.
  if (acts.some(({ inputs }) => inputs.some(({ from }) => from)))
    return PICKED_ASK_SURFACE_READER;
  const places = new Map<string, number>();
  for (const one of buttons)
    if (one.status === 'active' && one.target.kind !== 'tickedRows')
      places.set(placeKey(one), (places.get(placeKey(one)) ?? 0) + 1);
  if ([...places.values()].some((count) => count > FULL_BEFORE))
    return FULL_PAGE_SURFACE_READER;
  return acts.some(
    ({ target }) => target.kind === 'engineAction' && target.needs,
  ) || [...places.values()].some((count) => count > 3)
    ? OWN_RIGHT_ACTION_SURFACE_READER
    : ENGINE_ACTION_SURFACE_READER;
};
export const engineButtonsReader = (surfaces: readonly unknown[]): number =>
  Math.max(
    0,
    ...surfaces.map((surface) =>
      engineButtonReader(
        ((surface as Row).popupActions as PopupRevision[] | undefined) ?? [],
      ),
    ),
  );

export function compiledPopups(def: LayoutDefinition, surface: Row) {
  const list = surface.archetype === 'list';
  const own = surface.popupActions as PopupRevision[];
  // TICK-ACT-1: a button over ticked rows stands over a list, says so, and has a
  // limit of its own.
  const ticked = own.filter((r) => r.target.kind === 'tickedRows');
  if (
    ticked.some((r) => !list || r.inputs.length) ||
    own.some(
      (r) =>
        // Where an engine's own button may stand is asked while it is drafted.
        r.target.kind !== 'engineAction' &&
        (buttonPlace(r) === 'tickedRows') !== (r.target.kind === 'tickedRows'),
    )
  )
    throw new Error('A button of this action does not stand in that place.');
  const tickedProblem = ticked.length ? tickButtonsProblem(surface) : null;
  if (tickedProblem) throw new Error(tickedProblem);
  const all = own;
  // A page whose buttons all start engines asks nothing of the design.
  const options = all.some(({ target }) => startsTask(target))
    ? taskOptions(def, surface)
    : [];
  const ids = all.map((r) => r.actionId);
  /** Buttons that stand in each place; a Task's stand on the page. */
  const placed = new Map<string, number>();
  for (const one of all) {
    if (one.status !== 'active' || one.target.kind === 'tickedRows') continue;
    const place = placeKey(one);
    placed.set(place, (placed.get(place) ?? 0) + 1);
  }
  const base = surface.composition as SurfaceComposition | undefined;
  if (
    new Set(ids).size !== ids.length ||
    base?.actions.some((a) => ids.includes(a.actionId)) ||
    [...placed.values()].some((count) => count > MOST_IN_A_PLACE) ||
    all.some((r) => r.surface !== surface.surfaceId)
  )
    throw new Error(
      'The record has conflicting action IDs, positions or button count.',
    );
  return all.map((revision) => ({
    revision,
    ...(revision.status === 'active' && startsTask(revision.target)
      ? { task: resolvePopup(options, revision) }
      : {}),
  }));
}
export type CompiledPopup = z.infer<typeof CompiledPopupSchema>;
