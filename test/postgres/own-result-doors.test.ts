// postgres-suite: postgres-635 (estimate 150 s)
/**
 * ONE-SHOP-ROLE-1: every door of the application, over the wire, with the session
 * of a person who may read the result of North alone. Whoever keeps the books walks
 * the application first; then he knocks at each of the same addresses.
 */
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import { createSurfaceRuntimeServer } from '../../apps/web/src/app-server.js';
import { OperationsAgentSession } from '../../packages/operations-agent/src/index.js';
import {
  FEES_BY_SHOP,
  ownResults,
  withFeesByShop,
  withManagers,
} from '../helpers/own-result-world.js';
import {
  BILL_SHOP,
  JOURNAL_LINE_SHOP,
  NS,
  withResultMarks,
} from '../helpers/result-marks-world.js';
import { PERIOD, reportOf, STATEMENT } from '../helpers/result-report-world.js';

const text = (html: string) =>
  html
    .replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/gu, ' ')
    .replaceAll(/<[^>]*>/gu, ' ')
    .replaceAll(/(\d),(?=\d{3})/gu, '$1');
/** Without the IDs and the moment it was read, whose digits are chance. */
const noIds = (said: string) =>
  said.replaceAll(
    /[0-9a-f]{8}-[0-9a-f-]{27}|\b[0-9a-f]{64}\b|T\d\d:\d\d:\d\d\.\d+/gu,
    '#',
  );
/** What each figure would tell him: another shop, not marked, or the whole. */
const FOREIGN = {
  'the name of another shop': /South/u,
  'the income of another shop': /\b777\.00/u,
  'the cost of another shop': /\b433\.00/u,
  'what is not marked': /\b51\.00|\b12\.13/u,
  'the income of the company': /\b5828\.00/u,
  'the cost of the company': /\b3645\.13/u,
  'the result of the company': /\b2182\.87/u,
  // Cash: 3,633.00 paid by hand and 12.13 by the bank.
  'the bank account': /\b3645\.13|\b3633\.00/u,
};

