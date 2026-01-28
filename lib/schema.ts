/**
 * Data Center + BESS + Grid-Interactive Compute Sizing & Dispatch Optimizer
 * Comprehensive Zod Schema and TypeScript Types
 *
 * Based on:
 * - arXiv:2511.08759v1 (Spatial Data Center Workload Redistribution)
 * - arXiv:2507.00909v1 (Emerald Conductor - AI Data Centers as Grid-Interactive Assets)
 */

import { z } from 'zod';

// ============================================================================
// ENUMS AND CONSTANTS
// ============================================================================

export const FlexibilityTier = z.enum(['FLEX_0', 'FLEX_1', 'FLEX_2', 'FLEX_3']);
export type FlexibilityTier = z.infer<typeof FlexibilityTier>;

export const LoadType = z.enum(['CRITICAL', 'FLEXIBLE', 'CURTAILABLE']);
export type LoadType = z.infer<typeof LoadType>;

export const SolverMode = z.enum(['DEMO', 'HEAVY']);
export type SolverMode = z.infer<typeof SolverMode>;

export const SolverStatus = z.enum([
  'OPTIMAL',
  'FEASIBLE',
  'INFEASIBLE',
  'UNBOUNDED',
  'TIME_LIMIT',
  'ERROR'
]);
export type SolverStatus = z.infer<typeof SolverStatus>;

// Flexibility tier performance reduction limits (from Emerald paper)
export const FLEX_TIER_LIMITS = {
  FLEX_0: { maxReduction: 0.0, maxDuration: 0 },      // Strict SLA
  FLEX_1: { maxReduction: 0.10, maxDuration: 6 },     // Up to 10%, 3-6 hours
  FLEX_2: { maxReduction: 0.25, maxDuration: 12 },    // Up to 25%
  FLEX_3: { maxReduction: 0.50, maxDuration: 24 },    // Up to 50%
} as const;

// ============================================================================
// TIME SERIES DATA SCHEMAS
// ============================================================================

export const TimeSeriesPoint = z.object({
  t: z.number().int().nonnegative().describe('Time slot index (0-indexed)'),
  value: z.number().describe('Value at time t'),
});
export type TimeSeriesPoint = z.infer<typeof TimeSeriesPoint>;

export const PriceProfile = z.object({
  energyPrice: z.array(z.number()).describe('Energy price $/MWh per time slot'),
  peakDemandCharge: z.number().nonnegative().describe('Peak demand charge $/MW/month'),
  drIncentive: z.number().nonnegative().default(0).describe('Demand response incentive $/MWh'),
}).describe('Electricity pricing profile');
export type PriceProfile = z.infer<typeof PriceProfile>;

export const CarbonProfile = z.object({
  carbonIntensity: z.array(z.number().nonnegative()).describe('Grid carbon intensity gCO2/kWh per time slot'),
  carbonPrice: z.number().nonnegative().default(0).describe('Carbon price $/tCO2'),
}).describe('Carbon/emissions profile');
export type CarbonProfile = z.infer<typeof CarbonProfile>;

// ============================================================================
// WORKLOAD SCHEMAS (Age-Bucket Queue Model)
// ============================================================================

export const WorkloadTranche = z.object({
  id: z.string().describe('Unique tranche identifier'),
  arrivalSlot: z.number().int().nonnegative().describe('Time slot when workload arrives'),
  computeDemand: z.number().positive().describe('Total compute demand (CPU-hours or GPU-hours)'),
  deadlineSlots: z.number().int().positive().describe('Maximum delay tolerance D_k in time slots'),
  flexTier: FlexibilityTier.describe('Flexibility tier classification'),
  priority: z.number().int().min(1).max(10).default(5).describe('Priority level 1-10 (10=highest)'),
}).describe('Single workload tranche with deadline');
export type WorkloadTranche = z.infer<typeof WorkloadTranche>;

export const WorkloadProfile = z.object({
  inflexibleLoad: z.array(z.number().nonnegative()).describe('Inflexible baseline IT load (MW) per slot'),
  tranches: z.array(WorkloadTranche).describe('Flexible workload tranches with deadlines'),
  maxUtilization: z.number().min(0).max(1).default(0.95).describe('Maximum CPU/GPU utilization u_max'),
}).describe('Complete workload profile with inflexible + flexible components');
export type WorkloadProfile = z.infer<typeof WorkloadProfile>;

// ============================================================================
// IT INFRASTRUCTURE SCHEMAS
// ============================================================================

