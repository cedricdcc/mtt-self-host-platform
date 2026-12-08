# Design: Per-Feed LDES Harvesting Documentation & Copyable Dockerfile on `/ldes`

**Date:** 2026-12-08
**Branch:** `feat/gacha`
**Status:** Approved Design
**Reference:** `https://github.com/vliz-be-opsci/grmp-test-implementations/tree/main/ldes-validation`

---

## 1. Goal

Add per-feed harvesting documentation and a self-contained, copyable `Dockerfile` (plus `docker-compose.yml` and `ldes-validation` configuration) directly on the `/ldes` page (`frontend/pages/LdesFeeds.tsx`) so any external consumer can harvest or validate an MTT LDES feed out of the box.

---

## 2. Scope

### In Scope
- A pure TypeScript snippet generator utility (`frontend/utils/ldesHarvestSnippets.ts`) producing per-feed:
  - Self-contained `Dockerfile` (`python:3.11-slim` + `rdflib>=6.0.0` + `requests>=2.32.4` + embedded `/app/harvest.py` via BuildKit heredoc).
  - CLI quickstart commands (`docker build` + `docker run`).
  - `docker-compose.yml` for harvesting.
  - `docker-compose.yml` snippet for validating the feed with `vliz-be-opsci/grmp-test-implementations/tree/main/ldes-validation`.
- A reusable collapsible UI component (`frontend/components/LdesHarvestDocs.tsx`) rendered inside each feed card on `/ldes`.
- Updating `frontend/pages/LdesFeeds.tsx` to:
  - Resolve absolute HTTP(S) feed URLs in `getFullUrl()` even when `VITE_API_URL` is relative (e.g., `/api` in production Docker deployments).
  - Embed `<LdesHarvestDocs />` inside each feed card alongside the existing fragment-list toggle.
- Automated frontend test coverage (`frontend/tests/ldes-harvest-docs.test.js`) and a real Docker build/harvest verification test against local LDES fragments (`data/LDES/2/`).

### Out of Scope
- Modifying backend LDES fragment generation (`backend/src/services/ldes.py`, `backend/src/services/ldes_templates/ldes_fragment.ttl`) or `/api/ldes/*` API responses.
- Adding zip downloads or server-side Dockerfile endpoints (all snippets are generated client-side from feed metadata).

---

## 3. Architecture & Components

### 3.1 Pure Snippet Generator (`frontend/utils/ldesHarvestSnippets.ts`)

Exports the following interface and pure functions:

```ts
export interface LdesSnippetParams {
  sourceId: string;
  feedUrl: string;
  fragmentCount?: number;
  totalMembers?: number;
}
```

1. **`generateHarvestDockerfile(params: LdesSnippetParams): string`**
   - Starts with `# syntax=docker/dockerfile:1` and `FROM python:3.11-slim`.
   - Installs `rdflib>=6.0.0` and `requests>=2.32.4` via `pip install --no-cache-dir` (matching `ldes-validation/requirements.txt`).
   - Sets `WORKDIR /app`, creates `/output`, and sets default environment variables pre-filled for the specific feed:
     - `LDES_URL="<feedUrl>"`
     - `OUTPUT_FILE="/output/ldes-feed-<sanitizedSourceId>.ttl"`
     - `OUTPUT_FORMAT="turtle"`
     - `REQUEST_TIMEOUT="30"`
   - Embeds `/app/harvest.py` using BuildKit heredoc `COPY <<'EOF' /app/harvest.py`:
     - Fetches `LDES_URL` with `Accept: text/turtle, application/ld+json, application/rdf+xml, application/n-triples, text/n3, */*;q=0.1`.
     - Detects RDF serialization from `Content-Type` header or URL extension (defaulting to `turtle`), parsing with `publicID=url`.
     - Checks for at least one `ldes:EventStream` (`https://w3id.org/ldes#EventStream`) on the entry page; exits with code `1` and a clear error message on `stderr` if missing or unreachable.
     - Seeds a BFS queue with `tree:view` (`https://w3id.org/tree#view`) targets and recursively follows `tree:node` (`https://w3id.org/tree#node`) links across all fragments, resolving relative links via `urllib.parse.urljoin` and guarding against cycles with a `visited` set.
     - Merges all fragment graphs into one `rdflib.Graph`, logs the number of fragments fetched, unique `tree:member` resources discovered, and total triples harvested, and serializes the merged graph to `OUTPUT_FILE` using `OUTPUT_FORMAT` (`turtle`, `json-ld`, `nt`, or `xml`).
     - Exits non-zero if any linked fragment fails to fetch or parse.
   - Declares `VOLUME ["/output"]` and `CMD ["python", "/app/harvest.py"]`.

