/**
 * NEXT-STEP-1: the yard of PAGES-1 with a paper for each round, made up here and
 * named by no code: a button that makes one paper, a button over the ticked
 * rounds of their list, and the page of a round where both may come next.
 */
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  presentationMember,
  presentationTargets,
} from '../../packages/customization/src/presentation-revision.js';
import { TRADES, ROUND, state, surface } from './first-page-fixture.js';
import { sendOff } from './own-page-world.js';
import { entity, field, relation } from './role-reads-fixture.js';

type Row = Record<string, unknown>;
export const PAPER = 'custom_round_papers';
export const ROUND_PAGE = surface(`${ROUND}_detail`);
export const LOADING = state(`${ROUND}_loading`);
export const ON_ROAD = state(`${ROUND}_on_the_road`);
export const BACK = state(`${ROUND}_back`);

export const PAPERS = [
  {
    kind: 'changeSet',
    patches: [
      {
        kind: 'addRecordType',
        label: 'Round papers',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }],
      },
      {
        kind: 'addLink',
        entity: entity(PAPER),
        label: 'Round',
        target: entity(ROUND),
        required: false,
      },
    ],
  },
  {
    kind: 'declareDocumentGeneration',
    schemaVersion: 'v6',
    label: 'Write the paper',
    source: entity(ROUND),
    target: {
      kind: 'create',
      entity: entity(PAPER),
      backLink: relation(`${PAPER}_round`),
      header: [{ from: field(`${ROUND}_name`), to: field(`${PAPER}_name`) }],
      repeat: 'eachPress',
    },
  },
] as const;

/** The yard, its papers, and “Send off” over the ticked rounds. */
export const YARD_WITH_PAPERS = [...TRADES, ...PAPERS, sendOff];

export const roundPage = (authored: Row) =>
  presentationTargets(
    normalizeApplicationPackage(structuredClone(authored) as never) as never,
  ).find((one) => one.surfaceId === ROUND_PAGE)!;

/** A button of a round by what it is called, wherever it stands. */
export function roundButton(authored: Row, label: string): string {
  const { buttons, listButtons } = roundPage(authored).page!;
  const found = [...buttons, ...listButtons].find((one) => one.label === label);
  if (!found) throw new Error(`no button ${label}`);
  return found.id;
}

/** What the form and the assistant draft for the page of a round. */
export const roundLook = (authored: Row, more: Row) =>
  presentationMember([roundPage(authored)], {
    kind: 'addPresentationRevision',
    surface: ROUND_PAGE,
    ...more,
  });