export const ITLoadModel = z.object({
  pIdle: z.number().nonnegative().describe('Idle power consumption (MW)'),
  pMax: z.number().positive().describe('Maximum IT power at full utilization (MW)'),
  utilizationExponent: z.number().positive().default(1.32).describe('Power-utilization exponent (typical 1.32)'),
}).describe('IT power model: P_IT = P_idle + (P_max - P_idle) * u^exponent');
export type ITLoadModel = z.infer<typeof ITLoadModel>;

export const DataCenterSite = z.object({
  id: z.string().describe('Site identifier'),
  name: z.string().describe('Site name'),
  location: z.object({
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180),
  }).optional(),
  itLoad: ITLoadModel,
  pue: z.number().min(1.0).max(3.0).default(1.4).describe('Power Usage Effectiveness'),
  maxCapacity: z.number().positive().describe('Maximum facility power capacity (MW)'),
  minLoad: z.number().nonnegative().default(0).describe('Minimum load constraint (MW)'),
  transferability: z.number().min(0).max(1).default(0.3).describe('Max transferable workload ratio β'),
}).describe('Data center site configuration');
export type DataCenterSite = z.infer<typeof DataCenterSite>;

// ============================================================================
// BESS (Battery Energy Storage System) SCHEMAS
// ============================================================================

export const BESSConfig = z.object({
  id: z.string().describe('Battery system identifier'),
  name: z.string().default('Primary BESS'),
  energyCapacity: z.number().positive().describe('Energy capacity E_max (MWh)'),
  powerRating: z.number().positive().describe('Max charge/discharge power P_max (MW)'),
  minSoc: z.number().min(0).max(1).default(0.1).describe('Minimum state of charge'),
  maxSoc: z.number().min(0).max(1).default(0.9).describe('Maximum state of charge'),
  initialSoc: z.number().min(0).max(1).default(0.5).describe('Initial state of charge'),
  chargeEfficiency: z.number().min(0).max(1).default(0.92).describe('Charging efficiency η_ch'),
  dischargeEfficiency: z.number().min(0).max(1).default(0.92).describe('Discharging efficiency η_dis'),
  selfDischargeRate: z.number().min(0).max(0.1).default(0.0001).describe('Self-discharge rate per hour'),
  cycleDepthCost: z.number().nonnegative().default(0).describe('Degradation cost per cycle depth $/MWh'),
  requireCyclicBalance: z.boolean().default(true).describe('Require SOC return to initial at horizon end'),
}).describe('Battery energy storage system configuration');
export type BESSConfig = z.infer<typeof BESSConfig>;

// ============================================================================
// RENEWABLE GENERATION SCHEMAS
// ============================================================================

export const SolarConfig = z.object({
  id: z.string().describe('Solar array identifier'),
  capacity: z.number().positive().describe('Installed capacity (MW)'),
  profile: z.array(z.number().min(0).max(1)).describe('Normalized generation profile per time slot'),
  curtailmentCost: z.number().nonnegative().default(0).describe('Cost of curtailing solar $/MWh'),
}).describe('On-site solar generation');
export type SolarConfig = z.infer<typeof SolarConfig>;

// ============================================================================
// GRID INTERACTION SCHEMAS
// ============================================================================

export const GridConfig = z.object({
  maxImport: z.number().positive().describe('Maximum grid import power (MW)'),
  maxExport: z.number().nonnegative().default(0).describe('Maximum grid export power (MW)'),
  rampRate: z.number().positive().default(1.0).describe('Max ramp rate γ_ramp (fraction of peak/hour)'),
  connectionCost: z.number().nonnegative().default(0).describe('Fixed grid connection cost $/hour'),
}).describe('Grid connection parameters');
export type GridConfig = z.infer<typeof GridConfig>;

export const DemandResponseEvent = z.object({
  id: z.string(),
  startSlot: z.number().int().nonnegative(),
  endSlot: z.number().int().nonnegative(),
  targetReduction: z.number().min(0).max(1).describe('Target power reduction as fraction'),
  incentiveRate: z.number().nonnegative().describe('DR incentive $/MWh'),
  penalty: z.number().nonnegative().default(0).describe('Penalty for non-compliance $/MWh'),
  rampDownPeriod: z.number().int().nonnegative().default(1).describe('Graceful ramp-down slots'),
  rampUpPeriod: z.number().int().nonnegative().default(1).describe('Graceful ramp-up slots'),
}).describe('Demand response event specification');
export type DemandResponseEvent = z.infer<typeof DemandResponseEvent>;

