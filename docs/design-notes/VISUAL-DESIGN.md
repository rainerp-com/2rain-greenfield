# 2rain visual design: what looks rough today, and a better look

**Status: APPROVED by the owner 2026-12-06** (mockup approved; owner decisions: Inter typeface, record h1 sans (drop the serif title), comfortable density as the default).

Date: 2026-12-06. Read-only research against `/home/rvham/2rain-walk` (main, `54d9b5eb5`), with the live app on 127.0.0.1:4174. Neither repo was edited. Paths are under `apps/web/src/` unless stated.

Files in this folder:
- `visual/mockup.html`: the proposed look. Open it in a browser. The bar at the top switches between List, Record and Form, turns the "where does this come from" labels on and off, and switches light and dark.
- `after-*.png`: the mockup at 1280 and 390 wide (`-sources` with the source labels on, `-dark`, `-scrolled` showing the sticky headers, `-selected` showing the bulk bar replacing the toolbar).
- `before-*.png`: the current app at 1280 and 390 wide (Today, Customers and suppliers, Sales orders (empty), Items, Equipment type list, an Equipment type record, a Party record, an Item record, Customize, the phone menu).
- `shot*.cjs`, `contrast.cjs`: the scripts that took the pictures and checked the colour contrast.

The live dataset has no sales or purchase orders and no board or calendar views, so those were not captured live. The order (composition) page was judged from the committed LOOK-1 evidence (`docs/execution/evidence/look-1/app-po-1440-light.png`, `app-so-*`, `app-record-*`). Boards and calendars take the same tokens: board cards are the 4.5 card at `--r-md` with the tone badge, and calendar entries are 4px-radius chips on the tone grounds.

**Owner decisions needed before building:** (1) the typeface, Inter instead of IBM Plex Sans; (2) dropping the serif record title; (3) comfortable density as the default instead of compact. Everything else follows the existing Ledger ruling.

Forms are covered by `../forms-ux/FORMS-UX.md`, and another lane is building them (field anatomy, one column, errors, footer, sticky header). This note does not redo that work. Section 6 says how forms fit into the new look.

This is an **amendment to the Ledger spec** (`docs/design/ledger-spec.md`, owner ruling 2026-11-17), not a replacement. It keeps the token names (`--paper`, `--sheet`, `--ink`, `--accent`…), the five tone names, the density tokens, a different glyph shape per tone, the "one primary button per screen" rule, the 44px touch floor on phones, and the rule that nothing is written for one screen only. What it changes is the scale (bigger type, roomier rows, softer surfaces) and a few structural habits. Two changes need an explicit owner decision because they reverse that ruling. They are marked **[owner decision]**.

---

## 0. In one paragraph

The app looks rough for three reasons. First, everything is small and the same size: 13px body, 12px table text, 11px labels, 30px buttons, and 4px corners on every box (`design-tokens.ts:60`, `ledger-styles.ts:44`, `:289-291`). Second, every block is a flat white box with a grey outline, so nothing leads the eye. Third, some blocks print raw data straight onto the page: ids, "Party Default Currency Cad", walls of dashes, and role names used as badges. The fix is a slightly larger and calmer scale (14px body and table text, 36px controls, 40–44px rows, 8px corners, one soft shadow level) and a clear page anatomy that every screen shares (shell, page header, toolbar, content cards). It also needs a short list of renderer fixes, so the generic blocks show what a person would write instead of what the database holds. Each of these lives in the shared tokens, the shared stylesheet and the generic renderers. A business's own record types therefore pick them up with no extra work. Section 1 is about exactly that.

---

## 1. Built for definitions, not screens (binding rule, owner 2026-12-06)

Everything in this design is **tokens plus generic components, styled by role and kind**. No selector, class or renderer branch may name a record type, module, screen or field. The look is chosen by:

| Styled by | Values | Where it comes from |
|---|---|---|
| Surface role | list, record, form, board, calendar, home | `surface.surfaceRole` / archetype |
| Field kind | text, long text, number, money, quantity, date, date-time, time, boolean, enum, address, reference, files | the field's type in the definition (`textFieldType`, `moneyFieldType`…) |
| Tone | success, attention, blocked, inProgress, neutral | lifecycle state role (`declareLifecycle.states[].role`) or a tone rule (`addPresentationRevision`) |
| Density | compact, comfortable | `:root[data-density]` and the per-list density in `addPresentationRevision` |
| Cell role | title, status, number, primary | renderer-emitted `data-cell-role` / `data-cell-kind` |

A record type that an owner creates in Customize today (Equipment type, Rental order) gets the polished list, record header, key facts, sections, badges and square image tiles automatically. Sales, purchasing and invoicing render through the same components, with no special styling.

### 1.1 How each component derives what it shows

"Exists" means the code already does this. "Gap" means a renderer or definition change is needed.

