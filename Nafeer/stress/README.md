# Stress and flow tests

Plays many users against a copy of the **committed** app on a local MongoDB.
Nothing here can reach production: the copy has no `.env` files, the database
is `nafeer_stress_dev` on 127.0.0.1, and email is printed instead of sent.

```
node stress/prepare.mjs          # copy HEAD and build (after each commit)
node stress/prepare.mjs --worktree   # same, but with uncommitted changes
node stress/run.mjs              # reset database, run every suite (~40s)
node stress/run.mjs flows        # one suite
node stress/run.mjs --serve      # seed and serve on :3100 for browsing
```

Run from `Nafeer/`. Results land in `stress/results/report.json`.

A failed check describes the behaviour we want, so a fixed bug turns green.
Some are product choices rather than bugs; see `stress/FINDINGS.md` (kept out of git while it lists open bugs).
