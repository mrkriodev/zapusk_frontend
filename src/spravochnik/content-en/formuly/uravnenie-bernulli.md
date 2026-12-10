---
title: "Bernoulli's equation: formula, meaning, worked example"
description: "Bernoulli's equation for ideal and real fluids: the formula in heads and pressures, physical meaning, conditions of applicability, an example with a Venturi tube."
h1: "Bernoulli's equation: formula, physical meaning, examples"
lab_prompt: "Calculate the pressure and velocity in the sections of {scheme}, fluid {fluid}, flow rate {Q}, including losses"
lab_note: "For high-speed gas flow, an isentropic flow calculation is used."
ask: "Why doesn't Bernoulli's equation work for a de Laval nozzle?"
---
Bernoulli's equation relates pressure, velocity and elevation in a steady flow of an incompressible fluid: along a streamline the sum \( z + \frac{p}{\rho g} + \frac{v^2}{2g} \) is constant. It is the law of conservation of mechanical energy for a flow: where the velocity is higher, the pressure is lower. For a real fluid, head losses are added to the equation.

## Formula

For an ideal fluid ([TPU, "Fundamentals of hydraulics" (in Russian), eq. 3.14](https://portal.tpu.ru/SHARED/g/GUSEV9690/usheba/Metodika/Osnovi_gidravliki.pdf); [KFU, Fokeeva L. Kh., § 2.4 (in Russian)](https://kpfu.ru/staff_files/F838930680/Posobie2_KFU.pdf)):

\[
z_1 + \frac{p_1}{\rho g} + \frac{v_1^2}{2g} = z_2 + \frac{p_2}{\rho g} + \frac{v_2^2}{2g}
\]

In pressures: \( p_1 + \rho g z_1 + \frac{\rho v_1^2}{2} = p_2 + \rho g z_2 + \frac{\rho v_2^2}{2} \).

For a real fluid flow: \( z_1 + \frac{p_1}{\rho g} + \frac{\alpha_1 v_1^2}{2g} = z_2 + \frac{p_2}{\rho g} + \frac{\alpha_2 v_2^2}{2g} + h_{1-2} \).

| Symbol | Quantity | SI unit |
|---|---|---|
| \(z\) | elevation (elevation head) | m |
| \(p\) | pressure | Pa |
| \(p/(\rho g)\) | pressure head | m |
| \(v\) | velocity | m/s |
| \(v^2/(2g)\) | velocity head | m |
| \(\rho\) | fluid density | kg/m³ |
| \(g\) | gravitational acceleration, 9.80665 | m/s² |
| \(\alpha\) | Coriolis (kinetic energy) coefficient (≈ 1.0–1.1 in turbulent flow, 2 in laminar flow) [проверить] | — |
| \(h_{1-2}\) | head loss between the sections | m |

Conditions of applicability: steady flow, incompressible medium, a single streamline (or a gradually varied flow), no energy input from a pump between the sections. For a gas, as long as the Mach number is below about 0.3 [проверить].

## Design values

| Quantity | Value | Source |
|---|---|---|
| Density of water at 20 °C | 998.2 kg/m³ | [PMC, Table 2](https://pmc.ncbi.nlm.nih.gov/articles/PMC11819911/table/materials-18-00719-t002/) |
| Standard \(g\) | 9.80665 m/s² | [CODATA/NIST](https://physics.nist.gov/cgi-bin/cuu/Value?gn) |

## Worked example: Venturi tube

Water at 20 °C, flow rate \(Q = 10\) L/s, diameters \(d_1 = 100\) mm and \(d_2 = 50\) mm, horizontal axis, losses neglected.

1. Velocities from the continuity equation: \( v_1 = Q/A_1 = 1.273 \) m/s, \( v_2 = 5.093 \) m/s.
2. Pressure difference: \( \Delta p = \frac{\rho}{2}(v_2^2 - v_1^2) = \frac{998.2}{2}(5.093^2 - 1.273^2) = 12.14 \) kPa, or 1.24 m H₂O.
3. Inverse problem (flowmeter): \( Q = A_2\sqrt{\dfrac{2\Delta p}{\rho\,(1-(d_2/d_1)^4)}} = 10.0 \) L/s. A real flowmeter uses a discharge coefficient from the standard for differential pressure devices.

A second example is outflow from a tank (Torricelli's law): for a head \(h = 2\) m, \( v = \sqrt{2gh} = 6.26 \) m/s.

## Common mistakes

- Applying the equation between points on different streamlines in a rotational flow.
- Forgetting the losses \(h_{1-2}\) in long pipes: for the 100 m pipe from the example on the "Pressure loss" page they are 1.3 m, more than the drop in the Venturi tube.
- Mixing absolute and gauge pressure in one equation.
- Applying it to a gas at high velocities, where the density changes.

{{lab}}

## Applications

Venturi flowmeters and orifice plates, Pitot tubes, ejectors, outflow from tanks, injectors; in rocketry, estimating the pressure drop across the injectors of an injector head.

## Related pages

In the knowledge core graph, Bernoulli's equation is linked to isentropic flow, the continuity equation and the ideal gas law.

- [Ideal gas law](/spravochnik/formuly/uravnenie-sostoyaniya-idealnogo-gaza)
- [Pressure loss in a pipeline](/spravochnik/raschety/poteri-davleniya-v-truboprovode)
- [Reynolds number](/spravochnik/svoystva/chislo-reynoldsa)
- Continuity equation (wave 2)

## FAQ

**What does Bernoulli's equation mean?** The total mechanical energy per unit weight of fluid along a streamline is constant: the sum of the elevation, pressure and velocity heads does not change.

**How is Bernoulli's equation written for a liquid?** \( z + p/(\rho g) + v^2/(2g) = \mathrm{const} \); for a real fluid, the head loss \(h_{1-2}\) is added on the right-hand side.

**Why is the pressure lower in a narrow section?** By the continuity equation the velocity is higher there, while the sum of the pressure and \(\rho v^2/2\) is constant.

**Can Bernoulli's equation be applied to a gas?** Yes, if the gas can be treated as incompressible (low velocities). Otherwise the energy equation for a compressible gas is needed.

## Sources

1. Gusev, TPU. Fundamentals of hydraulics, § 3.3 (in Russian) — https://portal.tpu.ru/SHARED/g/GUSEV9690/usheba/Metodika/Osnovi_gidravliki.pdf
2. Fokeeva L. Kh. Hydraulics and oil and gas hydromechanics. Part 2. KFU, 2017 (in Russian) — https://kpfu.ru/staff_files/F838930680/Posobie2_KFU.pdf
3. Tsynaeva E. A. Hydraulics. Theory and practice. UlSU, 2021 (in Russian) — https://www.ulsu.ru/media/uploads/kif@ulsu.ru/2022/11/03/%D0%93%D0%B8%D0%B4%D1%80%D0%B0%D0%B2%D0%BB%D0%B8%D0%BA%D0%B0.pdf
4. ZAPUSK knowledge core, node "Bernoulli's equation": 94 sources, 754 fragments; links: isentropic flow, continuity equation, ideal gas — https://zapusk.io/api/knowledge/graph