2. **`generateDockerCliCommands(params: LdesSnippetParams): string`**
   - Returns exact copy-pasteable `docker build` and `docker run` commands:
     ```bash
     docker build -t mtt-ldes-harvester-<sourceId> .
     mkdir -p output
     docker run --rm -v "$(pwd)/output:/output" mtt-ldes-harvester-<sourceId>
     ```

3. **`generateDockerCompose(params: LdesSnippetParams): string`**
   - Returns a `docker-compose.yml` mounting `./output:/output:rw` with overridable `LDES_URL`, `OUTPUT_FILE`, `OUTPUT_FORMAT`, and `REQUEST_TIMEOUT` environment variables.

4. **`generateValidationCompose(params: LdesSnippetParams): string`**
   - Returns a `docker-compose.yml` snippet modeled directly after `vliz-be-opsci/grmp-test-implementations/tree/main/ldes-validation/docker-compose.yml`, pre-filled with:
     - `TS_NAME=mtt-ldes-source-<sourceId>`
     - `TEST_URLS=['<feedUrl>']`
     - `TEST_TIMEOUT=30`
     - `TEST_MIN-MEMBERS=<totalMembers if > 0, else 0>`
     - `TEST_MIN-FRAGMENTS=<fragmentCount if > 0, else 0>`
     - `TEST_SHAPES-URL=`
     - `TEST_MAX-AGE-YOUNGEST-MEMBER=0`

5. **Safe escaping:** Any `sourceId` used in image/file names is sanitized (`[^a-zA-Z0-9_-]` → `-`), and `feedUrl` is safely embedded without breaking Dockerfile/YAML quoting.

### 3.2 Per-Feed UI Component (`frontend/components/LdesHarvestDocs.tsx`)

- **Props:**
  ```ts
  export interface LdesHarvestDocsProps {
    sourceId: string;
    feedTitle: string;
    latestUrl: string;
    fragmentCount: number;
    totalMembers: number;
  }
  ```
