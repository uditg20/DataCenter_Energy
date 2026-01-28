/**
 * POST /api/solve_pareto
 *
 * Serverless endpoint for Pareto frontier generation.
 * Uses Demo Mode solver (TypeScript heuristics) for Vercel deployment.
 *
 * For full MILP Pareto optimization, use Heavy Mode with CLI:
 *   python -m solver.run --scenario scenario.json --pareto --pareto-points 10
 */

import { NextRequest, NextResponse } from 'next/server';
import { ScenarioSchema, ParetoConfig, validateScenario, validateTimeSeriesLengths, ParetoFrontier, ParetoPoint } from '@/lib/schema';
import { solveDemoMode, generateDemoPareto } from '@/lib/solver-demo';

export const maxDuration = 60;

interface ParetoRequest {
  scenario: unknown;
  paretoConfig?: {
    numPoints?: number;
    reliabilityRange?: {
      min?: number;
      max?: number;
    };
  };
}

interface ParetoResponse {
  success: boolean;
  frontier?: ParetoFrontier;
  error?: string;
  warnings: string[];
}

export async function POST(request: NextRequest): Promise<NextResponse<ParetoResponse>> {
  try {
    const body: ParetoRequest = await request.json();

    // Validate scenario
    const scenarioValidation = validateScenario(body.scenario);
    if (!scenarioValidation.valid) {
      return NextResponse.json({
        success: false,
        error: `Invalid scenario: ${scenarioValidation.errors?.join(', ')}`,
        warnings: [],
      }, { status: 400 });
    }

    const scenario = scenarioValidation.scenario!;

    // Validate time series
    const tsErrors = validateTimeSeriesLengths(scenario);
    if (tsErrors.length > 0) {
      return NextResponse.json({
        success: false,
        error: `Time series validation failed: ${tsErrors.join(', ')}`,
        warnings: [],
      }, { status: 400 });
    }

    // Check mode
    if (scenario.solver.mode === 'HEAVY') {
      return NextResponse.json({
        success: false,
        error: 'Heavy Mode Pareto not available in serverless. Use CLI with --pareto flag.',
        warnings: [],
      }, { status: 400 });
    }

    // Get pareto config
    const numPoints = Math.min(body.paretoConfig?.numPoints || 5, 10); // Limit for demo mode

    if (numPoints > 10) {
      return NextResponse.json({
        success: false,
        error: 'Demo mode limited to 10 Pareto points. Use Heavy Mode for more.',
        warnings: [],
      }, { status: 400 });
    }

    // Generate Pareto frontier
    const startTime = Date.now();
    const paretoResult = generateDemoPareto(scenario, numPoints);

    if (!paretoResult.success) {
      return NextResponse.json({
        success: false,
        error: 'Pareto generation failed',
        warnings: paretoResult.warnings,
      }, { status: 500 });
    }

    // Format response
    const frontier: ParetoFrontier = {
      scenarioId: scenario.id,
      timestamp: new Date().toISOString(),
      primaryObjective: 'cost',
      secondaryObjective: 'reliability',
      points: paretoResult.points.map((p, idx) => ({
        id: idx,
        cost: p.cost,
        reliability: p.reliability,
        carbon: p.solution.summary.totalEmissions,
        constraintValue: p.reliability,
        solution: p.solution,
      })),
      solveTime: (Date.now() - startTime) / 1000,
    };

    return NextResponse.json({
      success: true,
      frontier,
      warnings: paretoResult.warnings,
    });

  } catch (error) {
    console.error('Pareto solve error:', error);
    return NextResponse.json({
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
      warnings: [],
    }, { status: 500 });
  }
}

export async function GET(): Promise<NextResponse> {
  return NextResponse.json({
    endpoint: '/api/solve_pareto',
    method: 'POST',
    description: 'Generate Reliability-Cost Pareto frontier',
    modes: {
      demo: {
        available: true,
        description: 'Heuristic Pareto approximation (serverless)',
        limits: {
          maxPoints: 10,
          maxSlots: 168,
        },
      },
      heavy: {
        available: false,
        description: 'Full MILP Pareto frontier (requires local/worker)',
        instructions: 'Use CLI: python -m solver.run --scenario scenario.json --pareto --pareto-points 20',
      },
    },
    requestSchema: {
      scenario: 'Scenario object',
      paretoConfig: {
        numPoints: 'Number of Pareto points (max 10 in demo mode)',
        reliabilityRange: {
          min: 'Minimum reliability target (default 0.99)',
          max: 'Maximum reliability target (default 0.9999)',
        },
      },
    },
  });
}
