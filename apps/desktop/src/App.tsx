import { useEffect, useMemo, useState } from 'react';
import {
  Activity, Bot, ChevronLeft, ChevronRight, Database, ExternalLink, FolderGit2,
  GitBranch, GitPullRequest, LayoutDashboard, RefreshCw, Search, Settings, ShieldCheck,
  TestTube2, TicketCheck, X,
} from 'lucide-react';

const API = import.meta.env.VITE_API_BASE_URL ?? 'http://127.0.0.1:8765';
const PROJECT_PAGE_SIZE = 12;

type Project = { id: string; name: string; path: string };
type Budget = { provider: string; unit: string; cap_units: number; used_units: number; reserved_units: number; available_units: number; usage_percent_of_provider_allowance: number; cap_percentage?: number };
type ViewId = 'dashboard' | 'projects' | 'jira' | 'implementation' | 'reviews' | 'database' | 'testing' | 'budget' | 'settings';
type JiraHealth = { configured: boolean; site_url: string | null; board_url: string | null; cloud_id_configured: boolean; auth_method: string; storage?: string };
type JiraOAuthResource = { cloud_id: string; name: string; site_url: string };
type JiraOAuthStatus = { status: string; attempt_id?: string; redirect_uri: string; resources: JiraOAuthResource[]; error?: string | null; detail?: string };
type IntegrationHealth = { configured: boolean; token_configured?: boolean; base_url?: string | null; storage?: string };
type ProjectGroup = { folder: string; projects: Project[] };
type RemoteMetadata = { provider_type: 'github' | 'gitlab' | null; repository: string | null };
type ReviewFinding = { severity: string; file: string; category: string; evidence: string; impact: string; fix: string };
type ReviewFile = { path: string; status?: string; additions?: number; deletions?: number };
type ReviewResult = { merge_request: { provider: string; repository: string; number: number; title?: string; state?: string; url?: string; base?: string; head?: string; files: ReviewFile[] }; review: string; review_data?: { summary: string; findings: ReviewFinding[] }; usage_source: string };
type ActionPhase = 'running' | 'succeeded' | 'failed';
type ActionEvent = { id: string; action: string; context: string; phase: ActionPhase; startedAt: number; finishedAt?: number; summary?: string };

function folderLabel(path: string) {
  const segments = path.split('/').filter(Boolean);
  const rootIndex = segments.lastIndexOf('Projects-Official');
  const folder = segments.slice(rootIndex >= 0 ? rootIndex + 1 : Math.max(0, segments.length - 3), -1);
  return folder.length ? folder.join(' / ') : 'Repository root';
}

function groupProjects(projects: Project[]): ProjectGroup[] {
  const folders = new Map<string, Project[]>();
  for (const project of projects) {
    const folder = folderLabel(project.path);
    const entries = folders.get(folder) ?? [];
    entries.push(project);
    folders.set(folder, entries);
  }
  return [...folders.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([folder, entries]) => ({ folder, projects: [...entries].sort((left, right) => left.name.localeCompare(right.name)) }));
}

const NAV_ITEMS: Array<{ id: ViewId; label: string; Icon: typeof LayoutDashboard; badge?: string }> = [
  { id: 'dashboard', label: 'Dashboard', Icon: LayoutDashboard },
  { id: 'projects', label: 'Projects & Repositories', Icon: FolderGit2 },
  { id: 'jira', label: 'Jira Intelligence', Icon: TicketCheck, badge: 'Available' },
  { id: 'implementation', label: 'Implementation Engine', Icon: GitBranch, badge: 'Planned' },
  { id: 'reviews', label: 'Code Review & MRs', Icon: GitPullRequest, badge: 'Available' },
  { id: 'database', label: 'Database Copilot', Icon: Database, badge: 'Available' },
  { id: 'testing', label: 'Testing Assistant', Icon: TestTube2, badge: 'Available' },
  { id: 'budget', label: 'AI Budget Guard', Icon: ShieldCheck, badge: 'Available' },
];

