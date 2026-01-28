"""
MILP Constraint Implementations for Data Center Optimizer

This module implements all constraints from the research papers:
- arXiv:2511.08759v1 (Spatial Workload Redistribution)
- arXiv:2507.00909v1 (Emerald Conductor)
- arXiv:2511.07159v1 (IT Power Model)
- arXiv:2502.08764 (BESS Constraints)

Each constraint function adds constraints to the PuLP model and returns
a summary of what was added for documentation purposes.
"""

from typing import Dict, List, Tuple, Any, Optional
import pulp
from solver.model.scenario import (
    Scenario, FlexibilityTier, FLEX_TIER_LIMITS,
    DataCenterSite, BESSConfig, WorkloadTranche
)


def add_power_balance_constraints(
    model: pulp.LpProblem,
    scenario: Scenario,
    variables: Dict[str, Any]
) -> List[str]:
    """
    Add power balance constraints at each time slot.

    Equation (from arXiv:2511.08759v1, Eq. 4):
        P_grid(t) + P_solar(t) + P_bess_discharge(t)
        = P_load(t) + P_bess_charge(t) + P_curtail(t)

    For data centers, total load includes:
        P_load(t) = P_IT(t) * PUE = (P_inflex(t) + P_flex(t)) * PUE

    Args:
        model: PuLP optimization model
        scenario: Scenario configuration
        variables: Dictionary of decision variables

    Returns:
        List of constraint descriptions added
    """
    T = scenario.T
    dt = scenario.dt
    constraints_added = []

    # Get variables
    P_grid_import = variables["P_grid_import"]
    P_grid_export = variables.get("P_grid_export", {t: 0 for t in range(T)})
    P_load_total = variables["P_load_total"]

    # Solar variables (sum across all solar assets)
    P_solar_total = {t: pulp.lpSum(
        variables["P_solar"][s.id][t] for s in scenario.solar
    ) if scenario.solar else 0 for t in range(T)}

    P_curtail_total = {t: pulp.lpSum(
        variables["P_curtail"][s.id][t] for s in scenario.solar
    ) if scenario.solar else 0 for t in range(T)}

    # BESS variables (sum across all BESS)
    P_bess_charge = {t: pulp.lpSum(
        variables["P_bess_charge"][b.id][t] for b in scenario.bess
    ) if scenario.bess else 0 for t in range(T)}

    P_bess_discharge = {t: pulp.lpSum(
        variables["P_bess_discharge"][b.id][t] for b in scenario.bess
    ) if scenario.bess else 0 for t in range(T)}

    # Power balance at each time slot
    for t in range(T):
        # Supply = Demand
        # Grid import + Solar + BESS discharge = Load + BESS charge + Grid export + Curtailment
        model += (
            P_grid_import[t] + P_solar_total[t] + P_bess_discharge[t]
            == P_load_total[t] + P_bess_charge[t] + P_grid_export[t] + P_curtail_total[t],
            f"power_balance_t{t}"
        )

    constraints_added.append(f"Power balance constraints for T={T} slots")

    return constraints_added


