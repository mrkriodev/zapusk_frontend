---
title: "Reynolds number: formula and critical value"
description: "Reynolds number Re = vd/ν: formula, physical meaning, the critical value of 2300 for a pipe, laminar and turbulent flow. Examples for water and air."
h1: "Reynolds number: formula, critical value, flow regimes"
lab_prompt: "Determine the flow regime and pressure loss in the channel {dimensions, shape}, fluid {fluid}, flow rate {Q}, temperature {T}"
lab_note: "For SLM-printed cooling channels of complex shape, the calculation uses the hydraulic diameter and wall roughness."
ask: "What is the Reynolds number in the cooling channel of a liquid rocket engine chamber?"
---
The Reynolds number \( \mathrm{Re} = vd/\nu \) is a dimensionless criterion equal to the ratio of inertial to viscous forces in a flow. It determines the flow regime: in a round pipe the flow is laminar for \(\mathrm{Re}\) below about 2300 and becomes turbulent at higher values. The regime determines which formula is used for pressure loss and heat transfer.

## Formula

\[
\mathrm{Re} = \frac{\rho v L}{\mu} = \frac{v L}{\nu}
\]

| Symbol | Quantity | SI unit |
|---|---|---|
| \(\mathrm{Re}\) | Reynolds number | — |
| \(v\) | characteristic (mean) velocity | m/s |
| \(L\) | characteristic length: the inner diameter \(d\) for a pipe, the hydraulic diameter \(d_h = 4A/P\) for a channel | m |
| \(\rho\) | density | kg/m³ |
| \(\mu\) | dynamic viscosity | Pa·s |
| \(\nu = \mu/\rho\) | kinematic viscosity | m²/s |

Non-circular channels use the hydraulic diameter ([Wikipedia, Reynolds number](https://en.wikipedia.org/wiki/Reynolds_number)).

## Values

| Quantity | Value | Source |
|---|---|---|
| Critical \(\mathrm{Re}\) for a round pipe (Russian textbooks) | 2320 | [TPU, "Fluid flow regimes" (in Russian), Table 2.1](https://portal.tpu.ru/SHARED/s/SMAILOV/teaching/hydraulics/Tab1/fluid_motion_conditions.pdf), [TIIAME, ch. 5 (in Russian)](https://staff.tiiame.uz/storage/users/4/books/RxfRVfhxdsFsbZln0bpfvDgfX9OoqVP9y5yz6CQX.pdf) |
| Laminar pipe flow / fully turbulent | \(\mathrm{Re} < 2300\) / \(\mathrm{Re} > 2900\) | [Wikipedia](https://en.wikipedia.org/wiki/Reynolds_number) |
| Critical \(\mathrm{Re}\) for a flexible hose | 1600 | [TPU, Table 2.1](https://portal.tpu.ru/SHARED/s/SMAILOV/teaching/hydraulics/Tab1/fluid_motion_conditions.pdf) |
| Water at 20 °C, \(\nu\) | 1.0034·10⁻⁶ m²/s | [ISO/TR 3666 via NIST](https://pmc.ncbi.nlm.nih.gov/articles/PMC6463310/pdf/nihms-1506514.pdf), [iTeh](https://standards.iteh.ai/catalog/standards/iso/70adf4f5-8a88-432a-8746-78563375a952/iso-tr-3666-1998) |
| Air at 20 °C, \(\mu\) / \(\nu\) | 1.81·10⁻⁵ Pa·s / 1.51·10⁻⁵ m²/s | [inner.su](https://inner.su/services/chislo-reynoldsa/) [проверить по первоисточнику] |

## Worked example

1. Water at 20 °C in a pipe \(d = 25\) mm, \(v = 1\) m/s: \( \mathrm{Re} = 1\cdot0.025/1.0034\cdot10^{-6} = 24\,915 \): turbulent flow.
2. At what velocity does the regime change? \( v_{cr} = 2300\cdot1.0034\cdot10^{-6}/0.025 = 9.2 \) cm/s (9.3 cm/s for \(\mathrm{Re}_{cr} = 2320\)).
3. Air at 20 °C in a duct \(d = 100\) mm, \(v = 5\) m/s, \(\rho = 1.204\) kg/m³ [проверить]: \( \mathrm{Re} = 1.204\cdot5\cdot0.1/1.81\cdot10^{-5} = 33\,260 \).

Conclusion: in water and air pipes of ordinary sizes the flow is almost always turbulent; laminar flow occurs in viscous oils, microchannels and at very low velocities.

## Common mistakes

- Substituting the dynamic viscosity \(\mu\) into the formula with \(\nu\): an error of \(\rho\) times (1000 times for water).
- Using the outer diameter of the pipe instead of the inner one.
- Using the width of a rectangular channel instead of the hydraulic diameter.
- Applying the critical value of 2300 to the boundary layer on a plate, where transition occurs at \(\mathrm{Re}_x\) of the order of \(10^5\)–\(10^6\) ([Wikipedia](https://en.wikipedia.org/wiki/Reynolds_number)) [проверить].

{{lab}}

## Applications

Hydraulic calculation of pipelines, selection of heat transfer correlations (Dittus–Boelter, Gnielinski), similarity in wind tunnel model tests, design of cooling channels.

## Related pages

- [Pressure loss in a pipeline](/spravochnik/raschety/poteri-davleniya-v-truboprovode)
- [Bernoulli's equation](/spravochnik/formuly/uravnenie-bernulli)
- Fluid viscosity (wave 2)
- Nusselt number (wave 2)

## FAQ

**What is the formula for the Reynolds number?** \(\mathrm{Re} = vd/\nu = \rho v d/\mu\), where \(d\) is the inner diameter of the pipe.

**What is the critical Reynolds number for a pipe?** 2320 in Russian hydraulics textbooks; international literature gives laminar flow for \(\mathrm{Re} < 2300\) and fully turbulent flow for \(\mathrm{Re} > 2900\)–4000.

**What does the Reynolds number show?** The ratio of inertial to viscous forces: the larger it is, the more easily the flow becomes turbulent.

**Does the Reynolds number have a unit?** No, it is dimensionless.

## Sources

1. Smailov, TPU. Fluid flow regimes (in Russian) — https://portal.tpu.ru/SHARED/s/SMAILOV/teaching/hydraulics/Tab1/fluid_motion_conditions.pdf
2. Hydraulics, ch. 5 "Hydraulic resistances", TIIAME (in Russian) — https://staff.tiiame.uz/storage/users/4/books/RxfRVfhxdsFsbZln0bpfvDgfX9OoqVP9y5yz6CQX.pdf
3. Reynolds number, Wikipedia — https://en.wikipedia.org/wiki/Reynolds_number
4. ISO/TR 3666:1998 Viscosity of water (via NIST) — https://pmc.ncbi.nlm.nih.gov/articles/PMC6463310/pdf/nihms-1506514.pdf
5. ZAPUSK knowledge core, nodes "Turbulence" (219 sources), "Viscosity" (269), "Dittus–Boelter", "Gnielinski" — https://zapusk.io/api/knowledge/graph