// ============================================================================
// RELIABILITY CONSTRAINTS SCHEMAS
// ============================================================================

export const ReliabilityConfig = z.object({
  // N-1 Contingency
  enableN1Contingency: z.boolean().default(true).describe('Enable N-1 contingency reserve'),
  contingencyReserveFraction: z.number().min(0).max(0.5).default(0.15).describe('Reserve as fraction of load'),

  // Loss of Load Probability
  maxLOLP: z.number().min(0).max(0.1).default(0.001).describe('Maximum acceptable LOLP'),

  // Expected Energy Not Supplied
  maxEENS: z.number().nonnegative().default(1.0).describe('Maximum EENS (MWh)'),

  // Frequency stability (from Paper 2)
  enableFrequencySupport: z.boolean().default(false),
  maxRoCoF: z.number().positive().default(0.5).describe('Max Rate of Change of Frequency (Hz/s)'),
  minNadir: z.number().positive().default(49.2).describe('Minimum frequency nadir (Hz)'),

  // UPS reserve
  upsReserveHours: z.number().nonnegative().default(0.25).describe('UPS backup reserve (hours)'),
}).describe('Reliability and reserve requirements');
export type ReliabilityConfig = z.infer<typeof ReliabilityConfig>;

// ============================================================================
// THERMAL/COOLING SYSTEM SCHEMAS (Optional advanced feature)
// ============================================================================

export const ThermalConfig = z.object({
  enabled: z.boolean().default(false),
  coldAisleTempMin: z.number().default(18).describe('Min cold aisle temp (°C)'),
  coldAisleTempMax: z.number().default(27).describe('Max cold aisle temp (°C)'),
  chillerCOP: z.number().positive().default(4.0).describe('Chiller COP'),
  tesCapacity: z.number().nonnegative().default(0).describe('Thermal energy storage (MWh_th)'),
  tesChargeEfficiency: z.number().min(0).max(1).default(0.9),
  tesDischargeEfficiency: z.number().min(0).max(1).default(0.9),
}).describe('Thermal/cooling system configuration');
export type ThermalConfig = z.infer<typeof ThermalConfig>;

// ============================================================================
// OPTIMIZATION OBJECTIVE WEIGHTS
// ============================================================================

export const ObjectiveWeights = z.object({
  energyCost: z.number().nonnegative().default(1.0).describe('Weight on energy cost'),
  peakDemand: z.number().nonnegative().default(1.0).describe('Weight on peak demand charge'),
  carbonEmissions: z.number().nonnegative().default(0).describe('Weight on carbon emissions'),
  batteryDegradation: z.number().nonnegative().default(0).describe('Weight on battery degradation'),
  solarCurtailment: z.number().nonnegative().default(0).describe('Weight on solar curtailment'),
  loadShiftingPenalty: z.number().nonnegative().default(0.01).describe('Penalty for shifting loads'),
  reliabilityPenalty: z.number().nonnegative().default(1000).describe('Penalty for reliability violations'),
}).describe('Multi-objective function weights');
export type ObjectiveWeights = z.infer<typeof ObjectiveWeights>;

// ============================================================================
// PARETO FRONTIER CONFIGURATION
// ============================================================================

export const ParetoConfig = z.object({
  enabled: z.boolean().default(false),
  primaryObjective: z.enum(['cost', 'reliability', 'carbon']).default('cost'),
  secondaryObjective: z.enum(['cost', 'reliability', 'carbon']).default('reliability'),
  numPoints: z.number().int().min(3).max(50).default(10).describe('Number of Pareto points'),
  reliabilityRange: z.object({
    min: z.number().min(0.9).max(1.0).default(0.99),
    max: z.number().min(0.9).max(1.0).default(0.9999),
  }).describe('Range of reliability targets for Pareto sweep'),
}).describe('Pareto frontier generation configuration');
export type ParetoConfig = z.infer<typeof ParetoConfig>;

// ============================================================================
// SOLVER CONFIGURATION
// ============================================================================

export const SolverConfig = z.object({
  mode: SolverMode.default('DEMO'),
  timeLimit: z.number().positive().default(60).describe('Solver time limit (seconds)'),
  mipGap: z.number().min(0).max(0.5).default(0.01).describe('MIP optimality gap tolerance'),
  threads: z.number().int().positive().default(1).describe('Number of solver threads'),
  presolve: z.boolean().default(true).describe('Enable presolve'),
  verbose: z.boolean().default(false).describe('Verbose solver output'),
}).describe('Solver configuration');
export type SolverConfig = z.infer<typeof SolverConfig>;

