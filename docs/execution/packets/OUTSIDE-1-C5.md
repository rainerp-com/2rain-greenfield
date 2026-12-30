# OUTSIDE-1-C5 — a guest's basket on the public site

Status: BUILDING
CI tier: pull request
Branch `packet/OUTSIDE-1-C5` from `packet/OUTSIDE-1-C3` ca0f59743a. Piece C5 of `docs/design-notes/OUTSIDE-1-SITE.md` (section 6). Critical: outside access, a new login, company separation, migration.

**RULE ZERO. Which blocks make this, and can a company build the same without us?** "Show outside", widened by one choice for what everyone sees: "People may keep these in a basket". It stands on any record type; without it nothing changes on any page. No new block or kind of change.

## Plan, before the first code
- **Existing:** the plan of an open door (`outside_plans.reads`), the one reader `outside_read`, `outside_site`, the gate, addresses and shared drawing of the site, the staff worker's sweeps.
- **New in the database** (migration 0415, provisional): login `north_star_guest`; tables `outside_guests` (digest of the key, company, restore number, last use) and `outside_begun` (its lines: view, record, how many); `guest_begin`, `guest_keep`, `guest_kept`, `guest_empty` for that login; `outside_guests_empty` for the worker. Each takes host, restore number and key and finds company and guest itself.
- **New on the site:** `/b/` (the basket) and three presses, each checked to come from this very host; a hall of its own in the gate and a pool of its own; the key in a `__Host-` cookie, read there and nowhere else.
- **Files:** `apps/api/src/site-*.ts`, `same-origin.ts`, `staff-services.ts`, `staff-sweeps.ts`; `apps/web/src/outside-parts.ts`, `outside-words.ts`; the view's schema, compiler checks, form and words of "Show outside"; the preview.
- **Closed** by a word of its own, `outsideBasket`, asked by the database at each question, beside `outsideDoor`; and "Show outside" itself cannot be drafted in the real sign-in.
- **Not built:** forms and dates (C6), questions (C7), sending (C8), files (C9), sign-in and hand-over (C10), email (C12).
