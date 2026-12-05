const REPOSITORIES_STORAGE_KEY = 'github_pr_dashboard_repositories';

const REPO_SEGMENT_PATTERN = /^[A-Za-z0-9._-]+$/;

export function normalizeRepoSlug(raw: string): string {
  return raw.trim().replace(/^\/+|\/+$/g, '');
}

export function isValidRepoSlug(slug: string): boolean {
  const parts = slug.split('/');
  if (parts.length !== 2) return false;
  const [owner, repo] = parts;
  if (!owner || !repo) return false;
  if (owner === '.' || owner === '..' || repo === '.' || repo === '..') return false;
  return REPO_SEGMENT_PATTERN.test(owner) && REPO_SEGMENT_PATTERN.test(repo);
}

export function hasDuplicateRepo(repos: string[], candidate: string): boolean {
  const lower = candidate.toLowerCase();
  return repos.some((existing) => existing.toLowerCase() === lower);
}

export function deduplicateRepos(repos: string[]): string[] {
  const seen = new Set<string>();
  const unique: string[] = [];
  for (const raw of repos) {
    const normalized = normalizeRepoSlug(raw);
    if (!isValidRepoSlug(normalized)) continue;
    const key = normalized.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(normalized);
    }
  }
  return unique;
}

export function serializeRepositoriesJson(repos: string[]): string {
  return JSON.stringify({ repositories: repos }, null, 2);
}

export function loadRepositoriesFromStorage(): string[] {
  try {
    const raw = window.localStorage.getItem(REPOSITORIES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (
      typeof parsed === 'object' &&
      parsed !== null &&
      Array.isArray((parsed as { repositories?: unknown }).repositories)
    ) {
      const list = (parsed as { repositories: unknown[] }).repositories.filter(
        (item): item is string => typeof item === 'string',
      );
      return deduplicateRepos(list);
    }
    return [];
  } catch {
    return [];
  }
}

export function saveRepositoriesToStorage(repos: string[]): void {
  try {
    // Only the repository list is saved in localStorage — never the GitHub token.
    window.localStorage.setItem(
      REPOSITORIES_STORAGE_KEY,
      JSON.stringify({ repositories: repos }),
    );
  } catch {
    // Ignore storage quota or private-mode failures
  }
}

export interface ParsedRepositoriesJsonResult {
  ok: true;
  validRepos: string[];
  invalidEntries: string[];
  internalDuplicates: number;
}

export interface ParsedRepositoriesJsonError {
  ok: false;
  error: string;
}

export function parseRepositoriesJson(
  jsonText: string,
): ParsedRepositoriesJsonResult | ParsedRepositoriesJsonError {
  const trimmed = jsonText.trim();
  if (!trimmed) {
    return { ok: false, error: 'JSON を入力してください。' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return {
      ok: false,
      error: 'JSON の構文が正しくありません。{"repositories": ["owner/repo"]} の形式で入力してください。',
    };
  }

  if (
    typeof parsed !== 'object' ||
    parsed === null ||
    Array.isArray(parsed) ||
    !Array.isArray((parsed as { repositories?: unknown }).repositories)
  ) {
    return {
      ok: false,
      error: '「repositories」配列を含む JSON オブジェクトを指定してください。',
    };
  }

  const rawList = (parsed as { repositories: unknown[] }).repositories;
  const seen = new Set<string>();
  const validRepos: string[] = [];
  const invalidEntries: string[] = [];
  let internalDuplicates = 0;

  for (const entry of rawList) {
    if (typeof entry !== 'string') {
      invalidEntries.push(String(entry));
      continue;
    }
    const normalized = normalizeRepoSlug(entry);
    if (!isValidRepoSlug(normalized)) {
      invalidEntries.push(entry);
      continue;
    }
    const key = normalized.toLowerCase();
    if (seen.has(key)) {
      internalDuplicates += 1;
      continue;
    }
    seen.add(key);
    validRepos.push(normalized);
  }

  return {
    ok: true,
    validRepos,
    invalidEntries,
    internalDuplicates,
  };
}