// ============================================================================
// COMPLETE SCENARIO SCHEMA
// ============================================================================

export const ScenarioSchema = z.object({
  // Metadata
  id: z.string().describe('Unique scenario identifier'),
  name: z.string().describe('Scenario name'),
  description: z.string().optional(),
  createdAt: z.string().datetime().optional(),

  // Time horizon
  horizon: z.object({
    numSlots: z.number().int().min(1).max(8760).describe('Number of time slots'),
    slotDurationHours: z.number().positive().default(1).describe('Duration per slot (hours)'),
    startTime: z.string().datetime().optional().describe('Start timestamp'),
  }),

  // Infrastructure
  sites: z.array(DataCenterSite).min(1).describe('Data center sites'),
  bess: z.array(BESSConfig).default([]).describe('Battery storage systems'),
  solar: z.array(SolarConfig).default([]).describe('Solar generation assets'),
  grid: GridConfig,

  // Workloads
  workload: WorkloadProfile,

  // Pricing and carbon
  pricing: PriceProfile,
  carbon: CarbonProfile.optional(),

  // Demand response events
  drEvents: z.array(DemandResponseEvent).default([]),

  // Reliability
  reliability: ReliabilityConfig.default({}),

  // Thermal (optional)
  thermal: ThermalConfig.optional(),

  // Objectives
  objectives: ObjectiveWeights.default({}),

  // Pareto configuration
  pareto: ParetoConfig.optional(),

  // Solver settings
  solver: SolverConfig.default({}),
});
export type Scenario = z.infer<typeof ScenarioSchema>;

// ============================================================================
// SOLUTION OUTPUT SCHEMAS
// ============================================================================

export const TimeSlotSolution = z.object({
  t: z.number().int(),

  // Grid power
  gridImport: z.number(),
  gridExport: z.number(),

  // IT Load
  totalITLoad: z.number(),
  flexibleLoad: z.number(),
  inflexibleLoad: z.number(),

  // BESS
  bessCharge: z.number(),
  bessDischarge: z.number(),
  bessSoc: z.number(),

  // Solar
  solarGeneration: z.number(),
  solarCurtailment: z.number(),

  // Costs
  energyCost: z.number(),

  // Emissions
  carbonEmissions: z.number().optional(),

  // DR participation
  drReduction: z.number().optional(),
});
export type TimeSlotSolution = z.infer<typeof TimeSlotSolution>;

export const WorkloadSchedule = z.object({
  trancheId: z.string(),
  schedule: z.array(z.object({
    slot: z.number().int(),
    utilization: z.number().min(0).max(1),
  })),
  completionSlot: z.number().int(),
  deadline: z.number().int(),
  onTime: z.boolean(),
});
export type WorkloadSchedule = z.infer<typeof WorkloadSchedule>;

export const ReliabilityMetrics = z.object({
  lolp: z.number().describe('Loss of Load Probability'),
  eens: z.number().describe('Expected Energy Not Supplied (MWh)'),
  reserveMargin: z.number().describe('Average reserve margin'),
  n1Compliant: z.boolean().describe('N-1 contingency compliance'),
  availability: z.number().min(0).max(1).describe('System availability'),
});
export type ReliabilityMetrics = z.infer<typeof ReliabilityMetrics>;

export const SolutionSummary = z.object({
  // Solver info
  status: SolverStatus,
  solveTime: z.number().describe('Solve time (seconds)'),
  mipGap: z.number().optional(),

  // Objective values
  totalCost: z.number(),
  energyCost: z.number(),
  peakDemandCharge: z.number(),
  drRevenue: z.number(),
  carbonCost: z.number().optional(),

  // Key metrics
  peakGridDemand: z.number(),
  avgGridDemand: z.number(),
  totalEnergy: z.number().describe('Total energy consumed (MWh)'),

  // BESS metrics
  bessCycles: z.number(),
  bessUtilization: z.number(),

  // Solar metrics
  solarUtilization: z.number(),
  totalCurtailment: z.number(),

  // Workload metrics
  workloadCompletionRate: z.number().min(0).max(1),
  avgDelay: z.number().describe('Average workload delay (slots)'),

  // Reliability
  reliability: ReliabilityMetrics,

  // Carbon
  totalEmissions: z.number().optional().describe('Total CO2 emissions (kg)'),
});
export type SolutionSummary = z.infer<typeof SolutionSummary>;

