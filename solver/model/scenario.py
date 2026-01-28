"""
Scenario Data Model and Loading Utilities

Defines the complete data structures for optimization scenarios,
matching the TypeScript schema in lib/schema.ts
"""

from dataclasses import dataclass, field
from typing import Optional, List, Dict, Any
from enum import Enum
import json


class FlexibilityTier(Enum):
    """Workload flexibility tiers from Emerald Conductor paper"""
    FLEX_0 = "FLEX_0"  # Strict SLA, 0% reduction
    FLEX_1 = "FLEX_1"  # Up to 10% reduction, 3-6 hours
    FLEX_2 = "FLEX_2"  # Up to 25% reduction
    FLEX_3 = "FLEX_3"  # Up to 50% reduction


class SolverMode(Enum):
    """Solver execution mode"""
    DEMO = "DEMO"    # Serverless-compatible, small problems
    HEAVY = "HEAVY"  # Full MILP, local/worker execution


class SolverStatus(Enum):
    """Optimization result status"""
    OPTIMAL = "OPTIMAL"
    FEASIBLE = "FEASIBLE"
    INFEASIBLE = "INFEASIBLE"
    UNBOUNDED = "UNBOUNDED"
    TIME_LIMIT = "TIME_LIMIT"
    ERROR = "ERROR"


# Flexibility tier limits from Emerald paper
FLEX_TIER_LIMITS = {
    FlexibilityTier.FLEX_0: {"max_reduction": 0.0, "max_duration": 0},
    FlexibilityTier.FLEX_1: {"max_reduction": 0.10, "max_duration": 6},
    FlexibilityTier.FLEX_2: {"max_reduction": 0.25, "max_duration": 12},
    FlexibilityTier.FLEX_3: {"max_reduction": 0.50, "max_duration": 24},
}


@dataclass
class ITLoadModel:
    """
    IT power consumption model.

    Equation (from arXiv:2511.07159v1):
        P_IT(t) = P_idle + (P_max - P_idle) * u(t)^exponent

    Where:
        - P_idle: Idle power consumption (MW)
        - P_max: Maximum IT power at full utilization (MW)
        - u(t): Utilization at time t (0 to 1)
        - exponent: Power-utilization exponent (typically 1.32)
    """
    p_idle: float  # MW
    p_max: float   # MW
    utilization_exponent: float = 1.32


@dataclass
class DataCenterSite:
    """
    Data center site configuration.

    From arXiv:2511.08759v1:
        - L_n^optimized >= (1-β) * L_n^original (transferability constraint)
        - L_n^optimized <= L_n^cap (capacity constraint)
    """
    id: str
    name: str
    it_load: ITLoadModel
    pue: float  # Power Usage Effectiveness
    max_capacity: float  # MW
    min_load: float = 0.0  # MW
    transferability: float = 0.3  # β: max transferable workload ratio
    latitude: Optional[float] = None
    longitude: Optional[float] = None


@dataclass
class BESSConfig:
    """
    Battery Energy Storage System configuration.

    Equations (from arXiv:2502.08764):
        E_SOC(t) = E_SOC(t-1) + η_ch * P_ch(t) * Δt - (1/η_dis) * P_dis(t) * Δt
        E_min <= E_SOC(t) <= E_max
        0 <= P_ch(t), P_dis(t) <= P_max
        z_ch(t) + z_dis(t) <= 1  (mutual exclusivity)
    """
    id: str
    name: str = "Primary BESS"
    energy_capacity: float = 0.0  # MWh
    power_rating: float = 0.0     # MW
    min_soc: float = 0.1
    max_soc: float = 0.9
    initial_soc: float = 0.5
    charge_efficiency: float = 0.92
    discharge_efficiency: float = 0.92
    self_discharge_rate: float = 0.0001  # per hour
    cycle_depth_cost: float = 0.0  # $/MWh degradation cost
    require_cyclic_balance: bool = True


