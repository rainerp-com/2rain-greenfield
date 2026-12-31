// postgres-suite: postgres-768 (estimate 150 s)
/**
 * PAPERS-GAPS-1 on PostgreSQL: a choice, a stage and a yes/no print the words
 * the record's page shows, never the ID they are kept by, in every place a
 * paper prints a field. The record types are made up: a raft that a carrier
 * takes from a depot, its planks, and its inspections with their findings.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import {
  applyCustomizationPatches,
  parseCustomizationPatch,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { draftDocumentTemplate } from '../../packages/customization/src/document-template-draft.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { installableRelease } from '../helpers/combined-business.js';
import { documentPdfText } from '../helpers/document-pdf-text.js';
import {
  entity,
  field,
  paperTargets,
  relation,
  via,
} from '../helpers/paper-names-design.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';

const NS = 'northstar.app:';
const parsed = (patch: unknown): CustomizationPatch => {
  const result = parseCustomizationPatch(patch);
  assert.equal(result.status, 'parsed', JSON.stringify(result));
  return (result as { patch: CustomizationPatch }).patch;
};
const name = { label: 'Name', type: 'text', required: true };
const choice = (label: string, ...options: string[]) => ({
  label,
  type: 'choice',
  options,
});
const yesNo = (label: string) => ({ label, type: 'yesNo' });
const type = (label: string, ...fields: object[]) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields,
});
const link = (from: string, label: string, to: string) => ({
  kind: 'addLink',
  entity: entity(from),
  label,
  target: entity(to),
});
const lines = (of: string, label: string, ...fields: object[]) => ({
  kind: 'addLineTable',
  entity: entity(of),
  label,
  fields: [...fields, { label: 'Note', type: 'text' }],
});
const TYPES = parsed({
  kind: 'changeSet',
  patches: [
    type('Depot', name, choice('Zone', 'Tidal zone', 'Dry zone')),
    type(
      'Hauler',
      name,
      choice('Class', 'Heavy class', 'Light class'),
      yesNo('Insured'),
    ),
    link('hauler', 'Depot', 'depot'),
    type(
      'Raft',
      name,
      choice('Handling', 'Keep level', 'Keep dry'),
      choice('Finish', 'Tarred', 'Oiled'),
      yesNo('Fragile'),
    ),
    link('raft', 'Hauler', 'hauler'),
    lines(
      'raft',
      'Planks',
      choice('Grade', 'First grade', 'Second grade'),
      yesNo('Planed'),
    ),
    link('raft_lines', 'Hauler', 'hauler'),
    type('Survey', name, choice('Result', 'All sound', 'Leaks')),
    link('survey', 'Raft', 'raft'),
    {
      kind: 'declareLifecycle',
      entity: entity('survey'),
      initial: 'Under way',
      states: [{ label: 'Under way' }, { label: 'Signed off' }],
      transitions: [{ label: 'Sign off', from: 'Under way', to: 'Signed off' }],
    },
    link('survey', 'Hauler', 'hauler'),
    lines('survey', 'Findings', choice('Cause', 'Worn caulk', 'Split plank')),
    link('survey_lines', 'Hauler', 'hauler'),
  ],
});
const applied = applyCustomizationPatches(
  JSON.parse(readFileSync('apps/web/release/app.authored.json', 'utf8')),
  [TYPES],
  undefined,
  true,
);
assert.ok(applied.status === 'applied', JSON.stringify(applied));
const draft = (templateEdit: object) =>
  draftDocumentTemplate(paperTargets(applied.authored), {
    kind: 'addDocumentTemplateRevision',
    entity: entity('raft'),
    templateEdit,
  });
const depotOf = (...links: string[]) =>
  via(...links, relation('hauler_depot'), field('depot_zone'));
const papers = {
  own: draft({
    label: 'Raft sheet',
    documentKind: 'workOrder',
    identityField: field('raft_name'),
    fields: [
      field('raft_handling'),
      field('raft_fragile'),
      via(relation('raft_hauler'), field('hauler_class')),
      via(relation('raft_hauler'), field('hauler_insured')),
      depotOf(relation('raft_hauler')),
    ],
    table: {
      relation: relation('raft_lines_parent'),
      label: 'Planks',
      columns: [
        field('raft_lines_grade'),
        field('raft_lines_planed'),
        via(relation('raft_lines_hauler'), field('hauler_class')),
        depotOf(relation('raft_lines_hauler')),
      ],
    },
    under: [field('raft_finish')],
  }),
  linked: draft({
    label: 'Survey sheet',
    documentKind: 'workOrder',
    identityField: field('raft_name'),
    fields: [field('raft_name')],
    linked: {
      relation: relation('survey_raft'),
      label: 'Surveys',
      columns: [
        field('survey_result'),
        via(relation('survey_hauler'), field('hauler_class')),
      ],
      lines: {
        relation: relation('survey_lines_parent'),
        columns: [
          field('survey_lines_cause'),
          via(relation('survey_lines_hauler'), field('hauler_class')),
        ],
      },
    },
    under: [field('raft_handling')],
  }),
  label: draft({
    label: 'Raft tag',
    documentKind: 'label',
    heading: 'Raft',
    fields: [
      field('raft_handling'),
      via(relation('raft_hauler'), field('hauler_class')),
    ],
    codes: [],
  }),
};

test(
  'a choice prints its word in every place of a paper',
  { timeout: 900_000 },
  async (t) =>
    withEphemeralPostgres('paper-choice-words', async ({ connection: c }) => {
      const app = await startComposedApplication({
        compiledApplication: installableRelease([
          TYPES,
          ...Object.values(papers).map(parsed),
        ]),
        databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
        port: 0,
        tenantSlug: 'paper-choice-words',
      });
      try {
        const world = worldOver(app.runtime, String(c.database));
        const picked = (of: string, word: string) =>
          `${NS}option.custom_${of}_${word}`;
        const add = async (...args: Parameters<typeof world.create>) =>
          (await world.create(`custom_${args[0]}`, args[1], args[2])).recordId;
        const depot = await add('depot', {
          name: 'Pier 4',
          zone: picked('depot_zone', 'tidal_zone'),
        });
        const hauler = await add(
          'hauler',
          {
            name: 'Slow Barge',
            class: picked('hauler_class', 'heavy_class'),
            insured: false,
          },
          { depot },
        );
        const raft = await add(
          'raft',
          {
            name: 'Raft 1',
            handling: picked('raft_handling', 'keep_level'),
            finish: picked('raft_finish', 'tarred'),
            fragile: true,
          },
          { hauler },
        );
        await add(
          'raft_lines',
          {
            line_number: '1',
            grade: picked('raft_lines_grade', 'second_grade'),
            planed: true,
          },
          { parent: raft, hauler },
        );
        const survey = await add(
          'survey',
          { name: 'Spring', result: picked('survey_result', 'leaks') },
          { raft, hauler },
        );
        await add(
          'survey_lines',
          {
            line_number: '1',
            cause: picked('survey_lines_cause', 'worn_caulk'),
          },
          { parent: survey, hauler },
        );

        const headers = { cookie: 'northstar-demo-actor=manager' };
        const ask = (paper: keyof typeof papers, company: string = COMPANY) => {
          const url = new URL('/documents', app.baseUrl);
          url.search = new URLSearchParams({
            surface: `${NS}surface.custom_raft_detail`,
            record: raft,
            company,
            template: papers[paper].templateId,
            mode: paper === 'label' ? 'labels' : 'template-preview',
          }).toString();
          return fetch(url, { headers });
        };
        const says = async (
          paper: keyof typeof papers,
          words: readonly string[],
        ) => {
          const answer = await ask(paper);
          assert.equal(answer.status, 200, await answer.clone().text());
          const text = documentPdfText(Buffer.from(await answer.arrayBuffer()));
          let from = 0;
          for (const word of words) {
            const at = text.indexOf(word, from);
            assert.ok(at >= 0, `${word} after ${String(from)} in:\n${text}`);
            from = at + word.length;
          }
          assert.doesNotMatch(text, /option|state\.|northstar/u);
        };

        await t.test('its own fields, its lines, two links, under them', () =>
          says('own', [
            'Handling: Keep level',
            'Fragile: Yes',
            'Class: Heavy class',
            'Insured: No',
            'Zone: Tidal zone',
            'Planks',
            'Second grade',
            'Yes',
            'Heavy class',
            'Tidal zone',
            'Finish: Tarred',
          ]),
        );
        await t.test('records that link here and the lines under one', () =>
          says('linked', [
            'Surveys',
            'Leaks',
            'Heavy class',
            'Under way',
            'Worn caulk',
            'Heavy class',
            'Handling: Keep level',
          ]),
        );
        await t.test('a label', () =>
          says('label', ['Keep level', 'Heavy class']),
        );
        await t.test('they are the words of the record’s page', async () => {
          const page = await fetch(
            `${app.baseUrl}/?${new URLSearchParams({
              surface: `${NS}surface.custom_raft_detail`,
              record: raft,
              [`${NS}parameter.custom_raft_get_legal_entity_scope`]: COMPANY,
            }).toString()}`,
            { headers },
          );
          const shown = await page.text();
          for (const word of ['Keep level', 'Tarred', 'Second grade'])
            assert.ok(shown.includes(word), word);
        });
        await t.test('another company gets none of it', async () => {
          for (const paper of ['own', 'linked', 'label'] as const) {
            const answer = await ask(paper, randomUUID());
            assert.notEqual(answer.status, 200, paper);
            assert.doesNotMatch(await answer.text(), /Keep level|Leaks/u);
          }
        });
      } finally {
        await app.close();
      }
    }),
);
