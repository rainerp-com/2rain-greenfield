import { CanonicalIdSchema } from '@north-star/canonical-model';
import { escapeHtml } from './html.js';

/**
 * APPROVAL-FORM-1: the approval of a move, on the signed-in Customize page.
 * The provider rebuilds and checks the change on every request; this file
 * carries only the person's choice, what the provider shows of it and its
 * save token.
 */

/** What a staff member submits. Never a change, grant or actor. */
export interface StaffApprovalChoice {
  readonly entity: string;
  readonly action: string;
  readonly required: boolean;
  /** Absent: anyone who may approve. */
  readonly roleKey?: string;
  readonly requesterMayDecide: boolean;
}

export interface StaffApprovalOffer {
  readonly types: readonly {
    readonly entity: string;
    readonly label: string;
    readonly moves: readonly {
      readonly action: string;
      readonly approval?: {
        readonly roleKey?: string;
        readonly requesterMayDecide: boolean;
      };
    }[];
  }[];
  readonly roles: readonly {
    readonly roleKey: string;
    readonly label: string;
  }[];
}

export type StaffApprovalResult = StaffApprovalOffer &
  (
    | { readonly status: 'ready'; readonly saved?: StaffApprovalChoice }
    | {
        readonly status: 'invalid';
        readonly refusal: {
          readonly field: 'move' | 'approver';
          readonly message: string;
        };
      }
    | {
        readonly status: 'preview';
        /** The settings the change stores, read back from the change. */
        readonly stored: StaffApprovalChoice;
        readonly sentences: readonly string[];
        readonly draft: {
          readonly token: string;
          save(token: string): Promise<
            | 'stale'
            | 'refused'
            | {
                readonly status: 'saved' | 'reused';
                readonly withheld: string;
              }
          >;
        };
      }
  );

/** What the Builder renders. */
export interface StaffApprovalScreen extends StaffApprovalOffer {
  readonly request?: StaffApprovalChoice;
  /** The author's newest saved approval draft: prefill only. */
  readonly saved?: StaffApprovalChoice;
  readonly refusal?: {
    readonly field: 'move' | 'approver';
    readonly message: string;
  };
  readonly sentences?: readonly string[];
  readonly offer?: string;
}

/** The form's own controls, beside previewBase and previewLabel. */
export const STAFF_APPROVAL_CONTROLS = [
  'previewApprovalMove',
  'previewApprovalNeed',
  'previewApprovalRole',
  'previewApprovalAsker',
] as const;

/** Undefined: another form. Null: not a form this page renders. */
export function previewApproval(
  form: Readonly<Record<string, string>>,
): StaffApprovalChoice | null | undefined {
  if (!STAFF_APPROVAL_CONTROLS.some((name) => Object.hasOwn(form, name)))
    return undefined;
  const move = form.previewApprovalMove ?? '';
  const at = move.indexOf('|');
  const entity = move.slice(0, at);
  const action = move.slice(at + 1);
  const need = form.previewApprovalNeed;
  const roleKey = form.previewApprovalRole;
  const asker = form.previewApprovalAsker;
  if (
    at < 1 ||
    !entity.includes(':entity.') ||
    !CanonicalIdSchema.safeParse(entity).success ||
    !action.trim() ||
    action.length > 200 ||
    (need !== 'yes' && need !== 'no') ||
    roleKey === undefined ||
    roleKey.length > 64 ||
    (asker !== undefined && asker !== 'yes')
  )
    return null;
  // Who approves says nothing about a move that needs no approval.
  const required = need === 'yes';
  return {
    entity,
    action,
    required,
    ...(required && roleKey && { roleKey }),
    requesterMayDecide: required && asker === 'yes',
  };
}

export function sameApproval(
  a: StaffApprovalChoice,
  b: StaffApprovalChoice,
): boolean {
  return (
    a.entity === b.entity &&
    a.action === b.action &&
    a.required === b.required &&
    a.roleKey === b.roleKey &&
    a.requesterMayDecide === b.requesterMayDecide
  );
}

const ANYONE = 'Anyone who may approve it';
const moveValue = ({ entity, action }: StaffApprovalChoice) =>
  `${entity}|${action}`;

function hiddenChoice(base: string, choice: StaffApprovalChoice): string {
  const hidden = (name: string, value: string) =>
    `<input type="hidden" name="${name}" value="${escapeHtml(value)}">`;
  return (
    hidden('previewBase', base) +
    hidden('previewLabel', 'Approval of a move') +
    hidden('previewApprovalMove', moveValue(choice)) +
    hidden('previewApprovalNeed', choice.required ? 'yes' : 'no') +
    hidden('previewApprovalRole', choice.roleKey ?? '') +
    (choice.requesterMayDecide ? hidden('previewApprovalAsker', 'yes') : '')
  );
}

