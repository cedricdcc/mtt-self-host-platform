# Per-Feed LDES Harvesting Documentation & Copyable Dockerfile Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add per-feed LDES harvesting documentation, a self-contained copyable `Dockerfile`, `docker-compose.yml`, CLI commands, and a `ldes-validation` guide to the `/ldes` page (`frontend/pages/LdesFeeds.tsx`).

**Architecture:** Extract all pure URL resolution and Docker/validation snippet builders into `frontend/utils/ldesHarvestSnippets.ts`, render them inside a collapsible per-feed drawer component (`frontend/components/LdesHarvestDocs.tsx`), and wire it into `frontend/pages/LdesFeeds.tsx` with hardened absolute URL resolution. Verify with behavioral TypeScript unit tests, UI integration tests, a real Docker build/harvest smoke test against local LDES fragments, and a clean Node 20 frontend production build.

**Tech Stack:** React 18, TypeScript 5.8, Tailwind CSS, Lucide React (`0.344.0`), `react-hot-toast`, Vite 6, Docker BuildKit (`# syntax=docker/dockerfile:1`), Python 3.11 + `rdflib>=6.0.0` + `requests>=2.32.4`.

## Global Constraints

- Frontend `/ldes` page only — do NOT modify backend LDES generation (`backend/src/services/ldes.py`, `backend/src/services/ldes_templates/ldes_fragment.ttl`) or `/api/ldes/*` API routes.
- Each feed's copyable `Dockerfile` MUST be completely self-contained (`# syntax=docker/dockerfile:1`, `FROM python:3.11-slim`, `rdflib>=6.0.0`, `requests>=2.32.4`, embedded `/app/harvest.py` via BuildKit heredoc `COPY <<'EOF'`) and pre-filled with that feed's absolute `latest.ttl` URL.
- Embedded `/app/harvest.py` must follow `tree:view` and recursively follow `tree:node` links with a `visited` set, verify at least one `ldes:EventStream` exists, merge all fragments into one `rdflib.Graph`, and serialize to `OUTPUT_FILE` in `OUTPUT_FORMAT` (`turtle` default).
- Include three tabs per feed: `Dockerfile` (with quickstart CLI underneath), `Docker Compose`, and `Validate Feed` referencing `https://github.com/vliz-be-opsci/grmp-test-implementations/tree/main/ldes-validation`.
- `LdesFeeds.tsx` must preserve all existing KPI badges, Recharts `BarChart`, fragment list drawer, and keep `frontend/tests/ldes-feeds-overview.test.js` passing.
- `getFullUrl()` in `LdesFeeds.tsx` must resolve relative `VITE_API_URL` values (such as `/api`) against `window.location.origin` so copied Dockerfiles always contain absolute HTTP(S) URLs.

---

### Task 1: Implement Pure LDES Snippet Generator & Absolute URL Helper

**Files:**
- Create: `frontend/utils/ldesHarvestSnippets.ts`
- Test: `frontend/tests/ldes-harvest-docs.test.js`

**Interfaces:**
- Consumes: none (standalone pure TypeScript utility).
- Produces:
  - `LdesSnippetParams` interface (`{ sourceId: string; feedUrl: string; fragmentCount?: number; totalMembers?: number }`)
  - `LDES_VALIDATION_REPO_URL: string`
  - `sanitizeSourceSlug(sourceId: string): string`
  - `resolveLdesFeedUrl(feedPath: string, apiUrl?: string, origin?: string): string`
  - `generateHarvestDockerfile(params: LdesSnippetParams): string`
  - `generateDockerCliCommands(params: LdesSnippetParams): string`
  - `generateDockerCompose(params: LdesSnippetParams): string`
  - `generateValidationCompose(params: LdesSnippetParams): string`

- [ ] **Step 1: Write the failing behavioral test for `ldesHarvestSnippets.ts`**

Create `frontend/tests/ldes-harvest-docs.test.js`:

