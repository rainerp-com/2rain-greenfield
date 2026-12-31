/** MAIL-2: the lists of the mail as people read and press them, by HTTP. */
import type { StepEngineKind } from '../../packages/canonical-model/src/step-catalog.js';
import { COMPANY } from '../agent/agent-world.js';
import type { EmailWorld } from './document-email-world.js';
import { engineForm, engineHttp } from './engine-press.js';
import { readSourceView } from './source-lists.js';

export const MANAGER = { cookie: 'northstar-demo-actor=manager' };
/** Works in the company and does not own it. */
export const BUYER = { cookie: 'northstar-demo-actor=buyer' };
export const words = (html: string) =>
  html
    .replaceAll(/<(script|style)[\s\S]*?<\/\1>/gu, ' ')
    .replaceAll(/<[^>]+>/gu, ' ')
    .replaceAll(/\s+/gu, ' ');

interface Surfaces {
  readonly surfaces: readonly {
    readonly surfaceId: string;
    readonly dataSourceQueryId: string;
    readonly popupActions?: readonly {
      readonly revision: {
        readonly actionId: string;
        readonly target: { readonly action?: string };
      };
    }[];
  }[];
}
interface Queries {
  readonly queries: readonly {
    readonly queryId: string;
    readonly legalEntityScope: {
      readonly operand: { readonly parameterId: string };
    };
  }[];
}

export function mailPress(w: EmailWorld) {
  const surfaceOf = (list: string) =>
    w.runtime.entry.run({ headers: MANAGER }, (seen) => {
      const surface = (
        seen.projections.surface.payload as unknown as Surfaces
      ).surfaces.find(({ surfaceId }) => surfaceId === list)!;
      const query = (
        seen.projections.query.payload as unknown as Queries
      ).queries.find(({ queryId }) => queryId === surface.dataSourceQueryId)!;
      return Promise.resolve({
        surface,
        parameter: query.legalEntityScope.operand.parameterId,
      });
    });
  return {
    rows: (
      list: string,
      headers: Record<string, string> = MANAGER,
      company: string = COMPANY,
      view = 'All',
    ) =>
      w.runtime.entry
        .run({ headers }, (seen) =>
          readSourceView(w.runtime.queryGateway, seen, list, view, company),
        )
        .then(({ rows }) => rows),
    async path(list: string, company: string = COMPANY) {
      const { parameter } = await surfaceOf(list);
      return `/?${new URLSearchParams({ surface: list, [parameter]: company }).toString()}`;
    },
    async page(
      list: string,
      headers: Record<string, string> = MANAGER,
      company: string = COMPANY,
    ) {
      const answer = await fetch(
        w.app.baseUrl + (await this.path(list, company)),
        { headers },
      );
      return { status: answer.status, html: await answer.text() };
    },
    /** The form, the review and the yes, as a browser sends them. */
    async press(
      list: string,
      action: StepEngineKind,
      typed: Readonly<Record<string, string>> = {},
      rowId?: string,
      headers = MANAGER,
    ) {
      const http = engineHttp(w.app.baseUrl, headers);
      const path = await this.path(list);
      const { surface } = await surfaceOf(list);
      const { actionId } = surface.popupActions!.find(
        ({ revision }) => revision.target.action === action,
      )!.revision;
      const review = await http.review(path, actionId, typed, rowId);
      const form = engineForm(review.html, 'review');
      const done = form.stepDigest ? await http.post(path, form) : review;
      return {
        review,
        done,
        asked: words(review.html),
        says: words(done.html),
      };
    },
  };
}
