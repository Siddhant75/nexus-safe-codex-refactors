import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from 'react'
import cytoscape from 'cytoscape'
import type { AnalysisResult, CodexAvailability, CommandResult, GraphEdge, GraphNode, HandoffPackage, ImpactComparison, ProposalHealth, RefactorTask, RepositoryIntake, RepositoryReadiness, SignalDetail, SignalState, TaskReview, ValidationResult } from '../../shared/types'

type ViewMode = 'baseline' | 'proposal' | 'delta'
type DisplayNode = GraphNode & { state: 'baseline' | 'proposal' | 'added' | 'removed' | 'changed' | 'unchanged' }
type DisplayEdge = GraphEdge & { state: 'baseline' | 'proposal' | 'added' | 'removed' | 'unchanged' }

function graphFor(mode: ViewMode, baseline: AnalysisResult, proposal?: AnalysisResult, impact?: ImpactComparison): { nodes: DisplayNode[]; edges: DisplayEdge[] } {
  if (!proposal || mode === 'baseline') return { nodes: baseline.nodes.map((node) => ({ ...node, state: 'baseline' })), edges: baseline.edges.map((edge) => ({ ...edge, state: 'baseline' })) }
  if (mode === 'proposal') return { nodes: proposal.nodes.map((node) => ({ ...node, state: 'proposal' })), edges: proposal.edges.map((edge) => ({ ...edge, state: 'proposal' })) }
  const baseNodes = new Map(baseline.nodes.map((node) => [node.id, node])); const proposalNodes = new Map(proposal.nodes.map((node) => [node.id, node])); const changed = new Set(impact?.changedNodeIds ?? [])
  const nodes = [...new Set([...baseNodes.keys(), ...proposalNodes.keys()])].map((id) => ({ ...(proposalNodes.get(id) ?? baseNodes.get(id)!), state: !baseNodes.has(id) ? 'added' : !proposalNodes.has(id) ? 'removed' : changed.has(id) ? 'changed' : 'unchanged' as DisplayNode['state'] }))
  const baseEdges = new Map(baseline.edges.map((edge) => [edge.id, edge])); const proposalEdges = new Map(proposal.edges.map((edge) => [edge.id, edge]))
  const edges = [...new Set([...baseEdges.keys(), ...proposalEdges.keys()])].map((id) => ({ ...(proposalEdges.get(id) ?? baseEdges.get(id)!), state: !baseEdges.has(id) ? 'added' : !proposalEdges.has(id) ? 'removed' : 'unchanged' as DisplayEdge['state'] }))
  return { nodes, edges }
}

