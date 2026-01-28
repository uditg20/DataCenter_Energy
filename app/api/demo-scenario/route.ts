/**
 * GET /api/demo-scenario
 *
 * Returns the demo scenario for testing the optimizer.
 */

import { NextResponse } from 'next/server';
import { generateDemoScenario } from '@/lib/schema';

export async function GET(): Promise<NextResponse> {
  const scenario = generateDemoScenario();

  return NextResponse.json({
    scenario,
    description: 'Demo scenario: 24-hour optimization with BESS, solar, and flexible workloads',
    features: [
      '24 time slots (1 hour each)',
      '1 data center site (10 MW IT capacity)',
      '1 BESS (20 MWh / 5 MW)',
      '1 solar array (8 MW)',
      '3 flexible workload tranches with deadlines',
      '1 demand response event (peak hours)',
      'TOU pricing with peak/off-peak rates',
      'Carbon intensity tracking',
    ],
    notes: [
      'This scenario is designed to solve quickly in Demo Mode',
      'Modify parameters to test different configurations',
      'Use Heavy Mode for larger, production scenarios',
    ],
  });
}
