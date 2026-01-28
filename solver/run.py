#!/usr/bin/env python3
"""
CLI Entry Point for Data Center + BESS + Grid-Interactive Compute Optimizer

Usage:
    python -m solver.run --scenario path/to/scenario.json
    python -m solver.run --scenario path/to/scenario.json --pareto
    python -m solver.run --demo

This CLI is designed for "Heavy Solve Mode" - running full MILP optimization
locally or on a worker, outside of serverless constraints.
"""

import argparse
import json
import sys
import os
from pathlib import Path
from datetime import datetime
from typing import Optional

# Add parent directory to path for imports
sys.path.insert(0, str(Path(__file__).parent.parent))

from solver.model.scenario import Scenario, load_scenario, SolverMode
from solver.model.optimizer import DataCenterOptimizer, OptimizationResult
from solver.model.pareto import ParetoFrontierGenerator, ParetoFrontier


def create_demo_scenario() -> dict:
    """Create a demo scenario for testing"""
    T = 24

    # TOU pricing
    energy_price = []
    for t in range(T):
        if 14 <= t <= 19:
            energy_price.append(150.0)
        elif (7 <= t < 14) or (19 < t <= 22):
            energy_price.append(80.0)
        else:
            energy_price.append(40.0)

    # Solar profile
    solar_profile = []
    for t in range(T):
        if t < 6 or t > 18:
            solar_profile.append(0.0)
        else:
            import math
            solar_profile.append(math.sin((t - 6) / 12 * math.pi) * 0.85)

    # Carbon intensity
    carbon_intensity = [400 - s * 200 for s in solar_profile]

    # Inflexible load
    import math
    inflexible_load = [5 + math.sin(t / 12 * math.pi) * 0.5 for t in range(T)]

    return {
        "id": "demo-heavy-solve",
        "name": "Demo: Heavy Solve Mode",
        "description": "Full MILP optimization demo",
        "horizon": {
            "numSlots": T,
            "slotDurationHours": 1.0,
        },
        "sites": [{
            "id": "site-1",
            "name": "Primary Data Center",
            "itLoad": {
                "pIdle": 2.0,
                "pMax": 10.0,
                "utilizationExponent": 1.32,
            },
            "pue": 1.3,
            "maxCapacity": 15.0,
            "minLoad": 2.0,
            "transferability": 0.25,
        }],
        "bess": [{
            "id": "bess-1",
            "name": "Grid-Scale BESS",
            "energyCapacity": 20.0,
            "powerRating": 5.0,
            "minSoc": 0.1,
            "maxSoc": 0.9,
            "initialSoc": 0.5,
            "chargeEfficiency": 0.92,
            "dischargeEfficiency": 0.92,
            "cycleDepthCost": 5.0,
            "requireCyclicBalance": True,
        }],
        "solar": [{
            "id": "solar-1",
            "capacity": 8.0,
            "profile": solar_profile,
            "curtailmentCost": 10.0,
        }],
        "grid": {
            "maxImport": 12.0,
            "maxExport": 4.0,
            "rampRate": 0.5,
            "connectionCost": 100.0,
        },
        "workload": {
            "inflexibleLoad": inflexible_load,
            "tranches": [
                {
                    "id": "batch-1",
                    "arrivalSlot": 0,
                    "computeDemand": 20.0,
                    "deadlineSlots": 12,
                    "flexTier": "FLEX_2",
                    "priority": 5,
                },
                {
                    "id": "batch-2",
                    "arrivalSlot": 6,
                    "computeDemand": 15.0,
                    "deadlineSlots": 8,
                    "flexTier": "FLEX_1",
                    "priority": 7,
                },
                {
                    "id": "batch-3",
                    "arrivalSlot": 12,
                    "computeDemand": 25.0,
                    "deadlineSlots": 10,
                    "flexTier": "FLEX_2",
                    "priority": 4,
                },
            ],
            "maxUtilization": 0.95,
        },
        "pricing": {
            "energyPrice": energy_price,
            "peakDemandCharge": 15.0,
            "drIncentive": 200.0,
        },
        "carbon": {
            "carbonIntensity": carbon_intensity,
            "carbonPrice": 50.0,
        },
        "drEvents": [{
            "id": "dr-1",
            "startSlot": 15,
            "endSlot": 18,
            "targetReduction": 0.25,
            "incentiveRate": 300.0,
            "penalty": 100.0,
            "rampDownPeriod": 1,
            "rampUpPeriod": 1,
        }],
        "reliability": {
            "enableN1Contingency": True,
            "contingencyReserveFraction": 0.15,
            "maxLOLP": 0.001,
            "maxEENS": 0.5,
            "upsReserveHours": 0.25,
        },
        "objectives": {
            "energyCost": 1.0,
            "peakDemand": 1.0,
            "carbonEmissions": 0.5,
            "batteryDegradation": 0.1,
            "solarCurtailment": 0.2,
            "loadShiftingPenalty": 0.01,
        },
        "solver": {
            "mode": "HEAVY",
            "timeLimit": 300.0,
            "mipGap": 0.01,
            "threads": 4,
            "presolve": True,
            "verbose": True,
        },
    }