@dataclass
class SolarConfig:
    """On-site solar generation configuration"""
    id: str
    capacity: float  # MW installed
    profile: List[float]  # Normalized generation per slot (0-1)
    curtailment_cost: float = 0.0  # $/MWh


@dataclass
class GridConfig:
    """
    Grid connection parameters.

    Constraints:
        |P_grid(t) - P_grid(t-1)| <= γ_ramp * P_peak (ramping)
        P_grid(t) <= P_max_import
    """
    max_import: float  # MW
    max_export: float = 0.0  # MW
    ramp_rate: float = 1.0  # fraction of peak per hour
    connection_cost: float = 0.0  # $/hour


@dataclass
class WorkloadTranche:
    """
    Single workload tranche with deadline.

    From age-bucket queue model:
        - Tranche k arrives at slot t with demand R_t
        - Must complete within D_k slots (deadline)
        - u(t,k,s) = utilization of tranche k at slot s
        - Σ_{s∈W_{t,k}} u(t,k,s) * Δt = R_t * α_{t,k}
    """
    id: str
    arrival_slot: int  # Time slot when workload arrives
    compute_demand: float  # CPU-hours or GPU-hours
    deadline_slots: int  # Maximum delay tolerance D_k
    flex_tier: FlexibilityTier = FlexibilityTier.FLEX_2
    priority: int = 5  # 1-10 (10=highest)


@dataclass
class WorkloadProfile:
    """Complete workload profile"""
    inflexible_load: List[float]  # MW per slot
    tranches: List[WorkloadTranche]
    max_utilization: float = 0.95


@dataclass
class PriceProfile:
    """Electricity pricing"""
    energy_price: List[float]  # $/MWh per slot
    peak_demand_charge: float  # $/MW/month
    dr_incentive: float = 0.0  # $/MWh


@dataclass
class CarbonProfile:
    """Carbon emissions profile"""
    carbon_intensity: List[float]  # gCO2/kWh per slot
    carbon_price: float = 0.0  # $/tCO2


@dataclass
class DemandResponseEvent:
    """
    Demand response event specification.

    From Emerald paper:
        - 15-minute graceful ramp-down/up periods
        - Target 25% reduction for 3-hour peak events
    """
    id: str
    start_slot: int
    end_slot: int
    target_reduction: float  # Fraction (0-1)
    incentive_rate: float  # $/MWh
    penalty: float = 0.0  # $/MWh for non-compliance
    ramp_down_period: int = 1  # slots
    ramp_up_period: int = 1  # slots


@dataclass
class ReliabilityConfig:
    """
    Reliability and reserve requirements.

    Equations:
        N-1 Contingency: Σ_m r_m >= P_g + r_g (reserve covers largest gen)
        LOLP constraint: P(unserved demand) <= max_LOLP
        Reserve capacity: P_g + r_g <= P_g^max
    """
    enable_n1_contingency: bool = True
    contingency_reserve_fraction: float = 0.15
    max_lolp: float = 0.001
    max_eens: float = 1.0  # MWh
    enable_frequency_support: bool = False
    max_rocof: float = 0.5  # Hz/s
    min_nadir: float = 49.2  # Hz
    ups_reserve_hours: float = 0.25


@dataclass
class ThermalConfig:
    """Thermal/cooling system configuration (optional)"""
    enabled: bool = False
    cold_aisle_temp_min: float = 18.0  # °C
    cold_aisle_temp_max: float = 27.0  # °C
    chiller_cop: float = 4.0
    tes_capacity: float = 0.0  # MWh_th
    tes_charge_efficiency: float = 0.9
    tes_discharge_efficiency: float = 0.9


@dataclass
class ObjectiveWeights:
    """Multi-objective function weights"""
    energy_cost: float = 1.0
    peak_demand: float = 1.0
    carbon_emissions: float = 0.0
    battery_degradation: float = 0.0
    solar_curtailment: float = 0.0
    load_shifting_penalty: float = 0.01
    reliability_penalty: float = 1000.0