test(
  'no door of the application tells him another shop, the company, its bank or its balance sheet',
  { timeout: 900_000 },
  async (t) => {
    await withResultMarks(
      'own-result-doors',
      'lines',
      async (w) => {
        const r = await reportOf(w);
        const o = await ownResults(w);
        const owner = await w.company();
        const id: Record<string, string> = {};
        for (const [code, kind] of [
          ['1000', 'cash'],
          ['6000', 'expense'],
          ['6500', 'bank_fees'],
        ] as const)
          id[code] = await r.accountOf(owner, code, kind);
        const [North, South] = [
          await w.shop(owner, 'North'),
          await w.shop(owner, 'South'),
        ];
        for (const [amount, shop] of [
          ['5000', North],
          ['777', South],
          ['51', undefined],
        ] as const) {
          const paper = await w.document(
            'fee_note',
            owner,
            '2025-01-10',
            [{ amount }],
            undefined,
            undefined,
            shop ? { [BILL_SHOP]: shop } : {},
          );
          await paper.issue(amount);
        }
        await (
          await w.journal(owner, [
            ['6000', 'debit', '3200', { [JOURNAL_LINE_SHOP]: North }],
            ['6000', 'debit', '433', { [JOURNAL_LINE_SHOP]: South }],
            ['1000', 'credit', '3633'],
          ])
        ).post();
        await r.book(owner, 'bank.fee', id['6500']!, id['1000']!, 1_213);
        await o.named(North);
        await o.give(owner);

        const server = createSurfaceRuntimeServer(w.app.entry, w.app as never, [
          { key: 'buyer', label: 'Ben' },
          { key: 'manager', label: 'Ana' },
        ]);
        await new Promise<void>((ready) =>
          server.listen(0, '127.0.0.1', ready),
        );
        const { port } = server.address() as AddressInfo;
        const get = async (actor: 'buyer' | 'manager', path: string) => {
          const answer = await fetch(
            `http://127.0.0.1:${String(port)}${path}`,
            {
              headers: { cookie: `northstar-demo-actor=${actor}` },
              redirect: 'manual',
            },
          );
          return { status: answer.status, body: await answer.text() };
        };
        try {
          // The company's own page, and every report of its books on it.
          const books = await o.run(
            (view) =>
              (
                view.projections.surface.payload as unknown as {
                  surfaces: {
                    surfaceId: string;
                    surfaceRole: string;
                    dataSourceQueryId?: string;
                  }[];
                }
              ).surfaces.find(
                (one) =>
                  one.surfaceRole === 'record' &&
                  one.dataSourceQueryId === `${NS}query.legal_entity_get`,
              )!.surfaceId,
          );
          const page = `/?surface=${encodeURIComponent(books)}&record=${owner}`;
          const period = `&inquiry.from=${PERIOD.from}&inquiry.asOf=${PERIOD.asOf}`;
          const report = (name: string) =>
            `${page}&inquiry=${encodeURIComponent(`${NS}query.bookkeeping_${name}`)}`;
          const reports = [
            `${report('income_statement')}${period}`,
            `${report('income_statement')}${period}&inquiry.by=shop`,
            `${report('balance_sheet')}&inquiry.asOf=${PERIOD.asOf}`,
            `${report('trial_balance')}&inquiry.asOf=${PERIOD.asOf}`,
            `${report('gl_detail')}${period}`,
          ];
          const paths = new Set([
            page,
            ...reports,
            '/',
            '/?home',
            '/?myTime',
            '/?recordApprovals',
            `/?openAccounts=receivable&company=${owner}&day=${PERIOD.asOf}`,
            `/?openAccounts=payable&company=${owner}&day=${PERIOD.asOf}`,
            `/?taxReport&company=${owner}`,
            '/?search=South',
            '/?q=South',
          ]);
          /** One address of each shape: the records in it do not matter. */
          const shape = (path: string) =>
            path.replaceAll(/[0-9a-f]{8}-[0-9a-f-]{27}/gu, '#');
          const known = new Set([...paths].map(shape));
          const told = new Map<string, Set<string>>();
          for (const path of paths) {
            const page = await get('manager', path);
            for (const [what, sign] of Object.entries(FOREIGN))
              if (sign.test(text(page.body)))
                told.set(what, (told.get(what) ?? new Set()).add(path));
            for (const [, href] of page.body.matchAll(/href="(\/\?[^"#]+)/gu)) {
              const next = href!.replaceAll('&amp;', '&');
              if (paths.size < 130 && !known.has(shape(next))) {
                known.add(shape(next));
                paths.add(next);
              }
            }
          }
          t.diagnostic(`${String(paths.size)} addresses`);
          await t.test(
            'the walk itself meets every one of these figures',
            () => {
              for (const what of Object.keys(FOREIGN))
                assert.ok(told.has(what), `nobody was ever told ${what}`);
            },
          );
          await t.test(
            'at the same addresses he reads none of them, nor in a refusal',
            async () => {
              const found: string[] = [];
              for (const path of paths) {
                const { body, status } = await get('buyer', path);
                assert.ok(status < 500, `${path} fails: ${String(status)}`);
                for (const [what, sign] of Object.entries(FOREIGN))
                  if (sign.test(text(body))) found.push(`${path}: ${what}`);
                // His own figures stand on his own page alone.
                if (/\b5000\.00|\b3200\.00/u.test(text(body)))
                  found.push(`${path}: a second place for his own`);
              }
              assert.deepEqual(found, [], 'a door tells him more than his own');
              const own = await get(
                'buyer',
                `/?myResult&company=${owner}&kind=shop&from=${PERIOD.from}&through=${PERIOD.asOf}`,
              );
              assert.match(text(own.body), /1800\.00/u);
            },
          );
          await t.test(
            'BATCH-281: a report of the papers, and the papers behind its figures, open for the one who keeps the books alone',
            async () => {
              const found = await o.run((view) => {
                const { surfaces } = view.projections.surface
                  .payload as unknown as {
                  surfaces: {
                    surfaceId: string;
                    label: string;
                    report?: unknown;
                    dataSourceQueryId: string;
                  }[];
                };
                return surfaces.find(
                  (one) => one.report && one.label === FEES_BY_SHOP,
                )!;
              });
              const address = `/?surface=${encodeURIComponent(found.surfaceId)}&${encodeURIComponent(
                `${found.dataSourceQueryId.replace(':query.', ':parameter.')}_legal_entity_scope`,
              )}=${owner}`;
              const books = await get('manager', address);
              assert.match(text(books.body), /South/u);
              const opened = /<a\b[^>]*href="([^"]+)"[^>]*>\s*777\.00/u
                .exec(books.body)?.[1]
                ?.replaceAll('&amp;', '&');
              assert.ok(opened, text(books.body).slice(-900));
              const behind = await get('manager', opened);
              assert.match(text(behind.body), /777\.00/u);
              for (const door of [address, opened]) {
                const his = await get('buyer', door);
                assert.ok(his.status < 500, String(his.status));
                assert.doesNotMatch(
                  noIds(text(his.body)),
                  /North|South|777|5000\.00|5828/u,
                  'a report opens for the one with the tick alone',
                );
              }
            },
          );
          await t.test('nor does the assistant he asks', async () => {
            const ask = async (actor: 'buyer' | 'manager') => {
              const assistant = new OperationsAgentSession({
                immediateEdits: new Set() as never,
                runtime: w.app as never,
                personHeaders: { cookie: `northstar-demo-actor=${actor}` },
                companyId: owner,
                businessCalendar: {
                  timeZone: 'America/New_York',
                  businessDayBoundary: '00:00',
                },
                autoApproveReversible: true,
                approve: () => Promise.resolve(true),
              });
              const answers = [];
              for (const asked of [
                {
                  queryId: STATEMENT,
                  arguments: { recordId: owner, inquiry: PERIOD },
                },
                {
                  queryId: STATEMENT,
                  arguments: {
                    recordId: owner,
                    inquiry: { ...PERIOD, by: 'shop' },
                  },
                },
                { queryId: `${NS}query.custom_shop_list` },
                { queryId: `${NS}query.custom_fee_note_list` },
              ])
                answers.push(
                  JSON.stringify(await assistant.call('erp_query', asked)),
                );
              return noIds(answers.join(' '));
            };
            assert.match(await ask('manager'), /South/u);
            assert.doesNotMatch(
              await ask('buyer'),
              /South|North|777|5828|582800|5000|3633/u,
              'the assistant tells him more than his page',
            );
          });
        } finally {
          server.closeAllConnections();
          await new Promise((closed) => server.close(closed));
        }
      },
      false,
      undefined,
      (authored) => withFeesByShop(withManagers(authored)),
    );
  },
);
