/**
 * OUTSIDE-1-A2: the made-up company of OUTSIDE-1-A1, whose Zibbets have actions
 * that ask things nobody chose: by a seed, so that a design that finds a fault
 * can be made again. Every kind that needs no engine stands in each design, with
 * and without "asked only when".
 */
import type { NeedKind } from '../../packages/canonical-model/src/step-needs.js';
import {
  allOf,
  asks,
  compares,
  DEAR,
  field,
  GADGET,
  HIRED,
  LINES,
  money,
  NOTE,
  NS,
  own,
  PLONK,
  PLONK_IS_AGREED,
  PLONK_NAMED,
  QUILLON,
  relation,
  someLine,
  text,
  today,
  TOTAL_ABOVE,
  ZIBBET,
  ZIBBET_DESIGN,
} from './asked-when-design.js';

/** mulberry32: small, and the same everywhere. */
export function dice(seed: number) {
  let at = seed >>> 0;
  const next = () => {
    at = (at + 0x6d2b79f5) >>> 0;
    let t = Math.imul(at ^ (at >>> 15), 1 | at);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
  const upTo = (most: number) => Math.floor(next() * most);
  const one = <T>(of: readonly T[]): T => of[upTo(of.length)]!;
  const shuffled = <T>(of: readonly T[]): T[] => {
    const all = [...of];
    for (let k = all.length - 1; k > 0; k -= 1) {
      const to = upTo(k + 1);
      [all[k], all[to]] = [all[to]!, all[k]!];
    }
    return all;
  };
  return { next, upTo, one, shuffled };
}
export type Dice = ReturnType<typeof dice>;

const PHOTO = field('custom_zibbet_photo');
const v6 = { schemaVersion: 'v6' } as const;
/** What a Zibbet has beside the design of A1. */
export const MORE: readonly unknown[] = [
  { kind: 'addLink', entity: ZIBBET, label: 'Base', target: QUILLON },
  { kind: 'addLink', entity: QUILLON, label: 'Zibbet', target: ZIBBET },
  // A link that stays when its record is archived; no other rule rests on it.
  { kind: 'addLink', entity: ZIBBET, label: 'Spare', target: GADGET },
  {
    kind: 'declareKeptLinks',
    entity: GADGET,
    links: [relation('custom_zibbet_spare')],
  },
  {
    kind: 'changeSet',
    patches: [
      {
        kind: 'addDocumentField',
        schemaVersion: 'northstar.document-field/v1',
        type: 'files',
        entityId: ZIBBET,
        fieldId: PHOTO,
        label: 'Photo',
        maxCount: 5,
        required: false,
        allowedCategoryIds: [`${NS}:category.custom_zibbet_photo`],
      },
      {
        kind: 'addUploadCategory',
        schemaVersion: 'northstar.document-category/v1',
        categoryId: `${NS}:category.custom_zibbet_photo`,
        entityId: ZIBBET,
        fieldId: PHOTO,
        label: 'Any',
        contentTypes: ['image/jpeg'],
        maxBytes: 5_000_000,
        maxCount: 5,
        required: false,
        retentionClass: `${NS}:retention.standard`,
        visibility: 'internal',
        documentExpiryDate: null,
      },
    ],
  },
];

/** Everything an action can ask of a Zibbet with no engine beside it, by the
 * kind the reader gives it. */
export const PLAIN: Readonly<
  Partial<Record<NeedKind, readonly (readonly [object, object?])[]>>
> = {
  textGiven: [
    [NOTE],
    [{ kind: 'textGiven', field: field('custom_zibbet_reason') }],
    [{ kind: 'numberGiven', field: field('custom_zibbet_fee') }],
  ],
  filledWhen: [
    [PLONK_NAMED],
    [
      {
        kind: 'whenThen',
        when: {
          kind: 'field',
          field: field('custom_zibbet_fee'),
          is: 'filled',
        },
        then: {
          kind: 'field',
          field: field('custom_zibbet_note'),
          is: 'filled',
        },
      },
    ],
  ],
  whenThen: [
    [
      {
        kind: 'whenThen',
        when: {
          kind: 'link',
          link: relation('custom_zibbet_base'),
          is: 'filled',
        },
        then: {
          kind: 'linkedStage',
          link: relation('custom_zibbet_plonk'),
          stages: [`${NS}:state.custom_plonk_agreed`],
        },
      },
    ],
  ],
  filesGiven: [[{ kind: 'filesGiven', field: PHOTO }]],
  hasLine: [[{ kind: 'hasLine', lines: LINES }]],
  linesIn: [
    [
      {
        kind: 'linesIn',
        lines: LINES,
        field: field('custom_zibbet_lines_way'),
        answers: ['Hired'],
        whenNone: 'allow',
      },
    ],
  ],
  linkedStage: [
    [
      {
        kind: 'linkedIn',
        link: relation('custom_zibbet_plonk'),
        states: ['Agreed'],
      },
    ],
  ],
  linkedIn: [
    [
      {
        kind: 'linkedIn',
        link: relation('custom_zibbet_base'),
        states: ['Open'],
        whenEmpty: 'allow',
      },
    ],
  ],
  linkedHereIn: [
    [
      {
        kind: 'linkedHereIn',
        link: relation('custom_quillon_zibbet'),
        states: ['Open'],
        whenNone: 'allow',
      },
    ],
  ],
  wordsAgreed: [
    [
      {
        kind: 'wordsAgreed',
        title: 'House rule',
        text: 'Whoever sends it has looked at each of its lines.',
        locale: 'en-CA',
      },
    ],
  ],
  unchangedFor: [[{ kind: 'unchangedFor', field: 'Reason', days: 3 }]],
  linkedHas: [
    [
      {
        kind: 'linkedHas',
        named: relation('custom_quillon_zibbet'),
        states: ['Open'],
      },
    ],
  ],
  linkedActive: [
    [{ kind: 'linkedActive', link: relation('custom_zibbet_spare') }],
  ],
  linksAgree: [
    [
      {
        kind: 'linksAgree',
        link: relation('custom_zibbet_base'),
        theirs: relation('custom_quillon_plonk'),
        own: relation('custom_zibbet_plonk'),
      },
    ],
  ],
  noOther: [
    [
      {
        kind: 'noOther',
        same: [field('custom_zibbet_name')],
        states: ['Draft'],
      },
    ],
  ],
};
export const PLAIN_KINDS = Object.keys(PLAIN) as NeedKind[];

/** A condition nobody chose. */
export function someWhen({ one, next }: Dice, deep = 0): object {
  if (deep < 2 && next() < 0.35) {
    const terms = [
      someWhen({ one, next } as Dice, deep + 1),
      someWhen({ one, next } as Dice, deep + 1),
    ];
    return next() < 0.5 ? allOf(...terms) : { ...allOf(...terms), kind: 'any' };
  }
  const is = one(['greaterThan', 'lessThan', 'greaterThanOrEqual']);
  return one([
    () => TOTAL_ABOVE(one(['0', '10', '1000'])),
    () => compares(own('custom_zibbet_fee'), is, money('100')),
    () => compares(own('custom_zibbet_back_on'), 'lessThan', today(7)),
    () => DEAR(),
    () => someLine(HIRED),
    () => PLONK_IS_AGREED,
    () => ({ kind: 'required', ...v6, operand: own('custom_zibbet_note') }),
    () => compares(own('custom_zibbet_name'), 'equal', text('Same')),
  ])();
}

const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];
/** The actions of a design, each into a stage of its own. */
export const ACTIONS = LETTERS.map((one) => `Try ${one}`);
export const actionOf = (action: string) =>
  `custom_zibbet_action_${action.toLowerCase().replace(' ', '_')}`;

