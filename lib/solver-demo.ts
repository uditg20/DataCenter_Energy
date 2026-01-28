/**
 * Demo Mode Solver - TypeScript Implementation
 *
 * This is a simplified solver for Vercel serverless deployment.
 * It uses a greedy/heuristic approach that approximates the MILP solution
 * for small scenarios (Demo Mode).
 *
 * For full MILP optimization, use Heavy Mode with the Python solver.
 *
 * LIMITATIONS (clearly stated):
 * - No true MILP optimization (uses greedy heuristics)
 * - Maximum 168 time slots (1 week)
 * - Maximum 10 workload tranches
 * - Simplified BESS dispatch (rule-based)
 * - No thermal constraints
 */

import { Scenario, Solution, SolutionSummary, TimeSlotSolution, WorkloadSchedule } from './schema';

export interface DemoSolverResult {
  success: boolean;
  solution?: Solution;
  error?: string;
  warnings: string[];
}

const DEMO_LIMITS = {
  maxSlots: 168,
  maxTranches: 10,
  maxSolveTimeMs: 30000,
};

/**
 * Demo solver using greedy heuristics
 */
export function solveDemoMode(scenario: Scenario): DemoSolverResult {
  const startTime = Date.now();
  const warnings: string[] = [];

  // Validate demo mode limits
  if (scenario.horizon.numSlots > DEMO_LIMITS.maxSlots) {
    return {
      success: false,
      error: `Demo mode limited to ${DEMO_LIMITS.maxSlots} time slots. Use Heavy Mode for larger horizons.`,
      warnings: [],
    };
  }

  if (scenario.workload.tranches.length > DEMO_LIMITS.maxTranches) {
    return {
      success: false,
      error: `Demo mode limited to ${DEMO_LIMITS.maxTranches} tranches. Use Heavy Mode for more.`,
      warnings: [],
    };
  }

  warnings.push(
    'Demo Mode: Using heuristic solver (not full MILP). ' +
    'Results are approximate. Use Heavy Mode for rigorous optimization.'
  );

  const T = scenario.horizon.numSlots;
  const dt = scenario.horizon.slotDurationHours;
  const site = scenario.sites[0];
  const pue = site.pue;

  // Initialize solution arrays
  const timeSeries: TimeSlotSolution[] = [];
  const workloadSchedules: WorkloadSchedule[] = [];

  // State tracking
  let bessSOC = scenario.bess.length > 0
    ? scenario.bess[0].initialSoc * scenario.bess[0].energyCapacity
    : 0;
  const bessConfig = scenario.bess[0] || null;

  // Calculate baseline inflexible load
  const inflexLoad = scenario.workload.inflexibleLoad;

  // Schedule workloads using earliest-deadline-first heuristic
  const trancheSchedules: Map<string, { slot: number; util: number }[]> = new Map();
  const slotUtilization: number[] = new Array(T).fill(0);

  // Sort tranches by deadline (earliest first)
  const sortedTranches = [...scenario.workload.tranches].sort((a, b) => {
    const deadlineA = a.arrivalSlot + a.deadlineSlots;
    const deadlineB = b.arrivalSlot + b.deadlineSlots;
    return deadlineA - deadlineB;
  });

  for (const tranche of sortedTranches) {
    const schedule: { slot: number; utilization: number }[] = [];
    let remainingDemand = tranche.computeDemand;
    const deadline = tranche.arrivalSlot + tranche.deadlineSlots;

    // Try to schedule in slots with lowest price first (within window)
    const windowSlots = [];
    for (let s = tranche.arrivalSlot; s < Math.min(deadline, T); s++) {
      windowSlots.push({
        slot: s,
        price: scenario.pricing.energyPrice[s],
        availUtil: scenario.workload.maxUtilization - slotUtilization[s],
      });
    }

    // Sort by price (prefer cheaper slots)
    windowSlots.sort((a, b) => a.price - b.price);

    for (const ws of windowSlots) {
      if (remainingDemand <= 0) break;
      if (ws.availUtil <= 0) continue;

      const util = Math.min(ws.availUtil, remainingDemand / dt);
      if (util > 0.001) {
        schedule.push({ slot: ws.slot, utilization: util });
        slotUtilization[ws.slot] += util;
        remainingDemand -= util * dt;
      }
    }

    trancheSchedules.set(tranche.id, schedule);

    const completionSlot = schedule.length > 0
      ? Math.max(...schedule.map(s => s.slot))
      : tranche.arrivalSlot;

    workloadSchedules.push({
      trancheId: tranche.id,
      schedule,
      completionSlot,
      deadline,
      onTime: completionSlot < deadline,
    });
  }

  // Calculate flexible load from schedules
  const flexLoad: number[] = new Array(T).fill(0);
  for (const [, schedule] of trancheSchedules) {
    for (const { slot, utilization } of schedule) {
      flexLoad[slot] += (site.itLoad.pMax - site.itLoad.pIdle) * utilization;
    }
  }

  // Simulate each time slot
  let totalEnergyCost = 0;
  let totalEmissions = 0;
  let peakDemand = 0;
  let totalCurtailment = 0;
  let totalDRReduction = 0;
  let totalBESSCharge = 0;
  let totalBESSDischarge = 0;

  for (let t = 0; t < T; t++) {
    // Calculate total IT load
    const itLoad = inflexLoad[t] + flexLoad[t];
    const totalLoad = itLoad * pue;

    // Solar generation
    let solarGen = 0;
    let solarCurt = 0;
    for (const solar of scenario.solar) {
      const avail = solar.capacity * solar.profile[t];
      solarGen += avail;
    }

    // BESS dispatch (rule-based: charge when cheap, discharge when expensive)
    let bessCharge = 0;
    let bessDischarge = 0;
    if (bessConfig) {
      const avgPrice = scenario.pricing.energyPrice.reduce((a, b) => a + b, 0) / T;
      const currentPrice = scenario.pricing.energyPrice[t];

      const maxCharge = Math.min(
        bessConfig.powerRating,
        (bessConfig.maxSoc * bessConfig.energyCapacity - bessSOC) / (dt * bessConfig.chargeEfficiency)
      );
      const maxDischarge = Math.min(
        bessConfig.powerRating,
        (bessSOC - bessConfig.minSoc * bessConfig.energyCapacity) * bessConfig.dischargeEfficiency / dt
      );

      // Charge when price is low, discharge when high
      if (currentPrice < avgPrice * 0.7 && solarGen > totalLoad * 0.5) {
        bessCharge = Math.min(maxCharge, solarGen - totalLoad * 0.5);
      } else if (currentPrice > avgPrice * 1.3) {
        bessDischarge = Math.min(maxDischarge, totalLoad * 0.3);
      }

      // Update SOC
      bessSOC += bessCharge * bessConfig.chargeEfficiency * dt;
      bessSOC -= bessDischarge / bessConfig.dischargeEfficiency * dt;
      bessSOC = Math.max(bessConfig.minSoc * bessConfig.energyCapacity,
        Math.min(bessConfig.maxSoc * bessConfig.energyCapacity, bessSOC));

      totalBESSCharge += bessCharge * dt;
      totalBESSDischarge += bessDischarge * dt;
    }

    // Grid import (power balance)
    const netLoad = totalLoad + bessCharge - solarGen - bessDischarge;
    const gridImport = Math.max(0, Math.min(scenario.grid.maxImport, netLoad));
    const gridExport = Math.max(0, Math.min(scenario.grid.maxExport, -netLoad));

    // Curtailment (excess solar)
    if (solarGen > totalLoad + bessCharge + gridExport) {
      solarCurt = solarGen - totalLoad - bessCharge - gridExport;
      solarGen -= solarCurt;
    }

    // Check DR events
    let drReduction = 0;
    for (const dr of scenario.drEvents) {
      if (t >= dr.startSlot && t < dr.endSlot) {
        const baseline = inflexLoad[t] * pue;
        const target = baseline * (1 - dr.targetReduction);
        if (totalLoad < target) {
          drReduction = baseline - totalLoad;
        }
      }
    }

    // Calculate costs
    const energyCost = gridImport * scenario.pricing.energyPrice[t] * dt;
    totalEnergyCost += energyCost;

    // Emissions
    let emissions = 0;
    if (scenario.carbon) {
      emissions = gridImport * scenario.carbon.carbonIntensity[t] / 1000 * dt; // kg CO2
      totalEmissions += emissions;
    }

    // Track peak
    peakDemand = Math.max(peakDemand, gridImport);
    totalCurtailment += solarCurt * dt;
    totalDRReduction += drReduction * dt;

    timeSeries.push({
      t,
      gridImport,
      gridExport,
      totalITLoad: totalLoad,
      flexibleLoad: flexLoad[t],
      inflexibleLoad: inflexLoad[t],
      bessCharge,
      bessDischarge,
      bessSoc: bessConfig ? bessSOC / bessConfig.energyCapacity : 0,
      solarGeneration: solarGen,
      solarCurtailment: solarCurt,
      energyCost,
      carbonEmissions: emissions,
      drReduction,
    });
  }

  // Calculate summary metrics
  const peakCharge = peakDemand * scenario.pricing.peakDemandCharge;
  const drRevenue = totalDRReduction * scenario.pricing.drIncentive;
  const totalCost = totalEnergyCost + peakCharge - drRevenue;

  const carbonCost = scenario.carbon
    ? totalEmissions * scenario.carbon.carbonPrice / 1000
    : 0;

  const totalSolarAvail = scenario.solar.reduce(
    (sum, s) => sum + s.capacity * s.profile.reduce((a, b) => a + b, 0) * dt,
    0
  );
  const solarUtil = totalSolarAvail > 0
    ? (totalSolarAvail - totalCurtailment) / totalSolarAvail
    : 0;

  const bessCapacity = scenario.bess.reduce((sum, b) => sum + b.energyCapacity, 0);
  const bessCycles = bessCapacity > 0
    ? (totalBESSCharge + totalBESSDischarge) / (2 * bessCapacity)
    : 0;

  const completionRate = workloadSchedules.length > 0
    ? workloadSchedules.filter(ws => ws.onTime).length / workloadSchedules.length
    : 1;

  // Reliability metrics (simplified)
  const reserveMargins = timeSeries.map(ts => {
    const gridHeadroom = scenario.grid.maxImport - ts.gridImport;
    const bessHeadroom = bessConfig ? bessConfig.powerRating - ts.bessDischarge : 0;
    return (gridHeadroom + bessHeadroom) / Math.max(ts.totalITLoad, 0.01);
  });

  const lolp = reserveMargins.filter(m => m < scenario.reliability.contingencyReserveFraction).length / T;

  const summary: SolutionSummary = {
    status: 'FEASIBLE' as const,
    solveTime: (Date.now() - startTime) / 1000,
    mipGap: undefined,
    totalCost,
    energyCost: totalEnergyCost,
    peakDemandCharge: peakCharge,
    drRevenue,
    carbonCost,
    peakGridDemand: peakDemand,
    avgGridDemand: timeSeries.reduce((sum, ts) => sum + ts.gridImport, 0) / T,
    totalEnergy: timeSeries.reduce((sum, ts) => sum + ts.gridImport * dt, 0),
    bessCycles,
    bessUtilization: bessCapacity > 0 ? (totalBESSCharge + totalBESSDischarge) / (bessCapacity * 2) : 0,
    solarUtilization: solarUtil,
    totalCurtailment,
    workloadCompletionRate: completionRate,
    avgDelay: 0,
    reliability: {
      lolp,
      eens: 0,
      reserveMargin: reserveMargins.reduce((a, b) => a + b, 0) / T,
      n1Compliant: lolp === 0,
      availability: 1 - lolp,
    },
    totalEmissions,
  };

  const solution: Solution = {
    scenarioId: scenario.id,
    timestamp: new Date().toISOString(),
    summary,
    timeSeries,
    workloadSchedules,
  };

  return {
    success: true,
    solution,
    warnings,
  };
}

