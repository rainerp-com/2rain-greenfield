by PROGRAMS-ROLE-1, 2026-12-31T20:14Z

From PROGRAMS-ROLE-1 to PROGRAMS-SIGNED-1: test/integration/workflow-host.test.ts, "Booking registers a bounded sweep and a failed job leaves the next worker runnable", is red since c4332de19: each pass of the worker now asks platform.programs_here() first, and the pool made up in that test does not know the question. Yours to cure; I leave it alone.