/** One design by its seed: the actions, and what each of them asks. */
export function randomDesign(d: Dice, most = 6): readonly unknown[] {
  const asked = ACTIONS.map(() => new Set<string>());
  const rules: object[] = [];
  const put = (kind: NeedKind, when: boolean) => {
    for (const k of d.shuffled(ACTIONS.map((_, at) => at))) {
      const [requires] = d.one(PLAIN[kind]!);
      const same = kind === 'textGiven' ? JSON.stringify(requires) : kind;
      if (asked[k]!.has(same) || asked[k]!.size >= most) continue;
      asked[k]!.add(same);
      rules.push(
        asks(requires, when ? someWhen(d) : undefined, { action: ACTIONS[k]! }),
      );
      return;
    }
  };
  for (const kind of d.shuffled(PLAIN_KINDS)) {
    put(kind, false);
    put(kind, true);
  }
  return [
    ...ZIBBET_DESIGN,
    ...MORE,
    {
      kind: 'extendLifecycle',
      entity: ZIBBET,
      states: LETTERS.map((one) => ({ label: `Tried ${one}` })),
      transitions: ACTIONS.map((label, k) => ({
        label,
        from: 'Draft',
        to: `Tried ${LETTERS[k]!}`,
      })),
    },
    ...rules,
  ];
}
export { PHOTO, PLONK };
