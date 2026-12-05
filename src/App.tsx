import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { EyeIcon, EyeOffIcon, RefreshIcon, XIcon } from './components/Icons';
import { RepositoryCard } from './components/RepositoryCard';
import { RepositorySidebar } from './components/RepositorySidebar';
import type { RepoPullRequestsState } from './types';
import {
  clampPerPage,
  DEFAULT_PER_PAGE,
  fetchRepositoriesWithConcurrencyLimit,
  isBotPullRequest,
  MAX_CONCURRENT_REQUESTS,
  MAX_PER_PAGE,
  MIN_PER_PAGE,
} from './utils/github';
import {
  deduplicateRepos,
  hasDuplicateRepo,
  loadRepositoriesFromStorage,
  saveRepositoriesToStorage,
} from './utils/repositories';

function getCardElementId(repo: string): string {
  // encodeURIComponent keeps distinct repo names distinct (e.g. "a/b-c" vs "a/b.c").
  return `repo-card-${encodeURIComponent(repo)}`;
}

export default function App() {
  // Token is strictly held in React memory only — never written to storage, cookies, or URL.
  const [token, setToken] = useState('');
  const [showToken, setShowToken] = useState(false);

  const [repositories, setRepositories] = useState<string[]>(() =>
    loadRepositoriesFromStorage(),
  );
  const [perPageInput, setPerPageInput] = useState<string>(String(DEFAULT_PER_PAGE));
  const [excludeBots, setExcludeBots] = useState<boolean>(false);

  const [repoStates, setRepoStates] = useState<Record<string, RepoPullRequestsState>>({});
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [progress, setProgress] = useState<{ completed: number; total: number }>({
    completed: 0,
    total: 0,
  });
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const abortControllerRef = useRef<AbortController | null>(null);
  const fetchSequenceRef = useRef<number>(0);

  // Persist only the repository list to localStorage
  useEffect(() => {
    saveRepositoriesToStorage(repositories);
  }, [repositories]);

  // Keep relative timestamps gently updated every minute
  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 60_000);
    return () => window.clearInterval(timer);
  }, []);

  // Abort any in-flight fetches on unmount
  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  const parsedPerPage = useMemo(() => {
    const num = Number(perPageInput);
    return clampPerPage(Number.isNaN(num) || perPageInput.trim() === '' ? DEFAULT_PER_PAGE : num);
  }, [perPageInput]);

  const handlePerPageBlur = () => {
    setPerPageInput(String(parsedPerPage));
  };

  const handleRefresh = useCallback(async () => {
    if (repositories.length === 0) return;

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    const currentSequence = fetchSequenceRef.current + 1;
    fetchSequenceRef.current = currentSequence;

    const targetRepos = [...repositories];
    const safePerPage = parsedPerPage;
    setPerPageInput(String(safePerPage));
    setIsRefreshing(true);
    setProgress({ completed: 0, total: targetRepos.length });
    setNowMs(Date.now());

    setRepoStates((prev) => {
      const next: Record<string, RepoPullRequestsState> = { ...prev };
      for (const repo of targetRepos) {
        const existing = prev[repo];
        next[repo] = {
          status: 'loading',
          pullRequests: existing?.pullRequests ?? [],
          error: existing?.error ?? null,
          fetchedAt: existing?.fetchedAt ?? null,
        };
      }
      return next;
    });

    let completedCount = 0;

    await fetchRepositoriesWithConcurrencyLimit(targetRepos, safePerPage, token, {
      concurrency: MAX_CONCURRENT_REQUESTS,
      signal: controller.signal,
      onRepoFinish: (result) => {
        if (fetchSequenceRef.current !== currentSequence) return;
        completedCount += 1;
        setProgress({ completed: completedCount, total: targetRepos.length });

        setRepoStates((prev) => ({
          ...prev,
          [result.repo]: result.ok
            ? {
                status: 'success',
                pullRequests: result.pullRequests ?? [],
                error: null,
                fetchedAt: Date.now(),
              }
            : {
                status: 'error',
                pullRequests: [],
                error: result.error ?? {
                  status: null,
                  message: '不明なエラーが発生しました',
                },
                fetchedAt: Date.now(),
              },
        }));
      },
    });

    if (fetchSequenceRef.current === currentSequence) {
      setIsRefreshing(false);
      setNowMs(Date.now());
    }
  }, [repositories, parsedPerPage, token]);

  const handleAddRepository = useCallback((repo: string) => {
    setRepositories((prev) => {
      if (hasDuplicateRepo(prev, repo)) return prev;
      return [...prev, repo];
    });
  }, []);

  const handleRemoveRepository = useCallback((repo: string) => {
    setRepositories((prev) => prev.filter((item) => item !== repo));
    setRepoStates((prev) => {
      if (!(repo in prev)) return prev;
      const next = { ...prev };
      delete next[repo];
      return next;
    });
  }, []);

  const handleImportRepositories = useCallback(
    (incomingRepos: string[], mode: 'merge' | 'replace') => {
      if (mode === 'replace') {
        const cleaned = deduplicateRepos(incomingRepos);
        setRepositories(cleaned);
        setRepoStates((prev) => {
          const allowed = new Set(cleaned);
          const next: Record<string, RepoPullRequestsState> = {};
          for (const key of Object.keys(prev)) {
            if (allowed.has(key)) {
              next[key] = prev[key];
            }
          }
          return next;
        });
        return { added: cleaned.length, skippedDuplicates: 0 };
      }

      let added = 0;
      let skippedDuplicates = 0;
      const next = [...repositories];

      for (const repo of incomingRepos) {
        if (hasDuplicateRepo(next, repo)) {
          skippedDuplicates += 1;
        } else {
          next.push(repo);
          added += 1;
        }
      }

      if (added > 0) {
        setRepositories(next);
      }

      return { added, skippedDuplicates };
    },
    [repositories],
  );

  const handleJumpToRepo = useCallback((repo: string) => {
    const el = document.getElementById(getCardElementId(repo));
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, []);

  const summary = useMemo(() => {
    let totalVisiblePrs = 0;
    let successCount = 0;
    let errorCount = 0;

    for (const repo of repositories) {
      const state = repoStates[repo];
      if (!state) continue;
      if (state.status === 'success') {
        successCount += 1;
        totalVisiblePrs += excludeBots
          ? state.pullRequests.filter((pr) => !isBotPullRequest(pr)).length
          : state.pullRequests.length;
      } else if (state.status === 'error') {
        errorCount += 1;
      }
    }

    return { totalVisiblePrs, successCount, errorCount };
  }, [repositories, repoStates, excludeBots]);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Top Bar */}
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-6">
          <h1 className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            GitHub PR ダッシュボード
          </h1>

          <div className="hidden md:flex items-center gap-3 text-xs text-slate-500 tabular-nums whitespace-nowrap">
            <span>リポジトリ {repositories.length}件</span>
            <span aria-hidden="true">·</span>
            <span>表示中 PR {summary.totalVisiblePrs}件</span>
            {summary.errorCount > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-red-600 font-medium">
                  取得エラー {summary.errorCount}件
                </span>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={handleRefresh}
            disabled={isRefreshing || repositories.length === 0}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:bg-slate-300 disabled:text-slate-500 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
          >
            <RefreshIcon className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`} />
            {isRefreshing
              ? `取得中 (${progress.completed}/${progress.total})...`
              : '更新'}
          </button>
        </div>
      </header>

      {/* Top Controls: Token, Per-page limit, Exclude Bots */}
      <section
        aria-label="取得設定"
        className="bg-white border-b border-slate-200"
      >
        <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 py-4">
          <div className="flex flex-col lg:flex-row lg:items-end gap-4 lg:gap-6">
            {/* GitHub Token Input */}
            <div className="flex-1 min-w-0">
              <div className="flex flex-wrap items-baseline justify-between gap-2 mb-1.5">
                <label
                  htmlFor="github-token-input"
                  className="text-xs font-semibold text-slate-700"
                >
                  GitHub トークン
                </label>
                <span className="text-[11px] text-slate-500">
                  メモリ上のみ保持（保存されません）・送信先は api.github.com のみ
                </span>
              </div>
              <div className="relative flex items-center">
                <input
                  id="github-token-input"
                  type={showToken ? 'text' : 'password'}
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !isRefreshing && repositories.length > 0) {
                      e.preventDefault();
                      void handleRefresh();
                    }
                  }}
                  placeholder="ghp_... または github_pat_...（未入力でもパブリックリポジトリは取得可能）"
                  autoComplete="off"
                  spellCheck={false}
                  className="w-full pl-3 pr-20 py-2 text-sm font-mono text-slate-900 bg-slate-50 border border-slate-200 rounded-lg placeholder:font-sans placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 transition-colors"
                />
                <div className="absolute right-1.5 flex items-center gap-0.5">
                  {token.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setToken('')}
                      className="p-1.5 text-slate-400 hover:text-slate-700 rounded-md transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                      aria-label="トークンをクリア"
                      title="トークンをクリア"
                    >
                      <XIcon className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowToken((prev) => !prev)}
                    className="p-1.5 text-slate-400 hover:text-slate-700 rounded-md transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                    aria-label={showToken ? 'トークンを隠す' : 'トークンを表示'}
                    title={showToken ? 'トークンを隠す' : 'トークンを表示'}
                  >
                    {showToken ? (
                      <EyeOffIcon className="w-4 h-4" />
                    ) : (
                      <EyeIcon className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>
            </div>

            {/* Per-page Count & Bot Filter */}
            <div className="flex flex-wrap items-end gap-5 shrink-0">
              <div>
                <label
                  htmlFor="per-page-input"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  取得件数 / リポジトリ
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="per-page-input"
                    type="number"
                    min={MIN_PER_PAGE}
                    max={MAX_PER_PAGE}
                    value={perPageInput}
                    onChange={(e) => setPerPageInput(e.target.value)}
                    onBlur={handlePerPageBlur}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !isRefreshing && repositories.length > 0) {
                        e.preventDefault();
                        void handleRefresh();
                      }
                    }}
                    className="w-20 px-3 py-2 text-sm font-mono tabular-nums text-right text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 transition-colors"
                  />
                  <span className="text-xs text-slate-500 whitespace-nowrap">
                    件（上限 {MAX_PER_PAGE}）
                  </span>
                </div>
              </div>

              <div className="pb-2">
                <label className="inline-flex items-center gap-2.5 text-sm font-medium text-slate-800 cursor-pointer select-none whitespace-nowrap">
                  <input
                    type="checkbox"
                    checked={excludeBots}
                    onChange={(e) => setExcludeBots(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600 cursor-pointer"
                  />
                  ボットを除外
                </label>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Main Two-Column Workspace */}
      <main className="flex-1 max-w-[1360px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">
        <div className="flex flex-col lg:flex-row items-start gap-6">
          <RepositorySidebar
            repositories={repositories}
            repoStates={repoStates}
            onAddRepository={handleAddRepository}
            onRemoveRepository={handleRemoveRepository}
            onImportRepositories={handleImportRepositories}
            onJumpToRepo={handleJumpToRepo}
          />

          <div className="flex-1 min-w-0 w-full space-y-5">
            {repositories.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl px-6 py-14 text-center">
                <h2 className="text-base font-semibold text-slate-900 mb-2">
                  対象リポジトリが設定されていません
                </h2>
                <p className="text-sm text-slate-500 max-w-md mx-auto leading-relaxed">
                  左の「対象リポジトリ」から <code className="font-mono text-slate-700">owner/repo</code>{' '}
                  を追加するか、JSON を貼り付けて読み込んだあと、「更新」ボタンでオープンな Pull Request を一覧表示できます。
                </p>
              </div>
            ) : (
              repositories.map((repo) => (
                <RepositoryCard
                  key={repo}
                  repo={repo}
                  state={repoStates[repo]}
                  excludeBots={excludeBots}
                  nowMs={nowMs}
                  cardId={getCardElementId(repo)}
                />
              ))
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
