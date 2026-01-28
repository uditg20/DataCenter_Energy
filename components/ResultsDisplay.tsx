'use client';

import { useState } from 'react';
import { Solution, Scenario } from '@/lib/schema';
import MetricCard from './ui/MetricCard';
import Alert from './ui/Alert';
import PowerDispatchChart from './charts/PowerDispatchChart';
import BESSStateChart from './charts/BESSStateChart';
import WorkloadScheduleChart from './charts/WorkloadScheduleChart';
import CostBreakdownChart from './charts/CostBreakdownChart';

interface ResultsDisplayProps {
  solution: Solution;
  scenario: Scenario;
  warnings: string[];
}

export default function ResultsDisplay({ solution, scenario, warnings }: ResultsDisplayProps) {
  const [activeTab, setActiveTab] = useState<'summary' | 'dispatch' | 'bess' | 'workload' | 'data'>('summary');
  const summary = solution.summary;

  return (
    <div className="space-y-4">
      {/* Status and Warnings */}
      {warnings.length > 0 && (
        <Alert type="warning" title="Warnings">
          <ul className="list-disc list-inside">
            {warnings.map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
        </Alert>
      )}

      {summary.status === 'OPTIMAL' || summary.status === 'FEASIBLE' ? (
        <Alert type="success">
          Optimization completed in {summary.solveTime.toFixed(2)}s (Status: {summary.status})
        </Alert>
      ) : (
        <Alert type="error">
          Optimization failed: {summary.status}
        </Alert>
      )}

      {/* Tabs */}
      <div className="tabs">
        {[
          { id: 'summary', label: 'Summary' },
          { id: 'dispatch', label: 'Power Dispatch' },
          { id: 'bess', label: 'BESS' },
          { id: 'workload', label: 'Workload' },
          { id: 'data', label: 'Raw Data' },
        ].map(({ id, label }) => (
          <button
            key={id}
            className={`tab ${activeTab === id ? 'tab-active' : ''}`}
            onClick={() => setActiveTab(id as typeof activeTab)}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Summary Tab */}
      {activeTab === 'summary' && (
        <div className="space-y-6">
          {/* Key Metrics Grid */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <MetricCard
              label="Total Cost"
              value={`$${summary.totalCost.toFixed(0)}`}
            />
            <MetricCard
              label="Peak Demand"
              value={summary.peakGridDemand.toFixed(1)}
              unit="MW"
            />
            <MetricCard
              label="Total Energy"
              value={summary.totalEnergy.toFixed(1)}
              unit="MWh"
            />
            <MetricCard
              label="Availability"
              value={`${(summary.reliability.availability * 100).toFixed(2)}%`}
            />
          </div>

          {/* Cost Breakdown */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="card">
              <h3 className="card-header">Cost Breakdown</h3>
              <CostBreakdownChart summary={summary} />
            </div>

            <div className="card">
              <h3 className="card-header">Key Metrics</h3>
              <table className="data-table">
                <tbody>
                  <tr>
                    <td className="font-medium">Energy Cost</td>
                    <td className="text-right">${summary.energyCost.toFixed(2)}</td>
                  </tr>
                  <tr>
                    <td className="font-medium">Peak Demand Charge</td>
                    <td className="text-right">${summary.peakDemandCharge.toFixed(2)}</td>
                  </tr>
                  <tr>
                    <td className="font-medium">DR Revenue</td>
                    <td className="text-right text-green-600">-${summary.drRevenue.toFixed(2)}</td>
                  </tr>
                  {summary.carbonCost && summary.carbonCost > 0 && (
                    <tr>
                      <td className="font-medium">Carbon Cost</td>
                      <td className="text-right">${summary.carbonCost.toFixed(2)}</td>
                    </tr>
                  )}
                  <tr className="border-t-2">
                    <td className="font-bold">Total Cost</td>
                    <td className="text-right font-bold">${summary.totalCost.toFixed(2)}</td>
                  </tr>
                </tbody>
              </table>

              <h4 className="font-medium mt-6 mb-2">Reliability</h4>
              <table className="data-table">
                <tbody>
                  <tr>
                    <td>LOLP</td>
                    <td className="text-right">{(summary.reliability.lolp * 100).toFixed(4)}%</td>
                  </tr>
                  <tr>
                    <td>EENS</td>
                    <td className="text-right">{summary.reliability.eens.toFixed(4)} MWh</td>
                  </tr>
                  <tr>
                    <td>Reserve Margin</td>
                    <td className="text-right">{(summary.reliability.reserveMargin * 100).toFixed(1)}%</td>
                  </tr>
                  <tr>
                    <td>N-1 Compliant</td>
                    <td className="text-right">
                      <span className={`badge ${summary.reliability.n1Compliant ? 'badge-success' : 'badge-error'}`}>
                        {summary.reliability.n1Compliant ? 'Yes' : 'No'}
                      </span>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* Additional Metrics */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <MetricCard
              label="BESS Cycles"
              value={summary.bessCycles.toFixed(2)}
            />
            <MetricCard
              label="Solar Utilization"
              value={`${(summary.solarUtilization * 100).toFixed(1)}%`}
            />
            <MetricCard
              label="Workload Completion"
              value={`${(summary.workloadCompletionRate * 100).toFixed(0)}%`}
            />
            <MetricCard
              label="CO2 Emissions"
              value={summary.totalEmissions?.toFixed(0) || 0}
              unit="kg"
            />
          </div>
        </div>
      )}

      {/* Power Dispatch Tab */}
      {activeTab === 'dispatch' && (
        <div className="space-y-4">
          <PowerDispatchChart
            timeSeries={solution.timeSeries}
            prices={scenario.pricing.energyPrice}
          />

          <div className="card">
            <h3 className="card-header">Hourly Data</h3>
            <div className="overflow-x-auto max-h-96">
              <table className="data-table text-xs">
                <thead>
                  <tr>
                    <th>Hour</th>
                    <th>Grid Import</th>
                    <th>Solar</th>
                    <th>BESS Dis</th>
                    <th>Total Load</th>
                    <th>BESS Ch</th>
                    <th>Price</th>
                    <th>Cost</th>
                  </tr>
                </thead>
                <tbody>
                  {solution.timeSeries.map((ts) => (
                    <tr key={ts.t}>
                      <td>{ts.t}</td>
                      <td>{ts.gridImport.toFixed(2)}</td>
                      <td>{ts.solarGeneration.toFixed(2)}</td>
                      <td>{ts.bessDischarge.toFixed(2)}</td>
                      <td>{ts.totalITLoad.toFixed(2)}</td>
                      <td>{ts.bessCharge.toFixed(2)}</td>
                      <td>${scenario.pricing.energyPrice[ts.t]}</td>
                      <td>${ts.energyCost.toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* BESS Tab */}
      {activeTab === 'bess' && (
        <div className="space-y-4">
          <BESSStateChart timeSeries={solution.timeSeries} />

          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <MetricCard
              label="Total Charging"
              value={(solution.timeSeries.reduce((s, t) => s + t.bessCharge, 0) * scenario.horizon.slotDurationHours).toFixed(1)}
              unit="MWh"
            />
            <MetricCard
              label="Total Discharging"
              value={(solution.timeSeries.reduce((s, t) => s + t.bessDischarge, 0) * scenario.horizon.slotDurationHours).toFixed(1)}
              unit="MWh"
            />
            <MetricCard
              label="Cycles"
              value={summary.bessCycles.toFixed(2)}
            />
            <MetricCard
              label="Final SOC"
              value={`${(solution.timeSeries[solution.timeSeries.length - 1]?.bessSoc * 100 || 0).toFixed(1)}%`}
            />
          </div>
        </div>
      )}

      {/* Workload Tab */}
      {activeTab === 'workload' && (
        <div className="space-y-4">
          {solution.workloadSchedules.length > 0 ? (
            <>
              <WorkloadScheduleChart
                schedules={solution.workloadSchedules}
                horizon={scenario.horizon.numSlots}
              />

              <div className="card">
                <h3 className="card-header">Workload Schedule Details</h3>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Tranche</th>
                      <th>Start</th>
                      <th>End</th>
                      <th>Deadline</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {solution.workloadSchedules.map((ws) => {
                      const slots = ws.schedule.map((s) => s.slot);
                      const start = slots.length > 0 ? Math.min(...slots) : '-';
                      const end = slots.length > 0 ? Math.max(...slots) : '-';
                      return (
                        <tr key={ws.trancheId}>
                          <td className="font-medium">{ws.trancheId}</td>
                          <td>{start}</td>
                          <td>{end}</td>
                          <td>{ws.deadline}</td>
                          <td>
                            <span className={`badge ${ws.onTime ? 'badge-success' : 'badge-error'}`}>
                              {ws.onTime ? 'On Time' : 'Late'}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <Alert type="info">No flexible workload tranches in this scenario.</Alert>
          )}
        </div>
      )}

      {/* Raw Data Tab */}
      {activeTab === 'data' && (
        <div className="space-y-4">
          <div className="flex gap-2">
            <button
              className="btn btn-secondary"
              onClick={() => {
                const blob = new Blob([JSON.stringify(solution, null, 2)], { type: 'application/json' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `solution-${solution.scenarioId}.json`;
                a.click();
              }}
            >
              Export JSON
            </button>
            <button
              className="btn btn-secondary"
              onClick={() => {
                // Export time series as CSV
                const headers = ['t', 'gridImport', 'gridExport', 'totalITLoad', 'flexibleLoad', 'inflexibleLoad', 'bessCharge', 'bessDischarge', 'bessSoc', 'solarGeneration', 'solarCurtailment', 'energyCost', 'carbonEmissions'];
                const rows = solution.timeSeries.map((ts) =>
                  headers.map((h) => (ts as any)[h]).join(',')
                );
                const csv = [headers.join(','), ...rows].join('\n');
                const blob = new Blob([csv], { type: 'text/csv' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `timeseries-${solution.scenarioId}.csv`;
                a.click();
              }}
            >
              Export CSV
            </button>
          </div>

          <div className="json-viewer max-h-96 overflow-auto">
            <pre>{JSON.stringify(solution, null, 2)}</pre>
          </div>
        </div>
      )}
    </div>
  );
}
