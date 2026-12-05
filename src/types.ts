export interface GitHubUser {
  login: string;
  type?: string;
}

export interface GitHubLabel {
  id?: number;
  name: string;
  color: string;
}

export interface GitHubPullRequest {
  id: number;
  number: number;
  title: string;
  html_url: string;
  created_at: string;
  user: GitHubUser | null;
  labels: GitHubLabel[];
}

export type RepoFetchStatus = 'idle' | 'loading' | 'success' | 'error';

export interface RepoFetchError {
  status: number | null;
  message: string;
}

export interface RepoPullRequestsState {
  status: RepoFetchStatus;
  pullRequests: GitHubPullRequest[];
  error: RepoFetchError | null;
  fetchedAt: number | null;
}