def result_to_dict(result: OptimizationResult) -> dict:
    """Convert OptimizationResult to JSON-serializable dict"""
    return {
        "scenarioId": result.scenario_id,
        "timestamp": result.timestamp,
        "summary": {
            "status": result.summary.status.value,
            "solveTime": result.summary.solve_time,
            "mipGap": result.summary.mip_gap,
            "totalCost": result.summary.total_cost,
            "energyCost": result.summary.energy_cost,
            "peakDemandCharge": result.summary.peak_demand_charge,
            "drRevenue": result.summary.dr_revenue,
            "carbonCost": result.summary.carbon_cost,
            "peakGridDemand": result.summary.peak_grid_demand,
            "avgGridDemand": result.summary.avg_grid_demand,
            "totalEnergy": result.summary.total_energy,
            "bessCycles": result.summary.bess_cycles,
            "bessUtilization": result.summary.bess_utilization,
            "solarUtilization": result.summary.solar_utilization,
            "totalCurtailment": result.summary.total_curtailment,
            "workloadCompletionRate": result.summary.workload_completion_rate,
            "avgDelay": result.summary.avg_delay,
            "reliability": {
                "lolp": result.summary.reliability.lolp,
                "eens": result.summary.reliability.eens,
                "reserveMargin": result.summary.reliability.reserve_margin,
                "n1Compliant": result.summary.reliability.n1_compliant,
                "availability": result.summary.reliability.availability,
            },
            "totalEmissions": result.summary.total_emissions,
        },
        "timeSeries": [
            {
                "t": ts.t,
                "gridImport": ts.grid_import,
                "gridExport": ts.grid_export,
                "totalITLoad": ts.total_it_load,
                "flexibleLoad": ts.flexible_load,
                "inflexibleLoad": ts.inflexible_load,
                "bessCharge": ts.bess_charge,
                "bessDischarge": ts.bess_discharge,
                "bessSoc": ts.bess_soc,
                "solarGeneration": ts.solar_generation,
                "solarCurtailment": ts.solar_curtailment,
                "energyCost": ts.energy_cost,
                "carbonEmissions": ts.carbon_emissions,
                "drReduction": ts.dr_reduction,
            }
            for ts in result.time_series
        ],
        "workloadSchedules": [
            {
                "trancheId": ws.tranche_id,
                "schedule": [{"slot": s, "utilization": u} for s, u in ws.schedule],
                "completionSlot": ws.completion_slot,
                "deadline": ws.deadline,
                "onTime": ws.on_time,
            }
            for ws in result.workload_schedules
        ],
        "warnings": result.warnings,
    }