def add_bess_constraints(
    model: pulp.LpProblem,
    scenario: Scenario,
    variables: Dict[str, Any]
) -> List[str]:
    """
    Add Battery Energy Storage System constraints.

    Equations (from arXiv:2502.08764):

    State of Charge Dynamics (Eq. 1):
        E_SOC(t) = E_SOC(t-1) * (1 - σ) + η_ch * P_ch(t) * Δt - P_dis(t) / η_dis * Δt

    SOC Limits (Eq. 2):
        E_min <= E_SOC(t) <= E_max

    Power Limits (Eq. 3-4):
        0 <= P_ch(t) <= P_max * z_ch(t)
        0 <= P_dis(t) <= P_max * z_dis(t)

    Mutual Exclusivity (Eq. 5):
        z_ch(t) + z_dis(t) <= 1

    Cyclic Balance (optional, Eq. 6):
        E_SOC(T) = E_SOC(0)
    """
    T = scenario.T
    dt = scenario.dt
    constraints_added = []

    for bess in scenario.bess:
        bid = bess.id
        E_cap = bess.energy_capacity
        P_max = bess.power_rating
        eta_ch = bess.charge_efficiency
        eta_dis = bess.discharge_efficiency
        sigma = bess.self_discharge_rate
        E_min = bess.min_soc * E_cap
        E_max = bess.max_soc * E_cap
        E_init = bess.initial_soc * E_cap

        # Get variables
        P_ch = variables["P_bess_charge"][bid]
        P_dis = variables["P_bess_discharge"][bid]
        E_soc = variables["E_bess_soc"][bid]
        z_ch = variables["z_bess_charge"][bid]
        z_dis = variables["z_bess_discharge"][bid]

        for t in range(T):
            # SOC dynamics
            if t == 0:
                E_prev = E_init
            else:
                E_prev = E_soc[t - 1]

            model += (
                E_soc[t] == E_prev * (1 - sigma * dt)
                + eta_ch * P_ch[t] * dt
                - P_dis[t] / eta_dis * dt,
                f"bess_{bid}_soc_dynamics_t{t}"
            )

            # SOC limits
            model += E_soc[t] >= E_min, f"bess_{bid}_soc_min_t{t}"
            model += E_soc[t] <= E_max, f"bess_{bid}_soc_max_t{t}"

            # Power limits with binary indicators
            model += P_ch[t] >= 0, f"bess_{bid}_charge_min_t{t}"
            model += P_ch[t] <= P_max * z_ch[t], f"bess_{bid}_charge_max_t{t}"

            model += P_dis[t] >= 0, f"bess_{bid}_discharge_min_t{t}"
            model += P_dis[t] <= P_max * z_dis[t], f"bess_{bid}_discharge_max_t{t}"

            # Mutual exclusivity
            model += z_ch[t] + z_dis[t] <= 1, f"bess_{bid}_mutual_excl_t{t}"

        # Cyclic balance constraint
        if bess.require_cyclic_balance:
            model += E_soc[T - 1] >= E_init - 0.05 * E_cap, f"bess_{bid}_cyclic_min"
            model += E_soc[T - 1] <= E_init + 0.05 * E_cap, f"bess_{bid}_cyclic_max"
            constraints_added.append(f"BESS {bid}: cyclic balance constraint")

        constraints_added.append(f"BESS {bid}: SOC dynamics, limits, mutual exclusivity")

    return constraints_added


def add_workload_constraints(
    model: pulp.LpProblem,
    scenario: Scenario,
    variables: Dict[str, Any]
) -> List[str]:
    """
    Add deadline-aware workload scheduling constraints using age-bucket queue model.

    Equations (from arXiv:2511.07159v1):

    Utilization bounds (Eq. 7):
        0 <= u(t,k,s) <= u_max

    Temporal windows (Eq. 8):
        u(t,k,s) = 0 if s < t or s > t + D_k

    Workload completion (Eq. 9):
        Σ_{s∈W_{t,k}} u(t,k,s) * Δt = R_t * α_{t,k}

    Total utilization capacity (Eq. 10):
        u_inflex(t) + Σ_{k,j} u(t-j,k,t) <= u_max

    IT Power model (Eq. 11):
        P_IT(t) = P_idle + (P_max - P_idle) * u_total(t)^1.32

    For MILP, we linearize the power-utilization relationship using piecewise segments.
    """
    T = scenario.T
    dt = scenario.dt
    constraints_added = []

    # Get site configuration (assume single site for now, extend for multi-site)
    site = scenario.sites[0]
    u_max = scenario.workload.max_utilization
    P_idle = site.it_load.p_idle
    P_max_it = site.it_load.p_max
    pue = site.pue

    # Piecewise linearization of power-utilization curve
    # P = P_idle + (P_max - P_idle) * u^1.32
    # Use 5 segments for approximation
    num_segments = 5
    u_breakpoints = [i / num_segments * u_max for i in range(num_segments + 1)]

    def power_at_util(u: float) -> float:
        """Calculate IT power at given utilization"""
        return P_idle + (P_max_it - P_idle) * (u ** 1.32)

    p_breakpoints = [power_at_util(u) for u in u_breakpoints]

    # Get workload variables
    P_flex = variables["P_flex"]
    P_inflex = variables["P_inflex"]
    P_load_total = variables["P_load_total"]

    # Inflexible load constraint (directly from scenario data)
    for t in range(T):
        model += (
            P_inflex[t] == scenario.workload.inflexible_load[t],
            f"inflex_load_t{t}"
        )

    # Workload tranche scheduling
    tranches = scenario.workload.tranches
    if tranches:
        # u[k][s] = utilization of tranche k at slot s
        u_tranche = variables.get("u_tranche", {})

        for tranche in tranches:
            k = tranche.id
            t_arr = tranche.arrival_slot
            D_k = tranche.deadline_slots
            R_k = tranche.compute_demand  # Total compute demand

            # Get flexibility tier limits
            flex_limits = FLEX_TIER_LIMITS[tranche.flex_tier]

            # Completion window: [t_arr, t_arr + D_k)
            window = range(t_arr, min(t_arr + D_k, T))

            # Workload must complete within window
            # Σ_s u[k][s] * Δt = R_k
            model += (
                pulp.lpSum(u_tranche[k][s] * dt for s in window) == R_k,
                f"tranche_{k}_completion"
            )

            # Utilization bounds in window
            for s in window:
                model += u_tranche[k][s] >= 0, f"tranche_{k}_util_min_s{s}"
                model += u_tranche[k][s] <= u_max, f"tranche_{k}_util_max_s{s}"

            # Zero utilization outside window
            for s in range(T):
                if s < t_arr or s >= t_arr + D_k:
                    model += u_tranche[k][s] == 0, f"tranche_{k}_zero_s{s}"

            constraints_added.append(f"Tranche {k}: deadline {D_k} slots, demand {R_k}")

        # Total flexible utilization at each slot
        for t in range(T):
            # Sum of all tranches executing at slot t
            total_flex_util = pulp.lpSum(
                u_tranche[k][t] for k in [tr.id for tr in tranches]
            )

            # Convert utilization to power using piecewise linear approximation
            # For simplicity, use linear approximation:
            # P_flex(t) ≈ (P_max - P_idle) * u_total(t)
            # This is conservative; true curve is sublinear
            model += (
                P_flex[t] == (P_max_it - P_idle) * total_flex_util,
                f"flex_power_t{t}"
            )

            # Capacity constraint: total util <= u_max
            inflex_util = scenario.workload.inflexible_load[t] / P_max_it
            model += (
                inflex_util + total_flex_util <= u_max,
                f"util_capacity_t{t}"
            )

    else:
        # No flexible tranches
        for t in range(T):
            model += P_flex[t] == 0, f"flex_zero_t{t}"

    # Total load = (IT power) * PUE
    for t in range(T):
        # P_IT = P_inflex + P_flex (already in MW)
        # P_total = P_IT * PUE
        model += (
            P_load_total[t] == (P_inflex[t] + P_flex[t]) * pue,
            f"total_load_t{t}"
        )

    constraints_added.append(f"Workload constraints for {len(tranches)} tranches, PUE={pue}")

    return constraints_added


