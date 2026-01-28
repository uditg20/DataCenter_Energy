"""
Data Center + BESS + Grid-Interactive Compute Sizing & Dispatch Optimizer

A rigorous MILP-based optimizer for data center energy management with:
- Deadline-aware workload flexibility via age-bucket queue model
- Battery energy storage system dispatch optimization
- Grid-interactive demand response
- Reliability-cost Pareto frontier generation

Based on:
- arXiv:2511.08759v1 (Spatial Data Center Workload Redistribution)
- arXiv:2507.00909v1 (Emerald Conductor - AI Data Centers as Grid-Interactive Assets)
"""

__version__ = "1.0.0"
__author__ = "DataCenter Energy Optimizer"

from solver.model.scenario import Scenario, load_scenario
from solver.model.optimizer import DataCenterOptimizer
from solver.model.pareto import ParetoFrontierGenerator

__all__ = [
    "Scenario",
    "load_scenario",
    "DataCenterOptimizer",
    "ParetoFrontierGenerator",
]