export default function App() {
  const [activeView, setActiveView] = useState<ViewId>('dashboard');
  const [projects, setProjects] = useState<Project[]>([]);
  const [projectSearch, setProjectSearch] = useState('');
  const [projectPage, setProjectPage] = useState(1);
  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [health, setHealth] = useState('Checking');
  const [path, setPath] = useState('');
  const [name, setName] = useState('');
  const [message, setMessage] = useState('');
  const [capPercentage, setCapPercentage] = useState(40);
  const [appliedCapPercentage, setAppliedCapPercentage] = useState(40);
  const [budgetMessage, setBudgetMessage] = useState('');
  const [ollamaStatus, setOllamaStatus] = useState('Not checked');
  const [codexStatus, setCodexStatus] = useState('Not checked');
  const [cursorStatus, setCursorStatus] = useState('Not checked');
  const [aiProvider, setAiProvider] = useState<'local' | 'codex' | 'cursor'>('local');
  const [providerName, setProviderName] = useState('');
  const [providerUnit, setProviderUnit] = useState('tokens');
  const [providerAllowance, setProviderAllowance] = useState('');
  const [periodStart, setPeriodStart] = useState(new Date().toISOString().slice(0, 10));
  const [periodEnd, setPeriodEnd] = useState(new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10));
  const [selectedProject, setSelectedProject] = useState('');
  const [jiraKey, setJiraKey] = useState('');
  const [jiraHealth, setJiraHealth] = useState<JiraHealth | null>(null);
  const [jiraStatus, setJiraStatus] = useState('Not connected');
  const [jiraClientId, setJiraClientId] = useState('');
  const [jiraClientSecret, setJiraClientSecret] = useState('');
  const [jiraBoardUrl, setJiraBoardUrl] = useState('');
  const [jiraOAuthStatus, setJiraOAuthStatus] = useState<JiraOAuthStatus | null>(null);
  const [githubToken, setGithubToken] = useState('');
  const [githubIntegrationHealth, setGithubIntegrationHealth] = useState<IntegrationHealth | null>(null);
  const [gitlabBaseUrl, setGitlabBaseUrl] = useState('');
  const [gitlabToken, setGitlabToken] = useState('');
  const [gitlabIntegrationHealth, setGitlabIntegrationHealth] = useState<IntegrationHealth | null>(null);
  const [integrationMessage, setIntegrationMessage] = useState('');
  const [mrProvider, setMrProvider] = useState<'github' | 'gitlab'>('github');
  const [mrRepository, setMrRepository] = useState('');
  const [mrNumber, setMrNumber] = useState('');
  const [reviewHealth, setReviewHealth] = useState<IntegrationHealth | null>(null);
  const [reviewProjectHint, setReviewProjectHint] = useState('');
  const [databasePath, setDatabasePath] = useState('');
  const [databaseQuestion, setDatabaseQuestion] = useState('');
  const [engineeringOutput, setEngineeringOutput] = useState('');
  const [reviewResult, setReviewResult] = useState<ReviewResult | null>(null);
  const [engineeringBusy, setEngineeringBusy] = useState(false);
  const [activity, setActivity] = useState<ActionEvent[]>([]);
  const [writeTests, setWriteTests] = useState(false);

  const activeNavigation = activeView === 'settings'
    ? { id: 'settings' as const, label: 'Settings', Icon: Settings }
    : NAV_ITEMS.find((item) => item.id === activeView) ?? NAV_ITEMS[0];
  const pageTitle = activeView === 'dashboard' ? 'Developer Dashboard' : activeNavigation.label;
  const matchingProjects = useMemo(() => {
    const query = projectSearch.trim().toLowerCase();
    if (!query) return projects;
    return projects.filter((project) => project.name.toLowerCase().includes(query) || project.path.toLowerCase().includes(query));
  }, [projectSearch, projects]);
  const totalPages = Math.max(1, Math.ceil(matchingProjects.length / PROJECT_PAGE_SIZE));
  const visibleProjects = useMemo(() => {
    const start = (projectPage - 1) * PROJECT_PAGE_SIZE;
    return matchingProjects.slice(start, start + PROJECT_PAGE_SIZE);
  }, [matchingProjects, projectPage]);
  const matchingProjectGroups = useMemo(() => groupProjects(matchingProjects), [matchingProjects]);
  const visibleProjectGroups = useMemo(() => groupProjects(visibleProjects), [visibleProjects]);
  const jiraNeedsConnection = !jiraHealth?.configured;

  function beginAction(action: string, context: string) {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const entry: ActionEvent = { id, action, context, phase: 'running', startedAt: Date.now() };
    setActivity((current) => [entry, ...current].slice(0, 20));
    return id;
  }

  function completeAction(id: string, phase: Exclude<ActionPhase, 'running'>, summary: string) {
    setActivity((current) => current.map((entry) => entry.id === id
      ? { ...entry, phase, summary, finishedAt: Date.now() }
      : entry));
  }

  function actionDuration(entry: ActionEvent) {
    const end = entry.finishedAt ?? Date.now();
    return `${Math.max(0, Math.round((end - entry.startedAt) / 1000))}s`;
  }

  async function refresh() {
    try {
      const [projectsResponse, budgetResponse, healthResponse, policyResponse] = await Promise.all([
        fetch(`${API}/api/v1/projects`),
        fetch(`${API}/api/v1/ai/budget/summary`),
        fetch(`${API}/api/v1/health`),
        fetch(`${API}/api/v1/ai/budget/policy`),
      ]);
      if (!projectsResponse.ok || !budgetResponse.ok || !healthResponse.ok || !policyResponse.ok) throw new Error('Backend returned an error');
      const loadedProjects = await projectsResponse.json() as Project[];
      const policy = await policyResponse.json() as { cap_percentage: number };
      setProjects(loadedProjects);
      setProjectPage((current) => Math.min(current, Math.max(1, Math.ceil(loadedProjects.length / PROJECT_PAGE_SIZE))));
      setBudgets(await budgetResponse.json());
      setCapPercentage(policy.cap_percentage);
      setAppliedCapPercentage(policy.cap_percentage);
      setHealth('Connected');
    } catch {
      setHealth('Backend unavailable');
    }
  }

  async function refreshJiraHealth() {
    const actionId = beginAction('Check Jira OAuth connection', 'GET /api/v1/integrations/jira/health');
    setJiraStatus('Checking…');
    try {
      const response = await fetch(`${API}/api/v1/integrations/jira/health`);
      const data = await response.json() as JiraHealth;
      if (!response.ok) throw new Error('Jira health check failed');
      setJiraHealth(data);
      setJiraBoardUrl((current) => current || data.board_url || '');
      setJiraStatus(data.configured ? 'Connected through Atlassian OAuth' : 'Connect with Atlassian OAuth in Settings → Integrations');
      completeAction(actionId, 'succeeded', data.configured ? 'Jira OAuth session is active.' : 'No active Jira OAuth session.');
    } catch (error) {
      setJiraHealth(null);
      setJiraStatus('Unavailable');
      completeAction(actionId, 'failed', error instanceof Error ? error.message : 'Jira health check failed.');
    }
  }

  async function refreshJiraOAuthStatus() {
    try {
      const response = await fetch(`${API}/api/v1/integrations/jira/oauth/status`);
      const data = await response.json() as JiraOAuthStatus;
      if (!response.ok) throw new Error('Jira OAuth status check failed');
      setJiraOAuthStatus(data);
      const healthResponse = await fetch(`${API}/api/v1/integrations/jira/health`);
      const health = await healthResponse.json() as JiraHealth;
      if (healthResponse.ok) {
        setJiraHealth(health);
        setJiraStatus(health.configured ? 'Connected through Atlassian OAuth' : 'Authorization in progress');
      }
      if (data.status === 'failed' || data.status === 'expired') setIntegrationMessage(data.error || 'Jira authorization did not complete.');
      if (health.configured) { setJiraOAuthStatus(null); setIntegrationMessage('Jira authorization completed.'); }
    } catch {
      setIntegrationMessage('Unable to check Jira authorization status.');
    }
  }

  async function startJiraOAuth(event: React.FormEvent) {
    event.preventDefault();
    const actionId = beginAction('Start Jira OAuth authorization', 'POST /api/v1/integrations/jira/oauth/start');
    setIntegrationMessage('Opening Atlassian authorization in your browser…');
    try {
      const response = await fetch(`${API}/api/v1/integrations/jira/oauth/start`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ client_id: jiraClientId, client_secret: jiraClientSecret, board_url: jiraBoardUrl || null }) });
      const data = await response.json() as JiraOAuthStatus;
      if (!response.ok) throw new Error(data.detail ?? 'Unable to start Jira authorization');
      setJiraClientSecret('');
      setJiraOAuthStatus(data);
      setIntegrationMessage('Authorize DevOrbit in your browser, then return here.');
      completeAction(actionId, 'succeeded', 'Browser authorization started; waiting for Atlassian consent.');
    } catch (error) {
      const detail = error instanceof Error ? error.message : 'Unable to start Jira authorization';
      setIntegrationMessage(detail);
      completeAction(actionId, 'failed', detail);
    }
  }

  async function selectJiraOAuthSite(cloudId: string) {
    if (!jiraOAuthStatus?.attempt_id) return;
    const actionId = beginAction('Select authorized Jira site', 'PUT /api/v1/integrations/jira/oauth/{attempt}/site');
    try {
      const response = await fetch(`${API}/api/v1/integrations/jira/oauth/${jiraOAuthStatus.attempt_id}/site`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cloud_id: cloudId }) });
      const data = await response.json() as JiraHealth;
      if (!response.ok) throw new Error('Unable to select Jira site');
      setJiraHealth(data); setJiraOAuthStatus(null); setIntegrationMessage('Jira OAuth session is active.');
      completeAction(actionId, 'succeeded', 'Authorized Jira site selected.');
    } catch (error) {
      const detail = error instanceof Error ? error.message : 'Unable to select Jira site';
      setIntegrationMessage(detail); completeAction(actionId, 'failed', detail);
    }
  }

  async function refreshReviewHealth(provider: 'github' | 'gitlab' = mrProvider) {
    try {
      const response = await fetch(`${API}/api/v1/integrations/${provider}/health`);
      const data = await response.json() as IntegrationHealth;
      if (!response.ok) throw new Error('Integration health check failed');
      setReviewHealth(data);
      if (provider === 'github') setGithubIntegrationHealth(data);
      else { setGitlabIntegrationHealth(data); setGitlabBaseUrl((current) => current || data.base_url || ''); }
    } catch {
      setReviewHealth(null);
    }
  }

  async function refreshIntegrationSettings() {
    await Promise.all([refreshJiraHealth(), refreshReviewHealth('github'), refreshReviewHealth('gitlab')]);
  }

  async function saveIntegration(endpoint: string, body: unknown, action: string) {
    const actionId = beginAction(action, `PUT /api/v1${endpoint}`);
    setIntegrationMessage('Saving session-only configuration…');
    try {
      const response = await fetch(`${API}/api/v1${endpoint}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail ?? 'Unable to save integration configuration');
      completeAction(actionId, 'succeeded', 'Session-only configuration is active and will clear when the backend stops.');
      setIntegrationMessage('Session-only configuration saved. It will clear when DevOrbit stops.');
      return data;
    } catch (error) {
      const detail = error instanceof Error ? error.message : 'Unable to save integration configuration';
      completeAction(actionId, 'failed', detail);
      setIntegrationMessage(detail);
      return null;
    }
  }

  async function clearIntegration(endpoint: string, action: string) {
    const actionId = beginAction(action, `DELETE /api/v1${endpoint}`);
    try {
      const response = await fetch(`${API}/api/v1${endpoint}`, { method: 'DELETE' });
      if (!response.ok) throw new Error('Unable to clear integration configuration');
      completeAction(actionId, 'succeeded', 'Session-only configuration cleared.');
      setIntegrationMessage('Session-only configuration cleared.');
      return true;
    } catch (error) {
      const detail = error instanceof Error ? error.message : 'Unable to clear integration configuration';
      completeAction(actionId, 'failed', detail);
      setIntegrationMessage(detail);
      return false;
    }
  }

  async function saveGitHubSession(event: React.FormEvent) {
    event.preventDefault();
    const health = await saveIntegration('/integrations/github/session', { token: githubToken }, 'Configure GitHub session');
    if (health) { setGithubIntegrationHealth(health as IntegrationHealth); setGithubToken(''); await refreshReviewHealth('github'); }
  }

  async function saveGitLabSession(event: React.FormEvent) {
    event.preventDefault();
    const health = await saveIntegration('/integrations/gitlab/session', { base_url: gitlabBaseUrl, token: gitlabToken }, 'Configure GitLab session');
    if (health) { setGitlabIntegrationHealth(health as IntegrationHealth); setGitlabToken(''); await refreshReviewHealth('gitlab'); }
  }

  async function clearJiraSession() {
    if (await clearIntegration('/integrations/jira/session', 'Clear Jira OAuth session')) { setJiraClientSecret(''); setJiraOAuthStatus(null); await refreshJiraHealth(); }
  }

  async function clearGitHubSession() {
    if (await clearIntegration('/integrations/github/session', 'Clear GitHub session')) { setGithubToken(''); await refreshReviewHealth('github'); }
  }

  async function clearGitLabSession() {
    if (await clearIntegration('/integrations/gitlab/session', 'Clear GitLab session')) { setGitlabToken(''); await refreshReviewHealth('gitlab'); }
  }

  async function selectProjectForWorkflow(projectId: string) {
    setSelectedProject(projectId);
    if (activeView !== 'reviews' || !projectId) return;
    setReviewProjectHint('Reading the selected repository origin…');
    try {
      const response = await fetch(`${API}/api/v1/projects/${projectId}/remote`);
      const remote = await response.json() as RemoteMetadata;
      if (!response.ok) throw new Error('Unable to read repository origin');
      if (remote.provider_type && remote.repository) {
        setMrProvider(remote.provider_type);
        setMrRepository(remote.repository);
        setReviewProjectHint(`Prefilled ${remote.provider_type === 'github' ? 'GitHub' : 'GitLab'} repository from the selected project origin.`);
        void refreshReviewHealth(remote.provider_type);
      } else {
        setReviewProjectHint('No supported GitHub or GitLab origin was found. Enter the review repository manually.');
      }
    } catch {
      setReviewProjectHint('Could not read the selected repository origin. Enter the review repository manually.');
    }
  }

  function changeReviewProvider(provider: 'github' | 'gitlab') {
    setMrProvider(provider);
    setReviewProjectHint('Choose a matching repository path or select a local project to prefill its origin.');
    void refreshReviewHealth(provider);
  }

  function reviewRepositoryIssue() {
    const value = mrRepository.trim().toLowerCase();
    if (!value) return '';
    if (mrProvider === 'github' && (value.includes('gitlab') || value.startsWith('git@') && !value.includes('github.com'))) {
      return 'This looks like a GitLab repository. Select GitLab MR before reviewing it.';
    }
    if (mrProvider === 'gitlab' && (value.includes('github.com') || value.startsWith('git@github.com:'))) {
      return 'This looks like a GitHub repository. Select GitHub PR before reviewing it.';
    }
    return '';
  }

  function selectView(view: ViewId) {
    setActiveView(view);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  useEffect(() => { void refresh(); }, []);
  useEffect(() => { if (activeView === 'jira') { void refreshJiraHealth(); void refreshJiraOAuthStatus(); } }, [activeView]);
  useEffect(() => { if (jiraOAuthStatus?.status === 'pending' || jiraOAuthStatus?.status === 'site_selection_required') { const timer = window.setInterval(() => void refreshJiraOAuthStatus(), 2000); return () => window.clearInterval(timer); } }, [jiraOAuthStatus?.status]);
  useEffect(() => { if (activeView === 'reviews') void refreshReviewHealth(); }, [activeView]);
  useEffect(() => { if (activeView === 'settings') void refreshIntegrationSettings(); }, [activeView]);
  useEffect(() => { setProjectPage(1); }, [projectSearch]);
  useEffect(() => { if (selectedProject && !matchingProjects.some((project) => project.id === selectedProject)) setSelectedProject(''); }, [matchingProjects, selectedProject]);
  useEffect(() => { setProjectPage((current) => Math.min(current, totalPages)); }, [totalPages]);

  async function addProject(event: React.FormEvent) {
    event.preventDefault();
    const actionId = beginAction('Register repository', 'POST /api/v1/projects');
    setMessage('Registering repository…');
    try {
      const response = await fetch(`${API}/api/v1/projects`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, path }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail ?? 'Unable to register repository');
      setName(''); setPath(''); setProjectPage(1);
      setMessage('Repository registered successfully.');
      completeAction(actionId, 'succeeded', 'Repository registered and project list refreshed.');
      await refresh();
    } catch (error) {
      const detail = error instanceof Error ? error.message : 'Unexpected error';
      setMessage(detail);
      completeAction(actionId, 'failed', detail);
    }
  }

  async function saveBudgetPolicy() {
    const confirmed = capPercentage > appliedCapPercentage
      ? window.confirm(`Increase the AI budget to ${capPercentage}% for all configured paid providers?`)
      : true;
    if (!confirmed) return;
    const actionId = beginAction('Update AI budget policy', 'PUT /api/v1/ai/budget/policy');
    setBudgetMessage('Updating global AI budget…');
    try {
      const response = await fetch(`${API}/api/v1/ai/budget/policy`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cap_percentage: capPercentage, confirm_increase: confirmed }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail ?? 'Unable to update budget');
      setBudgetMessage(`Global AI budget updated to ${data.cap_percentage}%.`);
      setAppliedCapPercentage(data.cap_percentage);
      completeAction(actionId, 'succeeded', `Global cap set to ${data.cap_percentage}%.`);
      await refresh();
    } catch (error) {
      const detail = error instanceof Error ? error.message : 'Unexpected error';
      setBudgetMessage(detail);
      completeAction(actionId, 'failed', detail);
    }
  }

  async function addProviderAllowance(event: React.FormEvent) {
    event.preventDefault();
    const actionId = beginAction('Save provider allowance', 'POST /api/v1/providers/limits');
    setBudgetMessage('Saving provider allowance…');
    try {
      const response = await fetch(`${API}/api/v1/providers/limits`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider: providerName, unit: providerUnit, monthly_allowance: Number(providerAllowance), period_start: new Date(`${periodStart}T00:00:00Z`).toISOString(), period_end: new Date(`${periodEnd}T00:00:00Z`).toISOString(), is_paid: true }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail ?? 'Unable to save provider allowance');
      setBudgetMessage(`Allowance saved for ${data.provider}. Effective cap: ${data.cap_percentage}%.`);
      setProviderName(''); setProviderAllowance('');
      completeAction(actionId, 'succeeded', `Allowance saved for ${data.provider}.`);
      await refresh();
    } catch (error) {
      const detail = error instanceof Error ? error.message : 'Unexpected error';
      setBudgetMessage(detail);
      completeAction(actionId, 'failed', detail);
    }
  }

  async function checkOllama() {
    const actionId = beginAction('Check Ollama connection', 'GET /api/v1/providers/ollama/health');
    setOllamaStatus('Checking…');
    try {
      const response = await fetch(`${API}/api/v1/providers/ollama/health`);
      const data = await response.json();
      const summary = data.available ? `Connected to ${data.model}.` : 'Ollama is unavailable.';
      setOllamaStatus(data.available ? `Connected · ${data.model}` : 'Unavailable');
      completeAction(actionId, data.available ? 'succeeded' : 'failed', summary);
    } catch {
      setOllamaStatus('Unavailable');
      completeAction(actionId, 'failed', 'Ollama health check failed.');
    }
  }

  async function checkLoginProvider(kind: 'codex' | 'cursor') {
    const actionId = beginAction(`Check ${kind === 'codex' ? 'Codex' : 'Cursor'} login`, `GET /api/v1/providers/${kind}/health`);
    const update = kind === 'codex' ? setCodexStatus : setCursorStatus;
    update('Checking…');
    try {
      const response = await fetch(`${API}/api/v1/providers/${kind}/health`);
      const data = await response.json();
      const summary = data.configured ? `${kind === 'codex' ? 'Codex' : 'Cursor'} is signed in.` : 'Local CLI sign-in is required.';
      update(data.configured ? `Signed in${data.model ? ` · ${data.model}` : ''}` : 'Sign in required');
      completeAction(actionId, data.configured ? 'succeeded' : 'failed', summary);
    } catch {
      update('Unavailable');
      completeAction(actionId, 'failed', 'Provider health check failed.');
    }
  }

  async function runEngineering(endpoint: string, body: unknown, label: string) {
    if (!selectedProject && endpoint.startsWith('/projects/')) {
      setEngineeringOutput('Select a repository first.');
      return;
    }
    const actionId = beginAction(label, `POST /api/v1${endpoint.replace('{project}', selectedProject || '…')}`);
    if (endpoint.includes('/merge-requests/review')) setReviewResult(null);
    setEngineeringBusy(true); setEngineeringOutput(`${label}…`);
    try {
      const response = await fetch(`${API}/api/v1${endpoint.replace('{project}', selectedProject)}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail ?? `${label} failed`);
      if (endpoint.includes('/merge-requests/review') && data.merge_request) {
        setReviewResult(data as ReviewResult);
        setEngineeringOutput('');
      } else {
        setEngineeringOutput(JSON.stringify(data, null, 2));
      }
      completeAction(actionId, 'succeeded', 'The backend completed the request. Select the latest output below for details.');
    } catch (error) {
      const detail = error instanceof Error ? error.message : 'Unexpected error';
      setEngineeringOutput(detail);
      completeAction(actionId, 'failed', detail);
    } finally { setEngineeringBusy(false); }
  }

  async function scanAllRepositories() {
    const actionId = beginAction('Scan registered repositories', 'GET /api/v1/testing/missing-repositories');
    setEngineeringBusy(true); setEngineeringOutput('Scanning registered repositories for missing tests…');
    try {
      const response = await fetch(`${API}/api/v1/testing/missing-repositories`);
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail ?? 'Scan failed');
      setEngineeringOutput(JSON.stringify(data, null, 2));
      completeAction(actionId, 'succeeded', `${data.repository_count ?? 0} repositories scanned.`);
    } catch (error) {
      const detail = error instanceof Error ? error.message : 'Unexpected error';
      setEngineeringOutput(detail);
      completeAction(actionId, 'failed', detail);
    } finally { setEngineeringBusy(false); }
  }

  const providerSelector = <div className="provider-form compact-form">
    <label>Search registered repositories<span className="search-control"><Search size={15}/><input type="search" value={projectSearch} onChange={(event) => setProjectSearch(event.target.value)} placeholder="Search a folder or repository name" aria-label="Search registered repositories"/>{projectSearch && <button type="button" className="clear-search" onClick={() => setProjectSearch('')} aria-label="Clear repository search"><X size={14}/></button>}</span></label>
    <label>Target repository<select value={selectedProject} onChange={(event) => void selectProjectForWorkflow(event.target.value)}><option value="">Select registered repository</option>{matchingProjectGroups.map((group) => <optgroup key={group.folder} label={group.folder}>{group.projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}</optgroup>)}</select></label>
    <label>AI execution provider<select value={aiProvider} onChange={(event) => setAiProvider(event.target.value as 'local' | 'codex' | 'cursor')}><option value="local">Local Ollama</option><option value="codex">Codex CLI login</option><option value="cursor">Cursor Agent CLI login</option></select></label>
  </div>;

  const output = engineeringOutput && <pre className="engineering-output">{engineeringOutput}</pre>;

  function renderProjects() {
    return <section className="view-stack">
      <section className="panel"><div className="panel-heading"><div><h2>Projects & repositories</h2><p>Register and browse trusted local Git repositories.</p></div><FolderGit2 size={20}/></div>
        <form className="project-form" onSubmit={addProject}><label>Project name<input value={name} onChange={(event) => setName(event.target.value)} placeholder="subscription-service" required/></label><label>Local repository path<input value={path} onChange={(event) => setPath(event.target.value)} placeholder="/home/user/projects/subscription-service" required/></label><button className="primary" type="submit">Register repository</button>{message && <p className="message">{message}</p>}</form>
      </section>
      <section className="panel"><div className="panel-heading"><div><h3>Registered repositories</h3><p>{projects.length} repositories. {matchingProjects.length === projects.length ? 'Showing all registered repositories.' : `${matchingProjects.length} match the current search.`}</p></div></div>
        <div className="search-bar"><Search size={17}/><input type="search" value={projectSearch} onChange={(event) => setProjectSearch(event.target.value)} placeholder="Search repositories by name or path" aria-label="Search repositories"/>{projectSearch && <button type="button" className="clear-search" onClick={() => setProjectSearch('')} aria-label="Clear repository search"><X size={15}/></button>}</div>
        <p className="pagination-summary">Showing {visibleProjects.length ? (projectPage - 1) * PROJECT_PAGE_SIZE + 1 : 0}–{Math.min(projectPage * PROJECT_PAGE_SIZE, matchingProjects.length)} of {matchingProjects.length} matching repositories.</p>
        <div className="project-list">{projects.length === 0 ? <div className="empty"><FolderGit2 size={28}/><strong>No repositories yet</strong><span>Register a local Git repository above.</span></div> : matchingProjects.length === 0 ? <div className="empty"><Search size={28}/><strong>No repositories match this search</strong><span>Try a service name, country, or part of a repository path.</span></div> : visibleProjectGroups.map((group) => <section className="folder-group" key={group.folder}><div className="folder-heading"><FolderGit2 size={16}/><span>{group.folder}</span><small>{group.projects.length} {group.projects.length === 1 ? 'repository' : 'repositories'}</small></div>{group.projects.map((project) => <div className="project-row" key={project.id}><div className="repo-icon"><GitBranch size={18}/></div><div className="repo-info"><strong>{project.name}</strong><small>{project.path}</small></div><span className="tag">Registered</span></div>)}</section>)}</div>
        {matchingProjects.length > PROJECT_PAGE_SIZE && <div className="pagination"><button className="secondary" disabled={projectPage === 1} onClick={() => setProjectPage((page) => Math.max(1, page - 1))}><ChevronLeft size={15}/> Previous</button><span aria-label={`Page ${projectPage} of ${totalPages}`}>Page {projectPage} of {totalPages}</span><button className="secondary" disabled={projectPage === totalPages} onClick={() => setProjectPage((page) => Math.min(totalPages, page + 1))}>Next <ChevronRight size={15}/></button></div>}
      </section>
    </section>;
  }

  function renderJira() {
    return <section className="view-stack"><section className="panel"><div className="panel-heading"><div><h2>Jira Intelligence</h2><p>Open the team board and explain accessible Jira issues.</p></div><TicketCheck size={20}/></div>
      <div className="integration-status"><div><strong>Jira connection</strong><p>{jiraStatus}</p>{jiraHealth?.site_url && <small>{jiraHealth.site_url}</small>}</div><button className="secondary" onClick={() => { void refreshJiraHealth(); void refreshJiraOAuthStatus(); }}>Refresh Jira status</button></div>
      {jiraHealth?.board_url ? <a className="primary external-link" href={jiraHealth.board_url} target="_blank" rel="noreferrer noopener">Open LPM board <ExternalLink size={15}/></a> : <p className="notice">No safe Jira board URL is configured by the backend.</p>}
      <div className="provider-form"><label>Issue key<input value={jiraKey} onChange={(event) => setJiraKey(event.target.value)} placeholder="LPM-123"/></label>{jiraNeedsConnection && <p className="configuration-warning">Issue lookup is disabled until Jira is connected with Atlassian OAuth in Settings → Integrations.</p>}<button className="secondary" disabled={engineeringBusy || !jiraKey.trim() || jiraNeedsConnection} onClick={() => void runEngineering('/integrations/jira/issues/explain', { issue_key: jiraKey, provider: aiProvider, task_id: `jira-${jiraKey}` }, 'Explaining Jira issue')}>Explain Jira issue</button></div>
      {providerSelector}{output}
    </section></section>;
  }

  function renderReviewResult() {
    if (!reviewResult) return output;
    const mr = reviewResult.merge_request;
    const findings = reviewResult.review_data?.findings ?? [];
    return <section className="review-results"><div className="panel-heading"><div><h3>Review result</h3><p>{reviewResult.review_data?.summary || 'Review completed.'}</p></div>{mr.url && <a className="secondary" href={mr.url} target="_blank" rel="noreferrer noopener">Open remote review <ExternalLink size={14}/></a>}</div><div className="review-metadata"><span><strong>Provider</strong>{mr.provider}</span><span><strong>Repository</strong>{mr.repository}</span><span><strong>Request</strong>#{mr.number}</span><span><strong>State</strong>{mr.state || 'Unknown'}</span><span><strong>Branches</strong>{mr.head || 'Unknown'} → {mr.base || 'Unknown'}</span></div><h4>Actionable findings</h4>{findings.length === 0 ? <p className="notice">No structured actionable findings were returned. Review the raw provider output below.</p> : <div className="table-wrap"><table><thead><tr><th>Severity</th><th>File</th><th>Category</th><th>Evidence</th><th>Impact</th><th>Recommended fix</th></tr></thead><tbody>{findings.map((finding, index) => <tr key={`${finding.file}-${index}`}><td><span className={`severity ${finding.severity.toLowerCase()}`}>{finding.severity || 'Unspecified'}</span></td><td>{finding.file || 'Unknown'}</td><td>{finding.category || 'Unspecified'}</td><td>{finding.evidence || 'Not provided'}</td><td>{finding.impact || 'Not provided'}</td><td>{finding.fix || 'Not provided'}</td></tr>)}</tbody></table></div>}<h4>Changed files</h4><div className="table-wrap"><table><thead><tr><th>Path</th><th>Status</th><th>Additions</th><th>Deletions</th></tr></thead><tbody>{mr.files.map((file, index) => <tr key={`${file.path}-${index}`}><td>{file.path}</td><td>{file.status || 'Changed'}</td><td>{file.additions ?? '—'}</td><td>{file.deletions ?? '—'}</td></tr>)}</tbody></table></div><details className="raw-review"><summary>Show raw provider review</summary><pre>{reviewResult.review}</pre></details></section>;
  }

  function renderReviews() {
    const repositoryIssue = reviewRepositoryIssue();
    return <section className="view-stack"><section className="panel"><div className="panel-heading"><div><h2>Code Review & MRs</h2><p>Select a registered project to prefill its supported Git remote, or enter a canonical repository path.</p></div><GitPullRequest size={20}/></div>{providerSelector}
      <div className="review-status"><strong>{mrProvider === 'github' ? 'GitHub PR' : 'GitLab MR'} integration</strong><span className={reviewHealth?.configured ? 'configured' : 'unconfigured'}>{reviewHealth?.configured ? 'Configured for this session' : 'Configure this integration in Settings → Integrations'}</span></div>
      <div className="provider-form"><label>Repository type<select value={mrProvider} onChange={(event) => changeReviewProvider(event.target.value as 'github' | 'gitlab')}><option value="github">GitHub PR</option><option value="gitlab">GitLab MR</option></select></label><label>Repository<input value={mrRepository} onChange={(event) => setMrRepository(event.target.value)} placeholder={mrProvider === 'github' ? 'owner/repository or https://github.com/owner/repository' : 'group/project or your configured GitLab URL'}/></label><label>PR / MR number<input value={mrNumber} onChange={(event) => setMrNumber(event.target.value)} type="number" min="1"/></label>{reviewProjectHint && <p className="review-hint">{reviewProjectHint}</p>}{repositoryIssue && <p className="review-error">{repositoryIssue}</p>}<button className="secondary" disabled={engineeringBusy || !mrRepository.trim() || !mrNumber || Boolean(repositoryIssue)} onClick={() => void runEngineering('/integrations/merge-requests/review', { provider_type: mrProvider, repository: mrRepository, number: Number(mrNumber), provider: aiProvider, task_id: `${mrProvider}-${mrNumber}` }, 'Reviewing merge request')}>Review changes</button></div>{renderReviewResult()}
    </section></section>;
  }

  function renderDatabase() {
    return <section className="view-stack"><section className="panel"><div className="panel-heading"><div><h2>Database Copilot</h2><p>Inspect SQLite schemas and draft read-only SQL for a selected repository.</p></div><Database size={20}/></div>{providerSelector}
      <div className="provider-form"><label>SQLite database path<input value={databasePath} onChange={(event) => setDatabasePath(event.target.value)} placeholder="Absolute path to DB inside repository"/></label><label>Question<input value={databaseQuestion} onChange={(event) => setDatabaseQuestion(event.target.value)} placeholder="Ask about tables, joins, or a report"/></label><button className="secondary" disabled={engineeringBusy || !selectedProject || !databasePath.trim() || !databaseQuestion.trim()} onClick={() => void runEngineering('/projects/{project}/database/ask', { database_path: databasePath, question: databaseQuestion, provider: aiProvider, task_id: 'database-question' }, 'Querying database schema')}>Ask Database Copilot</button></div>{output}
    </section></section>;
  }

  function renderTesting() {
    return <section className="view-stack"><section className="panel"><div className="panel-heading"><div><h2>Testing Assistant</h2><p>Find missing test candidates, run detected suites, or generate test drafts.</p></div><TestTube2 size={20}/></div>{providerSelector}
      <div className="module-grid"><div className="module-tile"><strong>Missing tests by repository</strong><p>Scan every registered repository and list sources without a matching test.</p><button className="secondary" disabled={engineeringBusy} onClick={() => void scanAllRepositories()}>Scan all repositories</button><button className="secondary" disabled={engineeringBusy} onClick={() => void runEngineering('/testing/run-all', { timeout_seconds: 300 }, 'Running detected test suites across repositories')}>Run tests in all repositories</button></div><div className="module-tile"><strong>Generate missing tests</strong><p>Generated tests are drafts. Existing files are never overwritten.</p><label className="checkline"><input type="checkbox" checked={writeTests} onChange={(event) => setWriteTests(event.target.checked)}/> Save generated test files</label><button className="secondary" disabled={engineeringBusy} onClick={() => void runEngineering('/testing/generate-missing', { provider: aiProvider, write_files: writeTests, task_id: 'all-repositories-tests' }, 'Generating missing repository tests')}>Generate tests for all repositories</button></div></div>{output}
    </section></section>;
  }

  function renderBudget() {
    return <section className="view-stack"><section className="content-grid"><div className="panel"><div className="panel-heading"><div><h2>AI Budget Guard</h2><p>Global allowance control for paid providers.</p></div><ShieldCheck size={20}/></div>
      <form className="provider-form" onSubmit={addProviderAllowance}><strong>Configure paid provider allowance</strong><input aria-label="Provider name" value={providerName} onChange={(event) => setProviderName(event.target.value)} placeholder="Provider name (e.g. codex-cli)" required/><div className="provider-form-grid"><input aria-label="Allowance unit" value={providerUnit} onChange={(event) => setProviderUnit(event.target.value)} placeholder="Unit (tokens, credits, requests)" required/><input aria-label="Monthly allowance" type="number" min="1" step="any" value={providerAllowance} onChange={(event) => setProviderAllowance(event.target.value)} placeholder="Monthly allowance" required/></div><div className="provider-form-grid"><label>Period start<input aria-label="Period start" type="date" value={periodStart} onChange={(event) => setPeriodStart(event.target.value)} required/></label><label>Period end<input aria-label="Period end" type="date" value={periodEnd} onChange={(event) => setPeriodEnd(event.target.value)} required/></label></div><button className="secondary" type="submit">Save provider allowance</button></form>
      <div className="global-budget-control"><div className="budget-title"><strong>Global AI budget</strong><strong>{capPercentage}%</strong></div><input aria-label="Global AI budget percentage" type="range" min="1" max="100" value={capPercentage} onChange={(event) => setCapPercentage(Number(event.target.value))}/><div className="range-labels"><span>1% · Conservative</span><span>100% · Full allowance</span></div><button className="primary" onClick={() => void saveBudgetPolicy()}>Apply to all providers</button>{budgetMessage && <p className="message">{budgetMessage}</p>}<small>Default: 40%. Each provider is measured against its own allowance and unit.</small></div>
    </div><div className="panel"><div className="panel-heading"><div><h3>Provider limits</h3><p>Usage is kept separate by provider unit.</p></div></div>{budgets.length === 0 ? <div className="empty"><ShieldCheck size={28}/><strong>No provider limits configured</strong><span>Add a verified monthly allowance to activate budget enforcement.</span></div> : budgets.map((budget) => <div className="budget-row" key={budget.provider}><div className="budget-title"><strong>{budget.provider}</strong><span>{budget.used_units + budget.reserved_units} / {budget.cap_units} {budget.unit}</span></div><div className="progress"><i style={{ width: `${Math.min(100, (budget.used_units + budget.reserved_units) / Math.max(1, budget.cap_units) * 100)}%` }}/></div><small>{budget.available_units} {budget.unit} available inside DevOrbit's {budget.cap_percentage ?? capPercentage}% cap</small></div>)}
      <div className="policy-note"><strong>Local AI · Ollama</strong><p>Connection: {ollamaStatus}</p><button className="secondary" onClick={() => void checkOllama()}>Check Ollama connection</button></div><div className="policy-note"><strong>Codex CLI · ChatGPT login</strong><p>Connection: {codexStatus}</p><button className="secondary" onClick={() => void checkLoginProvider('codex')}>Check Codex login</button></div><div className="policy-note"><strong>Cursor Agent CLI login</strong><p>Connection: {cursorStatus}</p><button className="secondary" onClick={() => void checkLoginProvider('cursor')}>Check Cursor login</button></div>
    </div></section></section>;
  }

  const activityPanel = <section className="panel activity-panel" aria-live="polite"><div className="panel-heading"><div><h3>Action activity</h3><p>Request lifecycle and safe backend operation details.</p></div><Activity size={20}/></div>{activity.length === 0 ? <div className="empty activity-empty"><Activity size={26}/><strong>No actions yet</strong><span>When you run a workflow, its request and outcome appear here.</span></div> : <ol className="activity-list">{activity.map((entry) => <li className={`activity-item ${entry.phase}`} key={entry.id}><span className="activity-dot"/><div><strong>{entry.action}</strong><small>{entry.context}</small>{entry.summary && <p>{entry.summary}</p>}</div><span className="activity-meta">{entry.phase === 'running' ? 'Running' : entry.phase === 'succeeded' ? 'Complete' : 'Failed'} · {actionDuration(entry)}</span></li>)}</ol>}</section>;

  function renderContent() {
    if (activeView === 'projects') return renderProjects();
    if (activeView === 'jira') return renderJira();
    if (activeView === 'reviews') return renderReviews();
    if (activeView === 'database') return renderDatabase();
    if (activeView === 'testing') return renderTesting();
    if (activeView === 'budget') return renderBudget();
    if (activeView === 'implementation') return <section className="panel planned-view"><GitBranch size={34}/><h2>Implementation Engine</h2><p>This module is planned. DevOrbit currently supports repository analysis, reviews, testing and read-only database assistance without automatic implementation changes.</p><button className="secondary" onClick={() => selectView('testing')}>Open Testing Assistant</button></section>;
    if (activeView === 'settings') return <section className="view-stack"><section className="panel"><div className="panel-heading"><div><h2>Integrations</h2><p>Session-only credentials stay in local process memory and clear when the backend stops.</p></div><Settings size={20}/></div><p className="notice">DevOrbit never writes these values to `.env`, SQLite, logs, or Git. Existing requests may finish with their current snapshot if credentials are cleared while they are in progress.</p>{integrationMessage && <p className="message">{integrationMessage}</p>}</section><section className="content-grid"><div className="panel"><div className="panel-heading"><div><h3>Jira Cloud</h3><p>{jiraHealth?.configured ? 'Connected with Atlassian OAuth' : 'Not connected'}</p></div></div><form className="provider-form" onSubmit={startJiraOAuth}><label>Atlassian OAuth client ID<input value={jiraClientId} onChange={(event) => setJiraClientId(event.target.value)} autoComplete="off" required/></label><label>Atlassian OAuth client secret<input type="password" value={jiraClientSecret} onChange={(event) => setJiraClientSecret(event.target.value)} autoComplete="off" required/></label><label>Board URL (optional)<input type="url" value={jiraBoardUrl} onChange={(event) => setJiraBoardUrl(event.target.value)} placeholder="https://your-domain.atlassian.net/jira/software/projects/KEY/boards/1" autoComplete="off"/></label><p className="oauth-note">Register this exact callback URI in your Atlassian OAuth app: <code>http://127.0.0.1:8765/api/v1/integrations/jira/oauth/callback</code></p><button className="primary" type="submit" disabled={jiraOAuthStatus?.status === 'pending'}>{jiraOAuthStatus?.status === 'pending' ? 'Waiting for Atlassian authorization…' : 'Connect Jira with Atlassian'}</button><button className="secondary" type="button" onClick={() => void clearJiraSession()}>Clear Jira session</button></form>{jiraOAuthStatus?.status === 'site_selection_required' && <div className="oauth-sites"><strong>Select the authorized Jira site</strong>{jiraOAuthStatus.resources.map((resource) => <button className="secondary" key={resource.cloud_id} onClick={() => void selectJiraOAuthSite(resource.cloud_id)}>{resource.name}</button>)}</div>}</div><div className="panel"><div className="panel-heading"><div><h3>GitLab</h3><p>{gitlabIntegrationHealth?.configured ? 'Configured for this session' : 'Not configured'}</p></div></div><form className="provider-form" onSubmit={saveGitLabSession}><label>GitLab instance URL<input type="url" value={gitlabBaseUrl} onChange={(event) => setGitlabBaseUrl(event.target.value)} placeholder="https://gitlab.example.com" autoComplete="off" required/></label><label>Personal access token<input type="password" value={gitlabToken} onChange={(event) => setGitlabToken(event.target.value)} autoComplete="off" required/></label><button className="primary" type="submit">Save GitLab session</button><button className="secondary" type="button" onClick={() => void clearGitLabSession()}>Clear GitLab session</button></form></div><div className="panel"><div className="panel-heading"><div><h3>GitHub</h3><p>{githubIntegrationHealth?.configured ? 'Configured for this session' : 'Not configured'}</p></div></div><form className="provider-form" onSubmit={saveGitHubSession}><label>Personal access token<input type="password" value={githubToken} onChange={(event) => setGithubToken(event.target.value)} autoComplete="off" required/></label><button className="primary" type="submit">Save GitHub session</button><button className="secondary" type="button" onClick={() => void clearGitHubSession()}>Clear GitHub session</button></form></div></section></section>;
    return <section className="view-stack"><section className="welcome"><div><span className="eyebrow light">YOUR ENGINEERING COMMAND CENTER</span><h2>Build smarter. Ship confidently.</h2><p>Manage repositories, understand work and keep AI usage within your monthly budget.</p></div><div className="welcome-icon"><Bot size={54}/></div></section><section className="stats"><button className="stat-card stat-link" onClick={() => selectView('projects')}><div className="stat-icon blue"><FolderGit2/></div><span>Registered projects</span><strong>{projects.length}</strong><small>Browse repositories</small></button><button className="stat-card stat-link" onClick={() => selectView('budget')}><div className="stat-icon purple"><Activity/></div><span>AI providers tracked</span><strong>{budgets.length}</strong><small>Configure allowances</small></button><button className="stat-card stat-link" onClick={() => selectView('budget')}><div className="stat-icon green"><ShieldCheck/></div><span>DevOrbit usage cap</span><strong>{capPercentage}%</strong><small>Open budget guard</small></button></section>{projects.length === 0 && <section className="panel dashboard-empty"><FolderGit2 size={24}/><div><strong>No repositories yet</strong><p>Register or browse repositories from the Projects & Repositories workspace.</p></div><button className="secondary" onClick={() => selectView('projects')}>Open projects</button></section>}<section className="panel"><div className="panel-heading"><div><h3>Workspace shortcuts</h3><p>Choose a workflow to continue.</p></div></div><div className="module-grid">{NAV_ITEMS.filter((item) => item.id !== 'dashboard').map(({ id, label, Icon, badge }) => <button className="module-tile module-button" key={id} onClick={() => selectView(id)}><Icon size={20}/><strong>{label}</strong><small>{badge ?? 'Open workspace'}</small></button>)}</div></section></section>;
  }

  return <div className="shell"><aside className="sidebar"><div className="brand"><div className="brand-mark">D</div><div><strong>DevOrbit AI</strong><small>ENGINEERING WORKSPACE</small></div></div><div className="nav-label">WORKSPACE</div>{NAV_ITEMS.map(({ id, label, Icon, badge }) => <button className={`nav-item ${activeView === id ? 'active' : ''}`} key={id} onClick={() => selectView(id)} aria-current={activeView === id ? 'page' : undefined}><Icon size={17}/><span>{label}</span>{badge && <em>{badge}</em>}</button>)}<button className={`sidebar-bottom ${activeView === 'settings' ? 'active' : ''}`} onClick={() => selectView('settings')}><Settings size={17}/> <span>Settings</span><span className="version">v0.3.0</span></button></aside><main className="main"><header className="topbar"><div><span className="eyebrow">{activeNavigation.label.toUpperCase()}</span><h1>{pageTitle}</h1></div><div className="top-actions"><span className={`status ${health === 'Connected' ? 'ok' : 'warn'}`}><i/> {health}</span><button className="icon-button" onClick={() => void refresh()} title="Refresh workspace"><RefreshCw size={17}/></button></div></header>{renderContent()}{activityPanel}<footer>DevOrbit AI · Local-first by design · No automatic code, database or merge actions</footer></main></div>;
}