```javascript
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function loadTsModule(tsFilePath) {
  const source = fs.readFileSync(tsFilePath, 'utf8');
  const transpiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.ES2022,
      target: ts.ScriptTarget.ES2022,
    },
  });
  const dataUrl = `data:text/javascript;base64,${Buffer.from(transpiled.outputText, 'utf8').toString('base64')}`;
  return import(dataUrl);
}

async function run() {
  console.log('Running LDES Harvest Docs & Dockerfile tests...');

  const snippetsPath = path.join(__dirname, '../utils/ldesHarvestSnippets.ts');
  assert.ok(fs.existsSync(snippetsPath), 'frontend/utils/ldesHarvestSnippets.ts must exist');

  const mod = await loadTsModule(snippetsPath);

  // 1. URL resolution: absolute VITE_API_URL
  assert.strictEqual(
    mod.resolveLdesFeedUrl('api/ldes/data/1/latest.ttl', 'https://mtt.vliz.be/api', 'https://ignored.example'),
    'https://mtt.vliz.be/api/ldes/data/1/latest.ttl',
    'Absolute VITE_API_URL should strip /api and join path cleanly'
  );

  // 2. URL resolution: relative VITE_API_URL (/api in production Docker/Nginx)
  assert.strictEqual(
    mod.resolveLdesFeedUrl('api/ldes/data/1/latest.ttl', '/api', 'https://mtt.vliz.be'),
    'https://mtt.vliz.be/api/ldes/data/1/latest.ttl',
    'Relative VITE_API_URL (/api) must prepend origin so Dockerfile gets an absolute URL'
  );
  assert.strictEqual(
    mod.resolveLdesFeedUrl('/api/ldes/data/2/latest.ttl', '/api/', 'https://mtt.vliz.be/'),
    'https://mtt.vliz.be/api/ldes/data/2/latest.ttl',
    'Leading/trailing slashes must normalize cleanly'
  );

  // 3. Slug sanitization
  assert.strictEqual(mod.sanitizeSourceSlug('1'), '1');
  assert.strictEqual(mod.sanitizeSourceSlug('nerc/p02 v1'), 'nerc-p02-v1');

  // 4. Self-contained Dockerfile generation
  const params = {
    sourceId: '1',
    feedUrl: 'https://mtt.vliz.be/api/ldes/data/1/latest.ttl',
    fragmentCount: 12,
    totalMembers: 45,
  };
  const dockerfile = mod.generateHarvestDockerfile(params);
  assert.ok(dockerfile.startsWith('# syntax=docker/dockerfile:1\n'), 'Dockerfile must start with BuildKit syntax directive');
  assert.ok(dockerfile.includes('FROM python:3.11-slim'), 'Dockerfile must use python:3.11-slim');
  assert.ok(dockerfile.includes('rdflib>=6.0.0') && dockerfile.includes('requests>=2.32.4'), 'Dockerfile must install rdflib and requests');
  assert.ok(dockerfile.includes(`ENV LDES_URL="${params.feedUrl}"`), 'Dockerfile must pre-fill LDES_URL');
  assert.ok(dockerfile.includes('ENV OUTPUT_FILE="/output/ldes-feed-1.ttl"'), 'Dockerfile must set default OUTPUT_FILE');
  assert.ok(dockerfile.includes("COPY <<'EOF' /app/harvest.py"), 'Dockerfile must embed /app/harvest.py via heredoc');
  assert.ok(dockerfile.includes('https://w3id.org/ldes#') && dockerfile.includes('https://w3id.org/tree#'), 'Embedded harvester must declare LDES and TREE namespaces');
  assert.ok(dockerfile.includes('TREE.view') && dockerfile.includes('TREE.node'), 'Embedded harvester must traverse tree:view and tree:node');
  assert.ok(dockerfile.includes('LDES.EventStream'), 'Embedded harvester must verify ldes:EventStream');
  assert.ok(dockerfile.includes('CMD ["python", "/app/harvest.py"]'), 'Dockerfile must run /app/harvest.py');

  // 5. CLI commands
  const cli = mod.generateDockerCliCommands(params);
  assert.ok(cli.includes('docker build -t mtt-ldes-harvester-1 .'), 'CLI must include docker build command');
  assert.ok(cli.includes('docker run --rm -v "$(pwd)/output:/output" mtt-ldes-harvester-1'), 'CLI must include docker run command');

  // 6. Docker Compose for harvesting
  const compose = mod.generateDockerCompose(params);
  assert.ok(compose.includes('services:'), 'Compose must define services');
  assert.ok(compose.includes('./output:/output:rw'), 'Compose must mount ./output:/output:rw');
  assert.ok(compose.includes(`LDES_URL=${params.feedUrl}`), 'Compose must pre-fill LDES_URL');

  // 7. Validation Compose inspired by vliz-be-opsci/grmp-test-implementations/ldes-validation
  const validationCompose = mod.generateValidationCompose(params);
  assert.ok(validationCompose.includes('ldesvalidation:'), 'Validation compose must define ldesvalidation service');
  assert.ok(validationCompose.includes(`TEST_URLS=['${params.feedUrl}']`), 'Validation compose must pre-fill TEST_URLS');
  assert.ok(validationCompose.includes('TEST_MIN-MEMBERS=45'), 'Validation compose must set TEST_MIN-MEMBERS from totalMembers');
  assert.ok(validationCompose.includes('TEST_MIN-FRAGMENTS=12'), 'Validation compose must set TEST_MIN-FRAGMENTS from fragmentCount');

  // Empty feed edge case
  const emptyValidation = mod.generateValidationCompose({
    sourceId: '99',
    feedUrl: 'https://mtt.vliz.be/api/ldes/data/99/latest.ttl',
    fragmentCount: 0,
    totalMembers: 0,
  });
  assert.ok(emptyValidation.includes('TEST_MIN-MEMBERS=0'), 'Empty feed should set TEST_MIN-MEMBERS=0');
  assert.ok(emptyValidation.includes('TEST_MIN-FRAGMENTS=0'), 'Empty feed should set TEST_MIN-FRAGMENTS=0');

  assert.strictEqual(
    mod.LDES_VALIDATION_REPO_URL,
    'https://github.com/vliz-be-opsci/grmp-test-implementations/tree/main/ldes-validation'
  );

  console.log('✓ All LDES Harvest Docs snippet tests passed!');
}

run().catch((err) => {
  console.error('Test failure:', err);
  process.exit(1);
});
```

- [ ] **Step 2: Run the test to verify it fails (RED)**

Run:
```bash
node frontend/tests/ldes-harvest-docs.test.js
```
Expected: FAIL with `AssertionError: frontend/utils/ldesHarvestSnippets.ts must exist`.

