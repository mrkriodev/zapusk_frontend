---
title: "Beam strength check online: formulas and example"
description: "Beam strength check for normal and shear stresses: M/W ≤ Ry·γc to SP 16.13330. Online calculator, an example with I-beam No. 20."
h1: "Beam strength check: formulas, example, calculator"
lab_prompt: "Check the beam {section} of {steel} for strength and stability: span {L} m, design load {q} kN/m, lateral restraint {bracing}, to SP 16.13330.2017. Show all checks and utilization ratios"
lab_note: ""
ask: "Which I-beam can carry 3 t over a 6 m span?"
---
A beam strength check verifies that the largest normal bending stress does not exceed the design resistance of the steel: \( \sigma = M/W \le R_y\gamma_c \). For steel structures this is formula (41) of SP 16.13330.2017. Shear stresses from the transverse force are checked separately, and stiffness is checked by deflection.

## Formulas

According to [SP 16.13330.2017, clause 8.2.1](https://internet-law.ru/documents/prod/pravila/0/sp_16.html), for class 1 beams in the elastic range:

\[
\frac{M_x}{W_{x}} \le R_y\gamma_c \quad (41), \qquad \frac{Q\,S_x}{I_x\,t_w} \le R_s\gamma_c \quad (42)
\]

For a simply supported beam with a uniform load \( M_{max} = qL^2/8 \), \( Q_{max} = qL/2 \); for a force at midspan \( M_{max} = PL/4 \) ([TPU, "Strength of Materials" (in Russian)](https://portal.tpu.ru/files/departments/publish/YuTI_Hohlov.pdf)).

| Symbol | Quantity | SI unit |
|---|---|---|
| \(M_x\) | bending moment | N·m |
| \(Q\) | shear force | N |
| \(W_x\) | elastic section modulus | m³ |
| \(S_x\) | first moment of area of the half-section | m³ |
| \(I_x\) | second moment of area of the section | m⁴ |
| \(t_w\) | web thickness | m |
| \(R_y\), \(R_s\) | design resistances in tension (based on yield strength) and in shear | Pa |
| \(\gamma_c\) | service condition factor | — |

## Values

| Parameter | Value | Source |
|---|---|---|
| \(R_y\) of steel S245, rolled sections 4–20 mm | 240 N/mm² (\(R_{yn}\) = 245) | [SP 16.13330.2017, Table V.5](https://internet-law.ru/documents/prod/pravila/0/sp_16.html) |
| \(R_y\) of steel S345, 4–10 mm / 10–20 mm | 340 / 320 N/mm² | [SP 16.13330.2017, Table V.5](https://internet-law.ru/documents/prod/pravila/0/sp_16.html) |
| \(R_s\) | \(0.58\,R_y\) [проверить по табл. 2 СП 16] | SP 16.13330.2017 |
| \(\gamma_c\) | 0.90 for beams under halls, stands and archives; otherwise per Table 1 | [SP 16.13330.2017, Table 1](https://internet-law.ru/documents/prod/pravila/0/sp_16.html) |
| I-beam No. 20: \(W_x\), \(S_x\), \(I_x\), \(s\) | 184 cm³, 104 cm³, 1840 cm⁴, 5.2 mm | [GOST 8239-89](https://www.metall-energy.ru/data/file/gosty/balka/gost_8239-89.pdf) [проверить право цитирования] |

## Worked example

I-beam No. 20 of steel S245, simply supported beam \(L = 4\) m, design load \(q = 10\) kN/m, \(\gamma_c = 1.0\) [проверить для конкретного объекта].

1. \( M = 10\cdot 4^2/8 = 20.0 \) kN·m; \( Q = 10\cdot 4/2 = 20.0 \) kN.
2. \( \sigma = 20\,000 / 184\cdot10^{-6} = 108.7 \) MPa; \( 108.7 / 240 = 0.45 \): the check passes.
3. \( \tau = 20\,000\cdot104\cdot10^{-6} / (1840\cdot10^{-8}\cdot 5.2\cdot10^{-3}) = 21.7 \) MPa; \( R_s = 139 \) MPa; utilization 0.16.
4. For \(q = 25\) kN/m the required \( W \ge 208.3 \) cm³: I-beam No. 20 fails, the next size is needed (No. 22, \(W_x\) = 232 cm³ [проверить по ГОСТ 8239]).

{{calculator}}

## Common mistakes

- Using the yield strength instead of the design resistance \(R_y\) and ignoring \(\gamma_c\).
- Forgetting the lateral-torsional buckling check: a long unrestrained I-beam loses stability before it reaches \(R_y\).
- Checking against the characteristic load: strength is checked for the design load, deflection for the characteristic load.
- Mixing up \(W_x\) and \(I_x\): \(W = I/y_{max}\), cm³ versus cm⁴.

{{lab}}

## Applications

Platform and floor beams, spreader beams and monorails, equipment frames; for machine parts the same formula \(M/W\) is used with the allowable stress instead of \(R_y\).

## Related pages

- [Beam deflection](/spravochnik/raschety/progib-balki)
- [Second moment of area](/spravochnik/raschety/moment-inercii-secheniya)
- [Yield strength](/spravochnik/svoystva/predel-tekuchesti)
- [Steel 09G2S](/spravochnik/materialy/stal-09g2s)

## FAQ

**How do you check a beam for strength?** Find the maximum bending moment, divide it by the section modulus and compare with \(R_y\gamma_c\). Then check the shear stresses and the deflection.

**How do you run a strength check online?** Enter the scheme, load, span and section into the calculator above: it calculates the stresses with formulas (41) and (42) of SP 16 and selects an I-beam.

**How does a strength check differ from a deflection check?** Strength compares stresses with \(R_y\) under the design load; deflection compares displacements with \(L/n\) under the characteristic load. The beam must pass both checks.

**How is the strength of a pipeline checked?** By other codes: pipelines and pressure vessels have their own methods with allowable stresses. This will be a separate reference page (wave 2).

## Sources

1. SP 16.13330.2017 "Steel Structures", clause 8.2.1, Tables 1, V.5, B.1 — https://internet-law.ru/documents/prod/pravila/0/sp_16.html
2. GOST 8239-89 "Hot-rolled steel I-beams" — https://www.metall-energy.ru/data/file/gosty/balka/gost_8239-89.pdf
3. Khokhlov V. A. et al. Strength of Materials (in Russian). TPU, 2011 — https://portal.tpu.ru/files/departments/publish/YuTI_Hohlov.pdf
4. ZAPUSK knowledge core, node "Structural steels" — https://zapusk.io/api/knowledge/graph