@dataclass
class ParetoConfig:
    """Pareto frontier generation configuration"""
    enabled: bool = False
    primary_objective: str = "cost"
    secondary_objective: str = "reliability"
    num_points: int = 10
    reliability_min: float = 0.99
    reliability_max: float = 0.9999


@dataclass
class SolverConfig:
    """Solver configuration"""
    mode: SolverMode = SolverMode.DEMO
    time_limit: float = 60.0  # seconds
    mip_gap: float = 0.01
    threads: int = 1
    presolve: bool = True
    verbose: bool = False


@dataclass
class HorizonConfig:
    """Time horizon configuration"""
    num_slots: int
    slot_duration_hours: float = 1.0
    start_time: Optional[str] = None


@dataclass
class Scenario:
    """
    Complete optimization scenario.

    This is the main input data structure for the optimizer,
    containing all configuration for sites, BESS, workloads, etc.
    """
    # Metadata
    id: str
    name: str
    description: str = ""
    created_at: Optional[str] = None

    # Time horizon
    horizon: HorizonConfig = field(default_factory=lambda: HorizonConfig(num_slots=24))

    # Infrastructure
    sites: List[DataCenterSite] = field(default_factory=list)
    bess: List[BESSConfig] = field(default_factory=list)
    solar: List[SolarConfig] = field(default_factory=list)
    grid: GridConfig = field(default_factory=lambda: GridConfig(max_import=10.0))

    # Workloads
    workload: WorkloadProfile = field(default_factory=lambda: WorkloadProfile(
        inflexible_load=[5.0] * 24,
        tranches=[]
    ))

    # Pricing
    pricing: PriceProfile = field(default_factory=lambda: PriceProfile(
        energy_price=[50.0] * 24,
        peak_demand_charge=10.0
    ))

    # Carbon (optional)
    carbon: Optional[CarbonProfile] = None

    # Demand response
    dr_events: List[DemandResponseEvent] = field(default_factory=list)

    # Reliability
    reliability: ReliabilityConfig = field(default_factory=ReliabilityConfig)

    # Thermal (optional)
    thermal: Optional[ThermalConfig] = None

    # Objectives
    objectives: ObjectiveWeights = field(default_factory=ObjectiveWeights)

    # Pareto config
    pareto: Optional[ParetoConfig] = None

    # Solver config
    solver: SolverConfig = field(default_factory=SolverConfig)

    @property
    def T(self) -> int:
        """Number of time slots"""
        return self.horizon.num_slots

    @property
    def dt(self) -> float:
        """Time step duration in hours"""
        return self.horizon.slot_duration_hours

    def validate(self) -> List[str]:
        """Validate scenario configuration, return list of errors"""
        errors = []
        T = self.T

        # Validate time series lengths
        if len(self.pricing.energy_price) != T:
            errors.append(f"energy_price length ({len(self.pricing.energy_price)}) != num_slots ({T})")

        if len(self.workload.inflexible_load) != T:
            errors.append(f"inflexible_load length ({len(self.workload.inflexible_load)}) != num_slots ({T})")

        if self.carbon and len(self.carbon.carbon_intensity) != T:
            errors.append(f"carbon_intensity length != num_slots ({T})")

        for solar in self.solar:
            if len(solar.profile) != T:
                errors.append(f"Solar {solar.id} profile length != num_slots ({T})")

        # Validate sites
        if not self.sites:
            errors.append("At least one data center site is required")

        for site in self.sites:
            if site.it_load.p_max <= site.it_load.p_idle:
                errors.append(f"Site {site.id}: p_max must be > p_idle")
            if site.max_capacity < site.min_load:
                errors.append(f"Site {site.id}: max_capacity must be >= min_load")

        # Validate BESS
        for bess in self.bess:
            if bess.min_soc >= bess.max_soc:
                errors.append(f"BESS {bess.id}: min_soc must be < max_soc")
            if bess.initial_soc < bess.min_soc or bess.initial_soc > bess.max_soc:
                errors.append(f"BESS {bess.id}: initial_soc must be within [min_soc, max_soc]")

        # Validate workload tranches
        for tranche in self.workload.tranches:
            if tranche.arrival_slot >= T:
                errors.append(f"Tranche {tranche.id}: arrival_slot >= num_slots")
            if tranche.arrival_slot + tranche.deadline_slots > T:
                errors.append(f"Tranche {tranche.id}: deadline extends beyond horizon")

        # Validate DR events
        for dr in self.dr_events:
            if dr.start_slot >= dr.end_slot:
                errors.append(f"DR event {dr.id}: start_slot must be < end_slot")
            if dr.end_slot > T:
                errors.append(f"DR event {dr.id}: end_slot exceeds horizon")

        return errors