- [ ] **Step 3: Implement `frontend/utils/ldesHarvestSnippets.ts`**

Create `frontend/utils/ldesHarvestSnippets.ts`:

```ts
export interface LdesSnippetParams {
  sourceId: string;
  feedUrl: string;
  fragmentCount?: number;
  totalMembers?: number;
}

export const LDES_VALIDATION_REPO_URL =
  'https://github.com/vliz-be-opsci/grmp-test-implementations/tree/main/ldes-validation';

/**
 * Sanitize a sourceId for safe use in Docker image tags, container names, and file paths.
 */
export function sanitizeSourceSlug(sourceId: string): string {
  const cleaned = String(sourceId || 'feed')
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || 'feed';
}

/**
 * Escape a URL for safe double-quoted Dockerfile ENV interpolation.
 */
function escapeDoubleQuoted(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

/**
 * Escape a URL for safe single-quoted Python/YAML literals.
 */
function escapeSingleQuoted(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

/**
 * Resolve a backend-provided relative LDES path (e.g., "api/ldes/data/1/latest.ttl")
 * into a guaranteed absolute HTTP(S) URL suitable for copy-pasting into Dockerfiles.
 */
export function resolveLdesFeedUrl(
  feedPath: string,
  apiUrl: string = 'http://localhost:5000/api',
  origin?: string
): string {
  const normalizedPath = feedPath.startsWith('/') ? feedPath : `/${feedPath}`;
  let baseUrl = (apiUrl || '').trim();

  if (baseUrl.endsWith('/api/')) {
    baseUrl = baseUrl.slice(0, -5);
  } else if (baseUrl.endsWith('/api')) {
    baseUrl = baseUrl.slice(0, -4);
  }

  if (baseUrl.endsWith('/')) {
    baseUrl = baseUrl.slice(0, -1);
  }

  if (/^https?:\/\//i.test(baseUrl)) {
    return `${baseUrl}${normalizedPath}`;
  }

  const normalizedOrigin = (origin || '').trim().replace(/\/+$/, '');
  if (normalizedOrigin) {
    return `${normalizedOrigin}${baseUrl}${normalizedPath}`;
  }

  return `${baseUrl}${normalizedPath}`;
}

/**
 * Generate a standalone, copy-pasteable BuildKit Dockerfile that harvests an entire
 * LDES feed (latest.ttl -> tree:view -> recursive tree:node links) into a merged RDF file.
 * Inspired by https://github.com/vliz-be-opsci/grmp-test-implementations/tree/main/ldes-validation.
 */
export function generateHarvestDockerfile(params: LdesSnippetParams): string {
  const slug = sanitizeSourceSlug(params.sourceId);
  const safeUrl = escapeDoubleQuoted(params.feedUrl);

  return `# syntax=docker/dockerfile:1
FROM python:3.11-slim

RUN pip install --no-cache-dir "rdflib>=6.0.0" "requests>=2.32.4"

WORKDIR /app
RUN mkdir -p /output

ENV LDES_URL="${safeUrl}"
ENV OUTPUT_FILE="/output/ldes-feed-${slug}.ttl"
ENV OUTPUT_FORMAT="turtle"
ENV REQUEST_TIMEOUT="30"

COPY <<'EOF' /app/harvest.py
#!/usr/bin/env python3
"""
Standalone LDES Harvester (inspired by vliz-be-opsci/grmp-test-implementations/ldes-validation).
Fetches an LDES entry point, verifies ldes:EventStream, recursively follows tree:view
and tree:node relations, merges all fragment graphs, and writes the combined RDF output.
"""

import os
import sys
from collections import deque
from urllib.parse import urljoin

import requests
from rdflib import Graph, Namespace, RDF

LDES = Namespace("https://w3id.org/ldes#")
TREE = Namespace("https://w3id.org/tree#")

RDF_ACCEPT = (
    "text/turtle, application/ld+json, application/rdf+xml, "
    "application/n-triples, text/n3, */*;q=0.1"
)

CONTENT_TYPE_FORMATS = {
    "text/turtle": "turtle",
    "application/x-turtle": "turtle",
    "application/ld+json": "json-ld",
    "application/json": "json-ld",
    "application/rdf+xml": "xml",
    "application/xml": "xml",
    "text/xml": "xml",
    "application/n-triples": "nt",
    "text/n3": "n3",
}


def detect_rdf_format(content_type: str, url: str) -> str:
    if content_type:
        for ct, fmt in CONTENT_TYPE_FORMATS.items():
            if ct in content_type:
                return fmt
    url_path = url.lower().split("?")[0]
    if url_path.endswith(".jsonld") or url_path.endswith(".json"):
        return "json-ld"
    if url_path.endswith(".rdf") or url_path.endswith(".owl"):
        return "xml"
    if url_path.endswith(".nt"):
        return "nt"
    if url_path.endswith(".n3"):
        return "n3"
    return "turtle"


def fetch_rdf_graph(url: str, timeout: int) -> Graph:
    response = requests.get(url, headers={"Accept": RDF_ACCEPT}, timeout=timeout)
    response.raise_for_status()
    rdf_format = detect_rdf_format(response.headers.get("Content-Type", ""), url)
    graph = Graph()
    graph.parse(data=response.text, format=rdf_format, publicID=url)
    return graph