export const SolutionSchema = z.object({
  scenarioId: z.string(),
  timestamp: z.string().datetime(),
  summary: SolutionSummary,
  timeSeries: z.array(TimeSlotSolution),
  workloadSchedules: z.array(WorkloadSchedule),

  // Site-level breakdown (for multi-site)
  siteBreakdown: z.array(z.object({
    siteId: z.string(),
    totalLoad: z.number(),
    transferredIn: z.number(),
    transferredOut: z.number(),
  })).optional(),
});
export type Solution = z.infer<typeof SolutionSchema>;

// ============================================================================
// PARETO FRONTIER SCHEMA
// ============================================================================

export const ParetoPoint = z.object({
  id: z.number().int(),
  cost: z.number(),
  reliability: z.number(),
  carbon: z.number().optional(),
  constraintValue: z.number().describe('Value of constrained objective'),
  solution: SolutionSchema,
});
export type ParetoPoint = z.infer<typeof ParetoPoint>;

export const ParetoFrontier = z.object({
  scenarioId: z.string(),
  timestamp: z.string().datetime(),
  primaryObjective: z.string(),
  secondaryObjective: z.string(),
  points: z.array(ParetoPoint),
  solveTime: z.number(),
});
export type ParetoFrontier = z.infer<typeof ParetoFrontier>;

// ============================================================================
// API REQUEST/RESPONSE SCHEMAS
// ============================================================================

export const SolveRequest = z.object({
  scenario: ScenarioSchema,
  returnTimeSeries: z.boolean().default(true),
  returnWorkloadSchedules: z.boolean().default(true),
});
export type SolveRequest = z.infer<typeof SolveRequest>;

export const SolveResponse = z.object({
  success: z.boolean(),
  solution: SolutionSchema.optional(),
  error: z.string().optional(),
  warnings: z.array(z.string()).default([]),
});
export type SolveResponse = z.infer<typeof SolveResponse>;

export const ParetoRequest = z.object({
  scenario: ScenarioSchema,
  paretoConfig: ParetoConfig,
});
export type ParetoRequest = z.infer<typeof ParetoRequest>;

export const ParetoResponse = z.object({
  success: z.boolean(),
  frontier: ParetoFrontier.optional(),
  error: z.string().optional(),
  warnings: z.array(z.string()).default([]),
});
export type ParetoResponse = z.infer<typeof ParetoResponse>;

// ============================================================================
// VALIDATION HELPERS
// ============================================================================

export function validateScenario(data: unknown): { valid: boolean; errors?: string[]; scenario?: Scenario } {
  const result = ScenarioSchema.safeParse(data);
  if (result.success) {
    return { valid: true, scenario: result.data };
  }
  return {
    valid: false,
    errors: result.error.errors.map(e => `${e.path.join('.')}: ${e.message}`),
  };
}

export function validateTimeSeriesLengths(scenario: Scenario): string[] {
  const errors: string[] = [];
  const T = scenario.horizon.numSlots;

  if (scenario.pricing.energyPrice.length !== T) {
    errors.push(`energyPrice length (${scenario.pricing.energyPrice.length}) must equal numSlots (${T})`);
  }

  if (scenario.workload.inflexibleLoad.length !== T) {
    errors.push(`inflexibleLoad length (${scenario.workload.inflexibleLoad.length}) must equal numSlots (${T})`);
  }

  if (scenario.carbon && scenario.carbon.carbonIntensity.length !== T) {
    errors.push(`carbonIntensity length must equal numSlots (${T})`);
  }

  for (const solar of scenario.solar) {
    if (solar.profile.length !== T) {
      errors.push(`Solar ${solar.id} profile length must equal numSlots (${T})`);
    }
  }

  return errors;
}

// ============================================================================
// DEMO SCENARIO GENERATOR
// ============================================================================