def load_scenario(data: Dict[str, Any]) -> Scenario:
    """
    Load a scenario from a dictionary (typically parsed from JSON).

    Args:
        data: Dictionary containing scenario configuration

    Returns:
        Scenario object

    Raises:
        ValueError: If required fields are missing or invalid
    """
    # Parse horizon
    horizon_data = data.get("horizon", {})
    horizon = HorizonConfig(
        num_slots=horizon_data.get("numSlots", 24),
        slot_duration_hours=horizon_data.get("slotDurationHours", 1.0),
        start_time=horizon_data.get("startTime"),
    )

    # Parse sites
    sites = []
    for site_data in data.get("sites", []):
        it_load_data = site_data.get("itLoad", {})
        it_load = ITLoadModel(
            p_idle=it_load_data.get("pIdle", 2.0),
            p_max=it_load_data.get("pMax", 10.0),
            utilization_exponent=it_load_data.get("utilizationExponent", 1.32),
        )
        site = DataCenterSite(
            id=site_data["id"],
            name=site_data.get("name", site_data["id"]),
            it_load=it_load,
            pue=site_data.get("pue", 1.4),
            max_capacity=site_data.get("maxCapacity", 15.0),
            min_load=site_data.get("minLoad", 0.0),
            transferability=site_data.get("transferability", 0.3),
            latitude=site_data.get("location", {}).get("latitude"),
            longitude=site_data.get("location", {}).get("longitude"),
        )
        sites.append(site)

    # Parse BESS
    bess_list = []
    for bess_data in data.get("bess", []):
        bess = BESSConfig(
            id=bess_data["id"],
            name=bess_data.get("name", "BESS"),
            energy_capacity=bess_data.get("energyCapacity", 0.0),
            power_rating=bess_data.get("powerRating", 0.0),
            min_soc=bess_data.get("minSoc", 0.1),
            max_soc=bess_data.get("maxSoc", 0.9),
            initial_soc=bess_data.get("initialSoc", 0.5),
            charge_efficiency=bess_data.get("chargeEfficiency", 0.92),
            discharge_efficiency=bess_data.get("dischargeEfficiency", 0.92),
            self_discharge_rate=bess_data.get("selfDischargeRate", 0.0001),
            cycle_depth_cost=bess_data.get("cycleDepthCost", 0.0),
            require_cyclic_balance=bess_data.get("requireCyclicBalance", True),
        )
        bess_list.append(bess)

    # Parse solar
    solar_list = []
    for solar_data in data.get("solar", []):
        solar = SolarConfig(
            id=solar_data["id"],
            capacity=solar_data.get("capacity", 0.0),
            profile=solar_data.get("profile", [0.0] * horizon.num_slots),
            curtailment_cost=solar_data.get("curtailmentCost", 0.0),
        )
        solar_list.append(solar)

    # Parse grid
    grid_data = data.get("grid", {})
    grid = GridConfig(
        max_import=grid_data.get("maxImport", 10.0),
        max_export=grid_data.get("maxExport", 0.0),
        ramp_rate=grid_data.get("rampRate", 1.0),
        connection_cost=grid_data.get("connectionCost", 0.0),
    )

    # Parse workload
    workload_data = data.get("workload", {})
    tranches = []
    for tranche_data in workload_data.get("tranches", []):
        tranche = WorkloadTranche(
            id=tranche_data["id"],
            arrival_slot=tranche_data.get("arrivalSlot", 0),
            compute_demand=tranche_data.get("computeDemand", 0.0),
            deadline_slots=tranche_data.get("deadlineSlots", 1),
            flex_tier=FlexibilityTier(tranche_data.get("flexTier", "FLEX_2")),
            priority=tranche_data.get("priority", 5),
        )
        tranches.append(tranche)

    workload = WorkloadProfile(
        inflexible_load=workload_data.get("inflexibleLoad", [5.0] * horizon.num_slots),
        tranches=tranches,
        max_utilization=workload_data.get("maxUtilization", 0.95),
    )

    # Parse pricing
    pricing_data = data.get("pricing", {})
    pricing = PriceProfile(
        energy_price=pricing_data.get("energyPrice", [50.0] * horizon.num_slots),
        peak_demand_charge=pricing_data.get("peakDemandCharge", 10.0),
        dr_incentive=pricing_data.get("drIncentive", 0.0),
    )

    # Parse carbon (optional)
    carbon = None
    carbon_data = data.get("carbon")
    if carbon_data:
        carbon = CarbonProfile(
            carbon_intensity=carbon_data.get("carbonIntensity", [400.0] * horizon.num_slots),
            carbon_price=carbon_data.get("carbonPrice", 0.0),
        )

    # Parse DR events
    dr_events = []
    for dr_data in data.get("drEvents", []):
        dr = DemandResponseEvent(
            id=dr_data["id"],
            start_slot=dr_data.get("startSlot", 0),
            end_slot=dr_data.get("endSlot", 1),
            target_reduction=dr_data.get("targetReduction", 0.0),
            incentive_rate=dr_data.get("incentiveRate", 0.0),
            penalty=dr_data.get("penalty", 0.0),
            ramp_down_period=dr_data.get("rampDownPeriod", 1),
            ramp_up_period=dr_data.get("rampUpPeriod", 1),
        )
        dr_events.append(dr)

    # Parse reliability
    rel_data = data.get("reliability", {})
    reliability = ReliabilityConfig(
        enable_n1_contingency=rel_data.get("enableN1Contingency", True),
        contingency_reserve_fraction=rel_data.get("contingencyReserveFraction", 0.15),
        max_lolp=rel_data.get("maxLOLP", 0.001),
        max_eens=rel_data.get("maxEENS", 1.0),
        enable_frequency_support=rel_data.get("enableFrequencySupport", False),
        max_rocof=rel_data.get("maxRoCoF", 0.5),
        min_nadir=rel_data.get("minNadir", 49.2),
        ups_reserve_hours=rel_data.get("upsReserveHours", 0.25),
    )

    # Parse thermal (optional)
    thermal = None
    thermal_data = data.get("thermal")
    if thermal_data and thermal_data.get("enabled", False):
        thermal = ThermalConfig(
            enabled=True,
            cold_aisle_temp_min=thermal_data.get("coldAisleTempMin", 18.0),
            cold_aisle_temp_max=thermal_data.get("coldAisleTempMax", 27.0),
            chiller_cop=thermal_data.get("chillerCOP", 4.0),
            tes_capacity=thermal_data.get("tesCapacity", 0.0),
            tes_charge_efficiency=thermal_data.get("tesChargeEfficiency", 0.9),
            tes_discharge_efficiency=thermal_data.get("tesDischargeEfficiency", 0.9),
        )

    # Parse objectives
    obj_data = data.get("objectives", {})
    objectives = ObjectiveWeights(
        energy_cost=obj_data.get("energyCost", 1.0),
        peak_demand=obj_data.get("peakDemand", 1.0),
        carbon_emissions=obj_data.get("carbonEmissions", 0.0),
        battery_degradation=obj_data.get("batteryDegradation", 0.0),
        solar_curtailment=obj_data.get("solarCurtailment", 0.0),
        load_shifting_penalty=obj_data.get("loadShiftingPenalty", 0.01),
        reliability_penalty=obj_data.get("reliabilityPenalty", 1000.0),
    )

    # Parse pareto config
    pareto = None
    pareto_data = data.get("pareto")
    if pareto_data and pareto_data.get("enabled", False):
        pareto = ParetoConfig(
            enabled=True,
            primary_objective=pareto_data.get("primaryObjective", "cost"),
            secondary_objective=pareto_data.get("secondaryObjective", "reliability"),
            num_points=pareto_data.get("numPoints", 10),
            reliability_min=pareto_data.get("reliabilityRange", {}).get("min", 0.99),
            reliability_max=pareto_data.get("reliabilityRange", {}).get("max", 0.9999),
        )

    # Parse solver config
    solver_data = data.get("solver", {})
    solver = SolverConfig(
        mode=SolverMode(solver_data.get("mode", "DEMO")),
        time_limit=solver_data.get("timeLimit", 60.0),
        mip_gap=solver_data.get("mipGap", 0.01),
        threads=solver_data.get("threads", 1),
        presolve=solver_data.get("presolve", True),
        verbose=solver_data.get("verbose", False),
    )

    # Create scenario
    scenario = Scenario(
        id=data.get("id", "scenario"),
        name=data.get("name", "Unnamed Scenario"),
        description=data.get("description", ""),
        created_at=data.get("createdAt"),
        horizon=horizon,
        sites=sites,
        bess=bess_list,
        solar=solar_list,
        grid=grid,
        workload=workload,
        pricing=pricing,
        carbon=carbon,
        dr_events=dr_events,
        reliability=reliability,
        thermal=thermal,
        objectives=objectives,
        pareto=pareto,
        solver=solver,
    )

    return scenario


