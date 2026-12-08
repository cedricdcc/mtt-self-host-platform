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