| What you see | Derived from | Default when nothing is set | Customize block that overrides it | Status |
|---|---|---|---|---|
| **Record title** | The record type's title field. `addRecordType` forces field 1 to be a text field, "its name" (`packages/customization/src/patch.ts:224-228`). The renderer reads it as `displayFieldId` (`component-registry.ts:1591-1610`). | The first text field. If it is blank, "Untitled {type}", never an id. | None needed. Field order in `addRecordType`. | Exists |
| **Record number** (RO-1042) | There is no "number/sequence" field kind for custom types (`CUSTOM_FIELD_TYPES` is text, number, date, yesNo, choice, decimal, money, quantity, longText, currency; `patch.ts:82-95`). Rule: a text field marked `unique` (an existing option on `CustomFieldSchema`) is an **identifier**. When the title field itself is unique (like "RO-1042"), it is the title. Otherwise the first unique text field shows beside the title. First-party types use their document number. | Omitted when there is no unique text field. | `addField` with `unique` (exists) | Gap (renderer only) |
| **Monospace** | Identifier fields only: unique text fields, plus first-party SKU/serial/document-number fields. Never by column position. | Sans with tabular figures. | `unique` on the field | Gap (renderer emits `data-field-identifier`) |
| **Subtitle line** under the title | The first one or two reference fields (for example customer, unit), as "Prairie Landscaping · Excavator EX-07". | The first two reference fields in definition order. Nothing if there are none. | None today. Smallest change: widen `arrangeLayout.upFront` to the **detail** layout (it is forms-only today, `authoring-rules.ts:96`). | Gap (needs a block widening) |
| **Status badge** in header and list | The record's current lifecycle state, coloured by that state's `role` from `declareLifecycle` (`patch.ts:247-262`). A state with no role is `neutral`. | Types with no lifecycle show nothing in the header. Archived records show a neutral "Archived" badge. | `declareLifecycle` / `extendLifecycle` (role per state). Tone rules via `addPresentationRevision` (they render only at `listCell`/`listRow` today, `RENDERED_TONE_PLACEMENTS`; header, field and board tones mean widening that). | **Gap**: custom records without a lifecycle get "Active" in green (`component-registry.ts:1509`, seen in visual/before-equipment_detail-desktop.png). It should be the current state's label with its tone, and "Active" is the normal case, so it should not be a badge. *From code, not seen on the screens captured:* when a surface has `statusRoles`, the header and list heading print the role names themselves as pills (`declaredStatusRoles`, `:2829-2836`, called at `:888` and `:1506`). Check this on a surface with roles before fixing. |
| **Stepper** (Quote → Reserved → Out → Returned) | Lifecycle states in declared order, when there are 3 or more and transitions run forwards. | No stepper with fewer than 3 states. | `declareLifecycle` | Exists for compositions (`.composition-progression-steps`). Gap: extend it to custom types. |
| **Primary action** in the record header | The transition the definition marks primary from the current state. Otherwise the first forward transition. | Edit becomes primary only when there is no transition. | `declareLifecycle.transitions` order, `addPopupActionRevision` | Partly exists (composition "next step"). |
| **Key facts strip** (4–6 facts under the header) | The detail layout's first section, limited to short kinds (number, money, quantity, date, enum, reference, boolean). Long text never goes in key facts. | The first 6 short-kind fields in definition order, after the title, skipping empty ones. | `addLayoutRevision` (detail mode: the first section *is* the key facts) or a widened `arrangeLayout.upFront` for detail. | **Gap**: `renderKeyFacts` returns an empty slot on record pages that have a title (`component-registry.ts:1827-1855`). Custom types show one "Details" box instead (`:2039`). Compositions already show `.composition-header-facts`. |
| **Sections** on the record page and form | Layout sections from `addLayoutRevision` / `createSection`, in order, with their labels. | Two automatic groups: "Details" (short fields) and "Notes" (long text), then line tables, then Files, then Activity. | `addLayoutRevision`, `createSection`, `arrangeLayout` | Sections exist (`renderLayoutDetailSection`). The automatic grouping by kind is new. |
| **Section icon** | Not needed. Sections are labelled with text. Icons are kept for navigation and empty states. | No icon. | None (no new block). | Deliberately not built |
| **Line table** on a record | `addLineTable` (`patch.ts:344-348`). Its fields become columns, aligned by kind. Money and quantity are summed in a totals block when every numeric column adds up. | All line fields, in order. | `addLineTable`; column sizing via `addPresentationRevision` (`lineCell` sizing is not rendered yet, `RENDERED_SIZING` = listColumn only) | Exists for compositions. Custom-type line tables use the same component. |
| **Square image tiles** | Decided **per file by its MIME type**: `image/*` shows as a square thumbnail, anything else as a file row (type icon, name, size, date). A files field is an *image field* (camera button, square "Add photo" tile, image-only `accept`) when every one of its categories accepts only `image/*` content types. The renderer already computes this per category from `contentTypes` (`component-registry.ts:4079`, `data-image`), so no label matching is needed. `maxCount` 1 means one large square, more than 1 means a grid. | Mixed fields show a grid of squares for images and rows for the rest. | `addDocumentField` (`maxCount`, `categories`), `addUploadCategory` | Gap. This is FORMS-UX slice 8, shared by the record page and the form. |
| **List columns** | The list's declared columns (`surface.list.columns`). | Title field first, then the next 5 short-kind fields, then status, then the first money field last. | `saveListView` (filters and sort per view), `arrangeLayout` order/hide/relabel on list columns, `addPresentationRevision` (width, wrap, density, tones) | Exists |
| **Primary column** | Always the title field. Shown in ink weight 500, not monospace and not link-teal. The whole row opens the record. | — | None needed. | **Gap (defect)**: `[data-declared-list] td .record-link` sets monospace on *whatever* the first column is (`ledger-styles.ts:357`), so "Excavator" looks like code. Monospace must follow the field *kind* (identifier/SKU), not the position. |
| **Column alignment and format** | Field kind. Money, number and quantity are right-aligned with tabular figures, thousands separators and 2 decimals for money. The currency code goes once in the header ("Total (CAD)"), never in every cell. Dates are left-aligned ("Dec 6", with the year shown only when it is not this year). Boolean is a check or nothing. Enum with roles is a badge. Reference is plain text (the linked record's title). | — | `addPresentationRevision` width/wrap | **Gap**: `data-cell-kind="number"` is emitted only for money and declared sums (`component-registry.ts:3816-3820`). Plain integer and decimal columns stay left-aligned. The fix is to emit `data-field-kind` on every `th`/`td` and let CSS align by kind. |
| **Empty value** | Blank cell in lists (Airtable, Attio, Linear all do this). "Not set" in faint text on record pages and in key facts. | — | — | Gap: today every empty cell is a "—" (`renderValue`, `component-registry.ts:3532-3534`), which makes walls of dashes (visual/before-parties-desktop.png). |
| **Empty state** | "No {plural} yet" + the type's description (if declared) + a create button, using the type's label. When a filter is on: "No {plural} match this view" + "Clear filters". | The text above. The button is **secondary** because the page header already has the primary "New". | None | Exists in a rougher form (`component-registry.ts:2604-2617`). `test/unit/ux-empty-wording.test.ts:67-81` pins `<a class="primary-action" data-empty-create …>New work order</a>`. Making the button secondary changes that test in the same slice. |
| **Navigation entry** | Each listed record type gets a sidebar item in its area. Its icon comes from a small fixed icon set picked by the record type's *kind of thing* (a generic "record" icon by default). | Generic record icon. | Navigation placement exists. Icon: the smallest new generic block, `setNavigationIcon` (choose from ~24 named icons), optional. | Optional gap |
| **Accent colour / logo** | Company setting. | The shipped teal. | Proposed later block (section 9). | Gap, later |

### 1.2 The check that keeps it generic

Add `test/unit/web-surface-generic-styling-ratchet.test.ts`, modelled on the hex ratchet (`test/unit/web-surface-hex-literal-ratchet.test.ts` + its `.baseline.ts`). It would:
1. Collect every entity, module, surface and field id from the compiled base definition (`northstar.app:entity.*`, `surface.*`, `field.*`), and their short names (`sales_order`, `party`, `customer_statement`, …).
2. Scan `ledger-styles.ts`, `design-tokens.ts`, `component-registry.ts`, `customize-screen.ts` and every `*-section.ts` renderer for those names in CSS selectors, in class names the renderer emits, and in `if (… === '<id>')` comparisons.
3. Fail on any new hit. Today's hits go into a baseline that may only shrink. Known baseline entries: `.customer-statement-actions` (`ledger-styles.ts:206-209`), `receiving-section.ts` (a receiving-only renderer hooked in at `component-registry.ts:2039`), and the action-specific primary selectors `button[name=draftAction][value=place]` and friends (`ledger-styles.ts:182-189`). Those should become a generic `.primary-action` the renderer emits from the definition's primary transition.

---

## 2. What looks rough today, and why

Each item names the picture and the code. Structural problems come first, because they show most.

### Structure (the page does not have one anatomy)
1. **Two primary buttons on one screen.** The empty Sales orders list has a teal "New" top right *and* a teal "New sales order" in the empty state (visual/before-sales_orders-desktop.png; `component-registry.ts:888` and `:2610` via `emptyCreateLink`). That breaks the one-primary rule.
2. **The title is said twice.** "Customers and suppliers" is the page title and again the panel heading inside the list card (visual/before-parties-desktop.png; `component-registry.ts:2336`). On the phone it appears three times (top bar, h1, card heading; visual/before-parties-phone-viewport.png).
3. **Controls of three different heights side by side.** View tabs are 44px boxes (`.list-view{min-height:44px}`, `ledger-styles.ts:306`). The search, sort and Apply beside them are 30px (`--ctl-h`, `design-tokens.ts:60`). The "Currency" filter carries a stacked label, so it sits lower than its neighbours (visual/before-sales_orders-desktop.png; `ledger-styles.ts:314`).
4. **Search needs an "Apply" or "Search" button.** Both list renderers make you press a button to search or sort (`component-registry.ts:2361`, `:3809`). Modern lists apply as you type or choose. The button can stay for no-JS users.
5. **Two different list renderers.** The Customers list uses the older shared renderer (`renderSharedListSurface`, `component-registry.ts:2286-2336`). It shows raw UUIDs, "Party Default Currency Cad", a "Select" header and green "✓ 1–49 of 49 visible" coverage pills. Items and Equipment use the declared-list renderer (`renderDeclaredList`, `:3713`), which is much cleaner. The same kind of screen looks like two products.
6. **Record pages are a stack of identical boxes.** Equipment type is a header, a "Details" box with three fields, and a collapsed "Files" box (visual/before-equipment_detail-desktop.png; `component-registry.ts:2039`, `:4086`). No key facts, no hierarchy, and the files are hidden behind a triangle. Party and Item are better (a facts box), but they still show "Customer setup" as eight equal grey buttons in a row (visual/before-party_record-desktop.png).
7. **Customize lives outside the app.** It renders as its own page, `<body class="standalone customize-page">` with no sidebar (`customize-screen.ts:1802`, `ledger-styles.ts:228`). It has underlined text links as section navigation (`:234`), a "Back to the application" button, and the demo identity bar floating at the top centre (visual/before-customize-desktop.png). It feels like an admin tool bolted on.
8. **Badges mean the wrong thing.** An ordinary record gets a green "✓ Active" (`component-registry.ts:1509`, visual/before-equipment_detail-desktop.png). That is the normal state and should not be a badge; the Ledger's own rule already hides it in tables (`ledger-styles.ts:324-325`). From code, not seen on screen: a surface with `statusRoles` prints the role *names* as pills in its header (`declaredStatusRoles`, `component-registry.ts:2829`).

### Scale and type
9. **Everything is small.** Body 13px (`ledger-styles.ts:44`), table cells 12px (`:289`), table headers and labels 11px (`:290`, `:205`), panel headings 13px (`:198`). At 1280 wide, the Items list fits 11 rows in a mostly empty page, yet each row is hard to read. Linear, Stripe, Polaris and Atlassian all sit at 14px body and 13–14px table text.
10. **The type scale is too flat.** Page title 20/600, panel heading 13/600, label 11/500: only weight separates them, so sections do not separate either.
11. **Mixed title faces.** List pages use a sans title. Record pages switch to a 28px serif (`.surface-heading--slot:has(.eyebrow) h1{font-family:var(--f-doc)…}`, `ledger-styles.ts:538`, `:540`), and the sidebar and buttons stay sans. The serif title looks like a different app inside the same frame. **[owner decision]** below.
12. **Monospace where it does not belong.** The first column of every declared list is monospace (`ledger-styles.ts:357`), so names ("Excavator") look like code. Monospace should be for identifiers (SKUs, serials) only.

### Colour, surfaces and borders
13. **Every box has the same weight.** `.panel` is a 1px grey border, 4px corners, white, no shadow (`ledger-styles.ts:196-197`). Header, toolbar, table and empty state all sit in identical boxes on a beige-grey page (`--paper:#F5F5F2`, `design-tokens.ts:36`). With nothing raised or recessed, the eye has no anchor.
14. **A warm grey page with cool grey ink.** The page and sidebar are warm beige-greys (`#F5F5F2`, `#EDEDE9`) and the ink is cool (`#17191C`). The mix reads slightly dirty on many screens. A neutral cool grey reads cleaner.
15. **Input borders are too faint.** `--rule-2:#CDCDC7` on white is about 1.5:1. WCAG 1.4.11 asks 3:1 for the edge of a control. Empty search boxes almost vanish (visual/before-parties-desktop.png).
16. **Dash walls.** Empty cells all show "—" (`renderValue`, `component-registry.ts:3532-3534`). The Customers table is mostly dashes (visual/before-parties-desktop.png).

### Tables
17. **Row heights jump.** Cells wrap freely (an email splits over two lines, a UUID over three), so rows run from 34 to 58px (visual/before-parties-desktop.png). Column widths come only from content.
18. **Numbers and currency.** Integer and decimal columns stay left-aligned unless the list declares them as a sum (`component-registry.ts:3816`). Money shows "43.50" with no thousands separator handling visible, and the currency is a column header suffix on some lists and a raw value ("Party Default Currency Cad") on others.
19. **The selection column is a word.** The header literally says "Select" (`selectionCell`, `component-registry.ts:2826`). The checkbox sits in a 44px cell on desktop too.
20. **No sticky header**, so on a 50-row list the column names scroll away.

### Shell and navigation
21. **The sidebar is a long flat list.** 20+ items in 13px grey with section labels in 11px (`ledger-styles.ts:80-96`). Queue counts are bordered chips showing "0" in heavy type (`.queue-count`, `:84`), so empty queues shout. The selected item is a white box with a border (`:82`), which looks like a button rather than "you are here".
22. **The top bar holds only search, Assistant and avatar.** The page title is not in the top bar on desktop, and there is no breadcrumb there, so each page repeats it below. The search placeholder gets cut off: "…by its number or S" (visual/before-today-desktop.png).
23. **The brand mark is a black square with initials** (`.brand__mark`, `ledger-styles.ts:72`) and the company name is cut off ("Foothills Industrial S…").

### Phone
24. **Card rows waste space and misalign.** Each list row becomes a bordered card. Inside it, label columns of different widths ("Contact summary" wraps to two lines and pushes its value right), and a separate "Credit hold — Credit limit —" line (visual/before-parties-phone-viewport.png; `ledger-styles.ts:988-991`). About 3.5 records fit per screen.
25. **Header buttons stack as giant blocks.** "Show archived" and "New" become 44px blocks under the title (visual/before-parties-phone-viewport.png; `ledger-styles.ts:965`, `:971`). The 44px floor is right, but the layout should keep "New" in the top bar or as a floating button.
26. **The search and its button stack** ("Search records" label, input, then a separate "Search" button), taking 150px before the first record.

### Customize (summary)
27. Outside the shell (item 7), text-link section index, mixed button weights ("Roll back the latest change" in primary teal, the most dangerous action on the page looking like the main one; visual/before-customize-desktop.png).

### What already works (keep)
- A token block with a designed dark theme (`design-tokens.ts`) and a hex-literal ratchet, so a new look is mostly a token change.
- The tone family with a different glyph per tone (ring, half ring, check, dot, square), so colour is never the only signal (`ledger-styles.ts:165-176`).
- Right-aligned money, tabular figures, focus rings, skip link, the 44px phone floor, `prefers-reduced-motion`.
- The declared-list renderer's phone mode and zero-fading (`td[data-zero]`).
- The composition record page (sales and purchase orders): stepper, next step, facts, line progress and totals. It is the best screen in the app, and the design below generalises it to every record type.

---

## 3. The proposed visual language (tokens)

All values go into the one token block in `design-tokens.ts` (between the sentinels). The token *names* stay, and a few are added. Contrast ratios were computed by `contrast.cjs` (WCAG 2.x formula).

### 3.1 Type
- **Typeface [owner decision]:** move UI text from IBM Plex Sans to **Inter** (open licence, self-hosted like Plex is today: the CSP is `font-src 'self'`, so no Google Fonts in the real app). Inter is the de facto face of modern business software, with good tabular figures at 13–14px. Fallback option if the owner prefers to keep Plex: keep Plex Sans and apply the same sizes; most of the gain comes from size and spacing, not the face.
- **Record titles [owner decision]:** drop the serif title (`--f-doc` on `h1`, `ledger-styles.ts:538`, `:540`) and use the sans at 24/600. Keep `--f-doc` for printed documents (invoices, packing slips) only.
- Monospace (`--f-mono`) only for fields whose kind is an identifier (SKU, serial, code). Never chosen by column position.

| Token | Size / line height / weight | Used for |
|---|---|---|
| `--t-caption` | 12 / 16 / 500 | labels in key facts, table header, badges, meta |
| `--t-small` | 13 / 18 / 400 | secondary lines, hints, breadcrumbs, sidebar |
| `--t-body` | 14 / 20 / 400 | body, table cells, inputs, buttons (500) |
| `--t-section` | 15 / 22 / 600 | card and section headings |
| `--t-title` | 20 / 28 / 600 | list page title |
| `--t-record` | 24 / 32 / 600 | record title (22 on phone) |
| `--t-metric` | 28 / 34 / 600 | Today metric numbers |

Inputs are 16px on phones so iOS does not zoom (already in FORMS-UX slice 6).

### 3.2 Spacing, size, radius, shadow
- Spacing scale (4px base): `--s-1:4px --s-2:8px --s-3:12px --s-4:16px --s-5:20px --s-6:24px --s-8:32px --s-10:40px`.
- Density tokens. `--row-y` stays what it is today, **vertical padding**: 28 rules use it for panel padding, cell padding and Customize gaps, so turning it into a row height would inflate every panel. A new `--row-h` holds the row height.

| Token | Compact | Comfortable (new default) | Phone |
|---|---|---|---|
| `--row-y` (vertical padding, existing) | 8px | 12px | 12px |
| `--row-h` (table row height, new) | 36px | 44px | card rows |
| `--ctl-h` (buttons, inputs) | 32px | 36px | 44px |
| `--nav-h` (sidebar item) | 30px | 32px | 44px |
| `--gap` (between cards) | 16px | 20px | 12px |
| `--pad-x` (card padding) | 16px | 20px | 16px |

  Comfortable becomes the default **[owner decision]**. Compact stays available per list (`addPresentationRevision` density) and as a user setting.
- Radius: `--r-sm:6px` (buttons, inputs, badges are pill), `--r-md:8px` (cards, tables, image tiles), `--r-lg:12px` (dialogs, phone sheets).
- Shadows (light): `--shadow-card: 0 1px 2px rgba(16,24,40,.05)`; `--shadow-pop: 0 4px 12px rgba(16,24,40,.08), 0 1px 3px rgba(16,24,40,.06)` (menus, sticky bars); `--shadow-dlg` (existing). Cards use border + card shadow. Nothing else gets a shadow.
- Widths: sidebar 240px (was 212), page max 1200px for lists, 1080px reading width for record pages, 720px for form bodies (FORMS-UX one column), gutter 32px desktop / 16px phone.

### 3.3 Colour (light)

| Token | Value | Contrast | Role |
|---|---|---|---|
| `--paper` | `#F6F7F9` | | page ground |
| `--side` | `#FBFBFC` | | sidebar |
| `--sheet` | `#FFFFFF` | | cards, tables, inputs |
| `--sunk` | `#F1F3F6` | | table header, hover, code chips |
| `--hover` | `#EEF0F3` | | hover on sidebar and rows |
| `--ink` | `#14171C` | 17.96 on sheet | primary text |
| `--ink-2` | `#3B414A` | 10.29 | secondary text, table cells of lesser weight |
| `--muted` | `#5E6672` | 5.80 sheet / 5.41 paper / 5.22 sunk | labels, meta, header cells |
| `--faint` | `#9AA1AC` | 2.60 | decoration only (icons, "Not set" next to a label, separators). Never sole carrier of meaning |
| `--rule` | `#E6E8EC` | | card edges, row dividers |
| `--rule-2` | `#D5D9DF` | | stronger dividers |
| `--field-border` (new) | `#8A929E` | 3.14 on sheet | input and checkbox edges (meets 1.4.11) |
| `--accent` | `#0E6B75` | white text 6.22 | primary buttons, selected nav marker, links on hover |
| `--accent-hover` | `#0A5961` | | |
| `--accent-soft` | `#E2F0F1` | | selected nav item, inProgress ground |
| `--accent-text` | `#0B5F69` | 7.36 sheet / 6.29 on soft | links, selected nav text |
| `--danger` (new) | `#B0241A` | white text 6.75 | destructive button ground. Danger *text* (menu items) uses the blocked ink, which is 5.86 light and 7.06 dark, because `#B0241A` text on the dark sheet is only about 2.6:1 |

The teal stays, so the product keeps its identity. It is used less: primary button, selected navigation, links, focus ring and in-progress badges only.

### 3.4 Tones (same five names; ink on ground)

| Tone | Ink | Ground | Contrast | Glyph (kept) | Rental examples |
|---|---|---|---|---|---|
| neutral | `#3B414A` | `#EEF0F3` | 9.01 | hollow ring | Quote, Draft, Cancelled |
| inProgress | `#0B5F69` | `#E2F0F1` | 6.29 | half ring | Reserved, Out |
| success | `#1E6B34` | `#E5F3E8` | 5.71 | check | Returned, Paid |
| attention | `#8A4B00` | `#FCEFD6` | 5.98 | filled dot | Due back today, Deposit due |
| blocked | `#B0241A` | `#FDEBE9` | 5.86 | filled square | Overdue, Damaged, On hold |

Badges: 22px high, pill, 12/500, glyph + word, no border (neutral gets a 1px `--rule-2` ring).

### 3.5 Colour (dark)
Same names, designed rather than inverted (ADR-0035 §10 already requires this): paper `#111316`, sheet `#17191D`, sunk `#1D2024`, ink `#ECEEF1` (15.14), ink-2 `#C5CAD1` (10.68), muted `#9AA2AD` (6.83), field-border `#6B727D` (3.37 on sunk), accent `#4FB3BE` with on-accent `#06191C` (7.33), accent-text `#7FD0D8` (9.99). Tones: success `#8AD39A`/`#16301E` (8.04), attention `#E9B866`/`#33270F` (8.01), blocked `#F4978A`/`#3B1C18` (7.06), inProgress `#7FD0D8`/`#11323A` (7.73), neutral `#C5CAD1`/`#24272C` (9.09). The tone colours go into the existing `--success/--success-soft`, `--attention…`, `--blocked…` and accent tokens, so `--status-*-ink/ground` keep resolving as today. The architecture contrast check (`test/architecture/surface-grammar-conformance.test.ts:699-720`) reads exactly 4 role pairs per theme (8 in all) from the token block, and all of them pass AA. Neutral is not in that gate. Adding a neutral ground token and pair would change the asserted count from 8 to 10, so that test changes in the same slice.

### 3.6 Icons
One stroke icon set, 16px in tables, buttons and sidebar and 20px in empty states, 1.5px stroke, `currentColor`. The app already ships inline SVG nav icons (`.nav-icon svg`, `ledger-styles.ts:86`). Keep that approach (CSP-safe, no icon font). Lucide (ISC licence) is a good source to copy paths from.

---

## 4. Component specs

All components are generic and keyed by role/kind (section 1).

### 4.1 App shell
- **Sidebar (240px, `--side`, right hairline):**
  - Workspace switcher on top: logo or initials tile (`--accent-soft` ground, `--accent-text` letters), company name in 14/600, legal entity under it in 12 muted. It is a menu button.
  - Today, then the work queues. Queue counts are plain muted numbers and are hidden at 0 (the position is kept, per the Ledger rule that queues never move). An attention-tone count gets the attention ground.
  - Area groups: heading in 12/500 muted sentence case. Items are 32px, 14px text, 16px icon. Hover is `--hover`. Selected is `--accent-soft` ground with `--accent-text` text and icon, no border.
  - Foot: Customize (gear icon) and the account. Customize **moves inside the shell** (section 7).
- **Top bar (56px, `--paper`, bottom hairline):**
  - Left: breadcrumb (area / list / record) in 13px.
  - Centre-left: a compact search button "Search… ⌘K" that opens the existing search (it stops being a 340px box with a clipped placeholder).
  - Right: Assistant (ghost button with icon), notifications, avatar.
- **Phone (≤ 900px):** the top bar shows a menu button, the page title and the avatar. The sidebar is a left drawer (the existing `.shell-menu` details). The primary action of the page becomes a 44px button in the top bar ("New") or the sticky bottom bar on forms and records.

### 4.2 Page header (every list, record and form)
- Title (20/600 lists, 24/600 records), with an optional count chip on lists ("128" in muted). One line of description under it, from the type's description, if declared.
- Actions right-aligned: secondary actions as secondary buttons, rare ones in a "…" menu, **at most one primary**.
- **Sticky:** on record pages and forms the header sticks under the top bar once you scroll past it, shrinking to a single 56px row (title + badge + actions) with `--shadow-pop`. On lists the toolbar sticks instead (4.3). This gives the owner's "header that stays while scrolling" to every page type, not only forms.
- No eyebrow above the title on lists. On records, the breadcrumb in the top bar replaces the eyebrow.

### 4.3 Data table (lists)
- **Container:** one card (`--sheet`, 8px radius, hairline, card shadow). The toolbar sits *above* the card, not inside it, so the title is not repeated (fixes item 2).
- **Views:** underline tabs (14/500, 40px, active = ink with a 2px accent underline, count in muted 13px). They overflow-scroll on phone. They replace the 44px boxed segmented control.
- **Toolbar (36px controls, one line):** search field with icon (applies on typing after 250ms, Enter submits, no-JS keeps the submit button visually hidden but reachable), Filter button (opens a popover with the declared filters; active filters show as removable chips under the toolbar), Sort button (popover), and a right-aligned density/columns menu. No stacked labels.
- **Header row:** 36px, `--sunk`, 12/500 muted, sentence case, **sticky** (`position:sticky; top: <top bar height>`). This only works if no ancestor is a scroll container, so the wrapper uses `overflow-x:clip` (V5). The sort indicator shows only on the sorted column and on hover.
- **Rows:** height `--row-h` (44 comfortable / 36 compact), 14px, single line with ellipsis by default. Wrap only where the presentation says `wrap`. Divider `--rule`. Hover `--sunk`. The whole row is clickable (the title cell keeps the real link for keyboard and screen readers). Toned rows keep the existing tinted ground and 3px leading marker.
- **Columns:** the title column first, 14/500 ink. Numbers right-aligned and tabular. Money with thousands separators and 2 decimals, currency code once in the header. Dates as "Dec 6" ("Dec 6, 2025" if not this year). References as plain text. Status as a badge. Empty as blank. The last column is a 40px row-action "…" that appears on row hover and keyboard focus (always visible on touch).
- **Bulk select:** a 40px checkbox column, the checkbox with no header word (the header holds a select-all checkbox with an sr-only label). Once a row is checked, a bulk bar replaces the toolbar in place: "3 selected · [actions] · Clear". This already exists as CSS `:has()` (`ledger-styles.ts:372-379`). It only needs restyling.
- **Footer:** "1–50 of 128" left, Previous/Next icon buttons right, inside the card. No infinite scroll (server-rendered pages, stable links, and the totals and coverage rules depend on pages).
- **Phone:** each row becomes a 2-line list item, not a bordered card. Line 1 is the title (500) with the status badge at the right. Line 2 is the next 2 columns joined by " · " in muted, with the money column right-aligned on line 1. The columns come from `data-column-priority` (it exists). The rows are divided by hairlines inside one card. About 8 records per screen instead of 3.5.
- **Empty state:** centred in the card, 40px muted icon, "No rental orders yet" (15/600), one line of help, one **secondary** button (the header owns the primary). Filtered: "No rental orders match this view" + "Clear filters" link.

### 4.4 Record page
- **Header:**
  - Title + status badge on one line.
  - The subtitle line under it (record number · first references).
  - Actions right: Edit (secondary), "…" menu (archive, duplicate, print), and the primary transition (for example "Check in"). It sticks as in 4.2.
- **Stepper** (when the lifecycle has 3+ ordered states): a slim horizontal track under the header. Done steps are accent dots with a line, the current step is a ring, future steps are faint. On phone: "Step 3 of 5 · Out".
- **Key facts strip:** one card with 4–6 facts in a row (label 12 muted above, value 14/500), wrapping to 2 columns on phone. Values follow their kind: money right-aligned in its cell, references as links, status as a badge.
- **Body: two columns ≥ 1180px** (main 1fr, rail 320px). It is one column below that.
  - Main: sections in declared order, each a card with a 15/600 heading. Short fields in a 2-column label-over-value grid. Long text full width. Line tables as 4.3 tables without toolbar, with a totals block right-aligned under the amount column. Files with square tiles.
  - Rail: Activity (timeline, newest first, the existing activity templates) and related records (linked documents with badges).
- **Tabs:** not by default. Tabs hide information, and most records fit on one scroll. A record with more than 4 sections *and* more than ~40 fields gets an in-page section nav (sticky list of section names) instead of tabs.
- **Files:** a section card titled with the field label ("Photos", "Signed contract"). Image fields show 112px square tiles (8px radius, `object-fit:cover`, file name as caption on hover/focus, "…" for remove/download). There is a dashed "Add photo" square last, hidden at `maxCount`. Non-image files show rows with type icon, name, size and date. The section is open by default when it has files or the field is required. It is never a closed "Files" triangle.

### 4.5 Cards
`--sheet`, 1px `--rule`, 8px radius, `--shadow-card`, padding `--pad-x`. A heading row of 15/600 with optional count and right-aligned ghost actions. No card inside a card. Today's metric cards are the same card with the number at `--t-metric`, a label above, and the trend or help line below.

### 4.6 Buttons

| Kind | Look | Use |
|---|---|---|
| Primary | `--accent` ground, white 14/500, no border, 36px, radius 6 | the one next action per screen |
| Secondary | white, 1px `--rule-2` + `--shadow-card`, ink text | other actions |
| Ghost | no border, ink-2 text, `--hover` on hover | toolbar, row actions, "…" menus, Cancel in headers |
| Danger | `--danger` ground, white | only inside a confirmation (delete, roll back). Elsewhere, destructive items sit in a menu in danger text |
| Icon | 32px square ghost, sr-only label | row actions, pagination |

Focus: 2px `--accent` ring at 2px offset (kept). Disabled: 50% opacity plus `not-allowed`, and a tooltip says why when the definition gives a reason. Loading: a spinner replaces the icon, the label stays, and the button is disabled. Primary styling must come from a generic `.primary-action` the renderer emits for the definition's primary transition, not from `button[name=…][value=…]` selectors (`ledger-styles.ts:182-189`).

### 4.7 Inputs (matches FORMS-UX)
36px (44px on phone), 14px text (16px on phone), 1px `--field-border`, radius 6, white. Hover darkens the border. Focus is an accent border + 3px `--accent-soft` ring. Error is a `--blocked` border with an "Error: …" line under it. Label above (13/500 ink-2), hint under the label (13 muted), "(optional)" as text. Prefix/suffix adornments for money ("$", "CAD") and units ("kg") inside the field in muted. Select with a chevron. Checkbox 16px with `accent-color`. Switch for booleans.

### 4.8 Today
Metric cards in a row of 4 (2 on phone), each linked to its queue. Zero values are muted and say what zero means ("Nothing to receive"). Under them, one card per queue with up to 5 rows (the existing `launcher-queue-preview`) and a "View all" ghost link. Empty queues collapse into one line in a single "All clear" card instead of a card each.

---

## 5. Phone rules (all components)
- Gutter 16px. Cards go edge to edge minus the gutter. Gaps are 12px.
- Every target is at least 44px (kept). Controls 44px, inputs 16px text.
- List rows are 2-line items (4.3). Record key facts use 2 columns. Sections stack. The rail goes below the main column.
- Page primary action: in the top bar for lists ("New"), in a sticky bottom bar for records (the primary transition) and forms (Save). The bottom bar is 64px + safe area, with `--shadow-pop`.
- Nothing scrolls sideways (the look spec already enforces this at 390).

---

## 6. How forms fit in
FORMS-UX slices 1–8 are being built in another lane. The visual language only adds:
- Forms use the same **page header** component as records. Title "New equipment type" / "Edit Excavator", breadcrumb in the top bar, actions **Cancel (ghost) + Save (primary)** in the header. The header sticks while scrolling (the owner's request).
- **Header and footer together:** FORMS-UX slice 5 puts Save at the form's end. Recommended resolution: on desktop the sticky header carries Save and Cancel, and the end of the form repeats them as a plain row, so you never scroll back up. On phone the header shows only Cancel (as a back arrow), and Save lives in the sticky bottom bar. One component, `form-actions`, renders both places from the same markup. The lane building slice 5 should take this as the target.
- Form body width 720px, sections as cards with 15/600 headings (the same card as record sections, so read and edit look alike, FORMS-UX slice 7).
- Inputs per 4.7. Image fields use the same square tile as the record page (4.4), at 160px for single-image fields.
- The "Required fields are marked *" legend or "(optional)" text sits under the header, per FORMS-UX slice 1.

---

## 7. Customize inside the shell
Render Customize as a normal page in the app shell: sidebar visible, "Customize" selected at the foot, top bar breadcrumb "Customize / Record types". Its section index (`customize-screen.ts:668`) becomes the same underline tabs as list views. Editors become cards. "Roll back the latest change" becomes a secondary button that opens a confirmation with the danger button. The demo identity switch moves into the account menu, as it already has in the main shell. This is markup work in `customize-screen.ts:1802` (drop the standalone body) and removes most of `ledger-styles.ts:228-285`.

---

## 8. Build plan

Each slice is small enough for one lane and touches only generic blocks. "CSS-only" means `design-tokens.ts` + `ledger-styles.ts` only, with no HTML change. Order is by visible gain per risk.

| # | Slice | Type | What changes | Tests to update or watch |
|---|---|---|---|---|
| V1 | **Tokens** | CSS-only | New values in `design-tokens.ts` (3.2–3.5), new `--row-h`, `--field-border`, `--danger`, `--r-*`, `--shadow-card/pop`, comfortable as the default density **[owner decision]**. | Hex ratchet (`test/unit/web-surface-hex-literal-ratchet.test.ts`, baseline): literals stay inside the sentinels. Contrast pairs (`test/architecture/surface-grammar-conformance.test.ts:699`). The look spec's geometry (`apps/web/test/browser/look.composed-application.spec.ts`) compares edges, not sizes, so it should hold. Re-run it. |
| V1b | **Typeface** **[owner decision]** | Asset change | `surface-assets.ts` reads IBM Plex from the pinned `@fontsource/ibm-plex-*` packages and serves WOFF2 Latin subsets (`surface-assets.ts:16-18`). Add `@fontsource/inter` the same way and point `--f-ui` at it. Nothing comes from a font host (CSP `font-src 'self'`). Skip this if declined. | Asset hash tests for `fonts-*.css`. Grep `fontsource` in `test/`. |
| V2 | **Surfaces, type scale, buttons, badges** | CSS-only | Card radius and shadow, the type scale on headings, labels and cells, button kinds, badge size, input borders, focus ring, record h1 sans **[owner decision]**, monospace only via `[data-field-kind=identifier]`-style hooks (falls back to none until V4 emits it, which removes the `:357` rule). | The look spec `requireAlignment` (command-bar top == eyebrow top, section h2 left == dt left). The phone 44px floor test in the architecture suite. |
| V3 | **Shell** | CSS + small markup | Sidebar 240, selected style, zero counts hidden (CSS `:has` on the count text or a `data-count="0"` attribute), workspace switcher, top bar breadcrumb + compact search button. | Look spec: `rect('.shell-search').left == grid.left` and `.shell-account` right edge (so the search keeps its left edge). `nav.work-queues a`, `.sidebar`, `.shell-menu > summary` must stay. Browser specs that click "Release navigation" links. `app-shell`/`sidebar`/`topbar` appear in 5/11/4 test files. Grep before changing. |
| V4 | **List: kind attributes and alignment** | Markup (renderer) | Emit `data-field-kind` on every list `th`/`td` from the field type (both renderers). CSS aligns by kind. Format money with separators. Blank empty cells in lists, "Not set" on records. Drop "Select" as a header word. | `test/postgres/presentation-list.test.ts`, `test/integration/surface-data-binding.test.ts` (cell markup), the `UI-CUSTOM-1-s1.expected-red.json` evidence, the look spec's right-align check (`:521`), `ux-empty-wording.test.ts`. |
| V5 | **List: toolbar, tabs, sticky header, footer, phone rows** | Markup + CSS | Toolbar outside the card, underline tabs, auto-apply search (progressive), Filter/Sort popovers, footer pagination inside the card, 2-line phone rows. Remove the duplicate list title. **Sticky `thead` trap:** today `.data-table-wrap{overflow-x:auto}` makes the wrapper the scroll box, so a sticky header sticks to a box that never scrolls vertically. On desktop, switch the wrapper and card to `overflow-x:clip` (not a scroll container) and handle narrow widths by dropping low-priority columns (`data-column-priority` exists) rather than scrolling. The phone `scrollTable` mode keeps horizontal scrolling, with no sticky header. | Look spec: `.list-controls input[type=search]` left edge, `[data-declared-list] thead` position on phone (`:345`), `.list-views`. `test/architecture/surface-grammar-conformance.test.ts` (list grammar). `test/postgres/order-lists-supply.test.ts`. |
| V6 | **Retire the old shared list renderer** | Markup (renderer) | Route `renderSharedListSurface` lists (Customers and suppliers, etc.) through `renderDeclaredList`, or make the old one emit the same markup. Removes raw UUIDs, "Party Default Currency Cad" and the coverage pills. | `surface-data-binding` integration tests that slice the old list markup; `data-list-coverage` assertions; `meta-sales.spec.ts`. Biggest test surface of the plan. Grep `data-list-coverage`, `Search records`. |
| V7 | **Record header, status badge, key facts** | Markup (renderer) | Header shows the current lifecycle state with its tone (fix `declaredStatusRoles` and "Active"). Subtitle from the first references. Key facts strip from the detail layout's first section or the default rule (1.1). Primary transition button. | Look spec `record` screen needs `main h1` and `[data-platform-slot="record:keyFacts"]` (keep the slot). `test/fixtures/section-blocks-s1/golden-renders.json` (layout sections). `surface-runtime.spec.ts`, `composed-application.spec.ts` record checks. |
| V8 | **Record body: sections, rail, stepper for custom types, files open** | Markup | Automatic Details/Notes grouping by kind. Two-column body with Activity rail. Stepper for any 3+ state lifecycle. Files section open with square tiles (shares FORMS-UX slice 8's tile). | `golden-renders.json`; `test/postgres/customization-validation-literal.test.ts:430` (`data-document-field`); `document-attachments.test.ts`; the look spec record alignment (`.record-section-group h2` vs `dt`). |
| V9 | **Sticky page header (all page types)** | CSS + small markup | Make the header slot sticky with a condensed state (`IntersectionObserver` sentinel adds a class; without JS it just sticks at full size). Phone bottom bar for the primary. Coordinate with the forms lane (section 6). | Look spec `command-bar` top vs eyebrow top; the existing phone sticky `.command-bar` (`ledger-styles.ts:973`). |
| V10 | **Customize inside the shell** | Markup | Section 7. | Customize browser specs (`look.composed-application.spec.ts:561-630` drives Customize), `customize` integration tests that read `body.customize-page`. |
| V11 | **Today** | CSS + small markup | Metric cards, the "All clear" collapse. | Look spec `home`: `.launcher-tiles .launcher-tile`, `.launcher-queue-preview` with 1–5 rows. |
| V12 | **Generic-styling ratchet** | Test only | Section 1.2. Land it **first or with V1**, so every later slice is held to it. | New test + baseline. |
| V13 | **Theme block (later)** | Definition + CSS | Section 9. | New Customize block tests, contrast check. |

Notes for whoever builds:
- Per the repo rule, grep the exact class and attribute names across `test/` and `apps/web/test/` before each slice. The counts above came from a quick grep. For example, `status-pill` appears in 5 test files, `data-table-wrap` in 5, `primary-action` in 6, `sidebar` in 11.
- The look spec writes screenshots (`LOOK_EVIDENCE_OUT`). Those are the committed before/after evidence for each slice.
- The CSP (`style-src 'self'`) forbids inline `style=` attributes. All of the above is class and attribute driven, so nothing needs them.

---

## 9. Should Customize expose a theme / brand-colour block?

**Recommendation: yes, but later (after V1–V8), and narrow.** It would be one block, `setBranding`, with three choices:
1. **Accent:** pick one of about 8 preset accent palettes (teal, blue, indigo, violet, green, amber, red, slate). Each preset is a full set (accent, hover, soft, text, plus the dark-mode pair), already contrast-checked inside the token block and selected by `:root[data-accent="indigo"]`. **No free colour picker:** a typed hex can fail contrast, and arbitrary values would need inline styles that the CSP forbids.
2. **Logo:** an uploaded square image for the workspace switcher (re-uses the image tile and the existing document storage).
3. **Default density and theme:** comfortable/compact, light/dark/system.

Why yes: each business gets its own app, and a logo plus its colour makes it feel like theirs at almost no cost, because the tokens already do the work. Why narrow: status tones, neutrals, type and spacing must stay fixed, or the contrast gate and the "reads the same everywhere" promise break.

---

## 10. Sources (principles, not looks)
- Shopify Polaris: tokens, the IndexTable (sticky header, bulk actions replacing the toolbar), the "one primary action" rule, the contextual save bar, empty-state guidance.
- Atlassian Design System: the spacing scale on 8px, elevation levels (one card level, one overlay level), lozenges (status badges) as a fixed tone set.
- Stripe dashboard: the record header with status and key facts strip, right-aligned money with currency once, blank empty cells, the sticky condensed header.
- Linear: 14px density with roomy rows, whole-row click, row actions on hover, the ⌘K search instead of a big search box, underline view tabs.
- Airtable and Attio: the record type as the unit (any type gets the same list and record page), attachments as square thumbnails, the primary field first.
- Notion: sections as plain headings instead of boxes in boxes.
- WCAG 2.2: 4.5:1 text, 3:1 control edges (1.4.11), 24/44px targets (2.5.8 / Apple HIG).
