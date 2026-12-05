import type { GitHubPullRequest, RepoFetchError } from '../types';

export const MAX_CONCURRENT_REQUESTS = 10;
export const DEFAULT_PER_PAGE = 20;
export const MIN_PER_PAGE = 1;
export const MAX_PER_PAGE = 100;

export function clampPerPage(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_PER_PAGE;
  return Math.max(MIN_PER_PAGE, Math.min(MAX_PER_PAGE, Math.floor(value)));
}

export function isBotPullRequest(pr: GitHubPullRequest): boolean {
  const userType = pr.user?.type ?? '';
  const login = pr.user?.login ?? '';
  return userType === 'Bot' || login.toLowerCase().includes('dependabot');
}

export function formatElapsedTime(createdAt: string, nowMs: number = Date.now()): string {
  const createdMs = Date.parse(createdAt);
  if (Number.isNaN(createdMs)) return '-';

  const diffSeconds = Math.floor((nowMs - createdMs) / 1000);
  if (diffSeconds < 60) {
    return 'just now';
  }

  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) {
    return `${diffMinutes}m ago`;
  }

  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) {
    return `${diffHours}h ago`;
  }

  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 30) {
    return `${diffDays}d ago`;
  }

  if (diffDays < 365) {
    const diffMonths = Math.floor(diffDays / 30);
    return `${diffMonths}mo ago`;
  }

  const diffYears = Math.floor(diffDays / 365);
  return `${diffYears}y ago`;
}

export function formatExactTimestamp(createdAt: string): string {
  const date = new Date(createdAt);
  if (Number.isNaN(date.getTime())) return createdAt;
  return date.toLocaleString('ja-JP', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export interface LabelColorStyle {
  backgroundColor: string;
  color: '#000000' | '#ffffff';
  needsBorder: boolean;
}

export function getLabelColorStyle(rawColor: string): LabelColorStyle {
  let hex = (rawColor ?? '').trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(hex)) {
    hex = hex
      .split('')
      .map((ch) => ch + ch)
      .join('');
  }
  if (!/^[0-9a-fA-F]{6}$/.test(hex)) {
    hex = 'e2e8f0';
  }

  const r = parseInt(hex.slice(0, 2), 16);
  const g = parseInt(hex.slice(2, 4), 16);
  const b = parseInt(hex.slice(4, 6), 16);

  // Perceived brightness per specification: 0.299R + 0.587G + 0.114B > 128 => black
  const brightness = 0.299 * r + 0.587 * g + 0.114 * b;
  const textColor: '#000000' | '#ffffff' = brightness > 128 ? '#000000' : '#ffffff';

  return {
    backgroundColor: `#${hex.toLowerCase()}`,
    color: textColor,
    needsBorder: brightness > 220,
  };
}

export function getSafeExternalUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export interface SingleRepoFetchResult {
  repo: string;
  ok: boolean;
  pullRequests?: GitHubPullRequest[];
  error?: RepoFetchError;
  aborted?: boolean;
}

export async function fetchRepoPullRequests(
  repo: string,
  perPage: number,
  token: string,
  signal?: AbortSignal,
): Promise<SingleRepoFetchResult> {
  const parts = repo.split('/');
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return {
      repo,
      ok: false,
      error: {
        status: null,
        message: 'リポジトリ名の形式が不正です（owner/repo の形式で指定してください）',
      },
    };
  }

  const [owner, name] = parts;
  const safePerPage = clampPerPage(perPage);
  const url = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}/pulls?state=open&per_page=${safePerPage}`;

  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
  };

  const trimmedToken = token.trim();
  if (trimmedToken.length > 0) {
    headers.Authorization = `Bearer ${trimmedToken}`;
  }

  try {
    // Strictly read-only GET request directly to api.github.com
    const response = await fetch(url, {
      method: 'GET',
      headers,
      signal,
    });

    if (!response.ok) {
      let apiMessage = response.statusText || 'エラーが発生しました';
      try {
        const body = (await response.json()) as { message?: unknown };
        if (typeof body?.message === 'string' && body.message.trim().length > 0) {
          apiMessage = body.message.trim();
        }
      } catch {
        // Response body is not valid JSON; keep statusText fallback
      }

      return {
        repo,
        ok: false,
        error: {
          status: response.status,
          message: apiMessage,
        },
      };
    }

    const data = (await response.json()) as unknown;
    if (!Array.isArray(data)) {
      return {
        repo,
        ok: false,
        error: {
          status: response.status,
          message: '予期しないレスポンス形式です',
        },
      };
    }

    const pullRequests: GitHubPullRequest[] = data.map((item) => {
      const record = item as Record<string, unknown>;
      const rawUser = record.user as Record<string, unknown> | null | undefined;
      const rawLabels = Array.isArray(record.labels) ? record.labels : [];

      return {
        id: typeof record.id === 'number' ? record.id : 0,
        number: typeof record.number === 'number' ? record.number : 0,
        title: typeof record.title === 'string' ? record.title : '',
        html_url: typeof record.html_url === 'string' ? record.html_url : '',
        created_at: typeof record.created_at === 'string' ? record.created_at : '',
        user:
          rawUser && typeof rawUser.login === 'string'
            ? {
                login: rawUser.login,
                type: typeof rawUser.type === 'string' ? rawUser.type : undefined,
              }
            : null,
        labels: rawLabels
          .filter(
            (label): label is Record<string, unknown> =>
              typeof label === 'object' && label !== null && typeof (label as Record<string, unknown>).name === 'string',
          )
          .map((label) => ({
            id: typeof label.id === 'number' ? label.id : undefined,
            name: String(label.name),
            color: typeof label.color === 'string' ? label.color : 'e2e8f0',
          })),
      };
    });

    return {
      repo,
      ok: true,
      pullRequests,
    };
  } catch (err: unknown) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return { repo, ok: false, aborted: true };
    }
    const message =
      err instanceof Error && err.message
        ? err.message
        : 'ネットワークエラーが発生しました';
    return {
      repo,
      ok: false,
      error: {
        status: null,
        message,
      },
    };
  }
}

export async function fetchRepositoriesWithConcurrencyLimit(
  repos: string[],
  perPage: number,
  token: string,
  options: {
    concurrency?: number;
    signal?: AbortSignal;
    onRepoStart?: (repo: string) => void;
    onRepoFinish?: (result: SingleRepoFetchResult) => void;
  } = {},
): Promise<SingleRepoFetchResult[]> {
  const concurrency = Math.max(
    1,
    Math.min(options.concurrency ?? MAX_CONCURRENT_REQUESTS, MAX_CONCURRENT_REQUESTS),
  );
  const results: SingleRepoFetchResult[] = new Array(repos.length);
  let nextIndex = 0;

  const worker = async (): Promise<void> => {
    while (nextIndex < repos.length) {
      if (options.signal?.aborted) {
        return;
      }
      const currentIndex = nextIndex;
      nextIndex += 1;
      const repo = repos[currentIndex];
      options.onRepoStart?.(repo);
      const result = await fetchRepoPullRequests(repo, perPage, token, options.signal);
      results[currentIndex] = result;
      if (!result.aborted) {
        options.onRepoFinish?.(result);
      }
    }
  };

  const workerCount = Math.min(concurrency, repos.length);
  await Promise.all(Array.from({ length: workerCount }, () => worker()));
  return results;
}
