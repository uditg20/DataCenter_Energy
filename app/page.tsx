'use client';

import { useState, useCallback } from 'react';
import { Scenario, Solution, generateDemoScenario, ParetoFrontier } from '@/lib/schema';
import ScenarioEditor from '@/components/ScenarioEditor';
import ResultsDisplay from '@/components/ResultsDisplay';
import Alert from '@/components/ui/Alert';
import ParetoFrontierChart from '@/components/charts/ParetoFrontierChart';

type SolverMode = 'demo' | 'heavy';
type ViewMode = 'single' | 'pareto';

export default function Home() {
  const [scenario, setScenario] = useState<Scenario>(generateDemoScenario());
  const [solution, setSolution] = useState<Solution | null>(null);
  const [paretoFrontier, setParetoFrontier] = useState<ParetoFrontier | null>(null);
  const [selectedParetoPoint, setSelectedParetoPoint] = useState<number | undefined>();
  const [warnings, setWarnings] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [solverMode, setSolverMode] = useState<SolverMode>('demo');
  const [viewMode, setViewMode] = useState<ViewMode>('single');
  const [paretoPoints, setParetoPoints] = useState(5);

  const handleSolve = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    setWarnings([]);
    setSolution(null);

    try {
      const response = await fetch('/api/solve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scenario }),
      });

      const data = await response.json();

      if (data.success) {
        setSolution(data.solution);
        setWarnings(data.warnings || []);
      } else {
        setError(data.error || 'Unknown error occurred');
        setWarnings(data.warnings || []);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to connect to solver');
    } finally {
      setIsLoading(false);
    }
  }, [scenario]);

  const handleParetoSolve = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    setWarnings([]);
    setParetoFrontier(null);
    setSelectedParetoPoint(undefined);

    try {
      const response = await fetch('/api/solve_pareto', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          scenario,
          paretoConfig: { numPoints: paretoPoints },
        }),
      });

      const data = await response.json();

      if (data.success) {
        setParetoFrontier(data.frontier);
        setWarnings(data.warnings || []);
      } else {
        setError(data.error || 'Unknown error occurred');
        setWarnings(data.warnings || []);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to connect to solver');
    } finally {
      setIsLoading(false);
    }
  }, [scenario, paretoPoints]);

  const handleLoadDemo = useCallback(async () => {
    try {
      const response = await fetch('/api/demo-scenario');
      const data = await response.json();
      setScenario(data.scenario);
      setSolution(null);
      setParetoFrontier(null);
      setError(null);
      setWarnings([]);
    } catch (err) {
      setError('Failed to load demo scenario');
    }
  }, []);

  const handleParetoPointSelect = useCallback((pointId: number) => {
    setSelectedParetoPoint(pointId);
    const point = paretoFrontier?.points.find((p) => p.id === pointId);
    if (point) {
      setSolution(point.solution);
    }
  }, [paretoFrontier]);

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <header className="bg-white border-b border-gray-200">
        <div className="max-w-7xl mx-auto px-4 py-4">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-2xl font-bold text-gray-900">
                Data Center Energy Optimizer
              </h1>
              <p className="text-sm text-gray-500">
                BESS + Grid-Interactive Compute Sizing & Dispatch with Reliability-Cost Pareto Frontier
              </p>
            </div>
            <div className="flex items-center gap-4">
              <a
                href="https://github.com"
                target="_blank"
                rel="noopener noreferrer"
                className="text-sm text-gray-500 hover:text-gray-700"
              >
                GitHub
              </a>
              <a
                href="/solver/docs/MATH_FORMULATION.md"
                target="_blank"
                className="text-sm text-gray-500 hover:text-gray-700"
              >
                Math Docs
              </a>
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 py-6">
        {/* Mode Selection */}
        <div className="card mb-6">
          <div className="flex flex-wrap items-center gap-4">
            {/* Solver Mode Toggle */}
            <div className="flex items-center gap-2">
              <span className="text-sm font-medium text-gray-700">Solver:</span>
              <div className="flex rounded-lg border border-gray-300 overflow-hidden">
                <button
                  className={`px-3 py-1.5 text-sm ${
                    solverMode === 'demo'
                      ? 'bg-blue-600 text-white'
                      : 'bg-white text-gray-700 hover:bg-gray-50'
                  }`}
                  onClick={() => setSolverMode('demo')}
                >
                  Demo (Serverless)
                </button>
                <button
                  className={`px-3 py-1.5 text-sm border-l ${
                    solverMode === 'heavy'
                      ? 'bg-blue-600 text-white'
                      : 'bg-white text-gray-700 hover:bg-gray-50'
                  }`}
                  onClick={() => setSolverMode('heavy')}
                >
                  Heavy (Local)
                </button>
              </div>
            </div>

            {/* View Mode Toggle */}
            <div className="flex items-center gap-2">
              <span className="text-sm font-medium text-gray-700">Mode:</span>
              <div className="flex rounded-lg border border-gray-300 overflow-hidden">
                <button
                  className={`px-3 py-1.5 text-sm ${
                    viewMode === 'single'
                      ? 'bg-green-600 text-white'
                      : 'bg-white text-gray-700 hover:bg-gray-50'
                  }`}
                  onClick={() => setViewMode('single')}
                >
                  Single Solve
                </button>
                <button
                  className={`px-3 py-1.5 text-sm border-l ${
                    viewMode === 'pareto'
                      ? 'bg-green-600 text-white'
                      : 'bg-white text-gray-700 hover:bg-gray-50'
                  }`}
                  onClick={() => setViewMode('pareto')}
                >
                  Pareto Frontier
                </button>
              </div>
            </div>

            {viewMode === 'pareto' && (
              <div className="flex items-center gap-2">
                <span className="text-sm text-gray-700">Points:</span>
                <input
                  type="number"
                  className="w-16 px-2 py-1 border border-gray-300 rounded"
                  value={paretoPoints}
                  onChange={(e) => setParetoPoints(Math.min(10, Math.max(3, parseInt(e.target.value) || 5)))}
                  min={3}
                  max={10}
                />
              </div>
            )}

            <div className="flex-1"></div>

            <button className="btn btn-secondary" onClick={handleLoadDemo}>
              Load Demo
            </button>

            <button
              className={`btn btn-primary ${isLoading ? 'btn-disabled' : ''}`}
              onClick={viewMode === 'single' ? handleSolve : handleParetoSolve}
              disabled={isLoading}
            >
              {isLoading ? (
                <span className="flex items-center gap-2">
                  <span className="spinner w-4 h-4"></span>
                  Solving...
                </span>
              ) : viewMode === 'single' ? (
                'Optimize'
              ) : (
                'Generate Pareto'
              )}
            </button>
          </div>
        </div>

        {/* Heavy Mode Warning */}
        {solverMode === 'heavy' && (
          <Alert type="info" title="Heavy Mode Selected">
            <p>
              Heavy Mode runs the full MILP solver locally. Download the scenario and use the CLI:
            </p>
            <pre className="mt-2 bg-gray-800 text-gray-100 p-2 rounded text-sm overflow-x-auto">
              python -m solver.run --scenario scenario.json {viewMode === 'pareto' ? '--pareto' : ''}
            </pre>
            <button
              className="btn btn-secondary mt-2 text-sm"
              onClick={() => {
                const blob = new Blob([JSON.stringify({ ...scenario, solver: { ...scenario.solver, mode: 'HEAVY' } }, null, 2)], { type: 'application/json' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `scenario-heavy-${scenario.id}.json`;
                a.click();
              }}
            >
              Download Scenario for Heavy Mode
            </button>
          </Alert>
        )}

        {/* Error Display */}
        {error && (
          <Alert type="error" title="Error" onClose={() => setError(null)}>
            {error}
          </Alert>
        )}

        {/* Main Content Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Left: Scenario Editor */}
          <div>
            <ScenarioEditor scenario={scenario} onChange={setScenario} />
          </div>

          {/* Right: Results */}
          <div>
            {viewMode === 'pareto' && paretoFrontier ? (
              <div className="space-y-6">
                <div className="card">
                  <h3 className="card-header">Reliability-Cost Pareto Frontier</h3>
                  <ParetoFrontierChart
                    points={paretoFrontier.points}
                    selectedPoint={selectedParetoPoint}
                    onPointSelect={handleParetoPointSelect}
                  />
                  <div className="mt-4 text-sm text-gray-600">
                    <p>Solve time: {paretoFrontier.solveTime.toFixed(2)}s</p>
                    <p>Points: {paretoFrontier.points.length}</p>
                  </div>
                </div>

                {solution && (
                  <div className="card">
                    <h3 className="card-header">
                      Selected Point Details (Point {(selectedParetoPoint ?? 0) + 1})
                    </h3>
                    <ResultsDisplay solution={solution} scenario={scenario} warnings={[]} />
                  </div>
                )}
              </div>
            ) : solution ? (
              <div className="card">
                <h3 className="card-header">Optimization Results</h3>
                <ResultsDisplay solution={solution} scenario={scenario} warnings={warnings} />
              </div>
            ) : (
              <div className="card">
                <div className="text-center py-12 text-gray-500">
                  <svg
                    className="mx-auto h-12 w-12 text-gray-400"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={1.5}
                      d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z"
                    />
                  </svg>
                  <h3 className="mt-4 text-lg font-medium">No Results Yet</h3>
                  <p className="mt-2">
                    Configure your scenario and click{' '}
                    {viewMode === 'single' ? '"Optimize"' : '"Generate Pareto"'} to run the solver.
                  </p>
                  <div className="mt-4">
                    <button className="btn btn-secondary" onClick={handleLoadDemo}>
                      Load Demo Scenario
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Info Section */}
        <div className="mt-8 grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="card">
            <h3 className="card-header">Based on Research</h3>
            <ul className="text-sm text-gray-600 space-y-2">
              <li>
                <a
                  href="https://arxiv.org/html/2511.08759v1"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-blue-600 hover:underline"
                >
                  arXiv:2511.08759v1
                </a>
                <br />
                <span className="text-gray-500">Spatial DC Workload Redistribution</span>
              </li>
              <li>
                <a
                  href="https://arxiv.org/html/2507.00909v1"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-blue-600 hover:underline"
                >
                  arXiv:2507.00909v1
                </a>
                <br />
                <span className="text-gray-500">Emerald Conductor Field Demo</span>
              </li>
            </ul>
          </div>

          <div className="card">
            <h3 className="card-header">Key Features</h3>
            <ul className="text-sm text-gray-600 space-y-1">
              <li>Deadline-aware workload flexibility</li>
              <li>BESS dispatch optimization</li>
              <li>Grid-interactive demand response</li>
              <li>N-1 contingency reserves</li>
              <li>Reliability-Cost Pareto frontier</li>
              <li>Carbon emissions tracking</li>
            </ul>
          </div>

          <div className="card">
            <h3 className="card-header">Solver Modes</h3>
            <div className="text-sm text-gray-600 space-y-2">
              <div>
                <span className="badge badge-success">Demo</span>
                <p className="mt-1">
                  Heuristic solver for serverless deployment. Fast but approximate.
                </p>
              </div>
              <div>
                <span className="badge badge-info">Heavy</span>
                <p className="mt-1">
                  Full MILP optimization via Python CLI. Rigorous but requires local setup.
                </p>
              </div>
            </div>
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="bg-white border-t border-gray-200 mt-12">
        <div className="max-w-7xl mx-auto px-4 py-4">
          <p className="text-center text-sm text-gray-500">
            Data Center + BESS + Grid-Interactive Compute Optimizer
          </p>
        </div>
      </footer>
    </div>
  );
}