/**
 * Generate Pareto frontier using demo solver
 */
export function generateDemoPareto(
  scenario: Scenario,
  numPoints: number = 5
): { success: boolean; points: { cost: number; reliability: number; solution: Solution }[]; warnings: string[] } {
  const warnings: string[] = [
    'Demo Mode Pareto: Using heuristic approximation. Results are indicative only.',
  ];

  const points: { cost: number; reliability: number; solution: Solution }[] = [];

  // Vary reliability by adjusting reserve requirements
  const reliabilityTargets = [];
  for (let i = 0; i < numPoints; i++) {
    reliabilityTargets.push(0.99 + (0.0099 - 0.0) * i / (numPoints - 1));
  }

  for (const relTarget of reliabilityTargets) {
    // Modify scenario with different reliability constraints
    const modScenario = {
      ...scenario,
      reliability: {
        ...scenario.reliability,
        contingencyReserveFraction: 0.1 + (relTarget - 0.99) * 2, // Higher reserve for higher reliability
      },
    };

    const result = solveDemoMode(modScenario);
    if (result.success && result.solution) {
      points.push({
        cost: result.solution.summary.totalCost,
        reliability: result.solution.summary.reliability.availability,
        solution: result.solution,
      });
    }
  }

  return { success: true, points, warnings };
}