function GraphCanvas({ graph, onSelection, focus }: { graph: { nodes: DisplayNode[]; edges: DisplayEdge[] }; onSelection(ids: string[]): void; focus?: SignalDetail | SignalState }): ReactElement {
  const host = useRef<HTMLDivElement>(null); const selectionRef = useRef(onSelection); selectionRef.current = onSelection
  useEffect(() => {
    if (!host.current) return
    const focusNodes = new Set(focus?.nodeIds ?? []); const focusEdges = new Set(focus?.edgeIds ?? [])
    const cy = cytoscape({ container: host.current, boxSelectionEnabled: true,
      elements: [...graph.nodes.map((node) => ({ data: { id: node.id, label: node.label, coupling: node.imports + node.dependents, state: node.state, focused: focusNodes.has(node.id) } })), ...graph.edges.map((edge) => ({ data: { id: edge.id, source: edge.source, target: edge.target, state: edge.state, focused: focusEdges.has(edge.id) } }))],
      style: [
        { selector: 'node', style: { 'background-color': '#6674ff', label: 'data(label)', color: '#dbe3ff', 'font-size': 10, 'text-valign': 'bottom', 'text-margin-y': 7, width: 'mapData(coupling, 0, 8, 28, 54)', height: 'mapData(coupling, 0, 8, 28, 54)', 'border-width': 2, 'border-color': '#8b99ff' } },
        { selector: 'node[focused = "true"]', style: { 'border-color': '#ffffff', 'border-width': 5, 'overlay-color': '#f2d56a', 'overlay-opacity': 0.22, 'overlay-padding': 8 } },
        { selector: 'node[state = "added"]', style: { 'background-color': '#4fd18b', 'border-color': '#a4f0c5' } }, { selector: 'node[state = "removed"]', style: { 'background-color': '#d7667e', 'border-color': '#ffb0be', opacity: 0.5 } }, { selector: 'node[state = "changed"]', style: { 'background-color': '#f2a65a', 'border-color': '#ffe0ab', 'border-width': 4 } },
        { selector: 'edge', style: { width: 1.4, 'line-color': '#3d4c7b', 'target-arrow-color': '#3d4c7b', 'target-arrow-shape': 'triangle', 'curve-style': 'bezier', opacity: 0.75 } }, { selector: 'edge[focused = "true"]', style: { width: 4, 'line-color': '#f2d56a', 'target-arrow-color': '#f2d56a', opacity: 1 } }, { selector: 'edge[state = "added"]', style: { 'line-color': '#4fd18b', 'target-arrow-color': '#4fd18b', width: 2.5 } }, { selector: 'edge[state = "removed"]', style: { 'line-color': '#d7667e', 'target-arrow-color': '#d7667e', 'line-style': 'dashed', opacity: 0.45 } }, { selector: ':selected', style: { 'border-color': '#ffffff', 'border-width': 4 } }
      ], layout: { name: 'cose', animate: false, padding: 55, nodeRepulsion: () => 8500, idealEdgeLength: () => 125 } })
    cy.on('select unselect', 'node', () => selectionRef.current(cy.$('node:selected').map((node) => node.id())))
    return () => cy.destroy()
  }, [graph, focus])
  return <div className="graph" ref={host} />
}

function SignalExplorer({ signals, activeId, onSelect }: { signals: Array<SignalDetail | SignalState>; activeId?: string; onSelect(signal: SignalDetail | SignalState): void }): ReactElement {
  return <section className="signal-explorer"><div className="signal-heading"><h2>Signal Explorer</h2><span>{signals.length} issues</span></div>{signals.length ? signals.map((signal) => <article key={`${signal.id}-${'status' in signal ? signal.status : 'baseline'}`} className={`signal ${signal.severity} ${activeId === signal.id ? 'active-signal' : ''}`}><button onClick={() => onSelect(signal)}><strong>{signal.title}</strong><span>{'status' in signal ? signal.status : signal.severity} · {signal.filePaths.length} file(s)</span></button>{activeId === signal.id && <div className="signal-detail"><p>{signal.explanation}</p><ul>{signal.filePaths.map((file) => <li key={file}>{file}</li>)}</ul></div>}</article>) : <p className="empty">No architecture signals in this view.</p>}</section>
}

function ValidationCard({ title, validation, current }: { title: string; validation?: ValidationResult; current?: boolean }): ReactElement | null {
  if (!validation) return null
  const recorded = validation.recordedAt ? `Recorded ${new Date(validation.recordedAt).toLocaleString()}` : 'Recorded before this Nexus version'
  const freshness = current === undefined ? '' : current ? ' · matches current proposal' : ' · stale: rerun validation before merge'
  return <div className={`validation-card ${validation.status}`}><h3>{title}</h3><p className={current === false ? 'stale-evidence' : 'evidence-time'}>{recorded}{freshness}</p>{validation.commands.map((command: CommandResult) => <p key={command.name}><b>{command.status}</b> {command.name} <span>{command.durationMs}ms</span>{command.output && command.status === 'failed' && <code>{command.output}</code>}</p>)}</div>
}

