import { NS, type Step } from './lib.js';
const E = (l: string) => `${NS}:entity.custom_${l}`;
const fp = (kind: string, l: string) => `${NS}:${kind}.${l}`;
const ITEM = fp('entity', 'item');
const LOCATION = fp('entity', 'location');
const RECIPE = E('recipe');
const ORDER = E('production_order');
const POSTING = E('production_posting');
export const productionSteps: Step[] = [
  { id: 'P1a', title: 'Recipe: output item link, batch qty; component lines (item link, qty per, scrap %)', patches: [{ kind: 'changeSet', patches: [
    { kind: 'addRecordType', label: 'Recipe', companyOwnership: 'entityOwned', fields: [{ label: 'Name', type: 'text', required: true }, { label: 'Batch quantity', type: 'decimal', scale: 4 }] },
    { kind: 'addLink', entity: RECIPE, label: 'Output item', target: ITEM, required: true },
    { kind: 'addLineTable', entity: RECIPE, label: 'Components', fields: [{ label: 'Note', type: 'text' }, { label: 'Quantity per batch', type: 'decimal', scale: 4 }, { label: 'Scrap percent', type: 'decimal', scale: 2 }] },
  ] }] },
  { id: 'P1b', title: 'Recipe component line links to item (link on a line row)', patches: [{ kind: 'addLink', entity: E('recipe_lines'), label: 'Item', target: ITEM, required: true }] },
  { id: 'P1c', title: 'Recipe second line table: by-products', patches: [{ kind: 'addLineTable', entity: RECIPE, label: 'By-products', fields: [{ label: 'Note', type: 'text' }, { label: 'Quantity per batch', type: 'decimal', scale: 4 }, { label: 'Cost share', type: 'decimal', scale: 4 }] }] },
  { id: 'P2a', title: 'Production order: recipe link, planned qty, location, 6-state lifecycle', patches: [{ kind: 'changeSet', patches: [
    { kind: 'addRecordType', label: 'Production order', companyOwnership: 'entityOwned', fields: [{ label: 'Number', type: 'text' }, { label: 'Planned quantity', type: 'decimal', scale: 4 }, { label: 'Due', type: 'date' }] },
    { kind: 'addLink', entity: ORDER, label: 'Recipe', target: RECIPE, required: true },
    { kind: 'addLink', entity: ORDER, label: 'Location', target: LOCATION },
    { kind: 'declareLifecycle', entity: ORDER, initial: 'Planned', states: ['Planned', 'Released', 'In progress', 'Completed', 'Closed', 'Cancelled'].map((label) => ({ label })),
      transitions: [{ label: 'Release', from: 'Planned', to: 'Released' }, { label: 'Start', from: 'Released', to: 'In progress' }, { label: 'Complete', from: 'In progress', to: 'Completed' }, { label: 'Close', from: 'Completed', to: 'Closed' }, { label: 'Cancel', from: 'Planned', to: 'Cancelled' }] },
    { kind: 'addLineTable', entity: ORDER, label: 'Required components', fields: [{ label: 'Note', type: 'text' }, { label: 'Required quantity', type: 'decimal', scale: 4 }, { label: 'Issued quantity', type: 'decimal', scale: 4 }] },
  ] }] },
  { id: 'P2b', title: 'Order component line links item and location', patches: [{ kind: 'changeSet', patches: [
    { kind: 'addLink', entity: E('production_order_lines'), label: 'Item', target: ITEM, required: true },
    { kind: 'addLink', entity: E('production_order_lines'), label: 'Location', target: LOCATION }] }] },
  { id: 'P3a', title: 'Production posting: order link, consumed + produced line tables, Draft/Ready/Posted', patches: [{ kind: 'changeSet', patches: [
    { kind: 'addRecordType', label: 'Production posting', companyOwnership: 'entityOwned', fields: [{ label: 'Number', type: 'text', required: true }, { label: 'Posted on', type: 'date' }] },
    { kind: 'addLink', entity: POSTING, label: 'Production order', target: ORDER, required: true },
    { kind: 'declareLifecycle', entity: POSTING, initial: 'Draft', states: ['Draft', 'Ready', 'Posted'].map((label) => ({ label })), transitions: [{ label: 'Ready', from: 'Draft', to: 'Ready' }, { label: 'Post', from: 'Ready', to: 'Posted' }] },
    { kind: 'addLineTable', entity: POSTING, label: 'Consumed', fields: [{ label: 'Note', type: 'text' }, { label: 'Quantity', type: 'decimal', scale: 4 }, { label: 'Unit', type: 'text' }] },
    { kind: 'addLineTable', entity: POSTING, label: 'Produced', fields: [{ label: 'Note', type: 'text' }, { label: 'Quantity', type: 'decimal', scale: 4 }, { label: 'Unit', type: 'text' }, { label: 'Cost share', type: 'decimal', scale: 4 }] },
  ] }] },
  { id: 'P3b', title: 'Posting lines link item and location (both tables)', patches: [{ kind: 'changeSet', patches: [
    { kind: 'addLink', entity: E('production_posting_lines'), label: 'Item', target: ITEM, required: true },
    { kind: 'addLink', entity: E('production_posting_lines'), label: 'Location', target: LOCATION, required: true },
    { kind: 'addLink', entity: E('production_posting_produced'), label: 'Item', target: ITEM, required: true },
    { kind: 'addLink', entity: E('production_posting_produced'), label: 'Location', target: LOCATION, required: true }] }] },
];
