/**
 * START-1: the picture of a workflow on a page, wherever it stands: in
 * Customize, before whoever approves it, and on a run. It is written from the
 * closed lists of a picture; its dress is here, in the one style sheet, so that
 * it brings none of its own.
 */
import {
  writePicture,
  type Picture,
} from '../../../packages/canonical-model/src/picture.js';

export const workflowPictureHtml = (picture: Picture): string =>
  `<div class="workflow-picture" data-workflow-picture>${writePicture(picture, new Map(), () => '#').html}</div>`;

export const WORKFLOW_PICTURE_STYLES = `
.workflow-picture{overflow-x:auto}
.workflow-picture .u-note{margin:0 0 8px;color:var(--muted)}
.workflow-picture .u-flow{display:block;max-width:none;height:auto;font-size:13px}
.workflow-picture svg rect{fill:var(--surface,Canvas);stroke:var(--muted);stroke-width:1}
.workflow-picture svg text{fill:currentcolor}
.workflow-picture .u-mark{font-weight:600}
.workflow-picture .u-edge rect{stroke-dasharray:none;stroke-width:1.5}
.workflow-picture .u-unseen rect{stroke-dasharray:4 3}
.workflow-picture .u-idle rect{stroke-opacity:.5}
.workflow-picture .u-done rect{stroke-width:2}
.workflow-picture .u-here rect{stroke:currentcolor;stroke-width:3}
.workflow-picture .u-way{fill:none;stroke:var(--muted);stroke-width:1.5}
.workflow-picture .u-tip{fill:var(--muted)}
.workflow-picture .u-words{list-style:none;margin:8px 0 0;padding:0}
`;
