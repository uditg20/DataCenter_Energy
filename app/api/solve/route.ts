/**
 * POST /api/solve
 *
 * Serverless endpoint for single optimization solve.
 * Uses Demo Mode solver (TypeScript heuristics) for Vercel deployment.
 *
 * For full MILP optimization, use Heavy Mode with CLI:
 *   python -m solver.run --scenario scenario.json
 */

import { NextRequest, NextResponse } from 'next/server';
import { ScenarioSchema, SolveRequest, SolveResponse, validateScenario, validateTimeSeriesLengths } from '@/lib/schema';
import { solveDemoMode, DemoSolverResult } from '@/lib/solver-demo';

export const maxDuration = 60; // Vercel Pro limit

export async function POST(request: NextRequest): Promise<NextResponse<SolveResponse>> {
  try {
    const body = await request.json();

    // Validate request
    const scenarioValidation = validateScenario(body.scenario || body);
    if (!scenarioValidation.valid) {
      return NextResponse.json({
        success: false,
        error: `Invalid scenario: ${scenarioValidation.errors?.join(', ')}`,
        warnings: [],
      }, { status: 400 });
    }

    const scenario = scenarioValidation.scenario!;

    // Validate time series lengths
    const tsErrors = validateTimeSeriesLengths(scenario);
    if (tsErrors.length > 0) {
      return NextResponse.json({
        success: false,
        error: `Time series validation failed: ${tsErrors.join(', ')}`,
        warnings: [],
      }, { status: 400 });
    }

    // Check solver mode
    const isHeavyMode = scenario.solver.mode === 'HEAVY';
    if (isHeavyMode) {
      return NextResponse.json({
        success: false,
        error: 'Heavy Mode not available in serverless. Use CLI: python -m solver.run --scenario scenario.json',
        warnings: [
          'Download the scenario JSON and run locally for full MILP optimization.',
          'See README.md for Heavy Mode instructions.',
        ],
      }, { status: 400 });
    }

    // Run demo solver
    const result: DemoSolverResult = solveDemoMode(scenario);

    if (!result.success) {
      return NextResponse.json({
        success: false,
        error: result.error,
        warnings: result.warnings,
      }, { status: 400 });
    }

    return NextResponse.json({
      success: true,
      solution: result.solution,
      warnings: result.warnings,
    });

  } catch (error) {
    console.error('Solve error:', error);
    return NextResponse.json({
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error occurred',
      warnings: [],
    }, { status: 500 });
  }
}

export async function GET(): Promise<NextResponse> {
  return NextResponse.json({
    endpoint: '/api/solve',
    method: 'POST',
    description: 'Optimize data center energy dispatch',
    modes: {
      demo: {
        available: true,
        description: 'Heuristic solver for small scenarios (serverless)',
        limits: {
          maxSlots: 168,
          maxTranches: 10,
          maxSolveTime: '60s',
        },
      },
      heavy: {
        available: false,
        description: 'Full MILP solver (requires local/worker execution)',
        instructions: 'Use CLI: python -m solver.run --scenario scenario.json',
      },
    },
    requestSchema: {
      scenario: 'Scenario object (see /lib/schema.ts)',
    },
    responseSchema: {
      success: 'boolean',
      solution: 'Solution object or undefined',
      error: 'Error message or undefined',
      warnings: 'Array of warning strings',
    },
  });
}