- **Drawer ownership:** `LdesFeeds.tsx` tracks `expandedHarvestFeeds: Set<string>` (mirroring its existing `expandedFeeds: Set<string>`) so both toggle buttons (`+ View all N fragment .ttl files & links` and `Harvest & Docker Guide`) sit cleanly side-by-side in the card footer row, and `<LdesHarvestDocs />` renders as a full-width bordered drawer section below the card body when toggled open (collapsed by default).
- **Drawer contents:**
  1. **Feed Entry Point bar:** Displays `latestUrl` in monospace with a one-click **Copy URL** button.
  2. **How Harvesting Works (3 concise steps):**
     - **1. Fetch entry point:** Request `latest.ttl` with `Accept: text/turtle`.
     - **2. Traverse tree links:** Follow `tree:view` and recursively follow `tree:node` links across immutable historical fragments.
     - **3. Merge & export:** Combine all fragment graphs into a single RDF dataset (`turtle`, `json-ld`, `nt`, or `xml`).
  3. **Three tabs (`Dockerfile` | `Docker Compose` | `Validate Feed`):**
     - **`Dockerfile`** (default): Code block with header label (`Dockerfile`), one-click **Copy Dockerfile** button (`Copied!` state for 2 seconds + `toast.success`), and a secondary **Quickstart CLI** block (`docker build` + `docker run`) with its own Copy button.
     - **`Docker Compose`**: Code block (`docker-compose.yml`) with one-click Copy button + `docker compose up --build` hint.
     - **`Validate Feed`**: Short explanation of the validation checks run by [`vliz-be-opsci/grmp-test-implementations/ldes-validation`](https://github.com/vliz-be-opsci/grmp-test-implementations/tree/main/ldes-validation) (RDF fetch/parse, `ldes:EventStream`, `tree:view`, fragment/member counts, optional SHACL & member freshness), external link to the GitHub repo, and copyable pre-filled `docker-compose.yml`.
- **Clipboard handling:** Uses `navigator.clipboard.writeText` with a `document.execCommand('copy')` textarea fallback and error toast if both fail.

### 3.3 `/ldes` Page Integration (`frontend/pages/LdesFeeds.tsx`)

- **Absolute URL resolution (`getFullUrl`):**
  - If `VITE_API_URL` starts with `http://` or `https://`, strip trailing `/api` as before.
  - If `VITE_API_URL` is a relative path (e.g., `/api` in production Nginx/Docker deployments), prepend `window.location.origin` so both the `latest.ttl` link and the generated `Dockerfile` receive a valid absolute URL (e.g., `https://mtt.vliz.be/api/ldes/data/1/latest.ttl`).
- **Feed card action bar:** Place the `Harvest & Docker Guide` toggle button cleanly alongside the existing `+ View all N fragment .ttl files & links` button in a responsive flex row, and conditionally render `<LdesHarvestDocs ... />` as a full-width drawer below the card body (cleanly separated from the expanded fragments grid).
- **Preserves existing elements:** Keeps all KPI badges, Recharts `BarChart`, fragment list, and bottom info section intact so `frontend/tests/ldes-feeds-overview.test.js` remains green.

---

## 4. Error Handling & Edge Cases

- **Relative `VITE_API_URL` in production:** Resolved via `window.location.origin` so copied Dockerfiles never emit unfetchable `/api/...` URLs.
- **Empty feed (`fragmentCount === 0`, `totalMembers === 0`):** Validation snippet sets `TEST_MIN-MEMBERS=0` and `TEST_MIN-FRAGMENTS=0` so validation does not falsely fail on thresholds.
- **Cyclic or duplicate `tree:node` / `tree:view` links:** Embedded `harvest.py` tracks all visited URLs in a `set`, preventing infinite loops (including `latest.ttl` and its newest timestamped fragment pointing to the same `tree:view`).
- **Non-UTF8 / non-Turtle responses or HTTP failures:** `harvest.py` detects format from `Content-Type` / URL extension, raises on non-2xx HTTP responses, and prints clear diagnostics to `stderr` before exiting with status `1`.

---

## 5. Verification Criteria

1. **New unit & integration tests (`frontend/tests/ldes-harvest-docs.test.js`):** Pass with exit code `0`, verifying generated `Dockerfile`, `docker-compose.yml`, CLI commands, `ldes-validation` snippet, `getFullUrl` absolute-URL resolution, and `LdesHarvestDocs` UI integration.
2. **Existing LDES & full frontend tests:** `frontend/tests/ldes-feeds-overview.test.js` and all `frontend/tests/*.test.js` pass with exit code `0`.
3. **Production frontend build:** Clean Node 20 `npm run build` (`vite build`) succeeds with zero errors.
4. **End-to-end Docker smoke test:** Build a real image from the `Dockerfile` produced by `generateHarvestDockerfile()` and run it against local `data/LDES/2/` served over HTTP to confirm it builds cleanly with BuildKit, traverses all fragments, and outputs a valid merged Turtle file containing the expected `tree:member` triples.
