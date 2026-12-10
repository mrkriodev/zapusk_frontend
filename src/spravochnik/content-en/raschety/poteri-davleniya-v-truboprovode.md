---
title: "Pressure loss in a pipeline: online calculator"
description: "Online hydraulic pipeline calculation: pressure loss by the Darcy–Weisbach equation, Colebrook friction factor, minor losses, worked example."
h1: "Pressure loss in a pipeline: calculator and formulas"
lab_prompt: "Perform a hydraulic calculation of the pipeline: fluid {fluid}, flow rate {Q}, route {segments with lengths and diameters}, fittings {fittings}. Find the pressure loss and select a pump"
lab_note: "Branched networks and compressible gases are handled only in the Lab."
ask: "What water velocity in a pipe keeps the loss below 100 Pa/m?"
---
Friction pressure loss along a pipe is calculated with the Darcy–Weisbach equation: \( \Delta p = \lambda \frac{L}{d}\frac{\rho v^2}{2} \). The Darcy friction factor \(\lambda\) depends on the Reynolds number and the relative roughness of the pipe. Minor losses at bends, valves and contractions are added to the friction loss.

## Formulas

Darcy–Weisbach ([TPU, "Hydraulic resistances" (in Russian), eq. 2.80](https://portal.tpu.ru/SHARED/s/SMAILOV/teaching/hydraulics/Tab1/hydraulic_friction.pdf)):

\[
\Delta p_{fr} = \lambda\,\frac{L}{d}\,\frac{\rho v^2}{2}, \qquad \Delta p_{loc} = \sum\zeta\,\frac{\rho v^2}{2}, \qquad \mathrm{Re} = \frac{v d}{\nu}
\]

The factor \(\lambda\) by flow regime:

| Regime | Formula | Source |
|---|---|---|
| Laminar, \(\mathrm{Re} < 2300\) | \( \lambda = 64/\mathrm{Re} \) | [TPU](https://portal.tpu.ru/SHARED/s/SMAILOV/teaching/hydraulics/Tab1/hydraulic_friction.pdf) |
| Smooth pipes, \(4000 < \mathrm{Re} < 10^5\) | Blasius: \( \lambda = 0.3164/\mathrm{Re}^{0.25} \) | [KFU, Kireev B. N. (in Russian)](https://kpfu.ru//staff_files/F70400431/Lab.pr._zan.po_osn.gidr.gidr_i_pnevm.sist.pech.pdf) |
| Turbulent, any roughness | Colebrook–White: \( \dfrac{1}{\sqrt\lambda} = -2\lg\left(\dfrac{\Delta/d}{3.7} + \dfrac{2.51}{\mathrm{Re}\sqrt\lambda}\right) \) | [ScienceDirect, review](https://www.sciencedirect.com/science/article/pii/S0093641321001026) |
| Explicit substitute for Colebrook | Haaland: \( \dfrac{1}{\sqrt\lambda} = -1.8\lg\left[\left(\dfrac{\Delta/d}{3.7}\right)^{1.11} + \dfrac{6.9}{\mathrm{Re}}\right] \), deviation under ±1.5 % | [ScienceDirect](https://www.sciencedirect.com/science/article/pii/S0093641321001026), [HAL](https://hal.science/hal-01586547v1/file/article.pdf) |
| Transition zone, engineering | Altshul: \( \lambda = 0.11\left(\Delta/d + 68/\mathrm{Re}\right)^{0.25} \) | [KFU](https://kpfu.ru//staff_files/F70400431/Lab.pr._zan.po_osn.gidr.gidr_i_pnevm.sist.pech.pdf) |

| Symbol | Quantity | SI unit |
|---|---|---|
| \(\Delta p\) | pressure loss | Pa |
| \(\lambda\) | Darcy friction factor | — |
| \(L\), \(d\) | length and inner diameter of the pipe | m |
| \(v\) | mean velocity, \(v = 4Q/(\pi d^2)\) | m/s |
| \(\rho\), \(\nu\) | density and kinematic viscosity | kg/m³, m²/s |
| \(\Delta\) | equivalent roughness | m |
| \(\zeta\) | minor loss coefficient | — |

## Values

| Parameter | Value | Source |
|---|---|---|
| Water at 20 °C: \(\nu\) | 1.0034 mm²/s (\(\eta\) = 1.0016 mPa·s) | [ISO/TR 3666 via NIST](https://pmc.ncbi.nlm.nih.gov/articles/PMC6463310/pdf/nihms-1506514.pdf), [iTeh](https://standards.iteh.ai/catalog/standards/iso/70adf4f5-8a88-432a-8746-78563375a952/iso-tr-3666-1998) |
| Water at 20 °C: \(\rho\) | 998.2 kg/m³ | [PMC, Table 2](https://pmc.ncbi.nlm.nih.gov/articles/PMC11819911/table/materials-18-00719-t002/) |
| \(\Delta\): new seamless steel | 0.02–0.05 mm | [TIIAME textbook (in Russian), table to eq. 1.122](https://staff.tiiame.uz/storage/users/53/books/4lWS1p6F7R9PWkkHbnxutNk4ICYrm1TvNc4ApmO6.pdf) |
| \(\Delta\): new welded steel | 0.04–0.1 mm | ibid. |
| \(\Delta\): used steel | 0.15–0.3 mm | ibid. |

## Worked example

Water at 20 °C, welded steel pipe \(d = 50\) mm (inner), \(L = 100\) m, flow rate \(Q = 5\) m³/h, \(\Delta = 0.05\) mm.

1. \( v = \dfrac{5/3600}{\pi\cdot0.05^2/4} = 0.707 \) m/s.
2. \( \mathrm{Re} = 0.707\cdot0.05/1.0034\cdot10^{-6} = 35\,248 \): turbulent flow.
3. Colebrook: \(\lambda = 0.0253\) (Haaland 0.0250, Altshul 0.0256; Blasius for a smooth pipe 0.0231).
4. \( \Delta p = 0.0253\cdot\dfrac{100}{0.05}\cdot\dfrac{998.2\cdot0.707^2}{2} = 12.6 \) kPa, or 1.29 m H₂O.
5. Minor losses, for illustration: 4 bends with \(\zeta = 0.3\) each and a gate valve with \(\zeta = 0.5\) [проверить коэффициенты по справочнику Идельчика] add another 0.42 kPa; 13.1 kPa in total.

{{calculator}}

## Common mistakes

- Using the outer diameter instead of the inner one: for a 57×3.5 pipe the diameter error is 14 % and the loss error is about 2 times.
- Using Blasius for a rough steel pipe: the loss is underestimated.
- Confusing the Darcy and Fanning friction factors: \(\lambda = 4f_F\).
- Forgetting that water viscosity at 5 °C is about 1.5 times higher than at 20 °C (1.52 versus 1.004 mm²/s, [aquafresca.ru](https://aquafresca.ru/articles/obsluzhivanie-nastroyka-proektirovanie/gidravlicheskiy-raschyet-sistemy-vodoochistki/)) [проверить].

{{lab}}

## Applications

Water and oil systems, hydraulic drives, cooling channels in parts printed by SLM: such channels are rougher than drawn tubes, which links the "Roughness" and "SLM" nodes in the knowledge core.

## Related pages

- [Reynolds number](/spravochnik/svoystva/chislo-reynoldsa)
- [Bernoulli's equation](/spravochnik/formuly/uravnenie-bernulli)
- Fluid viscosity (wave 2)
- Surface roughness Ra (wave 2)

## FAQ

**How do you calculate pressure loss in a pipeline?** Find the velocity and the Reynolds number, determine \(\lambda\) with Colebrook or Altshul and substitute it into the Darcy–Weisbach equation. Add the minor losses \(\sum\zeta\,\rho v^2/2\).

**How do you do a hydraulic pipeline calculation online?** Enter the flow rate, diameter, length, pipe material and fittings into the calculator above: it returns the pressure loss and the flow regime.

**What roughness should be used for a steel pipe?** 0.02–0.05 mm for new seamless pipe, 0.04–0.1 mm for new welded pipe, 0.15–0.3 mm for used pipe ([TIIAME textbook (in Russian)](https://staff.tiiame.uz/storage/users/53/books/4lWS1p6F7R9PWkkHbnxutNk4ICYrm1TvNc4ApmO6.pdf)).

**How does pressure loss differ from head loss?** They are the same quantity in different units: \(h = \Delta p/(\rho g)\). For water, 10 kPa is about 1 m H₂O.

## Sources

1. Smailov, TPU. Hydraulic resistances (in Russian) — https://portal.tpu.ru/SHARED/s/SMAILOV/teaching/hydraulics/Tab1/hydraulic_friction.pdf
2. Kireev B. N. Study guide, KFU (in Russian) — https://kpfu.ru//staff_files/F70400431/Lab.pr._zan.po_osn.gidr.gidr_i_pnevm.sist.pech.pdf
3. Uncertainty of pipe flow friction factor equations, ScienceDirect — https://www.sciencedirect.com/science/article/pii/S0093641321001026
4. Brkić D. Review of explicit approximations to the Colebrook relation, HAL — https://hal.science/hal-01586547v1/file/article.pdf
5. ISO/TR 3666:1998 Viscosity of water (via NIST) — https://pmc.ncbi.nlm.nih.gov/articles/PMC6463310/pdf/nihms-1506514.pdf
6. Hydraulics textbook, TIIAME (equivalent roughness, in Russian) — https://staff.tiiame.uz/storage/users/53/books/4lWS1p6F7R9PWkkHbnxutNk4ICYrm1TvNc4ApmO6.pdf
7. ZAPUSK knowledge core, nodes "Turbulence", "Viscosity", "Roughness" — https://zapusk.io/api/knowledge/graph
