/**
 * LEARN-1 S1: the role guide page at `/?guide` and `/?guide=<roleKey>`.
 *
 * A pure render of the guide document `openRoleGuide` decided on
 * (`packages/customization/src/learn-guide.ts`): read-only, no form, no
 * script. Generic blocks only -- a role list, a "What changed" list, a places
 * list, one block per record type and one numbered list per task -- built the
 * same way for every module. The digest footer names the exact bytes.
 */
import type {
  GuideDocument,
  RoleGuideOutcome,
} from '../../../packages/customization/src/learn-guide.js';
import { guideTourHref } from './guide-tour.js';
import { escapeHtml } from './html.js';
import { FONT_STYLESHEET_HREF } from './surface-assets.js';

export const ROLE_GUIDE_HREF = '/?guide';

export interface RoleGuidePage {
  readonly html: string;
  readonly statusCode: number;
}

export function renderRoleGuidePage(
  outcome: RoleGuideOutcome,
  stylesheetHref = '',
): RoleGuidePage {
  const roles = roleList(outcome.roles);
  if (outcome.kind === 'list')
    return page(
      'Guides',
      heading('Guides for your roles') +
        (outcome.roles.length
          ? `<p>Pick a role to see what it can do in this app.</p>${roles}`
          : '<p role="status">There is no guide you can open: you hold no role in this app yet.</p>'),
      stylesheetHref,
    );
  if (outcome.kind === 'refused')
    return page(
      'Guide unavailable',
      heading('Guide unavailable') +
        `<p role="alert">You can open the guide of a role you hold, or of a role whose access you already have.</p>${roles}`,
      stylesheetHref,
      403,
    );
  const document = outcome.guide.document;
  return page(
    `${document.role.label} guide`,
    heading(`${document.role.label} guide`) +
      (outcome.pendingRoleUpdate
        ? '<p role="status" data-guide-pending-role>Your access to this role is pending an update: an owner must confirm the new version before these steps match what you can do.</p>'
        : '') +
      '<p>This guide is built from the app your company runs today. It lists only what this role can see and do. Your company memberships decide where the role applies, not what it can do.</p>' +
      changes(document) +
      places(document) +
      recordTypes(document) +
      tasks(document) +
      `<footer class="guide-footer"><p>Release <code>${escapeHtml(document.releaseRoot.slice(0, 12))}</code> · role version <code>${escapeHtml(document.role.version)}</code> · guide digest <code data-guide-digest>${escapeHtml(outcome.guide.digest)}</code></p>${roles}</footer>`,
    stylesheetHref,
    200,
    `data-guide-role="${escapeHtml(document.role.roleKey)}"`,
  );
}

function changes(document: GuideDocument): string {
  const body = document.changes.firstRelease
    ? '<p>This is the first release.</p>'
    : document.changes.lines.length
      ? list(document.changes.lines)
      : '<p>Nothing this role uses changed in this release.</p>';
  return section('guide-changes', 'What changed since the last release', body);
}

function places(document: GuideDocument): string {
  if (!document.places.length)
    return section(
      'guide-places',
      'Where things are',
      '<p>This role has no lists or task screens of its own.</p>',
    );
  const groups = new Map<string, string[]>();
  for (const place of document.places)
    groups.set(place.moduleLabel, [
      ...(groups.get(place.moduleLabel) ?? []),
      `<li data-guide-surface="${escapeHtml(place.surfaceId)}">${escapeHtml(place.label)}</li>`,
    ]);
  return section(
    'guide-places',
    'Where things are',
    [...groups]
      .map(
        ([module, items]) =>
          `<h3>${escapeHtml(module)}</h3><ul>${items.join('')}</ul>`,
      )
      .join(''),
  );
}

function recordTypes(document: GuideDocument): string {
  const titles = new Map(document.tasks.map((task) => [task.taskId, task]));
  return section(
    'guide-records',
    'Records you work with',
    document.recordTypes
      .map(
        (record) =>
          `<article data-guide-record="${escapeHtml(record.entityId)}"><h3>${escapeHtml(record.label)}</h3>` +
          (record.lifecycle
            ? `<p>Moves through: ${escapeHtml(record.lifecycle)}.</p>`
            : '') +
          (record.fields.length
            ? `<p>Fields: ${record.fields
                .map(
                  (field) =>
                    escapeHtml(field.label) +
                    (field.required ? ' (required)' : '') +
                    (field.classified
                      ? ' (values may be hidden from you)'
                      : ''),
                )
                .join(', ')}.</p>`
            : '') +
          (record.taskIds.length
            ? `<p>You can: ${record.taskIds
                .map((id) => {
                  const task = titles.get(id);
                  return task
                    ? `<a href="#${escapeHtml(anchorOf(id))}">${escapeHtml(task.title)}</a>`
                    : '';
                })
                .join(', ')}.</p>`
            : '<p>You can look these up; you cannot change them.</p>') +
          '</article>',
      )
      .join('') || '<p>This role reads no records.</p>',
  );
}

function tasks(document: GuideDocument): string {
  return section(
    'guide-tasks',
    'Step by step',
    document.tasks
      .map(
        (task) =>
          `<article id="${escapeHtml(anchorOf(task.taskId))}" data-guide-task="${escapeHtml(task.taskId)}"><h3>${escapeHtml(task.title)}</h3><p><a class="secondary-action" data-guide-show-me href="${escapeHtml(guideTourHref({ roleKey: document.role.roleKey, taskId: task.taskId, step: 0 }))}">Show me</a></p><ol>${task.steps
            .map(
              (step) =>
                `<li data-guide-step="${escapeHtml(step.stepId)}">${escapeHtml(step.text)}</li>`,
            )
            .join('')}</ol></article>`,
      )
      .join('') || '<p>This role has no actions to take.</p>',
  );
}

function roleList(
  roles: readonly { roleKey: string; label: string }[],
): string {
  return roles.length
    ? `<nav aria-label="Role guides"><ul>${roles
        .map(
          (role) =>
            `<li><a href="${ROLE_GUIDE_HREF}=${encodeURIComponent(role.roleKey)}">${escapeHtml(role.label)}</a></li>`,
        )
        .join('')}</ul></nav>`
    : '';
}

function anchorOf(taskId: string): string {
  return `task-${taskId.replaceAll(/[^A-Za-z0-9_-]/gu, '-')}`;
}

function section(name: string, title: string, body: string): string {
  return `<section class="guide-section" data-${name}><h2>${escapeHtml(title)}</h2>${body}</section>`;
}

function list(lines: readonly string[]): string {
  return `<ul>${lines.map((line) => `<li>${escapeHtml(line)}</li>`).join('')}</ul>`;
}

function heading(title: string): string {
  return `<header class="surface-heading"><a class="secondary-action" href="/">Back to the application</a><div><h1>${escapeHtml(title)}</h1></div></header>`;
}

function page(
  title: string,
  body: string,
  stylesheetHref: string,
  statusCode = 200,
  attributes = '',
): RoleGuidePage {
  const stylesheet = stylesheetHref
    ? `<link rel="stylesheet" href="${FONT_STYLESHEET_HREF}"><link rel="stylesheet" href="${escapeHtml(stylesheetHref)}">`
    : '';
  return Object.freeze({
    html: `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)} · 2rain</title>${stylesheet}</head><body class="standalone guide-page"><main data-role-guide ${attributes}>${body}</main></body></html>`,
    statusCode,
  });
}
