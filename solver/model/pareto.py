"""
Pareto Frontier Generator for Reliability-Cost Trade-off Analysis

This module generates the Pareto frontier by solving the optimization
problem multiple times with varying reliability constraints.

The frontier shows the trade-off between:
- Cost (energy + peak demand + carbon)
- Reliability (LOLP, EENS, availability)

Based on epsilon-constraint method:
    min f1(x) subject to f2(x) >= epsilon_i
"""

import time
from typing import Dict, List, Tuple, Any, Optional
from dataclasses import dataclass, field
from datetime import datetime
import copy

from solver.model.scenario import Scenario, ParetoConfig, SolverMode, ReliabilityConfig
from solver.model.optimizer import DataCenterOptimizer, OptimizationResult


@dataclass
class ParetoPoint:
    """Single point on the Pareto frontier"""
    id: int
    cost: float
    reliability: float
    carbon: Optional[float]
    constraint_value: float  # Value of the constrained objective
    solution: OptimizationResult


@dataclass
class ParetoFrontier:
    """Complete Pareto frontier"""
    scenario_id: str
    timestamp: str
    primary_objective: str
    secondary_objective: str
    points: List[ParetoPoint]
    solve_time: float


class ParetoFrontierGenerator:
    """
    Generates Reliability-Cost Pareto frontier using epsilon-constraint method.

    The epsilon-constraint method works by:
    1. Fixing reliability at different levels (epsilon values)
    2. Minimizing cost at each reliability level
    3. Collecting all (cost, reliability) pairs as the frontier

    Example usage:
        scenario = load_scenario(json_data)
        generator = ParetoFrontierGenerator(scenario, config)
        frontier = generator.generate()
    """

    def __init__(
        self,
        scenario: Scenario,
        config: Optional[ParetoConfig] = None
    ):
        """
        Initialize Pareto generator.

        Args:
            scenario: Base scenario configuration
            config: Pareto configuration (uses scenario.pareto if None)
        """
        self.base_scenario = scenario
        self.config = config or scenario.pareto or ParetoConfig(enabled=True)

    def generate(self) -> ParetoFrontier:
        """
        Generate the complete Pareto frontier.

        Returns:
            ParetoFrontier with all computed points
        """
        start_time = time.time()
        points: List[ParetoPoint] = []

        # Determine epsilon values (reliability targets)
        num_points = self.config.num_points
        rel_min = self.config.reliability_min
        rel_max = self.config.reliability_max

        # Generate epsilon values (reliability targets)
        # Use log scale for better distribution near high reliability
        import math
        epsilon_values = []
        for i in range(num_points):
            # Log-scale between (1 - rel_max) and (1 - rel_min)
            # This gives finer granularity near high reliability
            log_min = math.log10(1 - rel_max + 1e-10)
            log_max = math.log10(1 - rel_min + 1e-10)
            log_val = log_min + (log_max - log_min) * i / (num_points - 1)
            rel = 1 - 10 ** log_val
            epsilon_values.append(rel)

        # Sort from lowest to highest reliability
        epsilon_values.sort()

        print(f"Generating {num_points} Pareto points...")
        print(f"Reliability range: [{rel_min:.4f}, {rel_max:.4f}]")

        for idx, epsilon in enumerate(epsilon_values):
            print(f"  Point {idx + 1}/{num_points}: reliability target = {epsilon:.4f}")

            # Create modified scenario with reliability constraint
            scenario_mod = self._create_constrained_scenario(epsilon)

            # Solve
            optimizer = DataCenterOptimizer(scenario_mod)
            try:
                result = optimizer.solve()

                if result.summary.status.value in ["OPTIMAL", "FEASIBLE"]:
                    point = ParetoPoint(
                        id=idx,
                        cost=result.summary.total_cost,
                        reliability=result.summary.reliability.availability,
                        carbon=result.summary.total_emissions,
                        constraint_value=epsilon,
                        solution=result,
                    )
                    points.append(point)
                    print(f"    -> Cost: ${result.summary.total_cost:.2f}, "
                          f"Reliability: {result.summary.reliability.availability:.4f}")
                else:
                    print(f"    -> Infeasible at reliability = {epsilon:.4f}")

            except Exception as e:
                print(f"    -> Error: {str(e)}")

        # Filter dominated points
        points = self._filter_dominated(points)

        total_time = time.time() - start_time

        return ParetoFrontier(
            scenario_id=self.base_scenario.id,
            timestamp=datetime.utcnow().isoformat(),
            primary_objective=self.config.primary_objective,
            secondary_objective=self.config.secondary_objective,
            points=points,
            solve_time=total_time,
        )

    def _create_constrained_scenario(self, reliability_target: float) -> Scenario:
        """
        Create a scenario with modified reliability constraint.

        Args:
            reliability_target: Target availability/reliability level

        Returns:
            Modified scenario
        """
        # Deep copy the scenario
        scenario = copy.deepcopy(self.base_scenario)

        # Adjust reliability parameters to enforce target
        # LOLP = 1 - availability
        target_lolp = 1 - reliability_target

        scenario.reliability.max_lolp = target_lolp

        # Increase reserve fraction for higher reliability
        # Linear scaling: higher reliability = higher reserves
        base_reserve = 0.10
        max_reserve = 0.30
        reserve_fraction = base_reserve + (reliability_target - 0.9) / 0.1 * (max_reserve - base_reserve)
        scenario.reliability.contingency_reserve_fraction = min(reserve_fraction, max_reserve)

        # Tighten EENS constraint for higher reliability
        scenario.reliability.max_eens = (1 - reliability_target) * 10  # MWh

        return scenario

    def _filter_dominated(self, points: List[ParetoPoint]) -> List[ParetoPoint]:
        """
        Remove dominated points from the frontier.

        A point is dominated if another point has both lower cost AND
        higher reliability.

        Returns:
            Filtered list of non-dominated points
        """
        if len(points) <= 1:
            return points

        non_dominated = []

        for p1 in points:
            dominated = False
            for p2 in points:
                if p1.id == p2.id:
                    continue
                # p1 is dominated by p2 if p2 has lower cost AND higher reliability
                if p2.cost <= p1.cost and p2.reliability >= p1.reliability:
                    if p2.cost < p1.cost or p2.reliability > p1.reliability:
                        dominated = True
                        break

            if not dominated:
                non_dominated.append(p1)

        return non_dominated

    def find_knee_point(self, frontier: ParetoFrontier) -> Optional[ParetoPoint]:
        """
        Find the "knee" point of the Pareto frontier.

        The knee point represents the best trade-off between cost and reliability,
        defined as the point with maximum distance from the line connecting
        the extreme points.

        Returns:
            Knee point or None if frontier has < 3 points
        """
        points = frontier.points
        if len(points) < 3:
            return points[0] if points else None

        # Sort by cost
        sorted_points = sorted(points, key=lambda p: p.cost)

        # Line from first to last point
        x1, y1 = sorted_points[0].cost, sorted_points[0].reliability
        x2, y2 = sorted_points[-1].cost, sorted_points[-1].reliability

        # Find point with maximum distance from line
        max_dist = 0
        knee_point = None

        for p in sorted_points[1:-1]:
            # Distance from point (x0, y0) to line ax + by + c = 0
            # where line passes through (x1,y1) and (x2,y2)
            # a = y2 - y1, b = x1 - x2, c = x2*y1 - x1*y2
            a = y2 - y1
            b = x1 - x2
            c = x2 * y1 - x1 * y2

            dist = abs(a * p.cost + b * p.reliability + c)
            dist /= (a ** 2 + b ** 2) ** 0.5

            if dist > max_dist:
                max_dist = dist
                knee_point = p

        return knee_point

    def interpolate_frontier(
        self,
        frontier: ParetoFrontier,
        num_points: int = 100
    ) -> List[Tuple[float, float]]:
        """
        Interpolate the Pareto frontier for smoother visualization.

        Args:
            frontier: Computed Pareto frontier
            num_points: Number of interpolated points

        Returns:
            List of (cost, reliability) tuples
        """
        points = sorted(frontier.points, key=lambda p: p.cost)
        if len(points) < 2:
            return [(p.cost, p.reliability) for p in points]

        interpolated = []

        for i in range(len(points) - 1):
            p1, p2 = points[i], points[i + 1]
            segment_points = max(2, int(num_points / (len(points) - 1)))

            for j in range(segment_points):
                t = j / (segment_points - 1)
                cost = p1.cost + t * (p2.cost - p1.cost)
                rel = p1.reliability + t * (p2.reliability - p1.reliability)
                interpolated.append((cost, rel))

        return interpolated


def generate_pareto_frontier(scenario: Scenario) -> ParetoFrontier:
    """
    Convenience function to generate Pareto frontier for a scenario.

    Args:
        scenario: Scenario with pareto configuration

    Returns:
        ParetoFrontier
    """
    generator = ParetoFrontierGenerator(scenario)
    return generator.generate()
