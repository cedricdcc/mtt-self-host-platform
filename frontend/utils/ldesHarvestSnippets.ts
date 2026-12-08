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
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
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
  const trimmedPath = (feedPath || '').trim();
  if (/^https?:\/\//i.test(trimmedPath)) {
    return trimmedPath;
  }

  const normalizedPath = trimmedPath.startsWith('/') ? trimmedPath : `/${trimmedPath}`;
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
        lowered_ct = content_type.lower()
        for ct, fmt in CONTENT_TYPE_FORMATS.items():
            if ct in lowered_ct:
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
    graph.parse(data=response.content, format=rdf_format, publicID=url)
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
    for prefix, namespace in root_graph.namespaces():
        merged.bind(prefix, namespace)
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

    if not ldes_url:
        print("Error: LDES_URL environment variable is required.", file=sys.stderr)
        sys.exit(1)

    try:
        timeout = int(os.environ.get("REQUEST_TIMEOUT", "30"))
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