function HealthCard({ health, codexStatus }: { health?: ProposalHealth; codexStatus?: RefactorTask['runbook'] extends infer T ? T extends { status: infer S } ? S : never : never }): ReactElement | null {
  if (!health) return null
  const checks = [
    { ok: codexStatus === 'completed', label: 'Codex terminal result', detail: codexStatus === 'completed' ? 'completed' : codexStatus ?? 'not run' },
    { ok: health.outOfScopeFiles.length === 0, label: 'Contract scope', detail: health.outOfScopeFiles.length ? health.outOfScopeFiles.join(', ') : 'only allowed files changed' },
    { ok: health.selectedIssueResolved, label: 'Selected architecture signal', detail: health.selectedIssueResolved ? 'resolved' : 'still present' },
    { ok: health.introducedHighSeveritySignals.length === 0, label: 'Critical architecture signals', detail: health.introducedHighSeveritySignals.length ? `introduced ${health.introducedHighSeveritySignals.join(', ')}` : 'none introduced' },
    { ok: health.validationCurrent, label: 'Validation evidence', detail: health.validationCurrent ? (health.lastValidatedAt ? `current · ${new Date(health.lastValidatedAt).toLocaleString()}` : 'current') : 'stale or unavailable' }
  ]
  return <div className={`health-card ${health.state}`}><h3>{health.state === 'ready' ? 'Ready for review' : health.state === 'failed' ? 'Proposal blocked or failed' : health.state === 'needs-attention' ? 'Needs attention' : 'Not run'}</h3><ul className="proof-checks">{checks.map((check) => <li className={check.ok ? 'pass' : 'attention'} key={check.label}><b>{check.ok ? '✓' : '!'}</b><span><strong>{check.label}</strong>{check.detail}</span></li>)}</ul>{health.reasons.length > 0 && <ul className="health-reasons">{health.reasons.map((reason) => <li key={reason}>{reason}</li>)}</ul>}</div>
}

function count(analysis: AnalysisResult, kind: string): number { return analysis.issues.filter((issue) => issue.kind === kind).length }

