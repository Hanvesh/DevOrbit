import { useEffect, useState } from 'react';
import { Activity, Bot, Database, GitBranch, GitPullRequest, LayoutDashboard, Settings, ShieldCheck, TicketCheck, TestTube2, FolderGit2, RefreshCw } from 'lucide-react';

const API = import.meta.env.VITE_API_BASE_URL ?? 'http://127.0.0.1:8765';
type Project = { id: string; name: string; path: string };
type Budget = { provider: string; unit: string; cap_units: number; used_units: number; reserved_units: number; available_units: number; usage_percent_of_provider_allowance: number; cap_percentage?: number };

export default function App() {
  const [projects, setProjects] = useState<Project[]>([]);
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
  const [mrProvider, setMrProvider] = useState<'github' | 'gitlab'>('github');
  const [mrRepository, setMrRepository] = useState('');
  const [mrNumber, setMrNumber] = useState('');
  const [databasePath, setDatabasePath] = useState('');
  const [databaseQuestion, setDatabaseQuestion] = useState('');
  const [engineeringOutput, setEngineeringOutput] = useState('');
  const [engineeringBusy, setEngineeringBusy] = useState(false);
  const [writeTests, setWriteTests] = useState(false);

  async function refresh() {
    try {
      const [p, b, h, policy] = await Promise.all([
        fetch(`${API}/api/v1/projects`), fetch(`${API}/api/v1/ai/budget/summary`), fetch(`${API}/api/v1/health`), fetch(`${API}/api/v1/ai/budget/policy`),
      ]);
      if (!p.ok || !b.ok || !h.ok || !policy.ok) throw new Error('Backend returned an error');
      setProjects(await p.json()); setBudgets(await b.json()); const policyData = await policy.json(); setCapPercentage(policyData.cap_percentage); setAppliedCapPercentage(policyData.cap_percentage); setHealth('Connected');
    } catch { setHealth('Backend unavailable'); }
  }
  useEffect(() => { void refresh(); }, []);

  async function addProject(e: React.FormEvent) {
    e.preventDefault(); setMessage('Registering repository…');
    try {
      const response = await fetch(`${API}/api/v1/projects`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, path }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail ?? 'Unable to register repository');
      setName(''); setPath(''); setMessage('Repository registered successfully.'); await refresh();
    } catch (err) { setMessage(err instanceof Error ? err.message : 'Unexpected error'); }
  }

  async function saveBudgetPolicy() {
    const current = capPercentage;
    const confirmed = current > appliedCapPercentage ? window.confirm(`Increase the AI budget to ${current}% for ALL configured paid providers? This raises the maximum consumption allowed from each provider's own monthly allowance.`) : true;
    if (!confirmed) return;
    setBudgetMessage('Updating global AI budget…');
    try {
      const response = await fetch(`${API}/api/v1/ai/budget/policy`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cap_percentage: current, confirm_increase: confirmed }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail ?? 'Unable to update budget');
      setBudgetMessage(`Global AI budget updated to ${data.cap_percentage}%. Applies to all configured paid providers.`);
      setAppliedCapPercentage(data.cap_percentage);
      await refresh();
    } catch (err) { setBudgetMessage(err instanceof Error ? err.message : 'Unexpected error'); }
  }

  async function addProviderAllowance(e: React.FormEvent) {
    e.preventDefault();
    setBudgetMessage('Saving provider allowance…');
    try {
      const response = await fetch(`${API}/api/v1/providers/limits`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ provider: providerName, unit: providerUnit, monthly_allowance: Number(providerAllowance), period_start: new Date(`${periodStart}T00:00:00Z`).toISOString(), period_end: new Date(`${periodEnd}T00:00:00Z`).toISOString(), is_paid: true }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail ?? 'Unable to save provider allowance');
      setBudgetMessage(`Allowance saved for ${data.provider}. Effective cap: ${data.cap_percentage}%.`);
      setProviderName(''); setProviderAllowance(''); await refresh();
    } catch (err) { setBudgetMessage(err instanceof Error ? err.message : 'Unexpected error'); }
  }

  async function checkOllama() {
    setOllamaStatus('Checking…');
    try { const r = await fetch(`${API}/api/v1/providers/ollama/health`); const d = await r.json(); setOllamaStatus(d.available ? `Connected · ${d.model}` : 'Unavailable'); }
    catch { setOllamaStatus('Unavailable'); }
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

  async function runEngineering(path: string, body: unknown, label: string) {
    if (!selectedProject && path.startsWith('/projects/')) { setEngineeringOutput('Select a repository first.'); return; }
    setEngineeringBusy(true); setEngineeringOutput(`${label}…`);
    try {
      const response = await fetch(`${API}/api/v1${path.replace('{project}', selectedProject)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail ?? `${label} failed`);
      setEngineeringOutput(JSON.stringify(data, null, 2));
    } catch (err) { setEngineeringOutput(err instanceof Error ? err.message : 'Unexpected error'); }
    finally { setEngineeringBusy(false); }
  }

  async function scanAllRepositories() {
    setEngineeringBusy(true); setEngineeringOutput('Scanning registered repositories for missing tests…');
    try { const r = await fetch(`${API}/api/v1/testing/missing-repositories`); const d = await r.json(); if (!r.ok) throw new Error(d.detail ?? 'Scan failed'); setEngineeringOutput(JSON.stringify(d, null, 2)); }
    catch (err) { setEngineeringOutput(err instanceof Error ? err.message : 'Unexpected error'); }
    finally { setEngineeringBusy(false); }
  }

  const nav = [
    [LayoutDashboard, 'Dashboard'], [FolderGit2, 'Projects & Repositories'], [TicketCheck, 'Jira Intelligence'],
    [GitBranch, 'Implementation Engine'], [GitPullRequest, 'Code Review & MRs'], [Database, 'Database Copilot'],
    [TestTube2, 'Testing Assistant'], [ShieldCheck, 'AI Budget Guard'],
  ] as const;

  return <div className="shell">
    <aside className="sidebar"><div className="brand"><div className="brand-mark">D</div><div><strong>DevOrbit AI</strong><small>ENGINEERING WORKSPACE</small></div></div>
      <div className="nav-label">WORKSPACE</div>{nav.map(([Icon, label], i) => <button className={`nav-item ${i === 0 ? 'active' : ''}`} key={label}><Icon size={17}/><span>{label}</span>{i > 1 && <em>{i === 3 ? 'Planned' : 'Available'}</em>}</button>)}
      <div className="sidebar-bottom"><Settings size={17}/> Settings <span className="version">v0.3.0</span></div>
    </aside>
    <main className="main"><header className="topbar"><div><span className="eyebrow">OVERVIEW</span><h1>Developer Dashboard</h1></div><div className="top-actions"><span className={`status ${health === 'Connected' ? 'ok' : 'warn'}`}><i/> {health}</span><button className="icon-button" onClick={() => void refresh()} title="Refresh"><RefreshCw size={17}/></button></div></header>
      <section className="welcome"><div><span className="eyebrow light">YOUR ENGINEERING COMMAND CENTER</span><h2>Build smarter. Ship confidently.</h2><p>Manage repositories, understand work and keep AI usage within your monthly budget.</p></div><div className="welcome-icon"><Bot size={54}/></div></section>
      <section className="stats"><div className="stat-card"><div className="stat-icon blue"><FolderGit2/></div><span>Registered projects</span><strong>{projects.length}</strong><small>Local repositories</small></div><div className="stat-card"><div className="stat-icon purple"><Activity/></div><span>AI providers tracked</span><strong>{budgets.length}</strong><small>Configured allowances</small></div><div className="stat-card"><div className="stat-icon green"><ShieldCheck/></div><span>DevOrbit usage cap</span><strong>{capPercentage}%</strong><small>Global cap applied to each paid provider</small></div></section>
      <section className="content-grid"><div className="panel"><div className="panel-heading"><div><h3>Projects & repositories</h3><p>Register a local Git repository to get started.</p></div><FolderGit2 size={20}/></div>
        <form className="project-form" onSubmit={addProject}><label>Project name<input value={name} onChange={e => setName(e.target.value)} placeholder="subscription-service" required/></label><label>Local repository path<input value={path} onChange={e => setPath(e.target.value)} placeholder="/home/user/projects/subscription-service" required/></label><button className="primary" type="submit">Register repository</button>{message && <p className="message">{message}</p>}</form>
        <div className="project-list">{projects.length === 0 ? <div className="empty"><FolderGit2 size={28}/><strong>No repositories yet</strong><span>Register a local Git repository above.</span></div> : projects.map(p => <div className="project-row" key={p.id}><div className="repo-icon"><GitBranch size={18}/></div><div className="repo-info"><strong>{p.name}</strong><small>{p.path}</small></div><span className="tag">Registered</span></div>)}</div>
      </div><div className="panel"><div className="panel-heading"><div><h3>AI Budget Guard</h3><p>Global allowance control for all paid providers.</p></div><ShieldCheck size={20}/></div>
        <form className="provider-form" onSubmit={addProviderAllowance}><strong>Configure paid provider allowance</strong><input aria-label="Provider name" value={providerName} onChange={e => setProviderName(e.target.value)} placeholder="Provider name (e.g. openai-api)" required/><div className="provider-form-grid"><input aria-label="Allowance unit" value={providerUnit} onChange={e => setProviderUnit(e.target.value)} placeholder="Unit (tokens, credits, requests)" required/><input aria-label="Monthly allowance" type="number" min="1" step="any" value={providerAllowance} onChange={e => setProviderAllowance(e.target.value)} placeholder="Monthly allowance" required/></div><div className="provider-form-grid"><label>Period start<input aria-label="Period start" type="date" value={periodStart} onChange={e => setPeriodStart(e.target.value)} required/></label><label>Period end<input aria-label="Period end" type="date" value={periodEnd} onChange={e => setPeriodEnd(e.target.value)} required/></label></div><button className="secondary" type="submit">Save provider allowance</button></form>
        <div className="global-budget-control"><div className="budget-title"><strong>Global AI budget</strong><strong>{capPercentage}%</strong></div><input aria-label="Global AI budget percentage" type="range" min="1" max="100" value={capPercentage} onChange={e => setCapPercentage(Number(e.target.value))}/><div className="range-labels"><span>1% · Conservative</span><span>100% · Full allowance</span></div><button className="primary" onClick={() => void saveBudgetPolicy()}>Apply to all providers</button>{budgetMessage && <p className="message">{budgetMessage}</p>}<small>Default: 40%. Increasing the cap requires confirmation. Each provider is measured against its own allowance and unit.</small></div>
        {budgets.length === 0 ? <div className="empty"><ShieldCheck size={28}/><strong>No provider limits configured</strong><span>Add a provider's verified monthly allowance below to activate paid AI budget enforcement.</span></div> : budgets.map(b => <div className="budget-row" key={b.provider}><div className="budget-title"><strong>{b.provider}</strong><span>{b.used_units + b.reserved_units} / {b.cap_units} {b.unit}</span></div><div className="progress"><i style={{ width: `${Math.min(100, (b.used_units + b.reserved_units) / Math.max(1, b.cap_units) * 100)}%` }}/></div><small>{b.available_units} {b.unit} available inside DevOrbit's {b.cap_percentage ?? capPercentage}% cap</small></div>)}
        <div className="policy-note"><strong>Local AI · Ollama</strong><p>Connection: {ollamaStatus}</p><button className="secondary" onClick={() => void checkOllama()}>Check Ollama connection</button></div>
        <div className="policy-note"><strong>Codex CLI · ChatGPT login</strong><p>Connection: {codexStatus}</p><button className="secondary" onClick={() => void checkLoginProvider('codex')}>Check Codex login</button></div>
        <div className="policy-note"><strong>Cursor Agent CLI login</strong><p>Connection: {cursorStatus}</p><button className="secondary" onClick={() => void checkLoginProvider('cursor')}>Check Cursor login</button></div>
        <div className="policy-note"><strong>Budget policy</strong><p>All paid AI requests must reserve usage before execution. Provider-specific units are tracked separately; token, credit and request quotas are never combined.</p></div>
      </div></section>
      <section className="panel roadmap"><div className="panel-heading"><div><h3>Engineering workflows</h3><p>Jira, merge-request review, repository-wide test generation and Database Copilot.</p></div><Bot size={20}/></div>
        <div className="provider-form"><label>Target repository<select value={selectedProject} onChange={e => setSelectedProject(e.target.value)}><option value="">Select registered repository</option>{projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label><label>AI execution provider<select value={aiProvider} onChange={e => setAiProvider(e.target.value as 'local' | 'codex' | 'cursor')}><option value="local">Local Ollama</option><option value="codex">Codex CLI login</option><option value="cursor">Cursor Agent CLI login</option></select></label></div>
        <div className="module-grid">
          <div className="module-tile"><strong>Jira Intelligence</strong><input value={jiraKey} onChange={e => setJiraKey(e.target.value)} placeholder="Issue key (e.g. DEV-123)"/><button className="secondary" disabled={engineeringBusy || !jiraKey.trim()} onClick={() => void runEngineering('/integrations/jira/issues/explain',{issue_key:jiraKey,provider:aiProvider,task_id:`jira-${jiraKey}`},'Explaining Jira issue')}>Explain Jira issue</button></div>
          <div className="module-tile"><strong>GitHub PR / GitLab MR review</strong><select value={mrProvider} onChange={e => setMrProvider(e.target.value as 'github'|'gitlab')}><option value="github">GitHub PR</option><option value="gitlab">GitLab MR</option></select><input value={mrRepository} onChange={e => setMrRepository(e.target.value)} placeholder="owner/repo or GitLab project path"/><input value={mrNumber} onChange={e => setMrNumber(e.target.value)} type="number" min="1" placeholder="PR / MR number"/><button className="secondary" disabled={engineeringBusy || !mrRepository.trim() || !mrNumber} onClick={() => void runEngineering('/integrations/merge-requests/review',{provider_type:mrProvider,repository:mrRepository,number:Number(mrNumber),provider:aiProvider,task_id:`${mrProvider}-${mrNumber}`},'Reviewing merge request')}>Review changes</button></div>
          <div className="module-tile"><strong>Missing tests by repository</strong><p>Scan every registered repository and list source files without a matching test.</p><button className="secondary" disabled={engineeringBusy} onClick={() => void scanAllRepositories()}>Scan all repositories</button><button className="secondary" disabled={engineeringBusy} onClick={() => void runEngineering('/testing/run-all',{timeout_seconds:300},'Running detected test suites across repositories')}>Run tests in all repositories</button><label className="checkline"><input type="checkbox" checked={writeTests} onChange={e => setWriteTests(e.target.checked)}/> Save generated test files (never overwrite)</label><button className="secondary" disabled={engineeringBusy} onClick={() => void runEngineering('/testing/generate-missing',{provider:aiProvider,write_files:writeTests,task_id:'all-repositories-tests'},'Generating missing repository tests')}>Generate missing tests for all repos</button></div>
          <div className="module-tile"><strong>Database Copilot · SQLite</strong><input value={databasePath} onChange={e => setDatabasePath(e.target.value)} placeholder="Absolute path to DB inside repository"/><input value={databaseQuestion} onChange={e => setDatabaseQuestion(e.target.value)} placeholder="Ask about tables, joins, or a report"/><button className="secondary" disabled={engineeringBusy || !selectedProject || !databasePath.trim() || !databaseQuestion.trim()} onClick={() => void runEngineering('/projects/{project}/database/ask',{database_path:databasePath,question:databaseQuestion,provider:aiProvider,task_id:'database-question'},'Querying database schema')}>Ask Database Copilot</button></div>
        </div>
        {engineeringOutput && <pre className="engineering-output">{engineeringOutput}</pre>}
      </section>
      <section className="panel roadmap"><div className="panel-heading"><div><h3>Workspace modules</h3><p>Core workflows are available; select a local or signed-in CLI AI provider above.</p></div></div><div className="module-grid">{['Jira issue explanation','AI code review','GitLab MR / GitHub PR review','SQLite Database Copilot','Repository-wise test generation & execution'].map((m, i) => <div className="module-tile" key={m}><span>0{i+1}</span><strong>{m}</strong><small>Workflow available in Engineering Workflows</small></div>)}</div></section>
      <footer>DevOrbit AI · Local-first by design · No automatic code, database or merge actions</footer>
    </main>
  </div>;
}