export function generateDemoScenario(): Scenario {
  const T = 24; // 24 hours

  // Generate realistic hourly prices (TOU pattern)
  const energyPrice = Array.from({ length: T }, (_, t) => {
    if (t >= 14 && t <= 19) return 150; // Peak: 2pm-7pm
    if ((t >= 7 && t < 14) || (t > 19 && t <= 22)) return 80; // Mid-peak
    return 40; // Off-peak: night
  });

  // Generate solar profile (bell curve peaking at noon)
  const solarProfile = Array.from({ length: T }, (_, t) => {
    const hour = t;
    if (hour < 6 || hour > 18) return 0;
    return Math.sin(((hour - 6) / 12) * Math.PI) * 0.85;
  });

  // Generate carbon intensity (inverse of solar availability)
  const carbonIntensity = Array.from({ length: T }, (_, t) => {
    const solar = solarProfile[t];
    return 400 - solar * 200; // Higher carbon when less solar
  });

  // Generate inflexible load (fairly constant with slight variation)
  const inflexibleLoad = Array.from({ length: T }, (_, t) => {
    return 5 + Math.sin(t / 12 * Math.PI) * 0.5; // 4.5-5.5 MW
  });

  return {
    id: 'demo-scenario-1',
    name: 'Demo: 24-Hour Data Center Optimization',
    description: 'A demonstration scenario showing grid-interactive data center optimization with BESS and solar',
    createdAt: new Date().toISOString(),

    horizon: {
      numSlots: T,
      slotDurationHours: 1,
      startTime: new Date().toISOString(),
    },

    sites: [{
      id: 'site-1',
      name: 'Primary Data Center',
      itLoad: {
        pIdle: 2.0,
        pMax: 10.0,
        utilizationExponent: 1.32,
      },
      pue: 1.3,
      maxCapacity: 15.0,
      minLoad: 2.0,
      transferability: 0.25,
    }],

    bess: [{
      id: 'bess-1',
      name: 'Grid-Scale BESS',
      energyCapacity: 20.0, // 20 MWh
      powerRating: 5.0,     // 5 MW
      minSoc: 0.1,
      maxSoc: 0.9,
      initialSoc: 0.5,
      chargeEfficiency: 0.92,
      dischargeEfficiency: 0.92,
      selfDischargeRate: 0.0001,
      cycleDepthCost: 5,
      requireCyclicBalance: true,
    }],

    solar: [{
      id: 'solar-1',
      capacity: 8.0, // 8 MW
      profile: solarProfile,
      curtailmentCost: 10,
    }],

    grid: {
      maxImport: 12.0,
      maxExport: 4.0,
      rampRate: 0.5,
      connectionCost: 100,
    },

    workload: {
      inflexibleLoad,
      tranches: [
        {
          id: 'batch-1',
          arrivalSlot: 0,
          computeDemand: 20, // 20 CPU-hours
          deadlineSlots: 12,
          flexTier: 'FLEX_2',
          priority: 5,
        },
        {
          id: 'batch-2',
          arrivalSlot: 6,
          computeDemand: 15,
          deadlineSlots: 8,
          flexTier: 'FLEX_1',
          priority: 7,
        },
        {
          id: 'batch-3',
          arrivalSlot: 12,
          computeDemand: 25,
          deadlineSlots: 10,
          flexTier: 'FLEX_2',
          priority: 4,
        },
      ],
      maxUtilization: 0.95,
    },

    pricing: {
      energyPrice,
      peakDemandCharge: 15, // $/MW
      drIncentive: 200,
    },

    carbon: {
      carbonIntensity,
      carbonPrice: 50, // $/tCO2
    },

    drEvents: [{
      id: 'dr-1',
      startSlot: 15,
      endSlot: 18,
      targetReduction: 0.25,
      incentiveRate: 300,
      penalty: 100,
      rampDownPeriod: 1,
      rampUpPeriod: 1,
    }],

    reliability: {
      enableN1Contingency: true,
      contingencyReserveFraction: 0.15,
      maxLOLP: 0.001,
      maxEENS: 0.5,
      enableFrequencySupport: false,
      maxRoCoF: 0.5,
      minNadir: 49.2,
      upsReserveHours: 0.25,
    },

    objectives: {
      energyCost: 1.0,
      peakDemand: 1.0,
      carbonEmissions: 0.5,
      batteryDegradation: 0.1,
      solarCurtailment: 0.2,
      loadShiftingPenalty: 0.01,
      reliabilityPenalty: 1000,
    },

    pareto: {
      enabled: false,
      primaryObjective: 'cost',
      secondaryObjective: 'reliability',
      numPoints: 10,
      reliabilityRange: {
        min: 0.99,
        max: 0.9999,
      },
    },

    solver: {
      mode: 'DEMO',
      timeLimit: 30,
      mipGap: 0.02,
      threads: 1,
      presolve: true,
      verbose: false,
    },
  };
}
