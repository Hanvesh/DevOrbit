import { useEffect, useMemo, useState } from 'react';
import {
  Activity, Bot, ChevronLeft, ChevronRight, Database, ExternalLink, FolderGit2,
  GitBranch, GitPullRequest, LayoutDashboard, RefreshCw, Settings, ShieldCheck,
  TestTube2, TicketCheck,
} from 'lucide-react';

const API = import.meta.env.VITE_API_BASE_URL ?? 'http://127.0.0.1:8765';
const PROJECT_PAGE_SIZE = 12;

type Project = { id: string; name: string; path: string };
type Budget = { provider: string; unit: string; cap_units: number; used_units: number; reserved_units: number; available_units: number; usage_percent_of_provider_allowance: number; cap_percentage?: number };
type ViewId = 'dashboard' | 'projects' | 'jira' | 'implementation' | 'reviews' | 'database' | 'testing' | 'budget' | 'settings';
type JiraHealth = { configured: boolean; base_url: string | null; board_url: string | null };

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
  const [jiraStatus, setJiraStatus] = useState('Not checked');
  const [mrProvider, setMrProvider] = useState<'github' | 'gitlab'>('github');
  const [mrRepository, setMrRepository] = useState('');
  const [mrNumber, setMrNumber] = useState('');
  const [databasePath, setDatabasePath] = useState('');
  const [databaseQuestion, setDatabaseQuestion] = useState('');
  const [engineeringOutput, setEngineeringOutput] = useState('');
  const [engineeringBusy, setEngineeringBusy] = useState(false);
  const [writeTests, setWriteTests] = useState(false);

  const activeNavigation = activeView === 'settings'
    ? { id: 'settings' as const, label: 'Settings', Icon: Settings }
    : NAV_ITEMS.find((item) => item.id === activeView) ?? NAV_ITEMS[0];
  const pageTitle = activeView === 'dashboard' ? 'Developer Dashboard' : activeNavigation.label;
  const totalPages = Math.max(1, Math.ceil(projects.length / PROJECT_PAGE_SIZE));
  const visibleProjects = useMemo(() => {
    const start = (projectPage - 1) * PROJECT_PAGE_SIZE;
    return projects.slice(start, start + PROJECT_PAGE_SIZE);
  }, [projectPage, projects]);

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
    setJiraStatus('Checking…');
    try {
      const response = await fetch(`${API}/api/v1/integrations/jira/health`);
      const data = await response.json() as JiraHealth;
      if (!response.ok) throw new Error('Jira health check failed');
      setJiraHealth(data);
      setJiraStatus(data.configured ? 'Connected' : 'Board visible · credentials required for issue lookup');
    } catch {
      setJiraHealth(null);
      setJiraStatus('Unavailable');
    }
  }

  function selectView(view: ViewId) {
    setActiveView(view);
    if (view === 'jira') void refreshJiraHealth();
  }

  useEffect(() => { void refresh(); }, []);
  useEffect(() => { if (activeView === 'jira') void refreshJiraHealth(); }, [activeView]);

  async function addProject(event: React.FormEvent) {
    event.preventDefault();
    setMessage('Registering repository…');
    try {
      const response = await fetch(`${API}/api/v1/projects`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, path }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail ?? 'Unable to register repository');
      setName(''); setPath(''); setProjectPage(1);
      setMessage('Repository registered successfully.');
      await refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Unexpected error');
    }
  }

  async function saveBudgetPolicy() {
    const confirmed = capPercentage > appliedCapPercentage
      ? window.confirm(`Increase the AI budget to ${capPercentage}% for all configured paid providers?`)
      : true;
    if (!confirmed) return;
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
      await refresh();
    } catch (error) {
      setBudgetMessage(error instanceof Error ? error.message : 'Unexpected error');
    }
  }

  async function addProviderAllowance(event: React.FormEvent) {
    event.preventDefault();
    setBudgetMessage('Saving provider allowance…');
    try {
      const response = await fetch(`${API}/api/v1/providers/limits`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider: providerName, unit: providerUnit, monthly_allowance: Number(providerAllowance), period_start: new Date(`${periodStart}T00:00:00Z`).toISOString(), period_end: new Date(`${periodEnd}T00:00:00Z`).toISOString(), is_paid: true }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail ?? 'Unable to save provider allowance');
      setBudgetMessage(`Allowance saved for ${data.provider}. Effective cap: ${data.cap_percentage}%.`);
      setProviderName(''); setProviderAllowance(''); await refresh();
    } catch (error) {
      setBudgetMessage(error instanceof Error ? error.message : 'Unexpected error');
    }
  }

  async function checkOllama() {
    setOllamaStatus('Checking…');
    try {
      const response = await fetch(`${API}/api/v1/providers/ollama/health`);
      const data = await response.json();
      setOllamaStatus(data.available ? `Connected · ${data.model}` : 'Unavailable');
    } catch { setOllamaStatus('Unavailable'); }
  }

  async function checkLoginProvider(kind: 'codex' | 'cursor') {
    const update = kind === 'codex' ? setCodexStatus : setCursorStatus;
    update('Checking…');
    try {
      const response = await fetch(`${API}/api/v1/providers/${kind}/health`);
      const data = await response.json();
      update(data.configured ? `Signed in${data.model ? ` · ${data.model}` : ''}` : 'Sign in required');
    } catch { update('Unavailable'); }
  }

  async function runEngineering(endpoint: string, body: unknown, label: string) {
    if (!selectedProject && endpoint.startsWith('/projects/')) {
      setEngineeringOutput('Select a repository first.');
      return;
    }
    setEngineeringBusy(true); setEngineeringOutput(`${label}…`);
    try {
      const response = await fetch(`${API}/api/v1${endpoint.replace('{project}', selectedProject)}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail ?? `${label} failed`);
      setEngineeringOutput(JSON.stringify(data, null, 2));
    } catch (error) {
      setEngineeringOutput(error instanceof Error ? error.message : 'Unexpected error');
    } finally { setEngineeringBusy(false); }
  }

  async function scanAllRepositories() {
    setEngineeringBusy(true); setEngineeringOutput('Scanning registered repositories for missing tests…');
    try {
      const response = await fetch(`${API}/api/v1/testing/missing-repositories`);
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail ?? 'Scan failed');
      setEngineeringOutput(JSON.stringify(data, null, 2));
    } catch (error) {
      setEngineeringOutput(error instanceof Error ? error.message : 'Unexpected error');
    } finally { setEngineeringBusy(false); }
  }

  const providerSelector = <div className="provider-form compact-form">
    <label>Target repository<select value={selectedProject} onChange={(event) => setSelectedProject(event.target.value)}><option value="">Select registered repository</option>{projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}</select></label>
    <label>AI execution provider<select value={aiProvider} onChange={(event) => setAiProvider(event.target.value as 'local' | 'codex' | 'cursor')}><option value="local">Local Ollama</option><option value="codex">Codex CLI login</option><option value="cursor">Cursor Agent CLI login</option></select></label>
  </div>;

  const output = engineeringOutput && <pre className="engineering-output">{engineeringOutput}</pre>;

  function renderProjects() {
    return <section className="view-stack">
      <section className="panel"><div className="panel-heading"><div><h2>Projects & repositories</h2><p>Register and browse trusted local Git repositories.</p></div><FolderGit2 size={20}/></div>
        <form className="project-form" onSubmit={addProject}><label>Project name<input value={name} onChange={(event) => setName(event.target.value)} placeholder="subscription-service" required/></label><label>Local repository path<input value={path} onChange={(event) => setPath(event.target.value)} placeholder="/home/user/projects/subscription-service" required/></label><button className="primary" type="submit">Register repository</button>{message && <p className="message">{message}</p>}</form>
      </section>
      <section className="panel"><div className="panel-heading"><div><h3>Registered repositories</h3><p>{projects.length} repositories. Showing {visibleProjects.length ? (projectPage - 1) * PROJECT_PAGE_SIZE + 1 : 0}–{Math.min(projectPage * PROJECT_PAGE_SIZE, projects.length)}.</p></div></div>
        <div className="project-list">{projects.length === 0 ? <div className="empty"><FolderGit2 size={28}/><strong>No repositories yet</strong><span>Register a local Git repository above.</span></div> : visibleProjects.map((project) => <div className="project-row" key={project.id}><div className="repo-icon"><GitBranch size={18}/></div><div className="repo-info"><strong>{project.name}</strong><small>{project.path}</small></div><span className="tag">Registered</span></div>)}</div>
        {projects.length > PROJECT_PAGE_SIZE && <div className="pagination"><button className="secondary" disabled={projectPage === 1} onClick={() => setProjectPage((page) => Math.max(1, page - 1))}><ChevronLeft size={15}/> Previous</button><span aria-label={`Page ${projectPage} of ${totalPages}`}>Page {projectPage} of {totalPages}</span><button className="secondary" disabled={projectPage === totalPages} onClick={() => setProjectPage((page) => Math.min(totalPages, page + 1))}>Next <ChevronRight size={15}/></button></div>}
      </section>
    </section>;
  }

  function renderJira() {
    return <section className="view-stack"><section className="panel"><div className="panel-heading"><div><h2>Jira Intelligence</h2><p>Open the team board and explain accessible Jira issues.</p></div><TicketCheck size={20}/></div>
      <div className="integration-status"><div><strong>Jira connection</strong><p>{jiraStatus}</p>{jiraHealth?.base_url && <small>{jiraHealth.base_url}</small>}</div><button className="secondary" onClick={() => void refreshJiraHealth()}>Refresh Jira status</button></div>
      {jiraHealth?.board_url ? <a className="primary external-link" href={jiraHealth.board_url} target="_blank" rel="noreferrer noopener">Open LPM board <ExternalLink size={15}/></a> : <p className="notice">No safe Jira board URL is configured by the backend.</p>}
      <div className="provider-form"><label>Issue key<input value={jiraKey} onChange={(event) => setJiraKey(event.target.value)} placeholder="LPM-123"/></label><button className="secondary" disabled={engineeringBusy || !jiraKey.trim()} onClick={() => void runEngineering('/integrations/jira/issues/explain', { issue_key: jiraKey, provider: aiProvider, task_id: `jira-${jiraKey}` }, 'Explaining Jira issue')}>Explain Jira issue</button></div>
      {providerSelector}{output}
    </section></section>;
  }

  function renderReviews() {
    return <section className="view-stack"><section className="panel"><div className="panel-heading"><div><h2>Code Review & MRs</h2><p>Retrieve a pull request or merge request and generate a read-only review.</p></div><GitPullRequest size={20}/></div>{providerSelector}
      <div className="provider-form"><label>Repository type<select value={mrProvider} onChange={(event) => setMrProvider(event.target.value as 'github' | 'gitlab')}><option value="github">GitHub PR</option><option value="gitlab">GitLab MR</option></select></label><label>Repository<input value={mrRepository} onChange={(event) => setMrRepository(event.target.value)} placeholder="owner/repo or GitLab project path"/></label><label>PR / MR number<input value={mrNumber} onChange={(event) => setMrNumber(event.target.value)} type="number" min="1"/></label><button className="secondary" disabled={engineeringBusy || !mrRepository.trim() || !mrNumber} onClick={() => void runEngineering('/integrations/merge-requests/review', { provider_type: mrProvider, repository: mrRepository, number: Number(mrNumber), provider: aiProvider, task_id: `${mrProvider}-${mrNumber}` }, 'Reviewing merge request')}>Review changes</button></div>{output}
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

  function renderContent() {
    if (activeView === 'projects') return renderProjects();
    if (activeView === 'jira') return renderJira();
    if (activeView === 'reviews') return renderReviews();
    if (activeView === 'database') return renderDatabase();
    if (activeView === 'testing') return renderTesting();
    if (activeView === 'budget') return renderBudget();
    if (activeView === 'implementation') return <section className="panel planned-view"><GitBranch size={34}/><h2>Implementation Engine</h2><p>This module is planned. DevOrbit currently supports repository analysis, reviews, testing and read-only database assistance without automatic implementation changes.</p><button className="secondary" onClick={() => selectView('testing')}>Open Testing Assistant</button></section>;
    if (activeView === 'settings') return <section className="panel planned-view"><Settings size={34}/><h2>Workspace settings</h2><p>Integration credentials remain backend-only. Use the provider and Jira views to check configured connection status.</p><button className="secondary" onClick={() => selectView('budget')}>Open AI Budget Guard</button></section>;
    return <section className="view-stack"><section className="welcome"><div><span className="eyebrow light">YOUR ENGINEERING COMMAND CENTER</span><h2>Build smarter. Ship confidently.</h2><p>Manage repositories, understand work and keep AI usage within your monthly budget.</p></div><div className="welcome-icon"><Bot size={54}/></div></section><section className="stats"><button className="stat-card stat-link" onClick={() => selectView('projects')}><div className="stat-icon blue"><FolderGit2/></div><span>Registered projects</span><strong>{projects.length}</strong><small>Browse repositories</small></button><button className="stat-card stat-link" onClick={() => selectView('budget')}><div className="stat-icon purple"><Activity/></div><span>AI providers tracked</span><strong>{budgets.length}</strong><small>Configure allowances</small></button><button className="stat-card stat-link" onClick={() => selectView('budget')}><div className="stat-icon green"><ShieldCheck/></div><span>DevOrbit usage cap</span><strong>{capPercentage}%</strong><small>Open budget guard</small></button></section>{projects.length === 0 && <section className="panel dashboard-empty"><FolderGit2 size={24}/><div><strong>No repositories yet</strong><p>Register or browse repositories from the Projects & Repositories workspace.</p></div><button className="secondary" onClick={() => selectView('projects')}>Open projects</button></section>}<section className="panel"><div className="panel-heading"><div><h3>Workspace shortcuts</h3><p>Choose a workflow to continue.</p></div></div><div className="module-grid">{NAV_ITEMS.filter((item) => item.id !== 'dashboard').map(({ id, label, Icon, badge }) => <button className="module-tile module-button" key={id} onClick={() => selectView(id)}><Icon size={20}/><strong>{label}</strong><small>{badge ?? 'Open workspace'}</small></button>)}</div></section></section>;
  }

  return <div className="shell"><aside className="sidebar"><div className="brand"><div className="brand-mark">D</div><div><strong>DevOrbit AI</strong><small>ENGINEERING WORKSPACE</small></div></div><div className="nav-label">WORKSPACE</div>{NAV_ITEMS.map(({ id, label, Icon, badge }) => <button className={`nav-item ${activeView === id ? 'active' : ''}`} key={id} onClick={() => selectView(id)} aria-current={activeView === id ? 'page' : undefined}><Icon size={17}/><span>{label}</span>{badge && <em>{badge}</em>}</button>)}<button className={`sidebar-bottom ${activeView === 'settings' ? 'active' : ''}`} onClick={() => selectView('settings')}><Settings size={17}/> <span>Settings</span><span className="version">v0.3.0</span></button></aside><main className="main"><header className="topbar"><div><span className="eyebrow">{activeNavigation.label.toUpperCase()}</span><h1>{pageTitle}</h1></div><div className="top-actions"><span className={`status ${health === 'Connected' ? 'ok' : 'warn'}`}><i/> {health}</span><button className="icon-button" onClick={() => void refresh()} title="Refresh workspace"><RefreshCw size={17}/></button></div></header>{renderContent()}<footer>DevOrbit AI · Local-first by design · No automatic code, database or merge actions</footer></main></div>;
}