def frontier_to_dict(frontier: ParetoFrontier) -> dict:
    """Convert ParetoFrontier to JSON-serializable dict"""
    return {
        "scenarioId": frontier.scenario_id,
        "timestamp": frontier.timestamp,
        "primaryObjective": frontier.primary_objective,
        "secondaryObjective": frontier.secondary_objective,
        "points": [
            {
                "id": p.id,
                "cost": p.cost,
                "reliability": p.reliability,
                "carbon": p.carbon,
                "constraintValue": p.constraint_value,
                "solution": result_to_dict(p.solution),
            }
            for p in frontier.points
        ],
        "solveTime": frontier.solve_time,
    }


def print_summary(result: OptimizationResult) -> None:
    """Print human-readable summary"""
    s = result.summary
    print("\n" + "=" * 60)
    print("OPTIMIZATION RESULTS")
    print("=" * 60)
    print(f"Status: {s.status.value}")
    print(f"Solve Time: {s.solve_time:.2f} seconds")
    print()
    print("COSTS:")
    print(f"  Total Cost:         ${s.total_cost:,.2f}")
    print(f"  Energy Cost:        ${s.energy_cost:,.2f}")
    print(f"  Peak Demand Charge: ${s.peak_demand_charge:,.2f}")
    print(f"  DR Revenue:         ${s.dr_revenue:,.2f}")
    if s.carbon_cost:
        print(f"  Carbon Cost:        ${s.carbon_cost:,.2f}")
    print()
    print("GRID METRICS:")
    print(f"  Peak Demand:   {s.peak_grid_demand:.2f} MW")
    print(f"  Avg Demand:    {s.avg_grid_demand:.2f} MW")
    print(f"  Total Energy:  {s.total_energy:.2f} MWh")
    print()
    print("BESS METRICS:")
    print(f"  Cycles:      {s.bess_cycles:.2f}")
    print(f"  Utilization: {s.bess_utilization * 100:.1f}%")
    print()
    print("SOLAR METRICS:")
    print(f"  Utilization:  {s.solar_utilization * 100:.1f}%")
    print(f"  Curtailment:  {s.total_curtailment:.2f} MWh")
    print()
    print("WORKLOAD METRICS:")
    print(f"  Completion Rate: {s.workload_completion_rate * 100:.1f}%")
    print(f"  Avg Delay:       {s.avg_delay:.2f} slots")
    print()
    print("RELIABILITY:")
    print(f"  LOLP:           {s.reliability.lolp:.4f}")
    print(f"  EENS:           {s.reliability.eens:.4f} MWh")
    print(f"  Reserve Margin: {s.reliability.reserve_margin * 100:.1f}%")
    print(f"  N-1 Compliant:  {'Yes' if s.reliability.n1_compliant else 'No'}")
    print(f"  Availability:   {s.reliability.availability * 100:.2f}%")
    print()
    if s.total_emissions:
        print(f"EMISSIONS: {s.total_emissions:.2f} kg CO2")
    print("=" * 60)


