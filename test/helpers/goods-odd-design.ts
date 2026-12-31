/**
 * GOODS-ODD-1: the design of `goods-odd-world.ts`, apart from the database it
 * runs on, for the tests that only read it. The ready list and the button are
 * what Customize drafts; no code names one of the types.
 */
import {
  STOCK_COLUMNS as C,
  STOCK_USED_SOURCE,
} from '../../packages/canonical-model/src/stock-sources.js';
import { engineCatalogue } from '../../packages/canonical-model/src/engine-sources.js';
import { layoutCommand } from '../../packages/customization/src/index.js';
import { knownForPages } from '../../packages/customization/src/known-for-page.js';
import { placeButtons } from './as-saved.js';
import { layoutOf } from './fill-form-fixture.js';
import { N } from './engine-press.js';
import { finishDesign } from './finish-designs.js';
import { changed, JOB, type Json } from './part-for-record-designs.js';
import { readyList } from './source-lists.js';

/** On the page of a job, both costs of what was used on it, side by side. */
const onItsPage = (authored: Json) => {
  const page = `${N}surface.${JOB}_detail`;
  const known = knownForPages(
    authored,
    engineCatalogue(authored),
  )((authored.surfaces as Json[]).find((one) => one.surfaceId === page)!);
  return layoutCommand(
    { ...layoutOf(authored, page, 'detail'), known },
    {
      action: 'addPart',
      part: {
        label: 'Goods used',
        entries: [
          {
            source: STOCK_USED_SOURCE,
            show: 'table',
            columns: [
              C.title,
              C.quantity,
              C.usedHow,
              C.booksCost,
              C.recordCost,
              C.reason,
            ].map((columnId) => ({ columnId })),
          },
        ],
      },
    },
  );
};

export const oddDesign = (from: Json = finishDesign()): Json => {
  const listed = changed(from, readyList(STOCK_USED_SOURCE)(from) as never);
  placeButtons([JOB, 'useBeyond'])(listed as never);
  return changed(listed, onItsPage(listed) as never);
};
