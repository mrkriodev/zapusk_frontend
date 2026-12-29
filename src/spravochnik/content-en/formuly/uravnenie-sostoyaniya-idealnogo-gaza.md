---
title: "Ideal gas law: pV = nRT"
description: "The Clapeyron–Mendeleev equation pV = nRT and p = ρRT: formula, gas constant R = 8.314 J/(mol·K), R of air 287 J/(kg·K), examples and limits."
h1: "Ideal gas law: formula and examples"
lab_prompt: "Calculate the mass and density of {gas} at {p} and {T}, estimate the deviation from an ideal gas and the compressibility factor"
lab_note: "Mixtures and combustion products are calculated via chemical equilibrium (CEA) in the Lab."
ask: "Can methane be treated as an ideal gas at 10 MPa?"
---
The ideal gas law (the Clapeyron–Mendeleev equation) relates the pressure, volume, temperature and amount of a gas: \( pV = nRT \), where \(R = 8.314\,462\,618\) J/(mol·K) is the molar gas constant. In engineering form, via density: \( p = \rho R_{sp} T \); for dry air \(R_{sp} \approx 287.05\) J/(kg·K). The equation is accurate for rarefied gases and becomes inaccurate at high pressures and low temperatures.

## Formula

According to the [SPbPU lecture "Thermodynamics" (in Russian), eqs. 15.2–15.3](https://physics.spbstu.ru/userfiles/files/edu_methodical_polygroups/lecture15thermodynamic.pdf):

\[
pV = nRT = \frac{m}{M}RT, \qquad p = \rho R_{sp} T, \qquad R_{sp} = \frac{R}{M}
\]

| Symbol | Quantity | SI unit |
|---|---|---|
| \(p\) | absolute pressure | Pa |
| \(V\) | volume | m³ |
| \(n\) | amount of substance | mol |
| \(m\) | mass of gas | kg |
| \(M\) | molar mass | kg/mol |
| \(T\) | absolute temperature | K |
| \(R\) | molar gas constant | J/(mol·K) |
| \(R_{sp}\) | specific gas constant | J/(kg·K) |
| \(\rho\) | density | kg/m³ |

## Values

| Quantity | Value | Source |
|---|---|---|
| \(R\), CODATA 2018/2022 (exact) | 8.314 462 618… J/(mol·K) | [NIST CODATA](https://physics.nist.gov/cgi-bin/cuu/Value?r) |
| \(R^*\) in standard atmosphere models (US Standard Atmosphere 1976) | 8.31432 J/(mol·K) | [C. D. Griffin, after US Std Atm 1976](https://cdgriffin.me/stdatm.php), [Vestnik of BMSTU, 2004](https://vestniken.bmstu.ru/articles/425/425.pdf) |
| \(M\) of dry air | 0.0289644 kg/mol | [C. D. Griffin](https://cdgriffin.me/stdatm.php); [GOST 4401-81, Table 1: 28.964420 kg/kmol](https://meganorm.ru/mega_doc/norm/gost_gosudarstvennyj-standart/24/gost_4401-81_mezhgosudarstvennyy_standart_atmosfera.html) |
| \(R_{sp}\) of dry air | 287.05 J/(kg·K) | [Vestnik of BMSTU, eq. 6](https://vestniken.bmstu.ru/articles/425/425.pdf); [Wikipedia: 287.052874](https://en.wikipedia.org/wiki/Gas_constant) |
| Air density at 101 325 Pa and 15 °C | 1.225 kg/m³ | calculated below; standard atmosphere [GOST 4401-81](https://docs.cntd.ru/document/1200009588): 1.2250 kg/m³ at sea level ([text of the standard](https://meganorm.ru/mega_doc/norm/gost_gosudarstvennyj-standart/24/gost_4401-81_mezhgosudarstvennyy_standart_atmosfera.html)) |

## Worked example

1. Specific gas constant of air: \( R_{sp} = 8.314462618/0.0289644 = 287.06 \) J/(kg·K). With the "atmospheric" \(R^* = 8.31432\) the result is 287.05: a 0.002 % difference that does not affect engineering calculations.
2. Air density at sea level: \( \rho = \dfrac{101\,325}{287.06\cdot288.15} = 1.2250 \) kg/m³, which matches the standard atmosphere value.
3. Molar volume at 0 °C and 101 325 Pa: \( V_m = RT/p = 22.414 \) L/mol.
4. Mass of air in a 40 L cylinder at 15 MPa and 20 °C: \( m = \dfrac{15\cdot10^6\cdot0.040}{287.06\cdot293.15} = 7.13 \) kg. At 15 MPa air is no longer an ideal gas; an exact answer requires the compressibility factor \(Z\) [проверить величину поправки у инженера].

## Common mistakes

- Substituting the temperature in °C instead of K.
- Substituting gauge pressure instead of absolute pressure.
- Confusing the molar \(R\) (J/(mol·K)) with the specific \(R_{sp}\) (J/(kg·K)): an error of about 29 times for air.
- Taking the molar mass in g/mol with \(R\) in J/(mol·K): an error of 1000 times.
- Applying the equation to compressed gases and vapours near saturation without the \(Z\) correction.

{{lab}}

## Applications

Design of cylinders and receivers, air density for aerodynamics, pneumatic systems, engine gas paths; in the knowledge core, the equation most often appears together with isentropic flow and shock waves.

## Related pages

- [Bernoulli's equation](/spravochnik/formuly/uravnenie-bernulli)
- [Reynolds number](/spravochnik/svoystva/chislo-reynoldsa)
- Gibbs free energy (wave 2)
- Shock wave (wave 3)

## FAQ

**How is the ideal gas law written?** \( pV = nRT \) or \( pV = \frac{m}{M}RT \): the Clapeyron–Mendeleev equation.

**What is the universal gas constant?** \( R = 8.314\,462\,618 \) J/(mol·K); since 2019 the value is exact ([NIST CODATA](https://physics.nist.gov/cgi-bin/cuu/Value?r)).

**What is the gas constant of air?** About 287.05 J/(kg·K).

**When can a gas not be treated as ideal?** At high pressures, low temperatures and near condensation. In these cases a compressibility factor or real-gas equations of state are used.

## Sources

1. NIST CODATA, molar gas constant — https://physics.nist.gov/cgi-bin/cuu/Value?r
2. Lecture 15. Thermodynamics, SPbPU (in Russian) — https://physics.spbstu.ru/userfiles/files/edu_methodical_polygroups/lecture15thermodynamic.pdf
3. Vestnik of Bauman Moscow State Technical University. Natural Sciences, 2004 (standard atmosphere, R of air) — https://vestniken.bmstu.ru/articles/425/425.pdf
4. US Standard Atmosphere 1976, constants (C. D. Griffin) — https://cdgriffin.me/stdatm.php
5. GOST 4401-81 "Standard atmosphere. Parameters" — https://docs.cntd.ru/document/1200009588
6. ZAPUSK knowledge core, node "Ideal gas law": 140 sources, 1929 fragments — https://zapusk.io/api/knowledge/graph
