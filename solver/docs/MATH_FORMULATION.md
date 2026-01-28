# Mathematical Formulation: Data Center + BESS + Grid-Interactive Compute Optimizer

This document provides the complete mathematical formulation of the MILP optimization model, with explicit mappings to the source research papers.

## References

1. **Paper 1**: [arXiv:2511.08759v1](https://arxiv.org/html/2511.08759v1) - Spatial Data Center Workload Redistribution for Grid Optimization
2. **Paper 2**: [arXiv:2507.00909v1](https://arxiv.org/html/2507.00909v1) - Emerald Conductor: Turning AI Data Centers into Grid-Interactive Assets
3. **Paper 3**: [arXiv:2511.07159v1](https://arxiv.org/html/2511.07159v1) - IT Power Model
4. **Paper 4**: [arXiv:2502.08764](https://arxiv.org/html/2502.08764) - BESS Constraints

---

## 1. Sets and Indices

| Symbol | Description | Code Reference |
|--------|-------------|----------------|
| $t \in \{1, ..., T\}$ | Time slots | `scenario.T` |
| $\Delta t$ | Time slot duration (hours) | `scenario.dt` |
| $n \in N_{DC}$ | Data center sites | `scenario.sites` |
| $b \in B$ | Battery storage systems | `scenario.bess` |
| $s \in S$ | Solar generation assets | `scenario.solar` |
| $k \in K$ | Workload tranches | `scenario.workload.tranches` |
| $e \in E_{DR}$ | Demand response events | `scenario.dr_events` |

---

## 2. Decision Variables

### 2.1 Grid Power Variables

| Variable | Type | Description | Bounds |
|----------|------|-------------|--------|
| $P_{grid}^{import}(t)$ | Continuous | Grid import power (MW) | $[0, P_{max}^{import}]$ |
| $P_{grid}^{export}(t)$ | Continuous | Grid export power (MW) | $[0, P_{max}^{export}]$ |
| $P_{peak}$ | Continuous | Peak grid demand (MW) | $[0, \infty)$ |

### 2.2 Load Variables

| Variable | Type | Description |
|----------|------|-------------|
| $P_{load}^{total}(t)$ | Continuous | Total facility load (MW) |
| $P_{flex}(t)$ | Continuous | Flexible IT load (MW) |
| $P_{inflex}(t)$ | Continuous | Inflexible IT load (MW) |

### 2.3 Workload Scheduling Variables (Age-Bucket Queue Model)

**Source**: Paper 1, Section III.B

| Variable | Type | Description |
|----------|------|-------------|
| $u_{k,s}$ | Continuous | Utilization of tranche $k$ at slot $s$ |

Where:
- $k$ is the tranche ID
- $s$ is the execution slot
- $u \in [0, u_{max}]$

### 2.4 BESS Variables

**Source**: Paper 4, Equations 1-6

| Variable | Type | Description |
|----------|------|-------------|
| $P_{ch}^b(t)$ | Continuous | Charging power for BESS $b$ (MW) |
| $P_{dis}^b(t)$ | Continuous | Discharging power for BESS $b$ (MW) |
| $E_{SOC}^b(t)$ | Continuous | State of charge for BESS $b$ (MWh) |
| $z_{ch}^b(t)$ | Binary | Charging indicator for BESS $b$ |
| $z_{dis}^b(t)$ | Binary | Discharging indicator for BESS $b$ |

### 2.5 Solar Variables

| Variable | Type | Description |
|----------|------|-------------|
| $P_{solar}^s(t)$ | Continuous | Solar generation from asset $s$ (MW) |
| $P_{curt}^s(t)$ | Continuous | Solar curtailment from asset $s$ (MW) |

---

## 3. Objective Function

The multi-objective function minimizes total cost:

$$\min J = w_1 J_{energy} + w_2 J_{peak} - w_3 J_{DR} + w_4 J_{carbon} + w_5 J_{batt} + w_6 J_{curt} + w_7 J_{shift}$$

### 3.1 Energy Cost

$$J_{energy} = \sum_{t=1}^{T} P_{grid}^{import}(t) \cdot \pi_t \cdot \Delta t$$

Where $\pi_t$ is the energy price at time $t$ ($/MWh).

**Code**: `optimizer.py:_build_objective()`, lines 195-200

### 3.2 Peak Demand Charge

$$J_{peak} = C_{peak} \cdot P_{peak}$$

Where $C_{peak}$ is the peak demand charge ($/MW/month).

**Code**: `optimizer.py:_build_objective()`, lines 205-207

### 3.3 Demand Response Revenue

$$J_{DR} = \sum_{e \in E_{DR}} \sum_{t=t_e^{start}}^{t_e^{end}} P_{red}^e(t) \cdot r_e \cdot \Delta t$$

Where $r_e$ is the DR incentive rate ($/MWh).

**Code**: `optimizer.py:_build_objective()`, lines 212-219

### 3.4 Carbon Cost

$$J_{carbon} = \sum_{t=1}^{T} P_{grid}^{import}(t) \cdot \gamma_t \cdot C_{CO2} \cdot \Delta t$$

Where:
- $\gamma_t$ is grid carbon intensity (tCO2/MWh)
- $C_{CO2}$ is carbon price ($/tCO2)

**Code**: `optimizer.py:_build_objective()`, lines 224-232

### 3.5 Battery Degradation Cost

$$J_{batt} = \sum_{b \in B} \sum_{t=1}^{T} \frac{(P_{ch}^b(t) + P_{dis}^b(t)) \cdot c_{cycle}^b \cdot \Delta t}{E_{cap}^b}$$

**Code**: `optimizer.py:_build_objective()`, lines 237-247

---

## 4. Power Balance Constraints

**Source**: Paper 1, Equation 4

### 4.1 Nodal Power Balance

For each time slot $t$:

$$P_{grid}^{import}(t) + \sum_{s \in S} P_{solar}^s(t) + \sum_{b \in B} P_{dis}^b(t) = P_{load}^{total}(t) + \sum_{b \in B} P_{ch}^b(t) + P_{grid}^{export}(t) + \sum_{s \in S} P_{curt}^s(t)$$

**Code**: `constraints.py:add_power_balance_constraints()`, lines 60-66

### 4.2 Total Load Definition

$$P_{load}^{total}(t) = (P_{inflex}(t) + P_{flex}(t)) \cdot PUE$$

Where PUE is the Power Usage Effectiveness.

**Code**: `constraints.py:add_workload_constraints()`, lines 180-185

---

## 5. BESS Constraints

**Source**: Paper 4, Equations 1-6

### 5.1 State of Charge Dynamics

$$E_{SOC}^b(t) = E_{SOC}^b(t-1) \cdot (1 - \sigma \cdot \Delta t) + \eta_{ch} \cdot P_{ch}^b(t) \cdot \Delta t - \frac{P_{dis}^b(t)}{\eta_{dis}} \cdot \Delta t$$

Where:
- $\sigma$ is self-discharge rate (per hour)
- $\eta_{ch}$ is charging efficiency
- $\eta_{dis}$ is discharging efficiency

**Code**: `constraints.py:add_bess_constraints()`, lines 85-93

### 5.2 SOC Limits

$$E_{min}^b \leq E_{SOC}^b(t) \leq E_{max}^b$$

Where:
- $E_{min}^b = SOC_{min} \cdot E_{cap}^b$
- $E_{max}^b = SOC_{max} \cdot E_{cap}^b$

**Code**: `constraints.py:add_bess_constraints()`, lines 96-97

### 5.3 Power Limits

$$0 \leq P_{ch}^b(t) \leq P_{max}^b \cdot z_{ch}^b(t)$$
$$0 \leq P_{dis}^b(t) \leq P_{max}^b \cdot z_{dis}^b(t)$$

**Code**: `constraints.py:add_bess_constraints()`, lines 100-105

### 5.4 Mutual Exclusivity

$$z_{ch}^b(t) + z_{dis}^b(t) \leq 1$$

This ensures the battery cannot charge and discharge simultaneously.

**Code**: `constraints.py:add_bess_constraints()`, line 108

### 5.5 Cyclic Balance (Optional)

$$E_{SOC}^b(T) \approx E_{SOC}^b(0)$$

With tolerance: $|E_{SOC}^b(T) - E_{SOC}^b(0)| \leq 0.05 \cdot E_{cap}^b$

**Code**: `constraints.py:add_bess_constraints()`, lines 111-114

---

## 6. Workload Scheduling Constraints (Age-Bucket Queue Model)

**Source**: Paper 1, Section III.B; Paper 3

### 6.1 IT Power Model

$$P_{IT}(t) = P_{idle} + (P_{max} - P_{idle}) \cdot u(t)^{\alpha}$$

Where $\alpha \approx 1.32$ (empirically determined).

**Code**: `constraints.py:add_workload_constraints()`, lines 127-131

### 6.2 Temporal Windows

For tranche $k$ arriving at slot $t_{arr}^k$ with deadline $D_k$:

$$u_{k,s} = 0 \quad \forall s < t_{arr}^k \text{ or } s \geq t_{arr}^k + D_k$$

**Code**: `constraints.py:add_workload_constraints()`, lines 163-165

### 6.3 Workload Completion

Each tranche must complete within its deadline:

$$\sum_{s \in W_k} u_{k,s} \cdot \Delta t = R_k$$

Where:
- $W_k = \{t_{arr}^k, ..., t_{arr}^k + D_k - 1\}$ is the execution window
- $R_k$ is the total compute demand (CPU-hours)

**Code**: `constraints.py:add_workload_constraints()`, lines 155-159

### 6.4 Utilization Capacity

$$u_{inflex}(t) + \sum_k u_{k,t} \leq u_{max}$$

**Code**: `constraints.py:add_workload_constraints()`, lines 176-180

---

## 7. Grid Constraints

### 7.1 Import/Export Limits

$$0 \leq P_{grid}^{import}(t) \leq P_{max}^{import}$$
$$0 \leq P_{grid}^{export}(t) \leq P_{max}^{export}$$

**Code**: `constraints.py:add_grid_constraints()`, lines 215-223

### 7.2 Ramping Constraints

$$|P_{grid}^{net}(t) - P_{grid}^{net}(t-1)| \leq \gamma_{ramp} \cdot P_{max}^{import} \cdot \Delta t$$

Where $P_{grid}^{net}(t) = P_{grid}^{import}(t) - P_{grid}^{export}(t)$

**Code**: `constraints.py:add_grid_constraints()`, lines 226-234

### 7.3 Peak Demand Tracking

$$P_{peak} \geq P_{grid}^{net}(t) \quad \forall t$$

**Code**: `constraints.py:add_grid_constraints()`, lines 237-240

---

## 8. Solar Constraints

### 8.1 Generation and Curtailment

$$P_{solar}^s(t) = P_{avail}^s(t) - P_{curt}^s(t)$$

Where $P_{avail}^s(t) = C^s \cdot \phi^s(t)$:
- $C^s$ is installed capacity (MW)
- $\phi^s(t)$ is normalized generation profile

**Code**: `constraints.py:add_solar_constraints()`, lines 256-259

### 8.2 Curtailment Bounds

$$0 \leq P_{curt}^s(t) \leq P_{avail}^s(t)$$

**Code**: `constraints.py:add_solar_constraints()`, lines 262-264

---

## 9. Demand Response Constraints

**Source**: Paper 2 (Emerald Conductor)

### 9.1 Load Reduction During Event

For DR event $e$ from $t_{start}$ to $t_{end}$:

$$P_{load}^{total}(t) \leq P_{baseline}(t) \cdot (1 - \tau_e) \quad \forall t \in [t_{start}, t_{end}]$$

Where $\tau_e$ is the target reduction fraction.

**Code**: `constraints.py:add_demand_response_constraints()`, lines 296-302

### 9.2 Graceful Ramping (from Emerald paper)

**Ramp-down period** (before event):
$$P_{load}(t) \leq P_{baseline}(t) \cdot (1 - \frac{i+1}{R_{down}+1} \cdot \tau_e)$$

**Ramp-up period** (after event):
$$P_{load}(t) \leq P_{baseline}(t) \cdot (1 - \tau_e \cdot (1 - \frac{i+1}{R_{up}+1}))$$

**Code**: `constraints.py:add_demand_response_constraints()`, lines 284-293, 304-312

---

## 10. Reliability Constraints

**Source**: Paper 1, Equations 11-16

### 10.1 N-1 Contingency Reserve

$$R_{avail}(t) \geq \rho \cdot P_{load}^{total}(t)$$

Where:
- $R_{avail}(t)$ = grid headroom + BESS discharge headroom
- $\rho$ = contingency reserve fraction (typically 0.15)

**Code**: `constraints.py:add_reliability_constraints()`, lines 330-347

### 10.2 UPS Reserve

$$E_{SOC}^b(t) \geq E_{UPS}^{min}$$

Where $E_{UPS}^{min} = \bar{P}_{load} \cdot T_{UPS}$

**Code**: `constraints.py:add_reliability_constraints()`, lines 350-363

---

## 11. Site Capacity Constraints

**Source**: Paper 1, Equations 7-8

### 11.1 Minimum Load

$$P_{load}^{total}(t) \geq P_{min}^n \quad \forall n \in N_{DC}$$

### 11.2 Maximum Capacity

$$P_{load}^{total}(t) \leq P_{max}^n \quad \forall n \in N_{DC}$$

**Code**: `constraints.py:add_site_capacity_constraints()`, lines 375-386

---

## 12. Flexibility Tiers (from Emerald Paper)

**Source**: Paper 2, Table 1

| Tier | Max Reduction | Max Duration | Description |
|------|---------------|--------------|-------------|
| FLEX_0 | 0% | N/A | Strict SLA, no flexibility |
| FLEX_1 | 10% | 6 hours | Light flexibility |
| FLEX_2 | 25% | 12 hours | Moderate flexibility |
| FLEX_3 | 50% | 24 hours | High flexibility |

**Code**: `scenario.py:FLEX_TIER_LIMITS`, lines 20-25

---

## 13. Reliability Metrics

### 13.1 Loss of Load Probability (LOLP)

$$LOLP = \frac{1}{T} \sum_{t=1}^{T} \mathbb{1}[R_{margin}(t) < \rho]$$

### 13.2 Expected Energy Not Supplied (EENS)

$$EENS = \sum_{t=1}^{T} \max(0, -R_{margin}(t)) \cdot P_{load}(t) \cdot \Delta t$$

### 13.3 Availability

$$A = 1 - LOLP$$

**Code**: `constraints.py:calculate_reliability_metrics()`, lines 390-420

---

## 14. Model Complexity

For a typical scenario with:
- $T$ = 24 time slots
- $B$ = 1 BESS
- $K$ = 3 workload tranches
- $S$ = 1 solar asset

**Variable Counts**:
- Continuous: $O(T \cdot (4 + B \cdot 3 + K \cdot T + S \cdot 2))$
- Binary: $O(T \cdot B \cdot 2)$

**Constraint Counts**:
- Power balance: $T$
- BESS dynamics: $T \cdot B \cdot 7$
- Workload: $T \cdot K + K$
- Grid: $3T$
- Reliability: $T$

**Demo Mode Limits**:
- $T \leq 168$ (1 week)
- $K \leq 10$ tranches
- Solve time ≤ 60 seconds

---

## 15. Linearization Notes

### 15.1 Power-Utilization Curve

The nonlinear relationship $P = P_{idle} + (P_{max} - P_{idle}) \cdot u^{1.32}$ is approximated using piecewise linear segments or a conservative linear upper bound:

$$P \leq P_{idle} + (P_{max} - P_{idle}) \cdot u$$

### 15.2 Mutual Exclusivity

Binary variables $z_{ch}, z_{dis}$ ensure MILP tractability of the mutual exclusivity constraint.

---

## References

1. arXiv:2511.08759v1 - Spatial Data Center Workload Redistribution
2. arXiv:2507.00909v1 - Emerald Conductor Field Demo
3. arXiv:2511.07159v1 - IT Power Model
4. arXiv:2502.08764 - BESS Dispatch Optimization
5. arXiv:2510.01050 - Frequency Stability Support
