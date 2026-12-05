import { useState, type FormEvent } from 'react';
import type { RepoPullRequestsState } from '../types';
import {
  hasDuplicateRepo,
  isValidRepoSlug,
  normalizeRepoSlug,
  parseRepositoriesJson,
  serializeRepositoriesJson,
} from '../utils/repositories';
import { CheckIcon, CopyIcon, DownloadIcon, PlusIcon, TrashIcon } from './Icons';

interface RepositorySidebarProps {
  repositories: string[];
  repoStates: Record<string, RepoPullRequestsState>;
  onAddRepository: (repo: string) => void;
  onRemoveRepository: (repo: string) => void;
  onImportRepositories: (repos: string[], mode: 'merge' | 'replace') => {
    added: number;
    skippedDuplicates: number;
  };
  onJumpToRepo: (repo: string) => void;
}

type JsonTab = 'import' | 'export';

export function RepositorySidebar({
  repositories,
  repoStates,
  onAddRepository,
  onRemoveRepository,
  onImportRepositories,
  onJumpToRepo,
}: RepositorySidebarProps) {
  const [singleInput, setSingleInput] = useState('');
  const [singleError, setSingleError] = useState<string | null>(null);

  const [jsonTab, setJsonTab] = useState<JsonTab>('import');
  const [jsonInput, setJsonInput] = useState('');
  const [replaceExisting, setReplaceExisting] = useState(false);
  const [importFeedback, setImportFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  const exportedJson = serializeRepositoriesJson(repositories);

  const handleAddSingle = (e: FormEvent) => {
    e.preventDefault();
    const normalized = normalizeRepoSlug(singleInput);
    if (!normalized) {
      setSingleError('owner/repo の形式で入力してください。');
      return;
    }
    if (!isValidRepoSlug(normalized)) {
      setSingleError('形式が正しくありません（例: facebook/react）。');
      return;
    }
    if (hasDuplicateRepo(repositories, normalized)) {
      setSingleError(`「${normalized}」はすでに追加されています。`);
      return;
    }
    onAddRepository(normalized);
    setSingleInput('');
    setSingleError(null);
  };

  const handleImportJson = () => {
    const result = parseRepositoriesJson(jsonInput);
    if (!result.ok) {
      setImportFeedback({ type: 'error', message: result.error });
      return;
    }

    if (result.validRepos.length === 0 && !replaceExisting) {
      setImportFeedback({
        type: 'error',
        message: '有効な「owner/repo」が見つかりませんでした。',
      });
      return;
    }

    const { added, skippedDuplicates } = onImportRepositories(
      result.validRepos,
      replaceExisting ? 'replace' : 'merge',
    );

    const totalDuplicates = skippedDuplicates + result.internalDuplicates;
    const notes: string[] = [];
    if (totalDuplicates > 0) {
      notes.push(`重複 ${totalDuplicates}件を除外`);
    }
    if (result.invalidEntries.length > 0) {
      notes.push(`不正な形式 ${result.invalidEntries.length}件を除外`);
    }

    const baseMessage = replaceExisting
      ? `${result.validRepos.length}件で一覧を置き換えました。`
      : `${added}件を追加しました。`;

    setImportFeedback({
      type: 'success',
      message: notes.length > 0 ? `${baseMessage}（${notes.join('・')}）` : baseMessage,
    });
    setJsonInput('');
  };

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(exportedJson);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback copy via temporary textarea if Clipboard API is unavailable
      const textarea = document.createElement('textarea');
      textarea.value = exportedJson;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleDownloadJson = () => {
    const blob = new Blob([exportedJson], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'repositories.json';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <aside className="w-full lg:w-[320px] xl:w-[340px] shrink-0">
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {/* Section 1: Add single repository */}
        <div className="p-5 border-b border-slate-100">
          <div className="flex items-baseline justify-between mb-3">
            <h2 className="text-sm font-semibold text-slate-900">対象リポジトリ</h2>
            <span className="text-xs text-slate-500 tabular-nums">
              {repositories.length} 件登録
            </span>
          </div>

          <form onSubmit={handleAddSingle} className="space-y-2">
            <label htmlFor="single-repo-input" className="sr-only">
              リポジトリを追加 (owner/repo)
            </label>
            <div className="flex gap-2">
              <input
                id="single-repo-input"
                type="text"
                value={singleInput}
                onChange={(e) => {
                  setSingleInput(e.target.value);
                  if (singleError) setSingleError(null);
                }}
                placeholder="owner/repo"
                spellCheck={false}
                autoComplete="off"
                className="flex-1 min-w-0 px-3 py-2 text-sm font-mono text-slate-900 bg-slate-50 border border-slate-200 rounded-lg placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 transition-colors"
              />
              <button
                type="submit"
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
              >
                <PlusIcon className="w-4 h-4" />
                追加
              </button>
            </div>
            {singleError && (
              <p className="text-xs text-red-600" role="alert">
                {singleError}
              </p>
            )}
          </form>
        </div>

        {/* Section 2: Registered repositories list */}
        <div className="border-b border-slate-100">
          {repositories.length === 0 ? (
            <div className="px-5 py-6 text-center">
              <p className="text-xs text-slate-500 leading-relaxed">
                まだリポジトリが登録されていません。上から1件ずつ追加するか、下の JSON から読み込んでください。
              </p>
            </div>
          ) : (
            <ul className="max-h-[280px] overflow-y-auto divide-y divide-slate-100">
              {repositories.map((repo) => {
                const state = repoStates[repo];
                const status = state?.status ?? 'idle';

                return (
                  <li
                    key={repo}
                    className="flex items-center justify-between gap-2 px-5 py-2 hover:bg-slate-50 transition-colors group"
                  >
                    <button
                      type="button"
                      onClick={() => onJumpToRepo(repo)}
                      className="flex items-center gap-2 min-w-0 flex-1 text-left py-1 cursor-pointer focus-visible:outline-none focus-visible:underline"
                      title={`${repo} のカードへ移動`}
                    >
                      <span
                        className="w-4 text-center text-xs shrink-0 select-none"
                        aria-hidden="true"
                      >
                        {status === 'loading' ? (
                          <span className="inline-block w-3 h-3 border-2 border-blue-600 border-t-transparent rounded-full animate-spin align-middle" />
                        ) : status === 'success' ? (
                          <span className="text-emerald-600 font-semibold">✓</span>
                        ) : status === 'error' ? (
                          <span className="text-red-600 font-semibold">✗</span>
                        ) : (
                          <span className="text-slate-300">·</span>
                        )}
                      </span>
                      <span className="text-xs font-mono text-slate-700 group-hover:text-slate-950 truncate">
                        {repo}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemoveRepository(repo)}
                      className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-md transition-colors shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600"
                      aria-label={`${repo} を削除`}
                      title={`${repo} を削除`}
                    >
                      <TrashIcon className="w-3.5 h-3.5" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Section 3: JSON Import / Export */}
        <div className="p-5">
          <div
            className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg mb-4"
            role="tablist"
            aria-label="JSON 設定"
          >
            <button
              type="button"
              role="tab"
              aria-selected={jsonTab === 'import'}
              onClick={() => setJsonTab('import')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                jsonTab === 'import'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              JSON 読み込み
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={jsonTab === 'export'}
              onClick={() => setJsonTab('export')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                jsonTab === 'export'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              JSON 書き出し
            </button>
          </div>

          {jsonTab === 'import' ? (
            <div className="space-y-3">
              <div>
                <label
                  htmlFor="repo-json-input"
                  className="block text-xs text-slate-600 mb-1.5"
                >
                  JSON を貼り付けて一括登録
                </label>
                <textarea
                  id="repo-json-input"
                  rows={5}
                  value={jsonInput}
                  onChange={(e) => {
                    setJsonInput(e.target.value);
                    if (importFeedback) setImportFeedback(null);
                  }}
                  placeholder={'{\n  "repositories": [\n    "owner/repo1",\n    "owner/repo2"\n  ]\n}'}
                  spellCheck={false}
                  className="w-full px-3 py-2 text-xs font-mono text-slate-900 bg-slate-50 border border-slate-200 rounded-lg placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 resize-y"
                />
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={replaceExisting}
                  onChange={(e) => setReplaceExisting(e.target.checked)}
                  className="w-3.5 h-3.5 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                />
                既存のリポジトリ一覧を置き換える
              </label>

              <button
                type="button"
                onClick={handleImportJson}
                className="w-full px-4 py-2 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                JSON を読み込む
              </button>

              {importFeedback && (
                <p
                  role={importFeedback.type === 'error' ? 'alert' : 'status'}
                  className={`text-xs leading-relaxed ${
                    importFeedback.type === 'error' ? 'text-red-600' : 'text-emerald-700'
                  }`}
                >
                  {importFeedback.message}
                </p>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <div>
                <label
                  htmlFor="repo-json-output"
                  className="block text-xs text-slate-600 mb-1.5"
                >
                  現在の登録内容（localStorage に自動保存）
                </label>
                <textarea
                  id="repo-json-output"
                  rows={6}
                  readOnly
                  value={exportedJson}
                  spellCheck={false}
                  onFocus={(e) => e.currentTarget.select()}
                  className="w-full px-3 py-2 text-xs font-mono text-slate-700 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600 resize-y"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleCopyJson}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                >
                  {copied ? (
                    <>
                      <CheckIcon className="w-3.5 h-3.5 text-emerald-600" />
                      コピー完了
                    </>
                  ) : (
                    <>
                      <CopyIcon className="w-3.5 h-3.5" />
                      コピー
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleDownloadJson}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                >
                  <DownloadIcon className="w-3.5 h-3.5" />
                  保存 (.json)
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}
