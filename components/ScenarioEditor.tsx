'use client';

import { useState } from 'react';
import { Scenario, generateDemoScenario } from '@/lib/schema';

interface ScenarioEditorProps {
  scenario: Scenario;
  onChange: (scenario: Scenario) => void;
}

export default function ScenarioEditor({ scenario, onChange }: ScenarioEditorProps) {
  const [activeTab, setActiveTab] = useState<'basic' | 'bess' | 'workload' | 'pricing' | 'reliability' | 'json'>('basic');

  const updateScenario = (updates: Partial<Scenario>) => {
    onChange({ ...scenario, ...updates });
  };

  return (
    <div className="card">
      <div className="card-header">Scenario Configuration</div>

      {/* Tabs */}
      <div className="tabs mb-4">
        {[
          { id: 'basic', label: 'Basic' },
          { id: 'bess', label: 'BESS & Solar' },
          { id: 'workload', label: 'Workload' },
          { id: 'pricing', label: 'Pricing' },
          { id: 'reliability', label: 'Reliability' },
          { id: 'json', label: 'JSON' },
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

      {/* Basic Tab */}
      {activeTab === 'basic' && (
        <div className="space-y-4">
          <div className="input-group">
            <label className="input-label">Scenario Name</label>
            <input
              type="text"
              className="input-field"
              value={scenario.name}
              onChange={(e) => updateScenario({ name: e.target.value })}
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="input-group">
              <label className="input-label">Time Slots</label>
              <input
                type="number"
                className="input-field"
                value={scenario.horizon.numSlots}
                onChange={(e) =>
                  updateScenario({
                    horizon: { ...scenario.horizon, numSlots: parseInt(e.target.value) || 24 },
                  })
                }
                min={1}
                max={168}
              />
              <p className="input-help">Demo mode: max 168 slots (1 week)</p>
            </div>

            <div className="input-group">
              <label className="input-label">Slot Duration (hours)</label>
              <input
                type="number"
                className="input-field"
                value={scenario.horizon.slotDurationHours}
                onChange={(e) =>
                  updateScenario({
                    horizon: { ...scenario.horizon, slotDurationHours: parseFloat(e.target.value) || 1 },
                  })
                }
                step={0.25}
                min={0.25}
                max={24}
              />
            </div>
          </div>

          <div className="border-t pt-4 mt-4">
            <h4 className="font-medium mb-3">Data Center Site</h4>
            <div className="grid grid-cols-2 gap-4">
              <div className="input-group">
                <label className="input-label">Max IT Power (MW)</label>
                <input
                  type="number"
                  className="input-field"
                  value={scenario.sites[0]?.itLoad.pMax || 10}
                  onChange={(e) => {
                    const sites = [...scenario.sites];
                    if (sites[0]) {
                      sites[0] = {
                        ...sites[0],
                        itLoad: { ...sites[0].itLoad, pMax: parseFloat(e.target.value) || 10 },
                      };
                      updateScenario({ sites });
                    }
                  }}
                  step={1}
                  min={1}
                />
              </div>

              <div className="input-group">
                <label className="input-label">Idle Power (MW)</label>
                <input
                  type="number"
                  className="input-field"
                  value={scenario.sites[0]?.itLoad.pIdle || 2}
                  onChange={(e) => {
                    const sites = [...scenario.sites];
                    if (sites[0]) {
                      sites[0] = {
                        ...sites[0],
                        itLoad: { ...sites[0].itLoad, pIdle: parseFloat(e.target.value) || 2 },
                      };
                      updateScenario({ sites });
                    }
                  }}
                  step={0.5}
                  min={0}
                />
              </div>

              <div className="input-group">
                <label className="input-label">PUE</label>
                <input
                  type="number"
                  className="input-field"
                  value={scenario.sites[0]?.pue || 1.4}
                  onChange={(e) => {
                    const sites = [...scenario.sites];
                    if (sites[0]) {
                      sites[0] = { ...sites[0], pue: parseFloat(e.target.value) || 1.4 };
                      updateScenario({ sites });
                    }
                  }}
                  step={0.1}
                  min={1}
                  max={3}
                />
              </div>

              <div className="input-group">
                <label className="input-label">Max Capacity (MW)</label>
                <input
                  type="number"
                  className="input-field"
                  value={scenario.sites[0]?.maxCapacity || 15}
                  onChange={(e) => {
                    const sites = [...scenario.sites];
                    if (sites[0]) {
                      sites[0] = { ...sites[0], maxCapacity: parseFloat(e.target.value) || 15 };
                      updateScenario({ sites });
                    }
                  }}
                  step={1}
                  min={1}
                />
              </div>
            </div>
          </div>

          <div className="border-t pt-4 mt-4">
            <h4 className="font-medium mb-3">Grid Connection</h4>
            <div className="grid grid-cols-2 gap-4">
              <div className="input-group">
                <label className="input-label">Max Import (MW)</label>
                <input
                  type="number"
                  className="input-field"
                  value={scenario.grid.maxImport}
                  onChange={(e) =>
                    updateScenario({
                      grid: { ...scenario.grid, maxImport: parseFloat(e.target.value) || 10 },
                    })
                  }
                  step={1}
                  min={0}
                />
              </div>

              <div className="input-group">
                <label className="input-label">Max Export (MW)</label>
                <input
                  type="number"
                  className="input-field"
                  value={scenario.grid.maxExport}
                  onChange={(e) =>
                    updateScenario({
                      grid: { ...scenario.grid, maxExport: parseFloat(e.target.value) || 0 },
                    })
                  }
                  step={1}
                  min={0}
                />
              </div>

              <div className="input-group">
                <label className="input-label">Ramp Rate (fraction/hour)</label>
                <input
                  type="number"
                  className="input-field"
                  value={scenario.grid.rampRate}
                  onChange={(e) =>
                    updateScenario({
                      grid: { ...scenario.grid, rampRate: parseFloat(e.target.value) || 0.5 },
                    })
                  }
                  step={0.1}
                  min={0.1}
                  max={2}
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* BESS & Solar Tab */}
      {activeTab === 'bess' && (
        <div className="space-y-4">
          <h4 className="font-medium">Battery Energy Storage System</h4>
          <div className="grid grid-cols-2 gap-4">
            <div className="input-group">
              <label className="input-label">Energy Capacity (MWh)</label>
              <input
                type="number"
                className="input-field"
                value={scenario.bess[0]?.energyCapacity || 0}
                onChange={(e) => {
                  const bess = [...scenario.bess];
                  if (bess[0]) {
                    bess[0] = { ...bess[0], energyCapacity: parseFloat(e.target.value) || 0 };
                    updateScenario({ bess });
                  }
                }}
                step={1}
                min={0}
              />
            </div>

            <div className="input-group">
              <label className="input-label">Power Rating (MW)</label>
              <input
                type="number"
                className="input-field"
                value={scenario.bess[0]?.powerRating || 0}
                onChange={(e) => {
                  const bess = [...scenario.bess];
                  if (bess[0]) {
                    bess[0] = { ...bess[0], powerRating: parseFloat(e.target.value) || 0 };
                    updateScenario({ bess });
                  }
                }}
                step={0.5}
                min={0}
              />
            </div>

            <div className="input-group">
              <label className="input-label">Min SOC</label>
              <input
                type="number"
                className="input-field"
                value={scenario.bess[0]?.minSoc || 0.1}
                onChange={(e) => {
                  const bess = [...scenario.bess];
                  if (bess[0]) {
                    bess[0] = { ...bess[0], minSoc: parseFloat(e.target.value) || 0.1 };
                    updateScenario({ bess });
                  }
                }}
                step={0.05}
                min={0}
                max={1}
              />
            </div>

            <div className="input-group">
              <label className="input-label">Max SOC</label>
              <input
                type="number"
                className="input-field"
                value={scenario.bess[0]?.maxSoc || 0.9}
                onChange={(e) => {
                  const bess = [...scenario.bess];
                  if (bess[0]) {
                    bess[0] = { ...bess[0], maxSoc: parseFloat(e.target.value) || 0.9 };
                    updateScenario({ bess });
                  }
                }}
                step={0.05}
                min={0}
                max={1}
              />
            </div>

            <div className="input-group">
              <label className="input-label">Charge Efficiency</label>
              <input
                type="number"
                className="input-field"
                value={scenario.bess[0]?.chargeEfficiency || 0.92}
                onChange={(e) => {
                  const bess = [...scenario.bess];
                  if (bess[0]) {
                    bess[0] = { ...bess[0], chargeEfficiency: parseFloat(e.target.value) || 0.92 };
                    updateScenario({ bess });
                  }
                }}
                step={0.01}
                min={0.5}
                max={1}
              />
            </div>

            <div className="input-group">
              <label className="input-label">Discharge Efficiency</label>
              <input
                type="number"
                className="input-field"
                value={scenario.bess[0]?.dischargeEfficiency || 0.92}
                onChange={(e) => {
                  const bess = [...scenario.bess];
                  if (bess[0]) {
                    bess[0] = { ...bess[0], dischargeEfficiency: parseFloat(e.target.value) || 0.92 };
                    updateScenario({ bess });
                  }
                }}
                step={0.01}
                min={0.5}
                max={1}
              />
            </div>
          </div>

          <div className="border-t pt-4 mt-4">
            <h4 className="font-medium mb-3">Solar Generation</h4>
            <div className="grid grid-cols-2 gap-4">
              <div className="input-group">
                <label className="input-label">Solar Capacity (MW)</label>
                <input
                  type="number"
                  className="input-field"
                  value={scenario.solar[0]?.capacity || 0}
                  onChange={(e) => {
                    const solar = [...scenario.solar];
                    if (solar[0]) {
                      solar[0] = { ...solar[0], capacity: parseFloat(e.target.value) || 0 };
                      updateScenario({ solar });
                    }
                  }}
                  step={1}
                  min={0}
                />
              </div>

              <div className="input-group">
                <label className="input-label">Curtailment Cost ($/MWh)</label>
                <input
                  type="number"
                  className="input-field"
                  value={scenario.solar[0]?.curtailmentCost || 0}
                  onChange={(e) => {
                    const solar = [...scenario.solar];
                    if (solar[0]) {
                      solar[0] = { ...solar[0], curtailmentCost: parseFloat(e.target.value) || 0 };
                      updateScenario({ solar });
                    }
                  }}
                  step={1}
                  min={0}
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Workload Tab */}
      {activeTab === 'workload' && (
        <div className="space-y-4">
          <h4 className="font-medium">Flexible Workload Tranches</h4>
          <p className="text-sm text-gray-500 mb-4">
            Configure deadline-aware workloads based on the age-bucket queue model.
          </p>

          {scenario.workload.tranches.map((tranche, idx) => (
            <div key={tranche.id} className="border rounded-lg p-4 bg-gray-50">
              <div className="flex justify-between items-center mb-3">
                <h5 className="font-medium">{tranche.id}</h5>
                <button
                  className="text-red-600 text-sm hover:underline"
                  onClick={() => {
                    const tranches = scenario.workload.tranches.filter((_, i) => i !== idx);
                    updateScenario({
                      workload: { ...scenario.workload, tranches },
                    });
                  }}
                >
                  Remove
                </button>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="input-group">
                  <label className="input-label">Arrival Slot</label>
                  <input
                    type="number"
                    className="input-field"
                    value={tranche.arrivalSlot}
                    onChange={(e) => {
                      const tranches = [...scenario.workload.tranches];
                      tranches[idx] = { ...tranches[idx], arrivalSlot: parseInt(e.target.value) || 0 };
                      updateScenario({ workload: { ...scenario.workload, tranches } });
                    }}
                    min={0}
                  />
                </div>
                <div className="input-group">
                  <label className="input-label">Compute Demand (CPU-hrs)</label>
                  <input
                    type="number"
                    className="input-field"
                    value={tranche.computeDemand}
                    onChange={(e) => {
                      const tranches = [...scenario.workload.tranches];
                      tranches[idx] = { ...tranches[idx], computeDemand: parseFloat(e.target.value) || 0 };
                      updateScenario({ workload: { ...scenario.workload, tranches } });
                    }}
                    min={0}
                  />
                </div>
                <div className="input-group">
                  <label className="input-label">Deadline (slots)</label>
                  <input
                    type="number"
                    className="input-field"
                    value={tranche.deadlineSlots}
                    onChange={(e) => {
                      const tranches = [...scenario.workload.tranches];
                      tranches[idx] = { ...tranches[idx], deadlineSlots: parseInt(e.target.value) || 1 };
                      updateScenario({ workload: { ...scenario.workload, tranches } });
                    }}
                    min={1}
                  />
                </div>
                <div className="input-group">
                  <label className="input-label">Flex Tier</label>
                  <select
                    className="input-field"
                    value={tranche.flexTier}
                    onChange={(e) => {
                      const tranches = [...scenario.workload.tranches];
                      tranches[idx] = { ...tranches[idx], flexTier: e.target.value as any };
                      updateScenario({ workload: { ...scenario.workload, tranches } });
                    }}
                  >
                    <option value="FLEX_0">FLEX_0 (0% reduction)</option>
                    <option value="FLEX_1">FLEX_1 (up to 10%)</option>
                    <option value="FLEX_2">FLEX_2 (up to 25%)</option>
                    <option value="FLEX_3">FLEX_3 (up to 50%)</option>
                  </select>
                </div>
              </div>
            </div>
          ))}

          <button
            className="btn btn-secondary"
            onClick={() => {
              const newTranche = {
                id: `batch-${scenario.workload.tranches.length + 1}`,
                arrivalSlot: 0,
                computeDemand: 10,
                deadlineSlots: 6,
                flexTier: 'FLEX_2' as const,
                priority: 5,
              };
              updateScenario({
                workload: {
                  ...scenario.workload,
                  tranches: [...scenario.workload.tranches, newTranche],
                },
              });
            }}
          >
            + Add Tranche
          </button>
        </div>
      )}

      {/* Pricing Tab */}
      {activeTab === 'pricing' && (
        <div className="space-y-4">
          <div className="input-group">
            <label className="input-label">Peak Demand Charge ($/MW)</label>
            <input
              type="number"
              className="input-field"
              value={scenario.pricing.peakDemandCharge}
              onChange={(e) =>
                updateScenario({
                  pricing: { ...scenario.pricing, peakDemandCharge: parseFloat(e.target.value) || 0 },
                })
              }
              step={1}
              min={0}
            />
          </div>

          <div className="input-group">
            <label className="input-label">DR Incentive ($/MWh)</label>
            <input
              type="number"
              className="input-field"
              value={scenario.pricing.drIncentive}
              onChange={(e) =>
                updateScenario({
                  pricing: { ...scenario.pricing, drIncentive: parseFloat(e.target.value) || 0 },
                })
              }
              step={10}
              min={0}
            />
          </div>

          <div className="input-group">
            <label className="input-label">Carbon Price ($/tCO2)</label>
            <input
              type="number"
              className="input-field"
              value={scenario.carbon?.carbonPrice || 0}
              onChange={(e) =>
                updateScenario({
                  carbon: {
                    carbonIntensity: scenario.carbon?.carbonIntensity || Array(scenario.horizon.numSlots).fill(400),
                    carbonPrice: parseFloat(e.target.value) || 0,
                  },
                })
              }
              step={5}
              min={0}
            />
          </div>

          <div className="border-t pt-4 mt-4">
            <h4 className="font-medium mb-3">Energy Prices ($/MWh)</h4>
            <p className="text-sm text-gray-500 mb-2">
              Edit hourly prices (comma-separated) or use preset profiles.
            </p>
            <div className="flex gap-2 mb-3">
              <button
                className="btn btn-secondary text-sm"
                onClick={() => {
                  // TOU pricing
                  const prices = Array.from({ length: scenario.horizon.numSlots }, (_, t) => {
                    if (t % 24 >= 14 && t % 24 <= 19) return 150;
                    if ((t % 24 >= 7 && t % 24 < 14) || (t % 24 > 19 && t % 24 <= 22)) return 80;
                    return 40;
                  });
                  updateScenario({ pricing: { ...scenario.pricing, energyPrice: prices } });
                }}
              >
                TOU Profile
              </button>
              <button
                className="btn btn-secondary text-sm"
                onClick={() => {
                  // Flat pricing
                  const prices = Array(scenario.horizon.numSlots).fill(75);
                  updateScenario({ pricing: { ...scenario.pricing, energyPrice: prices } });
                }}
              >
                Flat $75/MWh
              </button>
            </div>
            <textarea
              className="input-field font-mono text-sm"
              rows={4}
              value={scenario.pricing.energyPrice.join(', ')}
              onChange={(e) => {
                const prices = e.target.value.split(',').map((v) => parseFloat(v.trim()) || 0);
                if (prices.length === scenario.horizon.numSlots) {
                  updateScenario({ pricing: { ...scenario.pricing, energyPrice: prices } });
                }
              }}
            />
          </div>
        </div>
      )}

      {/* Reliability Tab */}
      {activeTab === 'reliability' && (
        <div className="space-y-4">
          <div className="flex items-center gap-3 mb-4">
            <input
              type="checkbox"
              id="n1"
              checked={scenario.reliability.enableN1Contingency}
              onChange={(e) =>
                updateScenario({
                  reliability: { ...scenario.reliability, enableN1Contingency: e.target.checked },
                })
              }
            />
            <label htmlFor="n1" className="text-sm">
              Enable N-1 Contingency Reserve
            </label>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="input-group">
              <label className="input-label">Reserve Fraction</label>
              <input
                type="number"
                className="input-field"
                value={scenario.reliability.contingencyReserveFraction}
                onChange={(e) =>
                  updateScenario({
                    reliability: {
                      ...scenario.reliability,
                      contingencyReserveFraction: parseFloat(e.target.value) || 0.15,
                    },
                  })
                }
                step={0.05}
                min={0}
                max={0.5}
              />
            </div>

            <div className="input-group">
              <label className="input-label">Max LOLP</label>
              <input
                type="number"
                className="input-field"
                value={scenario.reliability.maxLOLP}
                onChange={(e) =>
                  updateScenario({
                    reliability: { ...scenario.reliability, maxLOLP: parseFloat(e.target.value) || 0.001 },
                  })
                }
                step={0.0001}
                min={0}
                max={0.1}
              />
            </div>

            <div className="input-group">
              <label className="input-label">Max EENS (MWh)</label>
              <input
                type="number"
                className="input-field"
                value={scenario.reliability.maxEENS}
                onChange={(e) =>
                  updateScenario({
                    reliability: { ...scenario.reliability, maxEENS: parseFloat(e.target.value) || 1 },
                  })
                }
                step={0.1}
                min={0}
              />
            </div>

            <div className="input-group">
              <label className="input-label">UPS Reserve (hours)</label>
              <input
                type="number"
                className="input-field"
                value={scenario.reliability.upsReserveHours}
                onChange={(e) =>
                  updateScenario({
                    reliability: {
                      ...scenario.reliability,
                      upsReserveHours: parseFloat(e.target.value) || 0.25,
                    },
                  })
                }
                step={0.25}
                min={0}
                max={4}
              />
            </div>
          </div>
        </div>
      )}

      {/* JSON Tab */}
      {activeTab === 'json' && (
        <div className="space-y-4">
          <div className="flex gap-2 mb-3">
            <button
              className="btn btn-secondary text-sm"
              onClick={() => {
                const blob = new Blob([JSON.stringify(scenario, null, 2)], { type: 'application/json' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `scenario-${scenario.id}.json`;
                a.click();
              }}
            >
              Export JSON
            </button>
            <label className="btn btn-secondary text-sm cursor-pointer">
              Import JSON
              <input
                type="file"
                accept=".json"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    const reader = new FileReader();
                    reader.onload = (evt) => {
                      try {
                        const data = JSON.parse(evt.target?.result as string);
                        onChange(data);
                      } catch (err) {
                        alert('Invalid JSON file');
                      }
                    };
                    reader.readAsText(file);
                  }
                }}
              />
            </label>
          </div>
          <textarea
            className="input-field font-mono text-xs"
            rows={20}
            value={JSON.stringify(scenario, null, 2)}
            onChange={(e) => {
              try {
                const data = JSON.parse(e.target.value);
                onChange(data);
              } catch {
                // Invalid JSON, ignore
              }
            }}
          />
        </div>
      )}
    </div>
  );
}
