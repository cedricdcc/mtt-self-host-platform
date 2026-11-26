# Design: Merge `upstream/main` and Replace Conor Delaney Blog Mentions

**Date:** 2026-11-26
**Branch:** `feat/gacha`
**Status:** Approved Design

---

## 1. Goal

Bring `feat/gacha` up to date with the latest commits from `upstream/main` (`marine-term-translations/mtt-self-host-platform`), then replace every mention of Conor/Conner Delaney across blog posts and blog-related UI/backend surfaces with **Cedric Decruw**.

---

## 2. Scope

### In Scope
- Cleaning two stray trailing-newline diffs in `docs/superpowers/plans/2026-10-29-oceanarium-fish-and-tank-ux.md` and `docs/superpowers/specs/2026-10-29-oceanarium-fish-and-tank-ux-design.md` before merging.
- Fetching `upstream/main` and merging it into `feat/gacha` as a clean merge commit.
- Auditing all tracked source, content, and template files (outside `docs/superpowers/`) after the merge for any spelling variant of Conor/Conner Delaney (`conor`, `connor`, `conner`, `delaney`, `delany`).
- Updating all matches across blog posts (`frontend/pages/blog/*`), blog metadata (`frontend/src/blogRegistry.ts`), video components (`frontend/components/blog/BlogSummaryVideo.tsx`), blog teasers (`frontend/pages/Dashboard.tsx`), backend email templates/routes (`backend/src/templates/email/blogpost-notification.html`, `backend/src/routes/mail.routes.js`), and any new blog/announcement files merged from `upstream/main`.
- Committing the author replacement edits in a dedicated second commit on `feat/gacha`.
- Verifying git history, zero remaining matches, frontend build, and existing tests.

### Out of Scope
- Modifying unrelated blog authors (for example, `Joanna Goley` in `frontend/src/blogRegistry.ts`, `frontend/pages/blog/LostInTranslation.tsx`, and `backend/src/routes/mail.routes.js` stays unchanged).
- Updating `origin/main` or fast-forwarding local `main`.
- Pushing `feat/gacha` to `origin` (changes stay local unless explicitly requested later).
- Adding a content-specific regression test.

---

## 3. Workflow & Architecture

The work is intentionally split into two sequential, isolated commits on `feat/gacha`:

1. **Commit 1 — Upstream Merge (`upstream/main` into `feat/gacha`)**
   - Restore the two unstaged trailing-newline edits in `docs/superpowers/` via `git checkout --` so the working tree is clean.
   - Run `git fetch upstream main`.
   - Run `git merge upstream/main`.
   - **Conflict resolution:** Inspect every conflicting hunk carefully. Preserve both `feat/gacha`'s feature work (oceanarium/gacha) and `upstream/main`'s latest fixes/content. If a conflict occurs specifically on blog authorship between Conor Delaney and Cedric Decruw, keep Cedric Decruw. Do not fold unrelated author edits into the merge commit.

2. **Commit 2 — Author Replacement (`docs(blog): replace Conor Delaney mentions with Cedric Decruw`)**
   - Audit all tracked files outside `docs/superpowers/`:
     ```bash
     git grep -inE "conor|connor|conner|delaney|delany" -- ':!docs/superpowers'
     ```
   - Inspect any newly added or modified blog/announcement files brought in by `upstream/main` to catch indirect references (avatars, roles, bios, or first-name references in Conor Delaney's sections).
   - Apply the replacement rules below to every match:
     - **Known match on `feat/gacha`:** `frontend/pages/Dashboard.tsx` (line 386):
       - Before: `Read Conor Delaney's announcement of our ready-to-use self-hosted translation infrastructure.`
       - After: `Read Cedric Decruw's announcement of our ready-to-use self-hosted translation infrastructure.`
     - **Name variants & possessives:** Replace `Conor Delaney`, `Conner Delaney`, `Connor Delaney`, possessive forms (`Conor Delaney's`), and standalone first/last-name references referring to him with `Cedric Decruw` / `Cedric Decruw's`.
     - **Avatars & alt text:** Update `ui-avatars.com` URLs (`name=Conor+Delaney` or URL-encoded equivalents) to `name=Cedric+Decruw`, and update matching `alt` attributes to `Cedric Decruw`.
     - **Tied roles/titles:** If a matched block includes a role/title specific to Conor Delaney, update it to `Lead Developer, VLIZ` (matching `frontend/pages/blog/LostInTranslation.tsx`).
   - Commit all replacement changes as a separate focused commit.

---

## 4. Error Handling & Edge Cases

- **Uncommitted changes blocking merge:** Handled upfront by discarding the two confirmed stray newline edits in `docs/superpowers/`. If any unexpected untracked or modified files appear, stop and clarify before proceeding.
- **Merge conflicts:** Resolved file-by-file without using blanket `--ours`/`--theirs` flags so neither `feat/gacha` nor `upstream/main` changes are lost.
- **Case / spelling mismatches:** The grep pattern `conor|connor|conner|delaney|delany` (case-insensitive) ensures spelling variations like `Conor` vs `Conner` are caught uniformly.
- **Non-blog false positives:** Every grep match is reviewed in context before editing so unrelated words or non-blog code identifiers (if any) are never blindly overwritten.

---

## 5. Verification Criteria

All four checks must pass before claiming completion:

1. **Upstream ancestry:** `git merge-base --is-ancestor upstream/main HEAD` exits `0`.
2. **Clean two-commit history:** `git status` is clean and `git log --oneline -n 5` shows the merge commit followed by the author replacement commit.
3. **Zero remaining mentions:** `git grep -inE "conor|connor|conner|delaney|delany" -- ':!docs/superpowers'` exits `1` (no matches).
4. **Build & tests:** Frontend production build (`cd frontend && npm run build`) succeeds with zero errors, and relevant frontend/backend tests pass.