def main():
    parser = argparse.ArgumentParser(
        description="Data Center + BESS + Grid-Interactive Compute Optimizer CLI"
    )
    parser.add_argument(
        "--scenario",
        type=str,
        help="Path to scenario JSON file"
    )
    parser.add_argument(
        "--demo",
        action="store_true",
        help="Run with demo scenario"
    )
    parser.add_argument(
        "--pareto",
        action="store_true",
        help="Generate Pareto frontier"
    )
    parser.add_argument(
        "--pareto-points",
        type=int,
        default=10,
        help="Number of Pareto points (default: 10)"
    )
    parser.add_argument(
        "--output",
        type=str,
        help="Output file path for results JSON"
    )
    parser.add_argument(
        "--export-lp",
        type=str,
        help="Export model to LP file"
    )
    parser.add_argument(
        "--quiet",
        action="store_true",
        help="Suppress output except errors"
    )
    parser.add_argument(
        "--time-limit",
        type=float,
        help="Solver time limit in seconds (overrides scenario)"
    )
    parser.add_argument(
        "--mip-gap",
        type=float,
        help="MIP gap tolerance (overrides scenario)"
    )
    parser.add_argument(
        "--threads",
        type=int,
        help="Number of solver threads (overrides scenario)"
    )

    args = parser.parse_args()

    # Load scenario
    if args.demo:
        scenario_data = create_demo_scenario()
        if not args.quiet:
            print("Using demo scenario...")
    elif args.scenario:
        with open(args.scenario, "r") as f:
            scenario_data = json.load(f)
        if not args.quiet:
            print(f"Loaded scenario from {args.scenario}")
    else:
        parser.error("Either --scenario or --demo must be specified")

    # Override solver settings if provided
    if args.time_limit:
        scenario_data.setdefault("solver", {})["timeLimit"] = args.time_limit
    if args.mip_gap:
        scenario_data.setdefault("solver", {})["mipGap"] = args.mip_gap
    if args.threads:
        scenario_data.setdefault("solver", {})["threads"] = args.threads

    # Ensure HEAVY mode for CLI
    scenario_data.setdefault("solver", {})["mode"] = "HEAVY"

    # Parse scenario
    scenario = load_scenario(scenario_data)

    # Validate
    errors = scenario.validate()
    if errors:
        print("Scenario validation errors:")
        for err in errors:
            print(f"  - {err}")
        sys.exit(1)

    if args.pareto:
        # Generate Pareto frontier
        if not args.quiet:
            print(f"\nGenerating Pareto frontier with {args.pareto_points} points...")

        # Configure pareto
        from solver.model.scenario import ParetoConfig
        pareto_config = ParetoConfig(
            enabled=True,
            num_points=args.pareto_points,
            reliability_min=0.99,
            reliability_max=0.9999,
        )

        generator = ParetoFrontierGenerator(scenario, pareto_config)
        frontier = generator.generate()

        if not args.quiet:
            print(f"\nPareto frontier generated with {len(frontier.points)} points")
            print(f"Total solve time: {frontier.solve_time:.2f} seconds")
            print("\nPoints (Cost, Reliability):")
            for p in sorted(frontier.points, key=lambda x: x.cost):
                print(f"  ${p.cost:,.2f} @ {p.reliability * 100:.2f}% availability")

            # Find knee point
            knee = generator.find_knee_point(frontier)
            if knee:
                print(f"\nRecommended (knee) point: ${knee.cost:,.2f} @ {knee.reliability * 100:.2f}%")

        # Save output
        if args.output:
            output_data = frontier_to_dict(frontier)
            with open(args.output, "w") as f:
                json.dump(output_data, f, indent=2)
            if not args.quiet:
                print(f"\nResults saved to {args.output}")

    else:
        # Single optimization
        if not args.quiet:
            print(f"\nSolving optimization for scenario: {scenario.name}")
            print(f"Horizon: {scenario.T} slots x {scenario.dt} hours")
            print(f"Sites: {len(scenario.sites)}, BESS: {len(scenario.bess)}, Solar: {len(scenario.solar)}")

        optimizer = DataCenterOptimizer(scenario)

        # Export LP if requested
        if args.export_lp:
            optimizer.build()
            optimizer.export_lp(args.export_lp)
            if not args.quiet:
                print(f"Model exported to {args.export_lp}")

        # Solve
        result = optimizer.solve()

        if not args.quiet:
            print_summary(result)

        if result.warnings:
            print("\nWarnings:")
            for w in result.warnings:
                print(f"  - {w}")

        # Save output
        if args.output:
            output_data = result_to_dict(result)
            with open(args.output, "w") as f:
                json.dump(output_data, f, indent=2)
            if not args.quiet:
                print(f"\nResults saved to {args.output}")

        # Exit with error code if failed
        if result.summary.status.value in ["INFEASIBLE", "UNBOUNDED", "ERROR"]:
            sys.exit(1)


if __name__ == "__main__":
    main()
