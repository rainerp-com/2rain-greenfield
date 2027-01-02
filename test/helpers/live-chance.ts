/**
 * CHANGE-1: designs made by chance on made-up record types: changes, endings,
 * endings of endings and other forms, in any order. After each step what stands
 * is what a person would say (`simply`), and the next version of ours is the
 * live design to the byte.
 */
import assert from 'node:assert/strict';

import {
  customizationTargets,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import { literalValidationDraft } from '../../packages/customization/src/validation-draft.js';
import { asSeen, company, type LiveCompany } from './live-company.js';
import { type Json, life, type } from './record-follows-fixture.js';
import { smallDesign } from './small-design.js';

/** The same numbers for the same design, every time. */
export function chance(seed: number) {
  let state = (seed * 2_654_435_761) >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
  const below = (most: number) => Math.floor(next() * most);
  return {
    below,
    one: <T>(of: readonly T[]): T => of[below(of.length)]!,
    may: (part: number) => next() < part,
  };
}
type Chance = ReturnType<typeof chance>;

const TYPES = ['Zorble', 'Quint', 'Plim'];
const NAMES = ['Note', 'Shade', 'Weight', 'Mark', 'Tag', 'Batch'];
const STAGES = ['Ready', 'Done', 'Paused', 'Checked'];
const ACTS = ['Finish', 'Pause', 'Check', 'Go on'];
const COLOURS = ['teal', 'blue', 'plum', 'rust'];
const local = (label: string) => label.toLowerCase().replaceAll(' ', '_');

const box = (by: Chance, must = false): Json => ({
  label: by.one(NAMES),
  ...(by.may(0.35)
    ? { type: 'choice', options: ['Blue', 'Red', 'Green'].slice(by.below(2)) }
    : { type: by.one(['text', 'number', 'date']) }),
  ...(must && by.may(0.4) && { required: true }),
});

/** Something a person could add to the design as it is now, or nothing. */
export function added(by: Chance, one: LiveCompany): Json | null {
  const design = one.design();
  const own = one
    .rows('entities')
    .filter(
      ({ entityId, lifecycle }) =>
        String(entityId).includes('custom_') && lifecycle !== 'retired',
    );
  if (!own.length || by.may(0.08)) {
    const label = by.one(TYPES);
    const made = type(label, by.may(0.5) ? [box(by, true)] : []);
    return by.may(0.4)
      ? {
          kind: 'changeSet',
          patches: [
            made,
            life(
              local(label),
              [{ label: 'Open' }, { label: 'Closed' }],
              [{ label: 'Close', from: 'Open', to: 'Closed' }],
            ),
          ],
        }
      : made;
  }
  const of = String(by.one(own).entityId);
  const name = of.split('custom_')[1]!;
  const fields = one
    .rows('fields')
    .filter(
      ({ entity: at, lifecycle }) =>
        (at as Json).targetId === of && lifecycle !== 'retired',
    );
  const texts = fields.filter(
    ({ fieldType }) => (fieldType as Json).kind === 'textFieldType',
  );
  const machine = one
    .rows('stateMachines')
    .find(({ entity: at }) => (at as Json).targetId === of);
  const stages = ((machine?.states ?? []) as Json[]).map(({ label }) =>
    String(label),
  );
  const acts = ((machine?.transitions ?? []) as Json[]).map(({ label }) =>
    String(label),
  );
  const what = by.one([
    'field',
    'field',
    'choice',
    'link',
    'lines',
    'life',
    'act',
    'act',
    'guard',
    'rule',
    'look',
    'history',
    'number',
    'order',
    'late',
    'far',
  ]);
  switch (what) {
    case 'field':
      return { kind: 'addField', entity: of, field: box(by) };
    case 'choice': {
      const at = fields.find(({ fieldType }) =>
        String((fieldType as Json).kind).startsWith('enum'),
      );
      return at
        ? {
            kind: 'addChoice',
            enumField: at.fieldId,
            option: by.one(['Violet', 'Grey', 'White']),
          }
        : null;
    }
    case 'link':
      return {
        kind: 'addLink',
        entity: of,
        label: by.one(['Goes with', 'Belongs to']),
        target: String(by.one(own).entityId),
        required: false,
      };
    case 'lines':
      return {
        kind: 'addLineTable',
        entity: of,
        label: by.one(['Part', 'Step']),
        fields: [{ label: 'Name', type: 'text', required: true }, box(by)],
      };
    case 'life':
      return machine
        ? null
        : life(
            name,
            [{ label: 'Open' }, { label: 'Closed' }],
            [{ label: 'Close', from: 'Open', to: 'Closed' }],
          );
    case 'act': {
      if (!machine) return null;
      const stage = by.may(0.5) ? by.one(STAGES) : null;
      const to = stage ?? by.one(stages);
      return {
        kind: 'extendLifecycle',
        entity: of,
        states: stage ? [{ label: stage }] : [],
        transitions: [
          { label: by.one(ACTS), from: by.one(stages), to },
          ...(stage && by.may(0.5)
            ? [{ label: `Leave ${stage}`, from: stage, to: by.one(stages) }]
            : []),
        ],
      };
    }
    case 'guard':
      return acts.length && texts.length
        ? {
            kind: 'guardMove',
            entity: of,
            action: by.one(acts),
            requires: { kind: 'textGiven', field: by.one(texts).fieldId },
          }
        : null;
    case 'rule': {
      const target = customizationTargets(
        normalizeApplicationPackage(design) as never,
      ).validationTargets?.find(({ entityId }) => entityId === of);
      const field = texts.length ? by.one(texts) : null;
      return target && field
        ? (literalValidationDraft(target, {
            fieldId: String(field.fieldId),
            check: 'maximumLength',
            limit: String(3 + by.below(6)),
            message: `${String(field.label)} is too long.`,
          }) as unknown as Json)
        : null;
    }
    case 'look':
      return {
        kind: 'declareCompanyLook',
        accent: by.one(COLOURS),
        ground: by.one(['grey', 'white', 'warm']),
        corners: 'soft',
        rows: 'comfortable',
        mode: 'device',
      };
    case 'history':
      return { kind: 'declareChangeHistory', entity: of, show: true };
    case 'number':
      return {
        kind: 'declareNumbering',
        entity: of,
        label: by.one(['Number', 'Code']),
        prefix: by.one(['Z', 'K']),
        start: '0101',
      };
    case 'order': {
      const shown = one
        .rows('surfaces')
        .find(
          ({ surfaceId }) =>
            surfaceId === `northstar.app:surface.custom_${name}_form`,
        );
      const last = fields.at(-1);
      return shown && last
        ? {
            kind: 'arrangeLayout',
            surface: shown.surfaceId,
            order: [last.fieldId],
          }
        : null;
    }
    case 'late':
      return machine
        ? {
            kind: 'declareStepDeadline',
            entity: of,
            state: by.one(machine.states as Json[]).stateId,
            days: String(1 + by.below(5)),
          }
        : null;
    default:
      return {
        kind: 'declareFarDates',
        entity: of,
        days: String(30 + by.below(60)),
      };
  }
}

/** The same change in another form: other words, another number. */
export function another(
  by: Chance,
  change: Json,
  one: LiveCompany,
): Json | null {
  const form = structuredClone(change);
  switch (form.kind) {
    case 'addRecordType':
      form.fields = (form.fields as Json[]).map((field, index) => ({
        ...field,
        ...(index > 0 && { label: by.one(NAMES) }),
      }));
      return form;
    case 'addField':
      (form.field as Json).label = by.one(NAMES);
      return form;
    case 'addChoice':
      form.option = by.one(['Violet', 'Grey', 'White', 'Black']);
      return form;
    case 'extendLifecycle':
      (form.transitions as Json[])[0]!.label = by.one(ACTS);
      // It asks for a box, which can have come after it.
      if (by.may(0.6)) {
        const boxes = one
          .rows('fields')
          .filter(
            ({ entity: at, lifecycle, numbering }) =>
              (at as Json).targetId === form.entity &&
              lifecycle !== 'retired' &&
              !numbering,
          );
        if (boxes.length)
          (form.transitions as Json[])[0]!.asks = [by.one(boxes).fieldId];
      }
      return form;
    case 'addLink':
      form.label = by.one(['Goes with', 'Belongs to', 'Follows']);
      return form;
    case 'declareCompanyLook':
      form.accent = by.one(COLOURS);
      return form;
    case 'declareNumbering':
      form.prefix = by.one(['Z', 'K', 'Q']);
      return form;
    default:
      return null;
  }
}

export interface Told {
  readonly live: number;
  readonly endings: number;
  readonly endingsOfEndings: number;
  readonly forms: number;
  readonly refused: ReadonlyMap<string, number>;
}

/** What a refusal may never hold: an ID, or the words of a program. */
const NO_WORDS =
  /^stops:|[a-z]+\.[a-z]+:[a-z]+\.|[0-9a-f]{8}-[0-9a-f]{4}|undefined|\[object/u;

/** The change of a step, as it is told to a person who looks for the fault. */
const short = (change: CustomizationPatch) => {
  const { difference: _difference, ...rest } = change as Json;
  void _difference;
  return JSON.stringify(rest).slice(0, 260);
};

/** Two designs are one; else the first lines that differ, with their place. */
export function same(what: string, left: string, right: string): void {
  if (left === right) return;
  const [here, there] = [left, right].map((of) => of.split('\n')) as [
    string[],
    string[],
  ];
  const at = here.findIndex((line, index) => line !== there[index]);
  assert.fail(
    `${what}: line ${String(at)}\nLIVE\n${here.slice(Math.max(0, at - 12), at + 8).join('\n')}\nOTHER\n${there.slice(Math.max(0, at - 12), at + 8).join('\n')}`,
  );
}
const pretty = (stored: Uint8Array) =>
  JSON.stringify(JSON.parse(new TextDecoder().decode(stored)), null, 1);

export const DESIGN = smallDesign();

/** One design, with 5 to 12 steps that go live. */
export function byChance(
  seed: number,
  /** With records on a database, instead of the plain check. */
  each?: (one: LiveCompany) => void,
): Told {
  const by = chance(seed);
  const one = company(DESIGN);
  const steps = 5 + by.below(8);
  const refused = new Map<string, number>();
  let [endings, endingsOfEndings, forms, tries] = [0, 0, 0, 0];
  const story = () =>
    one.chain
      .map(({ id, change }) => `${id.slice(0, 4)} ${short(change)}`)
      .join('\n');
  while (one.chain.length < steps && tries < 200) {
    tries += 1;
    let sent: Json | null;
    let sort: 'add' | 'end' | 'again' | 'form' = 'add';
    if (one.chain.length > 1 && by.may(0.5)) {
      const at = by.one(one.chain);
      const change = at.change as unknown as Json;
      const parts =
        change.kind === 'changeSet' ? (change.patches as Json[]) : [];
      const member = parts.length ? by.below(parts.length + 1) : undefined;
      const part =
        member === undefined || member === parts.length
          ? parts.length
            ? null
            : change
          : parts[member]!;
      sent = {
        kind: 'declareLiveChange',
        of: at.id,
        ...(member !== undefined && member < parts.length && { member }),
      };
      sort = change.kind === 'declareLiveChange' ? 'again' : 'end';
      const form = part && by.may(0.35) ? another(by, part, one) : null;
      if (form) {
        sent.instead = form;
        sort = 'form';
      }
      if (by.may(0.5)) sent.old = by.one(['newOnly', 'whenEdited']);
    } else sent = added(by, one);
    if (!sent) continue;
    let said: string;
    try {
      said = one.save(sent);
    } catch (error) {
      throw new Error(
        `design ${String(seed)}: ${String((error as Error).stack)}\n${JSON.stringify(sent)}\nafter\n${story()}`,
        { cause: error },
      );
    }
    if (said !== 'live') {
      if (sort !== 'add') {
        assert.doesNotMatch(
          said,
          NO_WORDS,
          `design ${String(seed)}: ${said}\n${JSON.stringify(sent)}\nafter\n${story()}`,
        );
        if (process.env.LIVE_SHOW && said.includes(process.env.LIVE_SHOW))
          console.log(
            `~~ ${String(seed)} ${said}\n${JSON.stringify(sent)}\n${story()}`,
          );
        const words = said.replaceAll(/“[^”]*”/gu, '“…”');
        refused.set(words, (refused.get(words) ?? 0) + 1);
      }
      continue;
    }
    if (sort === 'end') endings += 1;
    if (sort === 'again') endingsOfEndings += 1;
    if (sort === 'form') forms += 1;
    try {
      const simply = one.simply();
      same(
        'a person would say',
        asSeen(one.design(), simply),
        asSeen(simply, one.design()),
      );
      same('our next version', pretty(one.upgraded()), pretty(one.stored()));
    } catch (error) {
      throw new Error(
        `design ${String(seed)}, step ${String(one.chain.length)}: ${String((error as Error).message).slice(0, 3_000)}\nafter\n${story()}`,
        { cause: error },
      );
    }
  }
  each?.(one);
  return {
    live: one.chain.length,
    endings,
    endingsOfEndings,
    forms,
    refused,
  };
}

/** Fifty of the 300 designs; the parts run beside each other. */
export function assertByChance(part: number): void {
  const all = Array.from({ length: 50 }, (_, index) =>
    byChance((part - 1) * 50 + index),
  );
  const sum = (of: 'live' | 'endings' | 'endingsOfEndings' | 'forms') =>
    all.reduce((total, one) => total + one[of], 0);
  assert.ok(all.every(({ live }) => live >= 5));
  // Nothing is proved by designs in which hardly anything ends.
  assert.ok(sum('endings') >= 60, `${String(sum('endings'))} endings`);
  assert.ok(sum('endingsOfEndings') >= 25);
  assert.ok(sum('forms') >= 8);
}