def harvest_ldes(root_url: str, timeout: int) -> tuple[Graph, int, int]:
    print(f"Fetching LDES entry point: {root_url}")
    root_graph = fetch_rdf_graph(root_url, timeout)

    event_streams = list(root_graph.subjects(RDF.type, LDES.EventStream))
    if not event_streams:
        raise RuntimeError(
            f"No ldes:EventStream declaration found at {root_url}"
        )

    visited = {root_url}
    merged = Graph()
    for triple in root_graph:
        merged.add(triple)

    queue: deque[str] = deque()
    for target in list(root_graph.objects(predicate=TREE.view)) + list(
        root_graph.objects(predicate=TREE.node)
    ):
        candidate = urljoin(root_url, str(target))
        if candidate not in visited:
            queue.append(candidate)

    while queue:
        fragment_url = queue.popleft()
        if fragment_url in visited:
            continue
        visited.add(fragment_url)

        print(f"Fetching fragment: {fragment_url}")
        page_graph = fetch_rdf_graph(fragment_url, timeout)
        for triple in page_graph:
            merged.add(triple)

        for child in page_graph.objects(predicate=TREE.node):
            child_url = urljoin(fragment_url, str(child))
            if child_url not in visited:
                queue.append(child_url)

    members = set()
    for es in merged.subjects(RDF.type, LDES.EventStream):
        members.update(merged.objects(es, TREE.member))

    return merged, len(visited), len(members)


