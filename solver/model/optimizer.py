"""
Main MILP Optimizer for Data Center + BESS + Grid-Interactive Compute

This module implements the complete optimization model combining:
- Deadline-aware workload flexibility (age-bucket queue model)
- Battery energy storage system dispatch
- Grid interaction and demand response
- Reliability constraints

Based on:
- arXiv:2511.08759v1 (Spatial Data Center Workload Redistribution)
- arXiv:2507.00909v1 (Emerald Conductor)
"""

import time
from typing import Dict, List, Tuple, Any, Optional
from dataclasses import dataclass, field
from datetime import datetime
import pulp

from solver.model.scenario import (
    Scenario, SolverStatus, SolverMode, FlexibilityTier
)
from solver.model.constraints import (
    add_power_balance_constraints,
    add_bess_constraints,
    add_workload_constraints,
    add_grid_constraints,
    add_solar_constraints,
    add_demand_response_constraints,
    add_reliability_constraints,
    add_site_capacity_constraints,
    calculate_reliability_metrics,
)


@dataclass
class TimeSlotResult:
    """Solution values for a single time slot"""
    t: int
    grid_import: float = 0.0
    grid_export: float = 0.0
    total_it_load: float = 0.0
    flexible_load: float = 0.0
    inflexible_load: float = 0.0
    bess_charge: float = 0.0
    bess_discharge: float = 0.0
    bess_soc: float = 0.0
    solar_generation: float = 0.0
    solar_curtailment: float = 0.0
    energy_cost: float = 0.0
    carbon_emissions: float = 0.0
    dr_reduction: float = 0.0


@dataclass
class WorkloadScheduleResult:
    """Schedule for a single workload tranche"""
    tranche_id: str
    schedule: List[Tuple[int, float]]  # (slot, utilization)
    completion_slot: int
    deadline: int
    on_time: bool


@dataclass
class ReliabilityMetrics:
    """Reliability metrics from solution"""
    lolp: float = 0.0
    eens: float = 0.0
    reserve_margin: float = 0.0
    n1_compliant: bool = True
    availability: float = 1.0


@dataclass
class SolutionSummary:
    """Summary of optimization solution"""
    # Solver info
    status: SolverStatus
    solve_time: float
    mip_gap: Optional[float] = None

    # Costs
    total_cost: float = 0.0
    energy_cost: float = 0.0
    peak_demand_charge: float = 0.0
    dr_revenue: float = 0.0
    carbon_cost: float = 0.0

    # Key metrics
    peak_grid_demand: float = 0.0
    avg_grid_demand: float = 0.0
    total_energy: float = 0.0

    # BESS metrics
    bess_cycles: float = 0.0
    bess_utilization: float = 0.0

    # Solar metrics
    solar_utilization: float = 0.0
    total_curtailment: float = 0.0

    # Workload metrics
    workload_completion_rate: float = 1.0
    avg_delay: float = 0.0

    # Reliability
    reliability: ReliabilityMetrics = field(default_factory=ReliabilityMetrics)

    # Carbon
    total_emissions: float = 0.0


@dataclass
class OptimizationResult:
    """Complete optimization result"""
    scenario_id: str
    timestamp: str
    summary: SolutionSummary
    time_series: List[TimeSlotResult]
    workload_schedules: List[WorkloadScheduleResult]
    warnings: List[str] = field(default_factory=list)