def add_grid_constraints(
    model: pulp.LpProblem,
    scenario: Scenario,
    variables: Dict[str, Any]
) -> List[str]:
    """
    Add grid interaction constraints.

    Equations:
        Import limit: 0 <= P_grid_import(t) <= P_max_import
        Export limit: 0 <= P_grid_export(t) <= P_max_export
        Ramping: |P_grid(t) - P_grid(t-1)| <= γ_ramp * P_peak * Δt

    Peak demand tracking:
        P_peak >= P_grid_import(t) - P_grid_export(t), ∀t
    """
    T = scenario.T
    dt = scenario.dt
    constraints_added = []

    P_grid_import = variables["P_grid_import"]
    P_grid_export = variables.get("P_grid_export", {t: 0 for t in range(T)})
    P_peak = variables["P_peak"]

    # Import/export limits
    for t in range(T):
        model += P_grid_import[t] >= 0, f"grid_import_min_t{t}"
        model += P_grid_import[t] <= scenario.grid.max_import, f"grid_import_max_t{t}"

        if scenario.grid.max_export > 0:
            model += P_grid_export[t] >= 0, f"grid_export_min_t{t}"
            model += P_grid_export[t] <= scenario.grid.max_export, f"grid_export_max_t{t}"

    constraints_added.append(f"Grid import limit: {scenario.grid.max_import} MW")

    # Ramping constraints
    ramp_limit = scenario.grid.ramp_rate * scenario.grid.max_import * dt
    for t in range(1, T):
        P_net_prev = P_grid_import[t - 1] - P_grid_export[t - 1] if scenario.grid.max_export > 0 else P_grid_import[t - 1]
        P_net_curr = P_grid_import[t] - P_grid_export[t] if scenario.grid.max_export > 0 else P_grid_import[t]

        model += P_net_curr - P_net_prev <= ramp_limit, f"grid_ramp_up_t{t}"
        model += P_net_prev - P_net_curr <= ramp_limit, f"grid_ramp_down_t{t}"

    constraints_added.append(f"Grid ramping limit: {ramp_limit:.2f} MW/slot")

    # Peak demand tracking
    for t in range(T):
        P_net = P_grid_import[t] - P_grid_export[t] if scenario.grid.max_export > 0 else P_grid_import[t]
        model += P_peak >= P_net, f"peak_tracking_t{t}"

    constraints_added.append("Peak demand tracking constraint")

    return constraints_added


