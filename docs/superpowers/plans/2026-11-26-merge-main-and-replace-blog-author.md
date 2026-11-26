# Merge `upstream/main` and Replace Conor Delaney Blog Mentions Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Merge the latest commits from `upstream/main` into `feat/gacha` and replace every mention of Conor/Conner Delaney across blog posts and blog-related UI/backend surfaces with Cedric Decruw.

**Architecture:** Execute the work as two clean, isolated commits on `feat/gacha`: first a merge commit bringing in `upstream/main` after clearing two stray newline edits, and second a dedicated copy/authorship commit driven by a post-merge repository-wide audit. Every match is verified in context and validated with a zero-match grep check, a production frontend build, and the existing frontend/backend test suites.

**Tech Stack:** Git, TypeScript / React / Vite (`frontend/`), Node.js / Express (`backend/`).

## Global Constraints

- Integrate from remote `upstream` (`marine-term-translations/mtt-self-host-platform`) `main` into `feat/gacha` via `git merge upstream/main` — do NOT rebase, do NOT touch `origin/main` or local `main`, and do NOT push `feat/gacha` unless explicitly asked.
- Keep the upstream merge and the author replacement in two separate commits (`merge` commit first, `docs(blog): replace Conor Delaney mentions with Cedric Decruw` second).
- Replace all spelling variants (`Conor Delaney`, `Conner Delaney`, `Connor Delaney`, possessives, and standalone references in his sections) across blog posts and blog-related UI/backend surfaces (including `frontend/pages/Dashboard.tsx`, `frontend/pages/blog/*`, `frontend/src/blogRegistry.ts`, `frontend/components/blog/BlogSummaryVideo.tsx`, `backend/src/templates/email/blogpost-notification.html`, `backend/src/routes/mail.routes.js`, and any newly merged blog/announcement files).
- Update any matched `ui-avatars.com` URLs to `name=Cedric+Decruw` and `alt` attributes to `Cedric Decruw`; if a matched section carries a role/title tied specifically to Conor Delaney, update it to `Lead Developer, VLIZ`.
- Leave unrelated authors (such as `Joanna Goley` in `frontend/src/blogRegistry.ts`, `frontend/pages/blog/LostInTranslation.tsx`, and `backend/src/routes/mail.routes.js`) untouched.
- Never use blanket `--ours` or `--theirs` during merge conflict resolution; inspect and merge each conflict hunk manually.

---

### Task 1: Clean Working Tree and Merge `upstream/main` into `feat/gacha`

**Files:**
- Restore (discard stray trailing newline): `docs/superpowers/plans/2026-10-29-oceanarium-fish-and-tank-ux.md`
- Restore (discard stray trailing newline): `docs/superpowers/specs/2026-10-29-oceanarium-fish-and-tank-ux-design.md`
- Merge: `upstream/main` into `feat/gacha` (incoming files determined by `git fetch upstream main`)

**Interfaces:**
- Consumes: Clean `feat/gacha` branch with spec and plan already committed.
- Produces: Merged `feat/gacha` branch where `upstream/main` is an ancestor of `HEAD`, with a clean working tree ready for the post-merge audit in Task 2.

- [ ] **Step 1: Verify branch and discard the two stray trailing-newline edits**

Run:
```bash
git branch --show-current
git diff docs/superpowers/plans/2026-10-29-oceanarium-fish-and-tank-ux.md docs/superpowers/specs/2026-10-29-oceanarium-fish-and-tank-ux-design.md
```
Expected: Current branch is `feat/gacha`, and the diff shows only `+` trailing blank lines on both files.

Restore both files and confirm the working tree is clean:
```bash
git checkout -- docs/superpowers/plans/2026-10-29-oceanarium-fish-and-tank-ux.md docs/superpowers/specs/2026-10-29-oceanarium-fish-and-tank-ux-design.md
git status --short
```
Expected: Empty output (clean working tree). If any unexpected modified/untracked files exist, stop and inspect before proceeding.

- [ ] **Step 2: Fetch `upstream/main` and inspect incoming commits**

Run:
```bash
git fetch upstream main
git log --oneline --stat HEAD..upstream/main
```
Expected: Shows all commits on `upstream/main` not yet in `feat/gacha`, along with the list of modified/added files (pay special attention to any files under `frontend/pages/blog/`, `frontend/src/blogRegistry.ts`, `frontend/pages/Dashboard.tsx`, `frontend/components/blog/`, or `backend/src/`).

- [ ] **Step 3: Merge `upstream/main` into `feat/gacha`**

Run:
```bash
git merge upstream/main -m "Merge branch 'main' of https://github.com/marine-term-translations/mtt-self-host-platform into feat/gacha"
```
Expected: Either merges cleanly into a new merge commit, OR pauses with merge conflicts.

- [ ] **Step 4: Resolve any merge conflicts (if Step 3 paused on conflicts)**

Run:
```bash
git status --short
git diff --name-only --diff-filter=U
```
For each conflicted file:
1. Read the file around every `<<<<<<<`, `=======`, `>>>>>>>` marker.
2. Preserve both `feat/gacha`'s feature changes (oceanarium/gacha) and `upstream/main`'s fixes/content.
3. If a conflict specifically pits Conor Delaney authorship against Cedric Decruw authorship, keep Cedric Decruw.
4. Stage each resolved file with `git add <file>` and confirm zero conflict markers remain (`git diff --check`).
5. Complete the merge with `git commit --no-edit`.