class DataCenterOptimizer:
    """
    MILP-based optimizer for data center energy management.

    This optimizer uses PuLP with CBC solver (open-source) by default,
    with support for Gurobi when available.

    Example usage:
        scenario = load_scenario(json_data)
        optimizer = DataCenterOptimizer(scenario)
        result = optimizer.solve()
    """

    def __init__(self, scenario: Scenario):
        """
        Initialize optimizer with scenario configuration.

        Args:
            scenario: Complete scenario specification
        """
        self.scenario = scenario
        self.model: Optional[pulp.LpProblem] = None
        self.variables: Dict[str, Any] = {}
        self.constraints_log: List[str] = []
        self._built = False

    def _create_variables(self) -> Dict[str, Any]:
        """
        Create all decision variables for the MILP.

        Returns dictionary of variables organized by type.
        """
        T = self.scenario.T
        variables = {}

        # ================================================================
        # Grid Power Variables
        # ================================================================
        variables["P_grid_import"] = {
            t: pulp.LpVariable(f"P_grid_import_{t}", lowBound=0)
            for t in range(T)
        }

        if self.scenario.grid.max_export > 0:
            variables["P_grid_export"] = {
                t: pulp.LpVariable(f"P_grid_export_{t}", lowBound=0)
                for t in range(T)
            }

        # Peak demand (for demand charge)
        variables["P_peak"] = pulp.LpVariable("P_peak", lowBound=0)

        # ================================================================
        # Load Variables
        # ================================================================
        variables["P_load_total"] = {
            t: pulp.LpVariable(f"P_load_total_{t}", lowBound=0)
            for t in range(T)
        }

        variables["P_flex"] = {
            t: pulp.LpVariable(f"P_flex_{t}", lowBound=0)
            for t in range(T)
        }

        variables["P_inflex"] = {
            t: pulp.LpVariable(f"P_inflex_{t}", lowBound=0)
            for t in range(T)
        }

        # ================================================================
        # Workload Tranche Variables (Age-Bucket Queue Model)
        # ================================================================
        # u[k][s] = utilization of tranche k at slot s
        if self.scenario.workload.tranches:
            variables["u_tranche"] = {}
            for tranche in self.scenario.workload.tranches:
                k = tranche.id
                variables["u_tranche"][k] = {
                    s: pulp.LpVariable(f"u_{k}_{s}", lowBound=0, upBound=1)
                    for s in range(T)
                }

        # ================================================================
        # BESS Variables
        # ================================================================
        variables["P_bess_charge"] = {}
        variables["P_bess_discharge"] = {}
        variables["E_bess_soc"] = {}
        variables["z_bess_charge"] = {}
        variables["z_bess_discharge"] = {}

        for bess in self.scenario.bess:
            bid = bess.id
            variables["P_bess_charge"][bid] = {
                t: pulp.LpVariable(f"P_ch_{bid}_{t}", lowBound=0)
                for t in range(T)
            }
            variables["P_bess_discharge"][bid] = {
                t: pulp.LpVariable(f"P_dis_{bid}_{t}", lowBound=0)
                for t in range(T)
            }
            variables["E_bess_soc"][bid] = {
                t: pulp.LpVariable(f"E_soc_{bid}_{t}", lowBound=0)
                for t in range(T)
            }
            # Binary variables for mutual exclusivity
            variables["z_bess_charge"][bid] = {
                t: pulp.LpVariable(f"z_ch_{bid}_{t}", cat="Binary")
                for t in range(T)
            }
            variables["z_bess_discharge"][bid] = {
                t: pulp.LpVariable(f"z_dis_{bid}_{t}", cat="Binary")
                for t in range(T)
            }

        # ================================================================
        # Solar Variables
        # ================================================================
        variables["P_solar"] = {}
        variables["P_curtail"] = {}

        for solar in self.scenario.solar:
            sid = solar.id
            variables["P_solar"][sid] = {
                t: pulp.LpVariable(f"P_solar_{sid}_{t}", lowBound=0)
                for t in range(T)
            }
            variables["P_curtail"][sid] = {
                t: pulp.LpVariable(f"P_curt_{sid}_{t}", lowBound=0)
                for t in range(T)
            }

        # ================================================================
        # Demand Response Variables
        # ================================================================
        if self.scenario.dr_events:
            variables["P_dr_reduction"] = {}
            for dr in self.scenario.dr_events:
                variables["P_dr_reduction"][dr.id] = {
                    t: pulp.LpVariable(f"P_dr_{dr.id}_{t}", lowBound=0)
                    for t in range(T)
                }

        return variables

    def _build_objective(self) -> pulp.LpAffineExpression:
        """
        Build the multi-objective function.

        Objective = w1*EnergyCost + w2*PeakCharge - w3*DRRevenue
                  + w4*CarbonCost + w5*BatteryDegradation + w6*Curtailment
                  + w7*LoadShiftingPenalty

        Returns:
            PuLP linear expression for the objective
        """
        T = self.scenario.T
        dt = self.scenario.dt
        obj = self.scenario.objectives
        pricing = self.scenario.pricing

        objective = 0

        # ================================================================
        # Energy Cost: Σ_t P_grid(t) * price(t) * Δt
        # ================================================================
        if obj.energy_cost > 0:
            energy_cost = pulp.lpSum(
                self.variables["P_grid_import"][t] * pricing.energy_price[t] * dt
                for t in range(T)
            )
            objective += obj.energy_cost * energy_cost

        # ================================================================
        # Peak Demand Charge: C_peak * P_peak
        # ================================================================
        if obj.peak_demand > 0:
            peak_charge = pricing.peak_demand_charge * self.variables["P_peak"]
            objective += obj.peak_demand * peak_charge

        # ================================================================
        # Demand Response Revenue: - Σ_events Σ_t P_reduction(t) * incentive
        # ================================================================
        if self.scenario.dr_events and "P_dr_reduction" in self.variables:
            dr_revenue = pulp.lpSum(
                self.variables["P_dr_reduction"][dr.id][t] * dr.incentive_rate * dt
                for dr in self.scenario.dr_events
                for t in range(dr.start_slot, min(dr.end_slot, T))
            )
            objective -= dr_revenue  # Revenue is negative cost

        # ================================================================
        # Carbon Cost: Σ_t P_grid(t) * carbon_intensity(t) * carbon_price * Δt
        # ================================================================
        if obj.carbon_emissions > 0 and self.scenario.carbon:
            carbon = self.scenario.carbon
            carbon_cost = pulp.lpSum(
                self.variables["P_grid_import"][t]
                * carbon.carbon_intensity[t] / 1000  # gCO2/kWh to tCO2/MWh
                * carbon.carbon_price * dt
                for t in range(T)
            )
            objective += obj.carbon_emissions * carbon_cost

        # ================================================================
        # Battery Degradation Cost: Σ_t (P_ch + P_dis) * cycle_cost * Δt
        # ================================================================
        if obj.battery_degradation > 0 and self.scenario.bess:
            degradation_cost = pulp.lpSum(
                (
                    self.variables["P_bess_charge"][bess.id][t]
                    + self.variables["P_bess_discharge"][bess.id][t]
                ) * bess.cycle_depth_cost * dt / bess.energy_capacity
                for bess in self.scenario.bess
                for t in range(T)
            )
            objective += obj.battery_degradation * degradation_cost

        # ================================================================
        # Solar Curtailment Cost: Σ_t P_curtail(t) * curtailment_cost * Δt
        # ================================================================
        if obj.solar_curtailment > 0 and self.scenario.solar:
            curtailment_cost = pulp.lpSum(
                self.variables["P_curtail"][solar.id][t] * solar.curtailment_cost * dt
                for solar in self.scenario.solar
                for t in range(T)
            )
            objective += obj.solar_curtailment * curtailment_cost

        # ================================================================
        # Load Shifting Penalty (to prefer minimal shifting)
        # ================================================================
        if obj.load_shifting_penalty > 0 and "u_tranche" in self.variables:
            # Penalize deviation from earliest possible execution
            shifting_penalty = 0
            for tranche in self.scenario.workload.tranches:
                k = tranche.id
                t_arr = tranche.arrival_slot
                for s in range(t_arr, min(t_arr + tranche.deadline_slots, T)):
                    delay = s - t_arr
                    shifting_penalty += self.variables["u_tranche"][k][s] * delay * dt

            objective += obj.load_shifting_penalty * shifting_penalty

        return objective

    def build(self) -> None:
        """
        Build the complete MILP model.

        Creates variables, adds constraints, and sets up the objective.
        """
        # Validate scenario
        errors = self.scenario.validate()
        if errors:
            raise ValueError(f"Scenario validation failed: {errors}")

        # Create model
        self.model = pulp.LpProblem("DataCenter_BESS_Optimizer", pulp.LpMinimize)

        # Create variables
        self.variables = self._create_variables()

        # Add constraints
        self.constraints_log.extend(
            add_power_balance_constraints(self.model, self.scenario, self.variables)
        )
        self.constraints_log.extend(
            add_bess_constraints(self.model, self.scenario, self.variables)
        )
        self.constraints_log.extend(
            add_workload_constraints(self.model, self.scenario, self.variables)
        )
        self.constraints_log.extend(
            add_grid_constraints(self.model, self.scenario, self.variables)
        )
        self.constraints_log.extend(
            add_solar_constraints(self.model, self.scenario, self.variables)
        )
        self.constraints_log.extend(
            add_demand_response_constraints(self.model, self.scenario, self.variables)
        )
        self.constraints_log.extend(
            add_reliability_constraints(self.model, self.scenario, self.variables)
        )
        self.constraints_log.extend(
            add_site_capacity_constraints(self.model, self.scenario, self.variables)
        )

        # Set objective
        self.model += self._build_objective(), "total_cost"

        self._built = True

    def solve(self) -> OptimizationResult:
        """
        Solve the optimization model.

        Returns:
            OptimizationResult with solution details
        """
        if not self._built:
            self.build()

        start_time = time.time()
        warnings = []

        # Configure solver
        solver_config = self.scenario.solver

        # Select solver (try Gurobi first, fall back to CBC)
        try:
            # Try Gurobi
            solver = pulp.GUROBI_CMD(
                msg=int(solver_config.verbose),
                timeLimit=solver_config.time_limit,
                gapRel=solver_config.mip_gap,
                threads=solver_config.threads,
            )
            solver_name = "Gurobi"
        except Exception:
            # Fall back to CBC
            solver = pulp.PULP_CBC_CMD(
                msg=int(solver_config.verbose),
                timeLimit=solver_config.time_limit,
                gapRel=solver_config.mip_gap,
                threads=solver_config.threads,
            )
            solver_name = "CBC"
            if solver_config.mode == SolverMode.HEAVY:
                warnings.append(
                    "Gurobi not available, using CBC solver. "
                    "For large problems, consider installing Gurobi."
                )

        # Solve
        try:
            self.model.solve(solver)
        except Exception as e:
            return OptimizationResult(
                scenario_id=self.scenario.id,
                timestamp=datetime.utcnow().isoformat(),
                summary=SolutionSummary(
                    status=SolverStatus.ERROR,
                    solve_time=time.time() - start_time,
                ),
                time_series=[],
                workload_schedules=[],
                warnings=[f"Solver error: {str(e)}"],
            )

        solve_time = time.time() - start_time

        # Map PuLP status to our status
        status_map = {
            pulp.LpStatusOptimal: SolverStatus.OPTIMAL,
            pulp.LpStatusNotSolved: SolverStatus.ERROR,
            pulp.LpStatusInfeasible: SolverStatus.INFEASIBLE,
            pulp.LpStatusUnbounded: SolverStatus.UNBOUNDED,
        }
        status = status_map.get(self.model.status, SolverStatus.FEASIBLE)

        if status in [SolverStatus.INFEASIBLE, SolverStatus.UNBOUNDED, SolverStatus.ERROR]:
            return OptimizationResult(
                scenario_id=self.scenario.id,
                timestamp=datetime.utcnow().isoformat(),
                summary=SolutionSummary(
                    status=status,
                    solve_time=solve_time,
                ),
                time_series=[],
                workload_schedules=[],
                warnings=[f"Optimization failed with status: {status.value}"],
            )

        # Extract solution
        result = self._extract_solution(solve_time, status, warnings)

        return result

    def _extract_solution(
        self,
        solve_time: float,
        status: SolverStatus,
        warnings: List[str]
    ) -> OptimizationResult:
        """
        Extract solution values from the solved model.
        """
        T = self.scenario.T
        dt = self.scenario.dt

        # Extract time series
        time_series = []
        total_energy_cost = 0.0
        total_emissions = 0.0
        total_curtailment = 0.0
        total_solar = 0.0
        total_bess_throughput = 0.0

        for t in range(T):
            grid_import = pulp.value(self.variables["P_grid_import"][t]) or 0
            grid_export = 0
            if "P_grid_export" in self.variables:
                grid_export = pulp.value(self.variables["P_grid_export"][t]) or 0

            total_load = pulp.value(self.variables["P_load_total"][t]) or 0
            flex_load = pulp.value(self.variables["P_flex"][t]) or 0
            inflex_load = pulp.value(self.variables["P_inflex"][t]) or 0

            # BESS
            bess_charge = sum(
                pulp.value(self.variables["P_bess_charge"][b.id][t]) or 0
                for b in self.scenario.bess
            )
            bess_discharge = sum(
                pulp.value(self.variables["P_bess_discharge"][b.id][t]) or 0
                for b in self.scenario.bess
            )
            bess_soc = sum(
                pulp.value(self.variables["E_bess_soc"][b.id][t]) or 0
                for b in self.scenario.bess
            ) / max(sum(b.energy_capacity for b in self.scenario.bess), 1)

            # Solar
            solar_gen = sum(
                pulp.value(self.variables["P_solar"][s.id][t]) or 0
                for s in self.scenario.solar
            )
            solar_curt = sum(
                pulp.value(self.variables["P_curtail"][s.id][t]) or 0
                for s in self.scenario.solar
            )

            # Costs
            energy_cost = grid_import * self.scenario.pricing.energy_price[t] * dt
            total_energy_cost += energy_cost

            # Emissions
            emissions = 0
            if self.scenario.carbon:
                emissions = (
                    grid_import * self.scenario.carbon.carbon_intensity[t] / 1000 * dt
                )  # kg CO2
            total_emissions += emissions

            total_curtailment += solar_curt * dt
            total_solar += solar_gen * dt
            total_bess_throughput += (bess_charge + bess_discharge) * dt

            # DR reduction
            dr_reduction = 0
            if "P_dr_reduction" in self.variables:
                for dr in self.scenario.dr_events:
                    if dr.start_slot <= t < dr.end_slot:
                        dr_reduction += (
                            pulp.value(self.variables["P_dr_reduction"][dr.id][t]) or 0
                        )

            time_series.append(TimeSlotResult(
                t=t,
                grid_import=grid_import,
                grid_export=grid_export,
                total_it_load=total_load,
                flexible_load=flex_load,
                inflexible_load=inflex_load,
                bess_charge=bess_charge,
                bess_discharge=bess_discharge,
                bess_soc=bess_soc,
                solar_generation=solar_gen,
                solar_curtailment=solar_curt,
                energy_cost=energy_cost,
                carbon_emissions=emissions,
                dr_reduction=dr_reduction,
            ))

        # Extract workload schedules
        workload_schedules = []
        if "u_tranche" in self.variables:
            for tranche in self.scenario.workload.tranches:
                k = tranche.id
                schedule = []
                completion_slot = tranche.arrival_slot

                for s in range(T):
                    util = pulp.value(self.variables["u_tranche"][k][s]) or 0
                    if util > 0.001:  # Non-zero execution
                        schedule.append((s, util))
                        completion_slot = s

                deadline = tranche.arrival_slot + tranche.deadline_slots
                on_time = completion_slot < deadline

                workload_schedules.append(WorkloadScheduleResult(
                    tranche_id=k,
                    schedule=schedule,
                    completion_slot=completion_slot,
                    deadline=deadline,
                    on_time=on_time,
                ))

        # Calculate summary metrics
        peak_demand = pulp.value(self.variables["P_peak"]) or 0
        peak_charge = peak_demand * self.scenario.pricing.peak_demand_charge

        # DR revenue
        dr_revenue = 0
        if "P_dr_reduction" in self.variables:
            for dr in self.scenario.dr_events:
                for t in range(dr.start_slot, min(dr.end_slot, T)):
                    reduction = pulp.value(self.variables["P_dr_reduction"][dr.id][t]) or 0
                    dr_revenue += reduction * dr.incentive_rate * dt

        # Total cost
        total_cost = pulp.value(self.model.objective) or 0

        # Carbon cost
        carbon_cost = 0
        if self.scenario.carbon:
            carbon_cost = total_emissions * self.scenario.carbon.carbon_price / 1000

        # Grid metrics
        grid_imports = [ts.grid_import for ts in time_series]
        avg_grid_demand = sum(grid_imports) / T
        total_energy = sum(ts.grid_import * dt for ts in time_series)

        # BESS metrics
        total_bess_capacity = sum(b.energy_capacity for b in self.scenario.bess)
        bess_cycles = total_bess_throughput / max(total_bess_capacity * 2, 1)
        bess_utilization = total_bess_throughput / max(total_energy, 1)

        # Solar metrics
        max_solar = sum(s.capacity * sum(s.profile) * dt for s in self.scenario.solar)
        solar_utilization = total_solar / max(max_solar, 1)

        # Workload metrics
        completion_rate = (
            sum(1 for ws in workload_schedules if ws.on_time) / max(len(workload_schedules), 1)
        )
        avg_delay = sum(
            ws.completion_slot - (ws.deadline - 1) if not ws.on_time else 0
            for ws in workload_schedules
        ) / max(len(workload_schedules), 1)

        # Reliability metrics
        solution_dict = {
            "P_load_total": [ts.total_it_load for ts in time_series],
            "P_grid_import": [ts.grid_import for ts in time_series],
        }
        for bess in self.scenario.bess:
            solution_dict[f"P_bess_discharge_{bess.id}"] = [
                pulp.value(self.variables["P_bess_discharge"][bess.id][t]) or 0
                for t in range(T)
            ]

        rel_metrics = calculate_reliability_metrics(self.scenario, solution_dict)

        summary = SolutionSummary(
            status=status,
            solve_time=solve_time,
            mip_gap=self.scenario.solver.mip_gap,
            total_cost=total_cost,
            energy_cost=total_energy_cost,
            peak_demand_charge=peak_charge,
            dr_revenue=dr_revenue,
            carbon_cost=carbon_cost,
            peak_grid_demand=peak_demand,
            avg_grid_demand=avg_grid_demand,
            total_energy=total_energy,
            bess_cycles=bess_cycles,
            bess_utilization=bess_utilization,
            solar_utilization=solar_utilization,
            total_curtailment=total_curtailment,
            workload_completion_rate=completion_rate,
            avg_delay=avg_delay,
            reliability=ReliabilityMetrics(
                lolp=rel_metrics["lolp"],
                eens=rel_metrics["eens"],
                reserve_margin=rel_metrics["reserve_margin"],
                n1_compliant=rel_metrics["n1_compliant"],
                availability=rel_metrics["availability"],
            ),
            total_emissions=total_emissions,
        )

        return OptimizationResult(
            scenario_id=self.scenario.id,
            timestamp=datetime.utcnow().isoformat(),
            summary=summary,
            time_series=time_series,
            workload_schedules=workload_schedules,
            warnings=warnings,
        )

    def get_model_stats(self) -> Dict[str, Any]:
        """
        Get statistics about the built model.

        Returns:
            Dictionary with variable and constraint counts
        """
        if not self._built:
            self.build()

        return {
            "num_variables": len(self.model.variables()),
            "num_constraints": len(self.model.constraints),
            "num_binary_vars": sum(
                1 for v in self.model.variables() if v.cat == pulp.LpBinary
            ),
            "num_continuous_vars": sum(
                1 for v in self.model.variables() if v.cat == pulp.LpContinuous
            ),
            "constraints_added": self.constraints_log,
        }

    def export_lp(self, filepath: str) -> None:
        """Export model to LP file format"""
        if not self._built:
            self.build()
        self.model.writeLP(filepath)

    def export_mps(self, filepath: str) -> None:
        """Export model to MPS file format"""
        if not self._built:
            self.build()
        self.model.writeMPS(filepath)