def scenario_to_dict(scenario: Scenario) -> Dict[str, Any]:
    """Convert scenario to dictionary for JSON serialization"""
    result = {
        "id": scenario.id,
        "name": scenario.name,
        "description": scenario.description,
        "createdAt": scenario.created_at,
        "horizon": {
            "numSlots": scenario.horizon.num_slots,
            "slotDurationHours": scenario.horizon.slot_duration_hours,
            "startTime": scenario.horizon.start_time,
        },
        "sites": [
            {
                "id": site.id,
                "name": site.name,
                "itLoad": {
                    "pIdle": site.it_load.p_idle,
                    "pMax": site.it_load.p_max,
                    "utilizationExponent": site.it_load.utilization_exponent,
                },
                "pue": site.pue,
                "maxCapacity": site.max_capacity,
                "minLoad": site.min_load,
                "transferability": site.transferability,
            }
            for site in scenario.sites
        ],
        "bess": [
            {
                "id": bess.id,
                "name": bess.name,
                "energyCapacity": bess.energy_capacity,
                "powerRating": bess.power_rating,
                "minSoc": bess.min_soc,
                "maxSoc": bess.max_soc,
                "initialSoc": bess.initial_soc,
                "chargeEfficiency": bess.charge_efficiency,
                "dischargeEfficiency": bess.discharge_efficiency,
                "selfDischargeRate": bess.self_discharge_rate,
                "cycleDepthCost": bess.cycle_depth_cost,
                "requireCyclicBalance": bess.require_cyclic_balance,
            }
            for bess in scenario.bess
        ],
        "solar": [
            {
                "id": solar.id,
                "capacity": solar.capacity,
                "profile": solar.profile,
                "curtailmentCost": solar.curtailment_cost,
            }
            for solar in scenario.solar
        ],
        "grid": {
            "maxImport": scenario.grid.max_import,
            "maxExport": scenario.grid.max_export,
            "rampRate": scenario.grid.ramp_rate,
            "connectionCost": scenario.grid.connection_cost,
        },
        "workload": {
            "inflexibleLoad": scenario.workload.inflexible_load,
            "tranches": [
                {
                    "id": t.id,
                    "arrivalSlot": t.arrival_slot,
                    "computeDemand": t.compute_demand,
                    "deadlineSlots": t.deadline_slots,
                    "flexTier": t.flex_tier.value,
                    "priority": t.priority,
                }
                for t in scenario.workload.tranches
            ],
            "maxUtilization": scenario.workload.max_utilization,
        },
        "pricing": {
            "energyPrice": scenario.pricing.energy_price,
            "peakDemandCharge": scenario.pricing.peak_demand_charge,
            "drIncentive": scenario.pricing.dr_incentive,
        },
        "drEvents": [
            {
                "id": dr.id,
                "startSlot": dr.start_slot,
                "endSlot": dr.end_slot,
                "targetReduction": dr.target_reduction,
                "incentiveRate": dr.incentive_rate,
                "penalty": dr.penalty,
                "rampDownPeriod": dr.ramp_down_period,
                "rampUpPeriod": dr.ramp_up_period,
            }
            for dr in scenario.dr_events
        ],
        "reliability": {
            "enableN1Contingency": scenario.reliability.enable_n1_contingency,
            "contingencyReserveFraction": scenario.reliability.contingency_reserve_fraction,
            "maxLOLP": scenario.reliability.max_lolp,
            "maxEENS": scenario.reliability.max_eens,
            "enableFrequencySupport": scenario.reliability.enable_frequency_support,
            "maxRoCoF": scenario.reliability.max_rocof,
            "minNadir": scenario.reliability.min_nadir,
            "upsReserveHours": scenario.reliability.ups_reserve_hours,
        },
        "objectives": {
            "energyCost": scenario.objectives.energy_cost,
            "peakDemand": scenario.objectives.peak_demand,
            "carbonEmissions": scenario.objectives.carbon_emissions,
            "batteryDegradation": scenario.objectives.battery_degradation,
            "solarCurtailment": scenario.objectives.solar_curtailment,
            "loadShiftingPenalty": scenario.objectives.load_shifting_penalty,
            "reliabilityPenalty": scenario.objectives.reliability_penalty,
        },
        "solver": {
            "mode": scenario.solver.mode.value,
            "timeLimit": scenario.solver.time_limit,
            "mipGap": scenario.solver.mip_gap,
            "threads": scenario.solver.threads,
            "presolve": scenario.solver.presolve,
            "verbose": scenario.solver.verbose,
        },
    }

    # Add optional fields
    if scenario.carbon:
        result["carbon"] = {
            "carbonIntensity": scenario.carbon.carbon_intensity,
            "carbonPrice": scenario.carbon.carbon_price,
        }

    if scenario.thermal:
        result["thermal"] = {
            "enabled": scenario.thermal.enabled,
            "coldAisleTempMin": scenario.thermal.cold_aisle_temp_min,
            "coldAisleTempMax": scenario.thermal.cold_aisle_temp_max,
            "chillerCOP": scenario.thermal.chiller_cop,
            "tesCapacity": scenario.thermal.tes_capacity,
            "tesChargeEfficiency": scenario.thermal.tes_charge_efficiency,
            "tesDischargeEfficiency": scenario.thermal.tes_discharge_efficiency,
        }

    if scenario.pareto:
        result["pareto"] = {
            "enabled": scenario.pareto.enabled,
            "primaryObjective": scenario.pareto.primary_objective,
            "secondaryObjective": scenario.pareto.secondary_objective,
            "numPoints": scenario.pareto.num_points,
            "reliabilityRange": {
                "min": scenario.pareto.reliability_min,
                "max": scenario.pareto.reliability_max,
            },
        }

    return result
