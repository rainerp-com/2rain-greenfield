/**
 * BATCH-273: a job agreed in sections (PROOF-2's contract), each billed in
 * shares by its own button (SECTIONS-ONE-BILL-1), with two papers a customer
 * signs (PAPERS-LINKED-1). One leaves out the stages the owner named, the other
 * prints every stage; each has a move that waits for its signature. The names
 * are test data only.
 */
import assert from 'node:assert/strict';

import { draftDocumentTemplate } from '../../packages/customization/src/document-template-draft.js';
import { paperTargets } from './linked-paper-design.js';
import { CONTRACT_STEPS, DEAL, SECTION } from './proof2-make-contract.js';
import { entity, field, relation } from './proof-names.js';
import { composeSteps, link, set, type Step } from './three-in-one-setup.js';

const id = (suffix: string) => 'northstar.app:' + suffix;
const from = (name: string): Step => {
  const step = CONTRACT_STEPS.find((one) => one.name === name);
  assert.ok(step, `no step ${name}`);
  return step;
};
export const PAPERS = {
  /** Leaves out what is New or Declined, so no stage is printed. */
  named: {
    label: 'Contract',
    slot: field(`${DEAL}_contract_signature`),
    move: 'Close',
    leaveOut: ['New', 'Declined'],
  },
  every: {
    label: 'Every section',
    slot: field(`${DEAL}_every_section_signature`),
    move: 'Settle',
    leaveOut: [],
  },
} as const;
export type PaperName = keyof typeof PAPERS;

const paperOf = (authored: unknown, name: PaperName) => {
  const { label, leaveOut } = PAPERS[name];
  return draftDocumentTemplate(paperTargets(authored), {
    kind: 'addDocumentTemplateRevision',
    entity: entity(DEAL),
    templateEdit: {
      label,
      documentKind: 'quote',
      identityField: field(`${DEAL}_name`),
      fields: [field(`${DEAL}_name`)],
      linked: {
        relation: relation(`${SECTION}_project`),
        label: 'Sections',
        columns: [field(`${SECTION}_name`), field(`${SECTION}_price`)],
        order: { field: field(`${SECTION}_name`), direction: 'ascending' },
        sum: field(`${SECTION}_price`),
        leaveOutStages: leaveOut,
      },
      under: [field(`${DEAL}_agreed_price`)],
      format: { currency: 'CAD' },
    },
  }) as unknown as { readonly templateId: string; readonly revisionId: string };
};

/** The owner's changes as one, and the two papers in it. */
export function signedDesign() {
  const papers = {} as Record<PaperName, ReturnType<typeof paperOf>>;
  const steps: Step[] = [
    from('Projects'),
    from('Sections with their price and their tasks'),
    {
      name: 'The contact who signs',
      draft: () => ({
        ...link(entity(DEAL), 'Signer', entity('party'), false),
        recipientScope: 'tenantShared',
      }),
    },
    {
      name: 'A second end',
      draft: () => ({
        kind: 'extendLifecycle',
        entity: entity(DEAL),
        states: [{ label: 'Settled', role: 'success' }],
        transitions: [{ label: 'Settle', from: 'Agreed', to: 'Settled' }],
      }),
    },
    from('What a project comes to'),
    from('Bills'),
    from('A section is billed up to a percent, less its deposit'),
    ...(['named', 'every'] as const).map((name): Step => ({
      name: `The paper ${name}`,
      draft: (authored) => (papers[name] = paperOf(authored, name)),
    })),
    {
      name: 'Two signatures, and the moves that wait for them',
      draft: () =>
        set(
          Object.entries(PAPERS).flatMap(([name, { slot, move, label }]) => [
            {
              kind: 'addDocumentField',
              schemaVersion: 'northstar.document-field/v1',
              type: 'signature',
              entityId: entity(DEAL),
              fieldId: slot,
              label: `${label} signature`,
              source: {
                kind: 'template',
                templateId: papers[name as PaperName].templateId,
              },
              consent: {
                consentId: id(`consent.custom_${name}`),
                revision: 1,
                locale: 'en-CA',
                title: `${label} consent`,
                text: 'By typing my name and pressing Sign I agree to the attached document.',
              },
              order: 'sequential',
              signers: [
                {
                  position: 1,
                  roleId: id(`signer.custom_${name}`),
                  label: 'Customer',
                  party: {
                    kind: 'contact',
                    relationId: relation(`${DEAL}_signer`),
                  },
                  capacityLabel: 'Customer',
                },
              ],
              completion: { kind: 'none' },
            },
            {
              kind: 'guardMove',
              entity: entity(DEAL),
              action: move,
              requires: { kind: 'signed', field: slot },
            },
          ]),
        ),
    },
  ];
  // As a person's form drafts them: the service records its own choices itself.
  const patches: unknown[] = [];
  const { authored } = composeSteps(
    steps.map(({ name, draft }) => ({
      name,
      draft: (before) => {
        const drafted = draft(before);
        patches.push(drafted);
        return drafted;
      },
    })),
  );
  return { authored, papers, patches };
}