def add_solar_constraints(
    model: pulp.LpProblem,
    scenario: Scenario,
    variables: Dict[str, Any]
) -> List[str]:
    """
    Add solar generation and curtailment constraints.

    Equations:
        P_solar(t) = P_available(t) - P_curtail(t)
        P_curtail(t) >= 0
        P_curtail(t) <= P_available(t)

    Where P_available(t) = capacity * profile(t)
    """
    T = scenario.T
    constraints_added = []

    for solar in scenario.solar:
        sid = solar.id
        P_solar = variables["P_solar"][sid]
        P_curtail = variables["P_curtail"][sid]

        for t in range(T):
            P_avail = solar.capacity * solar.profile[t]

            # Solar output = available - curtailed
            model += P_solar[t] == P_avail - P_curtail[t], f"solar_{sid}_output_t{t}"

            # Curtailment bounds
            model += P_curtail[t] >= 0, f"solar_{sid}_curtail_min_t{t}"
            model += P_curtail[t] <= P_avail, f"solar_{sid}_curtail_max_t{t}"

        constraints_added.append(f"Solar {sid}: {solar.capacity} MW capacity")

    return constraints_added


def add_demand_response_constraints(
    model: pulp.LpProblem,
    scenario: Scenario,
    variables: Dict[str, Any]
) -> List[str]:
    """
    Add demand response event constraints.

    From Emerald paper:
        - 15-minute graceful ramp periods
        - Target reductions during DR events
        - Incentives for participation

    Equations:
        P_load(t) <= P_baseline(t) * (1 - target_reduction) for t in DR window
        Ramping: gradual reduction over ramp_down_period
    """
    T = scenario.T
    constraints_added = []

    P_load_total = variables["P_load_total"]
    P_dr_reduction = variables.get("P_dr_reduction", {})

    # Calculate baseline load (what load would be without DR)
    # For simplicity, use inflexible load * PUE as baseline
    site = scenario.sites[0]
    baseline = [
        scenario.workload.inflexible_load[t] * site.pue
        for t in range(T)
    ]

    for dr_event in scenario.dr_events:
        dr_id = dr_event.id
        t_start = dr_event.start_slot
        t_end = dr_event.end_slot
        target = dr_event.target_reduction
        ramp_down = dr_event.ramp_down_period
        ramp_up = dr_event.ramp_up_period

        # Pre-event ramp down
        for i, t in enumerate(range(max(0, t_start - ramp_down), t_start)):
            ramp_factor = (i + 1) / (ramp_down + 1) * target
            model += (
                P_load_total[t] <= baseline[t] * (1 - ramp_factor),
                f"dr_{dr_id}_rampdown_t{t}"
            )

        # During event: load reduction
        for t in range(t_start, min(t_end, T)):
            model += (
                P_load_total[t] <= baseline[t] * (1 - target),
                f"dr_{dr_id}_reduction_t{t}"
            )

            # Track actual reduction for incentive calculation
            if dr_id in P_dr_reduction:
                model += (
                    P_dr_reduction[dr_id][t] >= baseline[t] - P_load_total[t],
                    f"dr_{dr_id}_track_t{t}"
                )

        # Post-event ramp up
        for i, t in enumerate(range(t_end, min(t_end + ramp_up, T))):
            ramp_factor = target * (1 - (i + 1) / (ramp_up + 1))
            model += (
                P_load_total[t] <= baseline[t] * (1 - ramp_factor),
                f"dr_{dr_id}_rampup_t{t}"
            )

        constraints_added.append(
            f"DR {dr_id}: slots {t_start}-{t_end}, {target*100:.0f}% reduction"
        )

    return constraints_added