/** The form: which move, whether it needs an approval, who approves. */
export function approvalForm(
  base: string,
  screen: StaffApprovalScreen,
): string {
  const filled = screen.request ?? screen.saved;
  const option = (value: string, label: string, chosen: boolean) =>
    `<option value="${escapeHtml(value)}"${chosen ? ' selected' : ''}>${escapeHtml(label)}</option>`;
  const roleLabel = (key: string) =>
    screen.roles.find(({ roleKey }) => roleKey === key)?.label ?? key;
  const now = (
    approval:
      | { readonly roleKey?: string; readonly requesterMayDecide: boolean }
      | undefined,
  ) =>
    approval
      ? ` (approved by ${approval.roleKey === undefined ? 'anyone who may' : roleLabel(approval.roleKey)}${approval.requesterMayDecide ? ', the asker too' : ''})`
      : '';
  const refusal = (field: 'move' | 'approver') =>
    screen.refusal?.field === field
      ? `<p role="alert" id="approval-refusal" data-approval-refusal="${field}">${escapeHtml(screen.refusal.message)}</p>`
      : '';
  const described = (field: 'move' | 'approver') =>
    screen.refusal?.field === field
      ? ' aria-invalid="true" aria-describedby="approval-refusal"'
      : '';
  const need = (value: 'yes' | 'no', label: string) =>
    `<label><input type="radio" name="previewApprovalNeed" value="${value}"${(filled?.required ?? true) === (value === 'yes') ? ' checked' : ''}> ${label}</label>`;
  return (
    (screen.saved && !screen.request
      ? '<p>Your saved approval draft is filled in. Preview it to check it again.</p>'
      : '') +
    `<form method="post"><input type="hidden" name="previewBase" value="${escapeHtml(base)}">` +
    '<input type="hidden" name="previewLabel" value="Approval of a move">' +
    `<label>Move<select name="previewApprovalMove" required${described('move')}><option value="">Choose a move</option>` +
    screen.types
      .map(
        (type) =>
          `<optgroup label="${escapeHtml(type.label)}">${type.moves
            .map((move) => {
              const value = `${type.entity}|${move.action}`;
              return option(
                value,
                `${type.label}: ${move.action}${now(move.approval)}`,
                !!filled && moveValue(filled) === value,
              );
            })
            .join('')}</optgroup>`,
      )
      .join('') +
    `</select></label>${refusal('move')}` +
    `<fieldset><legend>Before the move runs</legend>${need('yes', 'It needs an approval')}${need('no', 'It needs no approval')}</fieldset>` +
    `<label>Who approves<select name="previewApprovalRole"${described('approver')}>` +
    option('', ANYONE, filled?.roleKey === undefined) +
    screen.roles
      .map(({ roleKey, label }) =>
        option(roleKey, label, filled?.roleKey === roleKey),
      )
      .join('') +
    `</select></label>${refusal('approver')}` +
    '<p>To name a staff role, do it in three steps, each made live before the next: put the approval on, add its Approve permission and the permission to read the record to the role, then name the role here.</p>' +
    `<label><input type="checkbox" name="previewApprovalAsker" value="yes"${filled?.requesterMayDecide ? ' checked' : ''}> The person who asks may also decide</label>` +
    '<p>On a move that already needs an approval, choose another role to change only who approves. To change anything else, take the approval off first.</p>' +
    '<button type="submit">Preview approval</button></form>'
  );
}

/** One Customize slot while an approval is previewed; undefined: not ours. */
export function renderApprovalSlot(
  slot: string,
  base: string,
  screen: StaffApprovalScreen,
): string | undefined {
  const { request } = screen;
  if (!request) return undefined;
  const terms = (screen.sentences ?? [])
    .map((sentence) => `<p>${escapeHtml(sentence)}</p>`)
    .join('');
  switch (slot) {
    case 'selection':
      return terms
        ? `<section class="panel"><h2>Approval of a move</h2>${terms}</section>`
        : '';
    case 'properties':
      return (
        '<aside class="panel"><h2>Approval of a move</h2>' +
        approvalForm(base, screen) +
        (screen.offer && terms
          ? `<form method="post">${hiddenChoice(base, request)}<input type="hidden" name="previewSave" value="${escapeHtml(screen.offer)}">${terms}<button type="submit">Save draft</button></form>`
          : '') +
        '</aside>'
      );
    case 'publishDiff':
      return terms
        ? `<section class="panel"><h2>Proposed change</h2>${terms}</section>`
        : '';
    default:
      return undefined;
  }
}
