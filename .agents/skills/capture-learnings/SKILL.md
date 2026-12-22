---
name: capture-learnings
description: How confirmed lessons are recorded in learnings.md and found again.
  Use when a bug or review finding yields a reusable rule, and to look up past
  lessons before working in an unfamiliar area.
---

# Capture learnings

**Reading:** `grep -n '^## ' learnings.md` lists the titles; open what fits.

**Writing:** append to `learnings.md`, at most six lines:

```markdown
## Short imperative title
Date: YYYY-MM-DD
Why: the failure or discovery that earned the rule.
How to apply: the concrete behavior change, testable where possible.
```

- Only lessons confirmed by evidence or a settled review, and only what a capable
  engineer would not already do.
- If it contradicts an earlier entry, replace that entry.
- If it becomes policy, put it in `AGENTS.md`, a skill or an ADR and delete it here.
