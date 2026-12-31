/** The page "Find anything" as a person asks it: its rows, and where it leads. */
import assert from 'node:assert/strict';

import { NS } from '../agent/agent-world.js';

const LIST = `${NS}:surface.custom_find_anything_list`;
export const plain = (html: string) =>
  html
    .replaceAll(/<[^>]+>/gu, ' ')
    .replaceAll(/\s+/gu, ' ')
    .trim();
export const rowsOf = (html: string) =>
  [...html.matchAll(/<tr data-compact-card[^>]*>([\s\S]*?)<\/tr>/gu)].map(
    ([, row]) =>
      [
        ...row!.matchAll(
          /<td data-column-label="[^"]+"[^>]*>([\s\S]*?)<\/td>/gu,
        ),
      ].map(([, cell]) => plain(cell!)),
  );

/** `start`: a list of one company, whose box knows the company. */
export async function findPageOf(
  baseUrl: string,
  somebody: string,
  start: string,
  at: string,
) {
  const ask = async (query: Record<string, string>, actor: string) => {
    const response = await fetch(
      `${baseUrl}/?${new URLSearchParams(query).toString()}`,
      {
        headers: { cookie: `northstar-demo-actor=${actor}` },
        redirect: 'manual',
      },
    );
    return {
      status: response.status,
      location: response.headers.get('location') ?? '',
      body: await response.text(),
    };
  };
  const form = /<form class="shell-search"[\s\S]*?<\/form>/u.exec(
    (
      await ask(
        {
          surface: `${NS}:surface.${start}_list`,
          [`${NS}:parameter.${start}_list_legal_entity_scope`]: at,
        },
        somebody,
      )
    ).body,
  )?.[0];
  assert.ok(form, 'the page has a search box');
  const scope = [...form.matchAll(/name="([^"]+)" value/gu)]
    .map(([, name]) => name!)
    .find((name) => name.startsWith(`${NS}:parameter.`));
  assert.ok(scope, `the search box names a company: ${form.slice(0, 600)}`);
  return {
    ask,
    find: async (q: string, actor: string, company: string) => {
      const page = await ask(
        {
          surface: LIST,
          [scope]: company,
          q,
        },
        actor,
      );
      return { ...page, rows: rowsOf(page.body) };
    },
  };
}
