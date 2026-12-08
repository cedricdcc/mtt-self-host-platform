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
  assert.strictEqual(
    mod.resolveLdesFeedUrl('https://example.org/feed.ttl', '/api', 'https://mtt.vliz.be'),
    'https://example.org/feed.ttl',
    'Already-absolute feedPath must be returned unchanged'
  );

  // 3. Slug sanitization
  assert.strictEqual(mod.sanitizeSourceSlug('1'), '1');
  assert.strictEqual(mod.sanitizeSourceSlug('nerc/p02 v1'), 'nerc-p02-v1');
  assert.strictEqual(mod.sanitizeSourceSlug('NERC/P02 V1'), 'nerc-p02-v1');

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
  assert.ok(dockerfile.includes('response.content') && !dockerfile.includes('response.text'), 'Embedded harvester must parse response.content bytes directly (not response.text)');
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

  console.log('✓ All LDES Harvest Docs snippet tests passed!');
}

run().catch((err) => {
  console.error('Test failure:', err);
  process.exit(1);
});
