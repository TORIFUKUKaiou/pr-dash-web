import type { RepoPullRequestsState } from '../types';
import {
  formatElapsedTime,
  formatExactTimestamp,
  getLabelColorStyle,
  getSafeExternalUrl,
  isBotPullRequest,
} from '../utils/github';
import { ExternalLinkIcon } from './Icons';

interface RepositoryCardProps {
  repo: string;
  state: RepoPullRequestsState | undefined;
  excludeBots: boolean;
  nowMs: number;
  cardId: string;
}

export function RepositoryCard({
  repo,
  state,
  excludeBots,
  nowMs,
  cardId,
}: RepositoryCardProps) {
  const status = state?.status ?? 'idle';
  const allPullRequests = state?.pullRequests ?? [];
  const visiblePullRequests = excludeBots
    ? allPullRequests.filter((pr) => !isBotPullRequest(pr))
    : allPullRequests;

  const isInitialLoading = status === 'loading' && state?.fetchedAt === null;
  const isRefreshingWithPreviousData = status === 'loading' && state?.fetchedAt !== null;
  const hasPreviousError = state?.error !== null && state?.error !== undefined;

  const [owner, repoName] = repo.split('/');
  const repoPullsUrl =
    owner && repoName
      ? `https://github.com/${encodeURIComponent(owner)}/${encodeURIComponent(repoName)}/pulls`
      : null;

  const renderHeading = () => {
    if (status === 'error' || (isRefreshingWithPreviousData && hasPreviousError)) {
      return (
        <h2 className="text-[15px] font-semibold text-red-700 font-mono truncate">
          ✗ {repo}
        </h2>
      );
    }

    if (status === 'success' || (isRefreshingWithPreviousData && !hasPreviousError)) {
      return (
        <h2 className="text-[15px] font-semibold text-slate-900 truncate">
          <span className="text-emerald-600">✓ </span>
          <span className="font-mono">{repo}</span>
          <span className="font-normal text-slate-600 tabular-nums">
            （{visiblePullRequests.length} open PRs）
          </span>
        </h2>
      );
    }

    return (
      <h2 className="text-[15px] font-semibold text-slate-700 font-mono truncate">
        {repo}
      </h2>
    );
  };

  return (
    <section
      id={cardId}
      className="bg-white border border-slate-200 rounded-xl overflow-hidden scroll-mt-6"
    >
      {/* Card Header */}
      <div className="flex items-center justify-between gap-4 px-5 py-3.5 border-b border-slate-100 bg-slate-50/50">
        <div className="min-w-0 flex-1">{renderHeading()}</div>

        <div className="flex items-center gap-3 shrink-0">
          {status === 'loading' && (
            <span className="inline-flex items-center gap-1.5 text-xs text-blue-700 whitespace-nowrap">
              <span className="inline-block w-3 h-3 border-2 border-blue-600 border-t-transparent rounded-full animate-spin" />
              取得中...
            </span>
          )}
          {status === 'idle' && (
            <span className="text-xs text-slate-400 whitespace-nowrap">未取得</span>
          )}
          {repoPullsUrl && (
            <a
              href={repoPullsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900 transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:underline"
              title={`${repo} を GitHub で開く`}
            >
              GitHub
              <ExternalLinkIcon className="w-3 h-3" />
            </a>
          )}
        </div>
      </div>

      {/* Card Body */}
      {status === 'error' && state?.error ? (
        <div className="px-5 py-4" role="alert">
          <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1 text-sm text-red-600">
            <span className="font-mono font-semibold tabular-nums">
              {state.error.status !== null ? `HTTP ${state.error.status}` : '通信エラー'}
            </span>
            <span className="break-words">{state.error.message}</span>
          </div>
        </div>
      ) : isInitialLoading ? (
        <div className="px-5 py-3 divide-y divide-slate-100" aria-busy="true">
          {[0, 1, 2].map((index) => (
            <div key={index} className="flex items-center gap-4 py-2.5 animate-pulse">
              <div className="h-4 w-14 bg-slate-200 rounded" />
              <div className="h-4 flex-1 max-w-md bg-slate-200 rounded" />
              <div className="h-4 w-24 bg-slate-100 rounded hidden sm:block" />
              <div className="h-4 w-16 bg-slate-100 rounded" />
            </div>
          ))}
        </div>
      ) : status === 'idle' ? (
        <div className="px-5 py-5 text-sm text-slate-400">
          上部の「更新」ボタンを押すとオープンな Pull Request を取得します。
        </div>
      ) : visiblePullRequests.length === 0 ? (
        <div className="px-5 py-5 text-sm text-slate-400">No open PRs</div>
      ) : (
        <div
          className={`overflow-x-auto transition-opacity duration-150 ${
            isRefreshingWithPreviousData ? 'opacity-60' : 'opacity-100'
          }`}
        >
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 bg-white">
                <th className="py-2.5 pl-5 pr-3 whitespace-nowrap w-[88px]">PR</th>
                <th className="py-2.5 px-3 min-w-[240px]">タイトル</th>
                <th className="py-2.5 px-3 whitespace-nowrap w-[160px]">作成者</th>
                <th className="py-2.5 px-3 whitespace-nowrap w-[104px] text-right">
                  経過時間
                </th>
                <th className="py-2.5 pl-3 pr-5 min-w-[160px]">ラベル</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {visiblePullRequests.map((pr) => {
                const isBot = isBotPullRequest(pr);
                const safeUrl = getSafeExternalUrl(pr.html_url);
                const login = pr.user?.login ?? 'unknown';
                const elapsed = formatElapsedTime(pr.created_at, nowMs);
                const exactTime = formatExactTimestamp(pr.created_at);

                return (
                  <tr
                    key={pr.id || `${repo}-${pr.number}`}
                    className={
                      isBot
                        ? 'bg-slate-50/70 text-slate-400 hover:bg-slate-100/70 transition-colors'
                        : 'text-slate-800 hover:bg-slate-50 transition-colors'
                    }
                  >
                    {/* 1. PR Number */}
                    <td className="py-2.5 pl-5 pr-3 align-top whitespace-nowrap font-mono tabular-nums text-[13px]">
                      {safeUrl ? (
                        <a
                          href={safeUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={
                            isBot
                              ? 'text-slate-400 hover:text-slate-600 hover:underline focus-visible:outline-none focus-visible:underline'
                              : 'text-blue-700 hover:text-blue-900 hover:underline focus-visible:outline-none focus-visible:underline'
                          }
                        >
                          #{pr.number}
                        </a>
                      ) : (
                        <span>#{pr.number}</span>
                      )}
                    </td>

                    {/* 2. Title */}
                    <td className="py-2.5 px-3 align-top leading-snug">
                      {safeUrl ? (
                        <a
                          href={safeUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={
                            isBot
                              ? 'text-slate-400 hover:text-slate-600 hover:underline break-words focus-visible:outline-none focus-visible:underline'
                              : 'text-slate-900 font-medium hover:text-blue-700 hover:underline break-words focus-visible:outline-none focus-visible:underline'
                          }
                        >
                          {pr.title}
                        </a>
                      ) : (
                        <span className="break-words">{pr.title}</span>
                      )}
                    </td>

                    {/* 3. Author */}
                    <td className="py-2.5 px-3 align-top whitespace-nowrap text-[13px]">
                      <span
                        className={
                          isBot ? 'text-slate-400 font-mono' : 'text-slate-600 font-mono'
                        }
                      >
                        {isBot ? `🤖 ${login}` : login}
                      </span>
                    </td>

                    {/* 4. Elapsed Time */}
                    <td
                      className={`py-2.5 px-3 align-top whitespace-nowrap text-right font-mono tabular-nums text-[13px] ${
                        isBot ? 'text-slate-400' : 'text-slate-500'
                      }`}
                      title={exactTime}
                    >
                      {elapsed}
                    </td>

                    {/* 5. Labels */}
                    <td className="py-2.5 pl-3 pr-5 align-top">
                      {pr.labels.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5">
                          {pr.labels.map((label, idx) => {
                            const style = getLabelColorStyle(label.color);
                            return (
                              <span
                                key={label.id ?? `${label.name}-${idx}`}
                                style={{
                                  backgroundColor: style.backgroundColor,
                                  color: style.color,
                                }}
                                className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium leading-tight whitespace-nowrap ${
                                  style.needsBorder ? 'ring-1 ring-inset ring-slate-900/15' : ''
                                } ${isBot ? 'opacity-60' : ''}`}
                              >
                                {label.name}
                              </span>
                            );
                          })}
                        </div>
                      ) : (
                        <span className="text-xs text-slate-300">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