def main() -> None:
    ldes_url = os.environ.get("LDES_URL", "").strip()
    output_file = os.environ.get("OUTPUT_FILE", "/output/ldes-feed.ttl").strip()
    output_format = os.environ.get("OUTPUT_FORMAT", "turtle").strip()
    timeout = int(os.environ.get("REQUEST_TIMEOUT", "30"))

    if not ldes_url:
        print("Error: LDES_URL environment variable is required.", file=sys.stderr)
        sys.exit(1)

    try:
        merged, pages_fetched, member_count = harvest_ldes(ldes_url, timeout)
        os.makedirs(os.path.dirname(output_file) or ".", exist_ok=True)
        merged.serialize(destination=output_file, format=output_format)
        print(
            f"Harvest complete: {pages_fetched} page(s), {member_count} unique member(s), "
            f"{len(merged)} triple(s) written to {output_file} ({output_format})."
        )
    except Exception as exc:
        print(f"LDES harvest failed: {exc}", file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    main()
EOF

RUN chmod +x /app/harvest.py

VOLUME ["/output"]

CMD ["python", "/app/harvest.py"]
`;
}

/**
 * Generate quickstart Docker CLI commands for building and running the copied Dockerfile.
 */
export function generateDockerCliCommands(params: LdesSnippetParams): string {
  const slug = sanitizeSourceSlug(params.sourceId);
  return `docker build -t mtt-ldes-harvester-${slug} .
mkdir -p output
docker run --rm -v "$(pwd)/output:/output" mtt-ldes-harvester-${slug}`;
}

/**
 * Generate a docker-compose.yml file matching the copied Dockerfile.
 */
export function generateDockerCompose(params: LdesSnippetParams): string {
  const slug = sanitizeSourceSlug(params.sourceId);
  return `services:
  ldes-harvester-${slug}:
    build:
      context: .
      dockerfile: Dockerfile
    container_name: mtt-ldes-harvester-${slug}
    volumes:
      - ./output:/output:rw
    environment:
      - LDES_URL=${params.feedUrl}
      - OUTPUT_FILE=/output/ldes-feed-${slug}.ttl
      - OUTPUT_FORMAT=turtle
      - REQUEST_TIMEOUT=30
`;
}

/**
 * Generate a docker-compose.yml snippet for validating this feed with
 * vliz-be-opsci/grmp-test-implementations/tree/main/ldes-validation.
 */
export function generateValidationCompose(params: LdesSnippetParams): string {
  const slug = sanitizeSourceSlug(params.sourceId);
  const safeUrl = escapeSingleQuoted(params.feedUrl);
  const minMembers = params.totalMembers && params.totalMembers > 0 ? params.totalMembers : 0;
  const minFragments = params.fragmentCount && params.fragmentCount > 0 ? params.fragmentCount : 0;

  return `# Clone https://github.com/vliz-be-opsci/grmp-test-implementations
# and place or adapt this docker-compose.yml inside ldes-validation/
services:
  ldesvalidation:
    build:
      context: .
      dockerfile: Dockerfile
    container_name: ldesvalidation-mtt-${slug}
    volumes:
      - ./reports:/reports:rw
    environment:
      - TS_NAME=mtt-ldes-source-${slug}
      - TEST_URLS=['${safeUrl}']
      - TEST_TIMEOUT=30
      - TEST_MIN-MEMBERS=${minMembers}
      - TEST_MIN-FRAGMENTS=${minFragments}
      - TEST_SHAPES-URL=
      - TEST_MAX-AGE-YOUNGEST-MEMBER=0
    working_dir: /app
`;
}
```

- [ ] **Step 4: Run test to verify it passes (GREEN)**

Run:
```bash
node frontend/tests/ldes-harvest-docs.test.js
```
Expected: Exit code `0` with `✓ All LDES Harvest Docs snippet tests passed!`.

- [ ] **Step 5: Commit Task 1**

```bash
git add frontend/utils/ldesHarvestSnippets.ts frontend/tests/ldes-harvest-docs.test.js
git commit -m "feat(ldes): add pure per-feed Docker harvester and validation snippet generator"
```

---

### Task 2: Build `LdesHarvestDocs` Component and Integrate into `/ldes` (`LdesFeeds.tsx`)

**Files:**
- Create: `frontend/components/LdesHarvestDocs.tsx`
- Modify: `frontend/pages/LdesFeeds.tsx:1-366`
- Test: `frontend/tests/ldes-harvest-docs.test.js` (extend with UI/integration assertions)
- Regression test: `frontend/tests/ldes-feeds-overview.test.js`

**Interfaces:**
- Consumes from Task 1 (`frontend/utils/ldesHarvestSnippets.ts`):
  - `LDES_VALIDATION_REPO_URL`
  - `resolveLdesFeedUrl(feedPath, apiUrl, origin)`
  - `generateHarvestDockerfile(params)`
  - `generateDockerCliCommands(params)`
  - `generateDockerCompose(params)`
  - `generateValidationCompose(params)`
- Produces:
  - `LdesHarvestDocs` React component (`export interface LdesHarvestDocsProps` + default export) rendered inside each feed card drawer in `frontend/pages/LdesFeeds.tsx`.

- [ ] **Step 1: Extend `frontend/tests/ldes-harvest-docs.test.js` with failing UI & page integration checks**

Append these assertions inside `run()` in `frontend/tests/ldes-harvest-docs.test.js` (before the final `console.log`):

```javascript
  // 8. LdesHarvestDocs component structure
  const docsComponentPath = path.join(__dirname, '../components/LdesHarvestDocs.tsx');
  assert.ok(fs.existsSync(docsComponentPath), 'frontend/components/LdesHarvestDocs.tsx must exist');
  const docsComponentContent = fs.readFileSync(docsComponentPath, 'utf8');
  assert.ok(docsComponentContent.includes('generateHarvestDockerfile'), 'LdesHarvestDocs must render generated Dockerfile');
  assert.ok(docsComponentContent.includes('generateDockerCliCommands'), 'LdesHarvestDocs must render Docker CLI commands');
  assert.ok(docsComponentContent.includes('generateDockerCompose'), 'LdesHarvestDocs must render docker-compose.yml');
  assert.ok(docsComponentContent.includes('generateValidationCompose'), 'LdesHarvestDocs must render validation compose snippet');
  assert.ok(docsComponentContent.includes('LDES_VALIDATION_REPO_URL'), 'LdesHarvestDocs must link to ldes-validation repo');
  assert.ok(docsComponentContent.includes('Dockerfile') && docsComponentContent.includes('Docker Compose') && docsComponentContent.includes('Validate Feed'), 'LdesHarvestDocs must expose Dockerfile, Docker Compose, and Validate Feed tabs');
  assert.ok(docsComponentContent.includes('navigator.clipboard'), 'LdesHarvestDocs must support one-click clipboard copy');

  // 9. LdesFeeds.tsx integration & absolute URL resolution
  const ldesFeedsPath = path.join(__dirname, '../pages/LdesFeeds.tsx');
  const ldesFeedsContent = fs.readFileSync(ldesFeedsPath, 'utf8');
  assert.ok(ldesFeedsContent.includes('LdesHarvestDocs'), 'LdesFeeds.tsx must render LdesHarvestDocs per feed');
  assert.ok(ldesFeedsContent.includes('resolveLdesFeedUrl'), 'LdesFeeds.tsx must use resolveLdesFeedUrl for absolute URLs');
  assert.ok(ldesFeedsContent.includes('window.location.origin'), 'LdesFeeds.tsx must pass window.location.origin when resolving URLs');
  assert.ok(ldesFeedsContent.includes('Harvest & Docker Guide'), 'LdesFeeds.tsx must expose Harvest & Docker Guide toggle button');
```

- [ ] **Step 2: Run test to verify it fails (RED)**

Run:
```bash
node frontend/tests/ldes-harvest-docs.test.js
```
Expected: FAIL with `AssertionError: frontend/components/LdesHarvestDocs.tsx must exist`.

- [ ] **Step 3: Create `frontend/components/LdesHarvestDocs.tsx`**

Create `frontend/components/LdesHarvestDocs.tsx`:

```tsx
import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  Box,
  Check,
  Copy,
  ExternalLink,
  FileCode2,
  ShieldCheck,
  Terminal,
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  LDES_VALIDATION_REPO_URL,
  generateDockerCliCommands,
  generateDockerCompose,
  generateHarvestDockerfile,
  generateValidationCompose,
} from '../utils/ldesHarvestSnippets';

export interface LdesHarvestDocsProps {
  sourceId: string;
  feedTitle: string;
  latestUrl: string;
  fragmentCount: number;
  totalMembers: number;
}

type HarvestTab = 'dockerfile' | 'compose' | 'validate';

const LdesHarvestDocs: React.FC<LdesHarvestDocsProps> = ({
  sourceId,
  feedTitle,
  latestUrl,
  fragmentCount,
  totalMembers,
}) => {
  const [activeTab, setActiveTab] = useState<HarvestTab>('dockerfile');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const snippetParams = useMemo(
    () => ({
      sourceId,
      feedUrl: latestUrl,
      fragmentCount,
      totalMembers,
    }),
    [sourceId, latestUrl, fragmentCount, totalMembers]
  );

  const dockerfile = useMemo(() => generateHarvestDockerfile(snippetParams), [snippetParams]);
  const cliCommands = useMemo(() => generateDockerCliCommands(snippetParams), [snippetParams]);
  const dockerCompose = useMemo(() => generateDockerCompose(snippetParams), [snippetParams]);
  const validationCompose = useMemo(
    () => generateValidationCompose(snippetParams),
    [snippetParams]
  );

  const handleCopy = async (key: string, text: string, label: string) => {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = text;
        textarea.setAttribute('readonly', '');
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        const ok = document.execCommand('copy');
        document.body.removeChild(textarea);
        if (!ok) {
          throw new Error('Clipboard copy command failed');
        }
      }
      setCopiedKey(key);
      toast.success(`${label} copied to clipboard`);
      window.setTimeout(() => {
        setCopiedKey((current) => (current === key ? null : current));
      }, 2000);
    } catch (err) {
      console.error('Failed to copy snippet:', err);
      toast.error(`Failed to copy ${label}`);
    }
  };

  return (
    <div className="border-t border-slate-200 dark:border-slate-700 bg-slate-50/90 dark:bg-slate-900/70 p-6 space-y-6">
      {/* Header & Feed Entry URL */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-marine-500" />
            <span>Harvesting Guide: {feedTitle}</span>
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
            Self-contained Docker setup using Python, <code className="font-mono">rdflib</code>, and{' '}
            <code className="font-mono">requests</code> to harvest all historical fragments into a single RDF file.
          </p>
        </div>

        <div className="flex items-center gap-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 max-w-full">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 shrink-0">
            Entry URL
          </span>
          <code className="text-xs font-mono text-marine-700 dark:text-marine-300 truncate">
            {latestUrl}
          </code>
          <button
            type="button"
            onClick={() => handleCopy('url', latestUrl, 'Feed URL')}
            className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 hover:bg-marine-100 dark:hover:bg-marine-900/50 transition-colors shrink-0"
          >
            {copiedKey === 'url' ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-500" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>Copy</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* 3-Step Overview */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg p-3.5">
          <p className="text-xs font-bold text-marine-600 dark:text-marine-400 uppercase tracking-wider mb-1">
            1. Fetch Entry Point
          </p>
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            Request <code className="font-mono">latest.ttl</code> with <code className="font-mono">Accept: text/turtle</code> and verify the <code className="font-mono">ldes:EventStream</code> declaration.
          </p>
        </div>
        <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg p-3.5">
          <p className="text-xs font-bold text-marine-600 dark:text-marine-400 uppercase tracking-wider mb-1">
            2. Traverse Tree Links
          </p>
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            Follow <code className="font-mono">tree:view</code> and recursively follow <code className="font-mono">tree:node</code> links across all immutable fragments with a visited-URL set.
          </p>
        </div>
        <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg p-3.5">
          <p className="text-xs font-bold text-marine-600 dark:text-marine-400 uppercase tracking-wider mb-1">
            3. Merge & Export RDF
          </p>
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            Merge all fragment triples into one graph and serialize to <code className="font-mono">turtle</code>, <code className="font-mono">json-ld</code>, <code className="font-mono">nt</code>, or <code className="font-mono">xml</code>.
          </p>
        </div>
      </div>

      {/* Tabs */}
      <div>
        <div className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-slate-700 mb-4">
          <button
            type="button"
            onClick={() => setActiveTab('dockerfile')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold border-b-2 transition-colors ${
              activeTab === 'dockerfile'
                ? 'border-marine-500 text-marine-600 dark:text-marine-400'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <FileCode2 className="w-4 h-4" />
            <span>Dockerfile</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('compose')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold border-b-2 transition-colors ${
              activeTab === 'compose'
                ? 'border-marine-500 text-marine-600 dark:text-marine-400'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <Box className="w-4 h-4" />
            <span>Docker Compose</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('validate')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold border-b-2 transition-colors ${
              activeTab === 'validate'
                ? 'border-marine-500 text-marine-600 dark:text-marine-400'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <ShieldCheck className="w-4 h-4" />
            <span>Validate Feed</span>
          </button>
        </div>

        {/* Tab 1: Self-Contained Dockerfile + Quickstart CLI */}
        {activeTab === 'dockerfile' && (
          <div className="space-y-4">
            <div className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-950 text-slate-100">
              <div className="flex items-center justify-between px-4 py-2.5 bg-slate-900 border-b border-slate-800">
                <span className="text-xs font-mono text-slate-300">
                  Dockerfile <span className="text-slate-500">(self-contained — save as Dockerfile)</span>
                </span>
                <button
                  type="button"
                  onClick={() => handleCopy('dockerfile', dockerfile, 'Dockerfile')}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded bg-marine-600 hover:bg-marine-500 text-white transition-colors"
                >
                  {copiedKey === 'dockerfile' ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>Copied!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy Dockerfile</span>
                    </>
                  )}
                </button>
              </div>
              <pre className="p-4 text-xs font-mono overflow-x-auto max-h-80 leading-relaxed text-slate-200">
                <code>{dockerfile}</code>
              </pre>
            </div>

            <div className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-950 text-slate-100">
              <div className="flex items-center justify-between px-4 py-2.5 bg-slate-900 border-b border-slate-800">
                <span className="text-xs font-mono text-slate-300 flex items-center gap-1.5">
                  <Terminal className="w-3.5 h-3.5 text-teal-400" />
                  Quickstart CLI (build &amp; harvest into ./output/)
                </span>
                <button
                  type="button"
                  onClick={() => handleCopy('cli', cliCommands, 'CLI commands')}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors"
                >
                  {copiedKey === 'cli' ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Copied!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy Commands</span>
                    </>
                  )}
                </button>
              </div>
              <pre className="p-4 text-xs font-mono overflow-x-auto leading-relaxed text-teal-300">
                <code>{cliCommands}</code>
              </pre>
            </div>
          </div>
        )}

        {/* Tab 2: Docker Compose */}
        {activeTab === 'compose' && (
          <div className="space-y-3">
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Save the <code className="font-mono">Dockerfile</code> from the first tab alongside this{' '}
              <code className="font-mono">docker-compose.yml</code>, then run{' '}
              <code className="font-mono px-1.5 py-0.5 bg-slate-200 dark:bg-slate-800 rounded">
                docker compose up --build
              </code>
              . Override <code className="font-mono">OUTPUT_FORMAT</code> (<code className="font-mono">turtle</code>,{' '}
              <code className="font-mono">json-ld</code>, <code className="font-mono">nt</code>, or{' '}
              <code className="font-mono">xml</code>) as needed.
            </p>
            <div className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-950 text-slate-100">
              <div className="flex items-center justify-between px-4 py-2.5 bg-slate-900 border-b border-slate-800">
                <span className="text-xs font-mono text-slate-300">docker-compose.yml</span>
                <button
                  type="button"
                  onClick={() => handleCopy('compose', dockerCompose, 'docker-compose.yml')}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded bg-marine-600 hover:bg-marine-500 text-white transition-colors"
                >
                  {copiedKey === 'compose' ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>Copied!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy Compose</span>
                    </>
                  )}
                </button>
              </div>
              <pre className="p-4 text-xs font-mono overflow-x-auto leading-relaxed text-slate-200">
                <code>{dockerCompose}</code>
              </pre>
            </div>
          </div>
        )}

        {/* Tab 3: Validate Feed with vliz-be-opsci/grmp-test-implementations/ldes-validation */}
        {activeTab === 'validate' && (
          <div className="space-y-4">
            <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg p-4 text-xs text-slate-600 dark:text-slate-300 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold text-slate-900 dark:text-white">
                  Automated LDES Validation (GRMP Test Implementation)
                </p>
                <a
                  href={LDES_VALIDATION_REPO_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-marine-600 dark:text-marine-400 hover:underline font-semibold"
                >
                  <span>vliz-be-opsci/grmp-test-implementations</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
              <p className="leading-relaxed">
                Validate this stream using the containerized VLIZ GRMP LDES validator. It verifies RDF parsing,{' '}
                <code className="font-mono">ldes:EventStream</code> and <code className="font-mono">tree:view</code>{' '}
                declarations, fragment/member traversal thresholds, optional SHACL shapes (<code className="font-mono">TEST_SHAPES-URL</code>), and outputs a JUnit XML report in <code className="font-mono">./reports/</code>.
              </p>
            </div>

            <div className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-950 text-slate-100">
              <div className="flex items-center justify-between px-4 py-2.5 bg-slate-900 border-b border-slate-800">
                <span className="text-xs font-mono text-slate-300">
                  ldes-validation/docker-compose.yml
                </span>
                <button
                  type="button"
                  onClick={() =>
                    handleCopy('validate', validationCompose, 'Validation docker-compose.yml')
                  }
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded bg-marine-600 hover:bg-marine-500 text-white transition-colors"
                >
                  {copiedKey === 'validate' ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>Copied!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy Validation Config</span>
                    </>
                  )}
                </button>
              </div>
              <pre className="p-4 text-xs font-mono overflow-x-auto leading-relaxed text-slate-200">
                <code>{validationCompose}</code>
              </pre>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default LdesHarvestDocs;
```

- [ ] **Step 4: Update `frontend/pages/LdesFeeds.tsx` to use `resolveLdesFeedUrl` and render `LdesHarvestDocs` per feed**

In `frontend/pages/LdesFeeds.tsx`:
1. Import `Terminal` from `lucide-react`, `LdesHarvestDocs` from `../components/LdesHarvestDocs`, and `resolveLdesFeedUrl` from `../utils/ldesHarvestSnippets`.
2. Add `const [expandedHarvestFeeds, setExpandedHarvestFeeds] = useState<Set<string>>(new Set());` and `toggleHarvestDocs(sourceId: string)`.
3. Replace `getFullUrl` implementation with:
   ```ts
   const getFullUrl = (path: string) => {
     const apiUrl = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';
     const origin = typeof window !== 'undefined' ? window.location.origin : '';
     return resolveLdesFeedUrl(path, apiUrl, origin);
   };
   ```
4. Inside each feed card:
   - Compute `const isHarvestExpanded = expandedHarvestFeeds.has(feed.sourceId);` and `const fullLatestUrl = getFullUrl(feed.latestUrl);`.
   - Render the action row at the bottom of the card body with BOTH the existing fragment-list toggle button (when `feed.fragmentCount > 0`) AND the `Harvest & Docker Guide` toggle button:
     ```tsx
     <div className="flex flex-wrap items-center gap-4 pt-1">
       {feed.fragmentCount > 0 && (
         <button
           onClick={() => toggleFeed(feed.sourceId)}
           className="text-sm text-marine-600 dark:text-marine-400 hover:underline font-semibold flex items-center gap-1"
         >
           {isExpanded ? '− Hide fragment file details' : `+ View all ${feed.fragmentCount} fragment .ttl files & links`}
         </button>
       )}
       <button
         type="button"
         onClick={() => toggleHarvestDocs(feed.sourceId)}
         className="inline-flex items-center gap-1.5 text-sm font-semibold px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-700/70 text-slate-700 dark:text-slate-200 hover:bg-marine-50 hover:text-marine-700 dark:hover:bg-marine-900/40 dark:hover:text-marine-300 border border-slate-200 dark:border-slate-600 transition-colors"
       >
         <Terminal className="w-4 h-4 text-marine-500" />
         <span>{isHarvestExpanded ? 'Hide Harvest & Docker Guide' : 'Harvest & Docker Guide'}</span>
       </button>
     </div>
     ```
   - Directly below the card body (before or after the expanded fragments grid), conditionally render `<LdesHarvestDocs />`:
     ```tsx
     {isHarvestExpanded && (
       <LdesHarvestDocs
         sourceId={feed.sourceId}
         feedTitle={feed.description || `Source Collection #${feed.sourceId}`}
         latestUrl={fullLatestUrl}
         fragmentCount={feed.fragmentCount}
         totalMembers={totalMembers}
       />
     )}
     ```

- [ ] **Step 5: Run tests to verify GREEN**

Run:
```bash
node frontend/tests/ldes-harvest-docs.test.js && node frontend/tests/ldes-feeds-overview.test.js
```
Expected: Both scripts exit `0` with all assertions passing.

- [ ] **Step 6: Commit Task 2**

```bash
git add frontend/components/LdesHarvestDocs.tsx frontend/pages/LdesFeeds.tsx frontend/tests/ldes-harvest-docs.test.js
git commit -m "feat(ldes): add per-feed harvesting docs and copyable Dockerfile drawer to /ldes"
```

---

### Task 3: End-to-End Docker Build & Harvest Smoke Test + Node 20 Build Verification

**Files:**
- Verify only (no repo files modified; temporary build/output files created under `/tmp/` and cleaned up afterward).

**Interfaces:**
- Consumes: `frontend/utils/ldesHarvestSnippets.ts`, `frontend/components/LdesHarvestDocs.tsx`, `frontend/pages/LdesFeeds.tsx`, and local LDES fragments in `data/LDES/2/`.
- Produces: Observed proof that (1) a copied `Dockerfile` builds and harvests real LDES fragments into valid RDF Turtle, (2) all `frontend/tests/*.test.js` pass, and (3) clean Node 20 `frontend` `npm ci` + `npm run build` succeeds.

- [ ] **Step 1: End-to-end Docker build & harvest smoke test against local `data/LDES/2/` fragments**

Run a one-shot test script in `/tmp/ldes-docker-smoke` that:
1. Transpiles `frontend/utils/ldesHarvestSnippets.ts` and generates a real `Dockerfile` with `sourceId: '2'` and `feedUrl: 'http://127.0.0.1:18765/2/latest.ttl'`.
2. Copies `data/LDES/2/*.ttl` into `/tmp/ldes-docker-smoke/feed/2/` rewriting `https://mtt.vliz.be/api/ldes/data/` → `http://127.0.0.1:18765/` so the local HTTP server serves all linked fragments (`latest.ttl` → `1789130005.ttl` → `1786539534.ttl`).
3. Builds the generated `Dockerfile` with `docker build -t mtt-ldes-smoke-test /tmp/ldes-docker-smoke`.
4. Starts a temporary Python `http.server` on `127.0.0.1:18765`, runs `docker run --rm --network host -v /tmp/ldes-docker-smoke/output:/output mtt-ldes-smoke-test`, verifies `/tmp/ldes-docker-smoke/output/ldes-feed-2.ttl` exists and contains `EventStream` + `tree:member` + `skos:definition` triples across all fragments, then kills the HTTP server, removes the temp Docker image `mtt-ldes-smoke-test`, and removes `/tmp/ldes-docker-smoke`.

Expected: Exits `0` printing `Harvest complete: 3 page(s), ...` and confirms merged Turtle output contains triples from BOTH fragments of feed `2`.

- [ ] **Step 2: Run clean Node 20 frontend production build & full frontend test suite**

Run:
```bash
docker build -t mtt-verify-frontend-ldes ./frontend && \
docker run --rm -v "$PWD/backend:/backend:ro" mtt-verify-frontend-ldes sh -c 'count=0; for f in tests/*.test.js; do node "$f" || exit 1; count=$((count+1)); done; echo "FRONTEND_ALL_${count}_TESTS_OK"' && \
docker rmi mtt-verify-frontend-ldes
```
Expected: Clean `npm ci` + `vite build` succeeds with exit code `0`, all 48 `frontend/tests/*.test.js` pass (`FRONTEND_ALL_48_TESTS_OK`), and temporary image is removed.

- [ ] **Step 3: Check clean git status**

Run:
```bash
git status --short && git log --oneline -n 5
```
Expected: Clean working tree, spec + plan + Task 1 + Task 2 commits cleanly on `feat/gacha`.