export default function App(): ReactElement {
  const [baseline, setBaseline] = useState<AnalysisResult>(); const [proposal, setProposal] = useState<AnalysisResult>(); const [impact, setImpact] = useState<ImpactComparison>(); const [tasks, setTasks] = useState<RefactorTask[]>([]); const [activeTask, setActiveTask] = useState<RefactorTask>(); const [review, setReview] = useState<TaskReview['review']>(); const [intake, setIntake] = useState<RepositoryIntake>(); const [readiness, setReadiness] = useState<RepositoryReadiness>(); const [signalStates, setSignalStates] = useState<SignalState[]>([]); const [activeSignalId, setActiveSignalId] = useState<string>(); const [viewMode, setViewMode] = useState<ViewMode>('baseline'); const [selectedIds, setSelectedIds] = useState<string[]>([]); const [handoff, setHandoff] = useState<HandoffPackage>(); const [query, setQuery] = useState(''); const [notice, setNotice] = useState('Loading guided sample...'); const [codex, setCodex] = useState<CodexAvailability>(); const [health, setHealth] = useState<ProposalHealth>(); const [desiredOutcome, setDesiredOutcome] = useState(''); const [optionalNewFile, setOptionalNewFile] = useState(''); const [selectedValidationIds, setSelectedValidationIds] = useState<string[]>([])
  const refreshTasks = useCallback(async (): Promise<RefactorTask[]> => { const listed = await window.nexus.listTasks(); setTasks(listed); return listed }, [])
  const inspectTask = useCallback(async (task: RefactorTask): Promise<void> => { try { const result: TaskReview = await window.nexus.reviewTask(task.id); setActiveTask(result.task); setBaseline(result.task.baselineAnalysis); setProposal(result.proposalAnalysis); setImpact(result.impact); setReview(result.review); setHealth(result.health); setSignalStates(result.signalStates); setActiveSignalId(undefined); setViewMode('delta'); setSelectedIds([]); setNotice(result.review.changedFiles.length ? `${result.review.changedFiles.length} changed file(s) detected in the isolated proposal.` : 'Proposal is ready; Codex changes have not been detected yet.') } catch (error) { setNotice(error instanceof Error ? error.message : 'Could not inspect the proposal worktree.') } }, [])
  const load = useCallback(async (action: () => Promise<AnalysisResult | undefined>) => { try { const result = await action(); if (!result) return; setBaseline(result); setIntake(await window.nexus.getIntake(result.root)); setReadiness(await window.nexus.getReadiness(result.root)); setProposal(undefined); setImpact(undefined); setReview(undefined); setHealth(undefined); setSignalStates([]); setActiveSignalId(undefined); setActiveTask(undefined); setViewMode('baseline'); setSelectedIds([]); setHandoff(undefined); setDesiredOutcome(''); setOptionalNewFile(''); setSelectedValidationIds([]); const listed = await refreshTasks(); setNotice(`Mapped ${result.nodes.length} source files and ${result.edges.length} dependency edges.`); const recovered = listed.find((task) => task.root === result.root); if (recovered) await inspectTask(recovered) } catch (error) { setNotice(error instanceof Error ? error.message : 'Unable to analyze this folder.') } }, [inspectTask, refreshTasks])
  useEffect(() => { void load(() => window.nexus.analyzeDemo()); void window.nexus.codexAvailability().then(setCodex) }, [load])
  useEffect(() => window.nexus.onAnalysisChanged((next) => { if (!activeTask) { setBaseline(next); setActiveSignalId(undefined); setNotice('Baseline workspace changed - graph refreshed.') } }), [activeTask])
  useEffect(() => window.nexus.onTaskChanged((next) => { setTasks((current) => [next, ...current.filter((task) => task.id !== next.id)]); setActiveTask((current) => current?.id === next.id ? next : current); if (next.runbook?.health) void inspectTask(next) }), [inspectTask])
  const graph = useMemo(() => baseline ? graphFor(viewMode, baseline, proposal, impact) : undefined, [baseline, impact, proposal, viewMode]); const signals = activeTask ? signalStates : baseline?.signals ?? []; const activeSignal = signals.find((signal) => signal.id === activeSignalId); const selected = baseline?.nodes.filter((node) => selectedIds.includes(node.id)) ?? []; const visibleNodes = useMemo(() => (graph?.nodes ?? []).filter((node) => (!query || node.relativePath.toLowerCase().includes(query.toLowerCase())) && (!activeSignal || activeSignal.nodeIds.includes(node.id))), [activeSignal, graph, query]); const isGuidedDemo = baseline?.root.includes('nexus-guided-demo-v3') ?? false; const currentHealth = health ?? activeTask?.runbook?.health
  function selectSignal(signal: SignalDetail | SignalState): void { setActiveSignalId((current) => current === signal.id ? undefined : signal.id); setSelectedIds(signal.nodeIds) }
  async function prepareHandoff(): Promise<void> { try { const result = await window.nexus.buildHandoff(selectedIds); setHandoff(result); setNotice(result.canProceed ? 'Scoped Codex handoff prepared.' : result.reason ?? 'Refine your selection.') } catch (error) { setNotice(error instanceof Error ? error.message : 'Could not prepare handoff.') } }
  async function createWorktree(): Promise<void> { if (!handoff) return; try { const task = await window.nexus.createWorktree(handoff.taskId); await navigator.clipboard.writeText(`${handoff.prompt}\n\nIsolated worktree: ${task.worktree.path}`); await refreshTasks(); await inspectTask(task); setNotice('Proposal branch created and complete manual handoff copied to your clipboard.') } catch (error) { setNotice(error instanceof Error ? error.message : 'Worktree creation failed. Select a committed Git repository.') } }
  async function createGuidedTask(): Promise<void> { try { const task = await window.nexus.createGuidedTask(); setSelectedIds(task.contract?.selectedFiles ?? []); await refreshTasks(); await inspectTask(task); setNotice('Guided audit contract and isolated worktree are ready for Codex.') } catch (error) { setNotice(error instanceof Error ? error.message : 'Could not create the guided worktree.') } }
  async function createIssueDrivenTask(): Promise<void> {
    if (!activeSignal) { setNotice('Select one architecture signal before creating a direct Codex contract.'); return }
    try {
      const task = await window.nexus.createIssueDrivenTask({ issueId: activeSignal.id, desiredOutcome, optionalNewFile: optionalNewFile || undefined, validationCandidateIds: selectedValidationIds })
      setSelectedIds(task.contract?.selectedFiles ?? [])
      await refreshTasks(); await inspectTask(task)
      setNotice('Issue-driven contract and isolated worktree are ready for Codex.')
    } catch (error) { setNotice(error instanceof Error ? error.message : 'Could not create the direct Codex worktree.') }
  }
  function toggleValidationCandidate(id: string): void {
    setSelectedValidationIds((current) => {
      if (current.includes(id)) return current.filter((candidate) => candidate !== id)
      if (current.length >= 2) { setNotice('Choose no more than two validation checks for a bounded proposal.'); return current }
      return [...current, id]
    })
  }
  async function startCodex(): Promise<void> { if (!activeTask) return; try { const task = await window.nexus.startCodex(activeTask.id); setActiveTask(task); setNotice('Codex is running inside the isolated proposal worktree.') } catch (error) { setNotice(error instanceof Error ? error.message : 'Could not start Codex.') } }
  async function cancelCodex(): Promise<void> { if (!activeTask) return; try { await window.nexus.cancelCodex(activeTask.id); setNotice('Cancelling Codex run...') } catch (error) { setNotice(error instanceof Error ? error.message : 'Could not cancel Codex.') } }
  async function resetGuidedDemo(): Promise<void> { await load(() => window.nexus.resetDemo()) }
  function copyFallback(): void { if (!activeTask?.contract) return; void navigator.clipboard.writeText(`${activeTask.contract.fallbackPrompt}\n\nIsolated worktree: ${activeTask.worktree.path}`); setNotice('Codex fallback handoff copied to your clipboard.') }
  function copyMergeCommand(): void { if (!activeTask || activeTask.worktree.isDetached) return; void navigator.clipboard.writeText(`git -C "${activeTask.root}" merge "${activeTask.worktree.branchLabel}"`); setNotice('Merge command copied. Commit the proposal branch before running it.') }
  return <main>
    <header><div><p className="eyebrow">VISUAL REFACTORING WORKSPACE</p><h1>Nexus</h1></div><div className="header-actions">{isGuidedDemo && <button className="secondary" disabled={activeTask?.runbook?.status === 'running'} onClick={() => void resetGuidedDemo()}>Reset guided demo</button>}<button className="secondary" onClick={() => void load(() => window.nexus.analyzeDemo())}>Guided sample</button><button className="primary" onClick={() => void load(() => window.nexus.chooseFolder())}>Open repository</button></div></header>
    <section className="statusbar"><span className="pulse" />{notice}<span className="path">{baseline?.root}</span></section>
    {baseline && <section className="context-bar"><div><span>BASELINE</span><strong>{baseline.root}</strong><code>{activeTask?.worktree.baseRef.slice(0, 8) ?? 'working tree'}</code></div><b>→</b><div className={activeTask ? 'proposal-context' : 'muted-context'}><span>PROPOSAL</span><strong>{activeTask ? activeTask.worktree.branchLabel : 'No active refactor task'}</strong><code>{activeTask?.worktree.path ?? 'Create a scoped handoff to begin.'}</code></div></section>}
    {!baseline || !graph ? <div className="loading">Building your code map...</div> : <div className="workspace">
      <aside className="left-panel"><h2>Architecture signals</h2><div className="metrics">{impact ? impact.signals.map((signal) => <div key={signal.kind} className={signal.after < signal.before ? 'resolved' : ''}><b>{signal.before} <small>→</small> {signal.after}</b><span>{signal.label}</span></div>) : <><div><b>{count(baseline, 'cycle')}</b><span>cycles</span></div><div><b>{count(baseline, 'hub')}</b><span>hubs</span></div><div><b>{count(baseline, 'unresolved-import')}</b><span>broken imports</span></div></>}</div><SignalExplorer signals={signals} activeId={activeSignalId} onSelect={selectSignal} /><div className="intake"><h3>Repository intake</h3><p>TypeScript / JavaScript relative imports</p><span>{intake?.supportedFileCount ?? 0} supported files · {intake?.skippedFileCount ?? 0} skipped</span>{intake && Object.keys(intake.skippedExtensions).length > 0 && <code>{Object.entries(intake.skippedExtensions).map(([extension, amount]) => `${extension} ${amount}`).join(' · ')}</code>}<span>{intake?.gitWorktreeAvailable ? 'Git worktree review ready' : 'Git worktree review unavailable'}</span>{readiness && <><span>{readiness.nodeModulesInstalled ? 'Local dependencies detected' : 'Raw-source mapping; checks may be skipped'}</span><span>{readiness.validationCandidates.length} suggested validation check(s)</span>{readiness.blockers.map((blocker) => <code key={blocker}>{blocker}</code>)}{readiness.notices.map((note) => <code key={note}>{note}</code>)}</>}</div><input aria-label="Search files" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search files" /><div className="file-list">{visibleNodes.map((node) => <button key={node.id} className={selectedIds.includes(node.id) ? 'file selected-file' : `file ${node.state}`} onClick={() => setSelectedIds((current) => current.includes(node.id) ? current.filter((id) => id !== node.id) : [...current, node.id])}><span>{node.label}</span><small>{node.state === 'unchanged' ? node.cluster : node.state} / {node.imports + node.dependents}</small></button>)}</div></aside>
      <section className="canvas-panel"><div className="canvas-heading"><div><h2>{viewMode === 'delta' ? 'Refactor impact topology' : viewMode === 'proposal' ? 'Proposed architecture' : 'Baseline dependency topology'}</h2><p>{activeSignal ? activeSignal.explanation : 'Drag to pan / scroll to zoom / lasso files to define a bounded refactor scope'}</p></div><div className="view-switch"><button className={viewMode === 'baseline' ? 'active' : ''} onClick={() => setViewMode('baseline')}>Baseline</button><button disabled={!proposal} className={viewMode === 'proposal' ? 'active' : ''} onClick={() => setViewMode('proposal')}>Proposed</button><button disabled={!proposal} className={viewMode === 'delta' ? 'active' : ''} onClick={() => setViewMode('delta')}>Delta</button></div></div><GraphCanvas graph={graph} onSelection={setSelectedIds} focus={activeSignal} /><div className="legend"><i /> added <i className="changed-key" /> changed <i className="removed-key" /> removed edge</div></section>
      <aside className="right-panel"><div className="review-drawer"><h2>Refactor review</h2><p className="muted">Persisted tasks survive restart.</p><div className="task-list">{tasks.length ? tasks.map((task) => <button key={task.id} className={activeTask?.id === task.id ? 'task active-task' : 'task'} onClick={() => void inspectTask(task)}><strong>{task.contract?.title ?? task.worktree.branchLabel}</strong><span>{task.runbook?.status ?? (task.worktree.isDetached ? 'Recovered detached worktree' : 'Manual proposal')} / {new Date(task.createdAt).toLocaleString()}</span></button>) : <p className="empty">No active refactor tasks yet.</p>}</div>
        {activeTask ? <>
          <button className="accent full" onClick={() => void inspectTask(activeTask)}>Refresh proposal analysis</button>
          {(activeTask.contract?.kind === 'guided-audit-extraction' || activeTask.contract?.kind === 'issue-driven-refactor') && <div className="runbook">
            <h3>Codex runbook</h3>
            <p className="muted">Scope: {activeTask.contract.allowedExistingFiles.join(', ')} + {activeTask.contract.allowedNewFiles.join(', ')}</p>
            <p className={codex?.available ? 'available' : 'unavailable'}>{codex?.message ?? 'Checking Codex CLI...'}</p>
            <ol>{activeTask.runbook?.events.map((event) => <li key={`${event.at}-${event.stage}`}><b>{event.stage.replaceAll('-', ' ')}</b><span>{event.message}</span></li>)}</ol>
            {activeTask.runbook?.status === 'running'
              ? <button className="secondary full" onClick={() => void cancelCodex()}>Cancel Codex</button>
              : <button className="primary full" disabled={!codex?.available} onClick={() => void startCodex()}>{activeTask.runbook?.status === 'failed' || activeTask.runbook?.status === 'cancelled' || activeTask.runbook?.status === 'blocked' ? 'Retry with Codex' : 'Run with Codex'}</button>}
            <button className="secondary full" onClick={copyFallback}>Copy fallback handoff</button>
            {activeTask.runbook?.log.length ? <details className="run-log"><summary>Codex diagnostics ({activeTask.runbook.log.length})</summary><pre>{activeTask.runbook.log.slice(-12).join('\n')}</pre></details> : null}
          </div>}
          <ValidationCard title="Baseline checks" validation={activeTask.runbook?.baselineValidation} />
          <ValidationCard title="Proposal checks" validation={activeTask.runbook?.proposalValidation} current={currentHealth?.validationCurrent} />
          <HealthCard health={currentHealth} codexStatus={activeTask.runbook?.status} />
          {impact && <div className="impact-card"><h3>Refactor impact</h3><p>{impact.narrative}</p><span>{impact.changedNodeIds.length} changed files / {impact.addedNodeIds.length} new nodes / {impact.removedEdgeIds.length} removed edges</span></div>}
          <div className="diff-panel"><h3>Isolated-worktree diff</h3><p>{review?.status ?? 'Loading review...'} · Includes untracked-file previews</p><pre>{review?.diff || 'No diff yet. Complete the Codex task in this proposal worktree, then refresh.'}</pre></div>
          {currentHealth?.state === 'ready' && !activeTask.worktree.isDetached && <button className="secondary full" onClick={copyMergeCommand}>Copy merge command</button>}
        </> : <>
          {isGuidedDemo && <div className="guided-cta"><h3>Guided Codex refactor</h3><p>Extract the audit entry module, resolve the only cycle, then verify registration behavior.</p><button className="accent full" onClick={() => void createGuidedTask()}>Start guided audit extraction</button></div>}
          {!isGuidedDemo && <div className="direct-contract">
            <h3>Direct Codex refactor</h3>
            <p>Select one Signal Explorer issue, set the intended outcome, and Nexus will create a bounded isolated contract. {readiness?.packageManager ? `Detected package manager: ${readiness.packageManager}.` : 'No package manager detected.'}</p>
            <label>Selected signal <strong>{activeSignal?.title ?? 'Choose a signal'}</strong></label>
            <label>Desired outcome<textarea value={desiredOutcome} onChange={(event) => setDesiredOutcome(event.target.value)} placeholder="For example: remove this cycle without changing public behavior" /></label>
            <label>Optional new TS/JS file<input value={optionalNewFile} onChange={(event) => setOptionalNewFile(event.target.value)} placeholder="src/shared/new-module.ts" /></label>
            <div className="validation-options"><span>Validation candidates (up to two)</span>{readiness?.validationCandidates.length ? readiness.validationCandidates.map((candidate) => <label key={candidate.id}><input type="checkbox" checked={selectedValidationIds.includes(candidate.id)} onChange={() => toggleValidationCandidate(candidate.id)} />{candidate.command}{candidate.available ? '' : ' (will be skipped)'}</label>) : <p>No package or TypeScript validation candidates were detected.</p>}</div>
            {readiness?.blockers.map((blocker) => <p className="contract-warning" key={blocker}>{blocker}</p>)}
            <button className="accent full" disabled={!activeSignal || activeSignal.nodeIds.length > 6 || desiredOutcome.trim().length < 12 || !readiness?.directCodexAvailable} onClick={() => void createIssueDrivenTask()}>Create direct Codex proposal</button>
          </div>}
          <h2 className="scope-title">Refactor scope</h2><p className="muted">{selected.length} / 6 baseline files selected</p><div className="selection">{selected.length ? selected.map((node) => <div key={node.id}><strong>{node.relativePath}</strong><span>{node.exports.length} exports / {node.symbols.length} symbols</span></div>) : <p>Select a signal or lasso a tightly coupled baseline area to start.</p>}</div><button className="primary full" disabled={!selected.length} onClick={() => void prepareHandoff()}>Prepare manual Codex handoff</button>{handoff && <div className="handoff"><h3>{handoff.canProceed ? 'Scope is ready' : 'Refine selection'}</h3><p>{handoff.canProceed ? `${handoff.characterCount.toLocaleString()} / ${handoff.maxCharacters.toLocaleString()} characters / ${handoff.affectedFiles.length} impacted files` : handoff.reason}</p>{handoff.canProceed && <button className="accent full" onClick={() => void createWorktree()}>Create proposal branch & copy handoff</button>}</div>}
        </>}</div></aside>
    </div>}
  </main>
}
