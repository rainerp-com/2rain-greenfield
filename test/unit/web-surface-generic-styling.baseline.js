"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.WEB_SURFACE_GENERIC_STYLING_BASELINE = void 0;
/**
 * VISUAL V12 baseline (VISUAL-DESIGN §1.2): the places the shared look or a
 * generic renderer still names a first-party record type, module, screen,
 * field or action. Each key is `<file> <rule> <token>` with its occurrence
 * count. The list may only shrink; a removal moves this file in the same
 * commit, an addition is refused (style by field kind, block, role or tone).
 */
exports.WEB_SURFACE_GENERIC_STYLING_BASELINE = Object.freeze({
    businessWords: Object.freeze([
        'customer',
        'vendor',
        'supplier',
        'receiving',
        'fulfillment',
        'payables',
        'receivables',
        'invoice',
        'packing',
    ]),
    // Known at V12 (2026-12-06). `[name=sort]`, `[name=dir]` and
    // `[name=request]` are platform list and assistant controls, counted
    // because a stylesheet cannot tell a platform control from a field; the
    // `draftAction`/`taskStage` pairs should become a generic `.primary-action`
    // emitted from the definition's primary transition (VISUAL §4.6).
    hits: Object.freeze({
        'apps/web/src/component-registry.ts class customer-statement-actions': 1,
        'apps/web/src/ledger-styles.ts css .customer-statement-actions': 5,
        'apps/web/src/ledger-styles.ts css .packing-document': 3,
        'apps/web/src/ledger-styles.ts css [name=dir]': 2,
        'apps/web/src/ledger-styles.ts css [name=draftAction]': 6,
        'apps/web/src/ledger-styles.ts css [name=draftCreate]': 2,
        'apps/web/src/ledger-styles.ts css [name=request]': 1,
        'apps/web/src/ledger-styles.ts css [name=sort]': 2,
        'apps/web/src/ledger-styles.ts css [name=taskStage]': 4,
        'apps/web/src/ledger-styles.ts css [value=confirm]': 4,
        'apps/web/src/ledger-styles.ts css [value=fill]': 1,
        'apps/web/src/ledger-styles.ts css [value=place]': 2,
        'apps/web/src/ledger-styles.ts css [value=prepare]': 2,
        'apps/web/src/ledger-styles.ts css [value=save]': 2,
        'apps/web/src/ledger-styles.ts css [value=submit]': 2,
    }),
    renderers: Object.freeze([
        'apps/web/src/address-field.ts',
        'apps/web/src/board.ts',
        'apps/web/src/calendar.ts',
        'apps/web/src/compact-card.ts',
        'apps/web/src/component-registry.ts',
        'apps/web/src/customize-screen.ts',
        'apps/web/src/date-time-field.ts',
        'apps/web/src/document-editor.ts',
        'apps/web/src/editor-controls.ts',
        'apps/web/src/files-fields.ts',
        'apps/web/src/map-view.ts',
        'apps/web/src/surface-client.ts',
        'apps/web/src/surface-composition.ts',
        'apps/web/src/surface-launcher.ts',
        'apps/web/src/surface-runtime.ts',
    ]),
    sourceRoot: 'apps/web/src',
    stylesheets: Object.freeze([
        'apps/web/src/design-tokens.ts',
        'apps/web/src/ledger-styles.ts',
    ]),
    vocabularySources: Object.freeze([
        // The built-in orders are gone; their names stay forbidden here.
        'test/fixtures/orders-design/app.authored.json',
        'apps/web/release/app.authored.json',
    ]),
});
