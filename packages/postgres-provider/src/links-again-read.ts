/**
 * The reading half of `links-again-source.ts`. The database judges each link as
 * the sender may send it, and holds the record while it does, so this is a step
 * of its own before the list's read-only snapshot (`prepare`).
 */
import {
  LINK_STATES,
  LINKS,
  LINKS_LIMIT,
  LINKS_PROVIDER,
  linksPartId,
} from '../../canonical-model/src/links-again-source.js';
import { trustedContextForRequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import {
  registerEngineSourceReader,
  type EngineRelation,
} from './engine-source-reads.js';
import { withTrustedRequestTransaction } from './request-context.js';
import { documentDefinition } from './document-attachments.js';

interface Ended {
  readonly grant_id: string;
  /** Null: settled since, it only moves the page on. */
  readonly record_id: string | null;
  readonly record_label: string;
  readonly recipient: string;
  readonly definition_id: string;
  readonly label: string;
  readonly version_id: string | null;
  readonly lapsed: string | null;
  readonly again: string | null;
}
const PAGE = 50;

/** The day `platform.contact_day` wrote out, as a day again. */
const dayOf = (said: string | null): string | null => {
  const at = said === null ? NaN : Date.parse(`${said} UTC`);
  return Number.isFinite(at) ? new Date(at).toISOString().slice(0, 10) : null;
};

registerEngineSourceReader({
  provider: LINKS_PROVIDER,
  prepare: async ({ view, company, pool, partIds, remaining }) => {
    const entities = new Set(
      documentDefinition(view)?.customerLinks?.map(({ entityId }) => entityId),
    );
    const rows: Extract<EngineRelation, { kind: 'rows' }>['rows'][number][] =
      [];
    for (const entityId of entities) {
      if (!partIds.includes(linksPartId(entityId))) continue;
      for (let after: string | null = null, more = true; more;) {
        if (rows.length > LINKS_LIMIT || remaining() <= 1)
          return { kind: 'tooMany' };
        const page: readonly Ended[] = await withTrustedRequestTransaction(
          pool,
          trustedContextForRequestRuntimeView(view),
          async (client) =>
            (
              await client.query<Ended>(
                'SELECT * FROM platform.contact_links_ended($1,$2,$3)',
                [company, entityId, after],
              )
            ).rows,
        );
        for (const link of page) {
          if (link.record_id === null) continue;
          rows.push({
            rowId: link.grant_id,
            values: {
              [LINKS.record]: `${entityId} ${link.record_id}`,
              [LINKS.title]: link.record_label,
              [LINKS.recipient]: link.recipient,
              [LINKS.paper]: link.label,
              [LINKS.state]: link.version_id
                ? LINK_STATES.send
                : LINK_STATES.changed,
              [LINKS.lapsed]: dayOf(link.lapsed),
              [LINKS.again]: dayOf(link.again),
              [LINKS.send]:
                link.version_id &&
                `/customer-links#${new URLSearchParams({
                  company,
                  record: link.record_id,
                  definition: link.definition_id,
                  action: 'issue',
                  version: link.version_id,
                }).toString()}`,
            },
          });
        }
        after = page.at(-1)?.grant_id ?? null;
        more = page.length === PAGE;
      }
    }
    return { kind: 'rows', rows };
  },
});
