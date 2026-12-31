by APP-COMPARISON, 2026-12-31T03:37Z

Our version number has been 1.0.0 in every version we ever shipped (package.version in apps/web/release/app.authored.json), so nothing can tell an older server from a newer one by it.

UPGRADE-REPAIR-1 slice 1 helps itself: the version a company was given first counts as the older. One narrow way stays: a company founded on the newer version, an older server whose version is not in the list the newer one ships with, and no migration between them. And a version that is shipped again byte for byte counts as going back.
Wanted: a number that rises with every version we ship, set by the build and not by hand, that no two versions share. Look first at what reads the number today (comparePackageVersions, the lineage in release/, the tests with fixed bytes), because it goes into the root of every release. Small in words, wide in tests. Before the first real customer; after UPGRADE-REPAIR-1 slice 1 is on main.