def add_reliability_constraints(
    model: pulp.LpProblem,
    scenario: Scenario,
    variables: Dict[str, Any]
) -> List[str]:
    """
    Add reliability constraints.

    Equations (from arXiv:2511.08759v1):

    N-1 Contingency Reserve (Eq. 16):
        Available_reserve(t) >= contingency_fraction * P_load(t)

    Reserve can be provided by:
        - BESS discharge headroom
        - Grid import headroom
        - Workload curtailability

    UPS Reserve:
        BESS SOC >= UPS_reserve_energy at all times
    """
    T = scenario.T
    dt = scenario.dt
    constraints_added = []

    rel = scenario.reliability
    P_load_total = variables["P_load_total"]
    P_grid_import = variables["P_grid_import"]

    if rel.enable_n1_contingency:
        reserve_fraction = rel.contingency_reserve_fraction

        for t in range(T):
            # Calculate available reserve from different sources

            # Grid headroom reserve
            grid_headroom = scenario.grid.max_import - P_grid_import[t]

            # BESS discharge headroom
            bess_reserve = 0
            for bess in scenario.bess:
                P_dis = variables["P_bess_discharge"][bess.id][t]
                bess_reserve += bess.power_rating - P_dis

            # Total reserve >= required
            required_reserve = reserve_fraction * P_load_total[t]
            model += (
                grid_headroom + bess_reserve >= required_reserve,
                f"n1_reserve_t{t}"
            )

        constraints_added.append(f"N-1 contingency: {reserve_fraction*100:.0f}% reserve")

    # UPS reserve constraint (minimum BESS energy for UPS backup)
    if rel.ups_reserve_hours > 0:
        for bess in scenario.bess:
            E_soc = variables["E_bess_soc"][bess.id]
            # Minimum SOC for UPS backup
            # Assume UPS needs to cover average load for ups_reserve_hours
            avg_load_estimate = sum(scenario.workload.inflexible_load) / T * scenario.sites[0].pue
            ups_energy_min = avg_load_estimate * rel.ups_reserve_hours

            for t in range(T):
                model += (
                    E_soc[t] >= ups_energy_min,
                    f"bess_{bess.id}_ups_reserve_t{t}"
                )

        constraints_added.append(f"UPS reserve: {rel.ups_reserve_hours} hours")

    return constraints_added


def add_site_capacity_constraints(
    model: pulp.LpProblem,
    scenario: Scenario,
    variables: Dict[str, Any]
) -> List[str]:
    """
    Add data center site capacity constraints.

    Equations (from arXiv:2511.08759v1):
        L_min <= L_site(t) <= L_max
        Transferability: L_opt >= (1-β) * L_original
    """
    T = scenario.T
    constraints_added = []

    P_load_total = variables["P_load_total"]

    for site in scenario.sites:
        for t in range(T):
            # Minimum load constraint
            model += P_load_total[t] >= site.min_load, f"site_{site.id}_min_t{t}"

            # Maximum capacity constraint
            model += P_load_total[t] <= site.max_capacity, f"site_{site.id}_max_t{t}"

        constraints_added.append(
            f"Site {site.id}: capacity [{site.min_load}, {site.max_capacity}] MW"
        )

    return constraints_added


def calculate_reliability_metrics(
    scenario: Scenario,
    solution: Dict[str, Any]
) -> Dict[str, float]:
    """
    Calculate reliability metrics from solution.

    Metrics:
        - LOLP: Loss of Load Probability
        - EENS: Expected Energy Not Supplied
        - Reserve Margin: Average reserve margin
        - Availability: System availability
    """
    T = scenario.T
    dt = scenario.dt

    P_load = solution.get("P_load_total", [0] * T)
    P_grid = solution.get("P_grid_import", [0] * T)

    # Calculate reserve margin at each slot
    reserve_margins = []
    for t in range(T):
        grid_headroom = scenario.grid.max_import - P_grid[t]

        # BESS headroom
        bess_headroom = 0
        for bess in scenario.bess:
            bess_power = solution.get(f"P_bess_discharge_{bess.id}", [0] * T)
            bess_headroom += bess.power_rating - bess_power[t]

        total_reserve = grid_headroom + bess_headroom
        margin = total_reserve / max(P_load[t], 0.01)
        reserve_margins.append(margin)

    avg_reserve_margin = sum(reserve_margins) / T

    # Simplified LOLP calculation
    # LOLP = fraction of time with insufficient reserve
    lolp = sum(1 for m in reserve_margins if m < scenario.reliability.contingency_reserve_fraction) / T

    # EENS: simplified calculation
    # Assume unserved if reserve < 0
    eens = sum(
        max(0, -m * P_load[t]) * dt
        for t, m in enumerate(reserve_margins)
    )

    # N-1 compliance
    n1_compliant = all(
        m >= scenario.reliability.contingency_reserve_fraction
        for m in reserve_margins
    )

    # Availability
    availability = 1.0 - lolp

    return {
        "lolp": lolp,
        "eens": eens,
        "reserve_margin": avg_reserve_margin,
        "n1_compliant": n1_compliant,
        "availability": availability,
    }
