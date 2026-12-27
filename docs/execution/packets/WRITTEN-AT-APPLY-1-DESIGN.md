# WRITTEN-AT-APPLY-1, the design: a change is proved once

Status: design, slice 0. Base `packet/BATCH-281` b0d18ddb2. Critical.
Which blocks make this, and can a company build it itself? None: no page, block, button or right is made. It is how a stored design is proved, the platform the blocks run on.

**In short.** Today every save makes all recorded changes again with today's code, and one reworded button locks the company out. From now on the live, stored release is the starting point: its digests are checked against what was approved, and only the new change is applied to it.

## 1. What the repeated making protected, and what protects it from now on
Who may write: `app_package_revisions`, `tenant_releases` and `customization_patches` take new rows only. A rule in the database refuses every UPDATE and DELETE (0003, 0029), the ERP's login has SELECT and INSERT, and in a pilot no INSERT on patches or approvals (0055). So an altered row needs the database's owner. Each line below is planted as that owner in a test.

| Planted | Refused by, when |
|---|---|
| The stored design altered (`desired_state`) | Its SHA-256 is not the one the release manifest names (`normalizedDefinitionDigest`). Asked at EVERY load; today no load asks it. |
| The design and its own `content_hash` altered together | The same: the manifest still names the old one. |
| A part of the compiled release altered, left out or added | Every part is hashed again, and the parts must be exactly the manifest's list. Every load. |
| Another manifest or root on the release | The root must hash from the manifest's bytes, and be the root of the approval that put this release live (`release_approvals.target_manifest_root`). At save, review, publish, upgrade. |
| A recorded change altered (`payload`) | Its digest, as today. |
| A recorded change altered with its digest | **New:** the approval keeps the digest of each change it approved (`approved_changes`, written by the database itself in the approval's own insert, never by a caller). Before, only the replay saw this. |
| A change planted beside the approved one | It is not in the approval, so it is never taken for the live one. Before: a lockout. |
| The compiler changed | A release names its compiler profile (ADR-0047) and the next change compiles at it. That one profile keeps making the same bytes is proved before we ship: `check:app-release` makes the whole shipped lineage again, and `stored-release-reads` pins designs of companies. Before, a company found it out by being locked out. A draft made before the change and reviewed after it is still refused (section 2). |
| A worker that lies, or a step that was approved but differs | The new change is still made twice, in two processes: when drafted, and again by the staff worker at review or by the server at publish; the roots must be equal. Nothing from the worker is believed about older changes: they are read from the store. |
| A shape today's parser refuses | Still refused (section 5). |
| Another company's release | Every read names company and environment, under row security for the same company; the row read must say the same company again. |

**What is given up, openly.** Somebody who owns the database and rewrites design, all parts, manifest, root, approval, staff proof and evidence so that they agree is not found. The replay did not stop that person either: they could write a fitting change.

## 2. What is compared, and with what
- **Draft:** live release, proved as above, plus the new change. Its release is stored, as today.
- **Review and publish:** the same again from the live release, with the acknowledgement and profile recorded with the draft; the root must be the stored one. If our code changed in between, only this draft is refused: "draft it again".
- **Drafting it again gives a new draft.** Today the old one is found by its bytes and handed back, a dead end. It is found only if it also gives the same release; the unique key of drafts gets the resulting release. The same for a platform upgrade prepared by older code.
- **Two people publish at once:** unchanged. One lock per company; pointer, fence and parent revision are read under it. The second reads "draft it again": its parent is no longer the live design.

## 3. Upgrades
- The OLD chain is no longer made. The source is the live release, loaded and proved.
- The changes are replayed on the new base with today's code, as today. The person reads the difference between their live design and the result, so our newer words arrive there, visibly, and are approved.
- At approval the replay is made again and must give the prepared root.
- Afterwards the approved upgrade is the live release like any other. The chain from before it is only history (what later changes ask about); it is not made again. Its changes must be the ones, in the order, that the upgrade's approval names.

## 4. Every caller of `#reproduce`
| Caller | Today | From now on |
|---|---|---|
| `#prepareReplay` (platform upgrade) | makes the old chain | loads the live release |
| `readyToDraft` (head start) | makes the chain ahead of a save | loads and proves the live release; there is nothing left to compile ahead |
| `#draft` (forms, assistant, command line, company rules and programs) | chain, then the change | live release, then the change |
| `#countedAtZero` (credit limit) | chain | live release |
| `reviewChange`, also a reloaded set's sections | chain + draft, then the last step again for the sections | live release + draft, once, with its sections |
| `reviewWorkflow` | chain + draft | live release + draft |
| `#prepareRequest` (staff worker) | chain + draft | live release + draft, compared |
| `#approveOrStage`, a change | chain + draft | live release + draft, compared |
| `#approveOrStage`, an upgrade | old chain, then the replay | live release, then the replay, compared |
| Taking back (`rollback`, `recover`) | never made anything: loads both | the same, and the load now proves more |

A set of changes is ONE recorded change and is applied whole. The live design after taking back is an older approved release; its own approval is the one asked.

## 5. What stays
- **Words that also make an ID.** Existing IDs stay. A test pins the IDs, field types and binding versions each kind writes (slice 1): rewording such a word is red, and the writer then gives the old word as the field's `key` (FIELD-ID-CHOICE-1), so the name changes and the ID does not.
- **A stored change today's parser refuses.** Row 71 stays for the parser: it may never get stricter about what is stored. The same fixture holds one recorded change of each kind as stored; it must still parse to its own bytes.
- **A later change that must equal what we wrote** (retiring a button). Ruling 32 of batch 283 stays: what a change writes is stored when it is drafted. At a save it now compares with the stored words, which are the ones it was drafted from.

## 6. Does it give the same design? Measured before anything was switched
Applying to the stored design against applying to the replayed chain, for one worked case of each of the 104 kinds with the changes before it (114 steps), and for the chains of 63, 88, 30 and 7 changes the tests hold: the same design, byte for byte, at all 302 steps. Two differences were found, both cured in one place (`authoredOfStored`): the stored form carries the field a lifecycle keeps its stage in, which would be taken for a person's own field; and it sorts fields by ID, so a new page would list "Currency" before "Name". The field is left out (it is made from the lifecycle each time) and fields stand in the order they were made in.

## 7. Speed
One more change on the largest chain of the speed tests (63 changes, 71 record types), in this sandbox (4 cores), the same root both ways:
| | before | after |
|---|---|---|
| After a restart, or on another server: the chain, then the change | 62.0 + 6.6 s | 3.7 s |
| The chain still kept in memory | 6.6 s | 3.7 s |
| A company without changes | 2.7 s | 2.7 s (it starts from the shipped design as it is written, as today) |

## 8. Size
`customization-service.ts` (`#reproduce`, its callers), one new file for the proof of a loaded release, `customization-lineage.ts`, `apply.ts`, `sandbox-chain.ts`, one migration (one column with its trigger, two unique keys), ADR-0013, row 71.
