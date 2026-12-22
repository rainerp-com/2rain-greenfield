import assert from 'node:assert/strict';
import { csrf } from '../../apps/api/src/staff-protocol.js';
import type { MintedUuid } from '../../packages/platform-runtime/src/index.js';
import type { BrowserStaffFixture } from './staff-browser-fixture.js';
import type { planningSession } from './staff-planning-session.js';
import { field } from './staff-preview-client.js';

const ns = 'northstar.app:';
const SET = '/?customize=design-set';

/** The words of an escaped page. */
export const unescape = (html: string) =>
  html
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&amp;', '&');

/** STAFF-PUBLISH-SET-1: the served forms a person uses, posted as a page does. */
export function designSetSteps(
  { pool }: BrowserStaffFixture,
  {
    visit,
    builder,
    handle,
  }: Pick<
    Awaited<ReturnType<typeof planningSession>>,
    'visit' | 'builder' | 'handle'
  >,
) {
  /** Saves a record type with lines on the Builder; its saved change. */
  const save = async (
    label: string,
    lines: string,
    options: { on?: string; header?: string } = {},
  ) => {
    const page = builder + (options.on ? '&on=' + options.on : '');
    const opened = await visit(page);
    assert.equal(opened.status, 200, 'the Builder did not open: ' + page);
    const form = new URLSearchParams({
      _csrf: csrf(handle),
      previewBase: field(opened.html, 'previewBase'),
      previewLines: lines,
      previewValue: 'Requested',
      previewType: 'exactDecimal',
      previewLabel: label,
      previewHeaderLink: options.header ?? ns + 'entity.party',
      previewHeaderLinkLabel: options.header ? 'Source' : 'Customer',
    });
    const shown = await visit(page, form);
    assert.equal(shown.status, 200, label + ' was not previewed');
    form.set('previewSave', field(shown.html, 'previewSave'));
    const saved = await visit(page, form);
    assert.equal(saved.status, 200, label + ' was not saved');
    return field(saved.html, 'previewReview').split('.')[0]!;
  };
  /** Presses Review together on these designs, then (maybe) Send. */
  const together = async (
    ids: readonly string[],
    token?: string,
    as = visit,
    asHandle = handle,
  ) => {
    const form = new URLSearchParams({
      _csrf: csrf(asHandle),
      designSetBack: builder,
      ...(token && { designSetToken: token }),
    });
    for (const id of ids) form.set('design.' + id, 'yes');
    return as(SET, form);
  };
  const requests = async (patch: string) =>
    (
      await pool.query<{
        status: string;
        refusal_code: string | null;
        preparation_id: MintedUuid | null;
      }>(
        `SELECT status, refusal_code, preparation_id FROM platform.staff_customize_review_requests
          WHERE patch_id=$1 ORDER BY requested_at`,
        [patch],
      )
    ).rows;

  return { save, together, requests };
}