- [ ] **Step 5: Verify merge ancestry and clean status**

Run:
```bash
git merge-base --is-ancestor upstream/main HEAD && echo "UPSTREAM_MERGED_OK"
git status --short
git log --oneline -n 3
```
Expected: Prints `UPSTREAM_MERGED_OK`, `git status --short` is empty, and `HEAD` is the merge commit from `upstream/main`.

---

### Task 2: Audit and Replace All Conor/Conner Delaney Mentions with Cedric Decruw

**Files:**
- Modify: `frontend/pages/Dashboard.tsx:380-396` (known match on line 386)
- Modify (conditional on post-merge audit): any additional files under `frontend/` or `backend/` matched by the post-merge grep or newly added blog/announcement files from `upstream/main`

**Interfaces:**
- Consumes: Merged `feat/gacha` branch from Task 1 (`upstream/main` is an ancestor of `HEAD`).
- Produces: Dedicated commit `docs(blog): replace Conor Delaney mentions with Cedric Decruw` with zero remaining matches outside `docs/superpowers/`, green frontend build, and passing tests.

- [ ] **Step 1: Run the post-merge repository audit**

Run:
```bash
git grep -inE "conor|connor|conner|delaney|delany" -- ':!docs/superpowers'
```
Also list all blog-related files now tracked on `HEAD` to check for indirect mentions (avatars, bios, roles):
```bash
git ls-files '*blog*' '*Blog*'
```
Expected: At minimum matches `frontend/pages/Dashboard.tsx:386` (`Read Conor Delaney's announcement of our ready-to-use self-hosted translation infrastructure.`), plus any matches brought in by `upstream/main`.

- [ ] **Step 2: Replace the known match in `frontend/pages/Dashboard.tsx`**

Read lines 374–397 of `frontend/pages/Dashboard.tsx`, then replace:
```tsx
                <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 line-clamp-1">
                  Read Conor Delaney's announcement of our ready-to-use self-hosted translation infrastructure.
                </p>
```
with:
```tsx
                <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 line-clamp-1">
                  Read Cedric Decruw's announcement of our ready-to-use self-hosted translation infrastructure.
                </p>
```

- [ ] **Step 3: Replace every additional match found in Step 1 (if any)**

For each additional file returned by Step 1's `git grep`:
1. Read surrounding lines of every match to confirm it refers to Conor/Conner Delaney in blog or blog-related content (do not blindly overwrite unrelated identifiers).
2. Apply these exact replacements:
   - Full name & variants (`Conor Delaney`, `Conner Delaney`, `Connor Delaney`) → `Cedric Decruw`
   - Possessive forms (`Conor Delaney's`, `Conner Delaney's`) → `Cedric Decruw's`
   - Standalone first/last name (`Conor`, `Delaney`) inside a quote/bio attributed to him → `Cedric` / `Cedric Decruw`
   - Avatar URLs (`https://ui-avatars.com/api/?name=Conor+Delaney...` or `%20`) → `name=Cedric+Decruw`
   - Matching `alt` attributes (`alt="Conor Delaney"`) → `alt="Cedric Decruw"`
   - Role/title tied specifically to Conor Delaney in a matched author block → `Lead Developer, VLIZ`
3. Verify unrelated authors (such as `Joanna Goley`) were NOT modified.

- [ ] **Step 4: Verify zero remaining mentions outside `docs/superpowers/`**

Run:
```bash
git grep -inE "conor|connor|conner|delaney|delany" -- ':!docs/superpowers' || echo "ZERO_MATCHES_OK"
```
Expected: No grep lines printed; prints `ZERO_MATCHES_OK`.

Also review the exact diff:
```bash
git diff
```
Expected: Only intentional Conor/Conner Delaney → Cedric Decruw replacements (and no unrelated author edits).

- [ ] **Step 5: Run frontend build and frontend/backend tests**

Run frontend production build:
```bash
cd frontend && npm run build
```
Expected: `vite build` succeeds with exit code `0` and zero TypeScript/Vite errors.

Run frontend tests:
```bash
cd frontend && for f in tests/*.test.js; do echo "=== $f ===" && node "$f" || exit 1; done
```
Expected: Every test script exits `0`.

Run backend tests:
```bash
cd backend && npm test
```
Expected: All backend tests pass with exit code `0`.

- [ ] **Step 6: Commit the author replacement changes**

Stage only the modified files from Steps 2–3 and commit:
```bash
git status --short
git add <modified-files>
git commit -m "docs(blog): replace Conor Delaney mentions with Cedric Decruw"
```

Verify final repository state:
```bash
git merge-base --is-ancestor upstream/main HEAD && echo "UPSTREAM_MERGED_OK"
git status --short
git log --oneline -n 5
```
Expected: `UPSTREAM_MERGED_OK`, empty `git status --short`, and `git log --oneline -n 5` shows the upstream merge commit followed immediately by `docs(blog): replace Conor Delaney mentions with Cedric Decruw`.
