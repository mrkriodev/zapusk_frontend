---
title: "Beam deflection: online calculator and formulas"
description: "Online beam deflection calculator: simply supported beam and cantilever, uniform and point load. Formulas, an example with I-beam No. 20, SP 20 limits."
h1: "Beam deflection: calculator and formulas"
lab_prompt: "Calculate the beam deflection: scheme {scheme}, span {L} m, load {q} kN/m, section {section}, material {material}. Compare with SP 20.13330 and select a section with a margin of 1.2"
lab_note: "Continuous beams, variable sections and combined loads are handled only in the Lab."
ask: "What deflection is allowed for a floor beam with a 5 m span?"
---
Beam deflection is the largest vertical displacement of the beam axis under load. For a simply supported beam with a uniform load it equals \( f = \frac{5qL^4}{384EI} \): deflection grows with the fourth power of the span and falls in inverse proportion to the section stiffness \(EI\). The result is compared with the deflection limit of SP 20.13330.2016, for example \(L/200\) for a 6 m span.

## Formulas

Basic cases (linear elasticity, small displacements, constant section) follow the [TPU textbook "Strength of Materials" (in Russian)](https://portal.tpu.ru/files/departments/publish/YuTI_Hohlov.pdf) and the [Omni Calculator formula summary](https://www.omnicalculator.com/construction/beam-deflection):

| Scheme | Maximum deflection | Where |
|---|---|---|
| Simply supported beam, uniform load \(q\) | \( f = \dfrac{5qL^4}{384EI} \) | midspan |
| Simply supported beam, force \(P\) at midspan | \( f = \dfrac{PL^3}{48EI} \) | midspan |
| Cantilever, force \(P\) at the tip | \( f = \dfrac{PL^3}{3EI} \) | free end |
| Cantilever, uniform load \(q\) | \( f = \dfrac{qL^4}{8EI} \) | free end |

The general method for any scheme is double integration of the elastic curve equation \( EI\,y'' = M(x) \) ([TPU, formula 7.33](https://portal.tpu.ru/files/departments/publish/YuTI_Hohlov.pdf)).

| Symbol | Quantity | SI unit |
|---|---|---|
| \(f\) | deflection | m |
| \(q\) | uniform load | N/m |
| \(P\) | point load | N |
| \(L\) | span or cantilever length | m |
| \(E\) | Young's modulus of the material | Pa |
| \(I\) | second moment of area of the section | m⁴ |

## Design values

| Parameter | Value | Source |
|---|---|---|
| \(E\) of rolled steel | 2.06·10⁵ MPa | [SP 16.13330.2017, Table B.1](https://internet-law.ru/documents/prod/pravila/0/sp_16.html) |
| \(I_x\) of I-beam No. 20 | 1840 cm⁴ | [GOST 8239-89, Table 1](https://www.metall-energy.ru/data/file/gosty/balka/gost_8239-89.pdf) [проверить право цитирования] |
| Deflection limit of floor beams open to view | \(L/120\) for \(L \le 1\) m; \(L/150\) for 3 m; \(L/200\) for 6 m | [SP 20.13330.2016, Table D.1](https://mchs.gov.ru/uploads/document/2025-04-18/8816d4293b285b2e72e149f6cea13cf2.pdf) |

For intermediate spans the limit is found by linear interpolation ([SP 20.13330.2016, Table D.1](https://mchs.gov.ru/uploads/document/2025-04-18/8816d4293b285b2e72e149f6cea13cf2.pdf)).

## Worked example

I-beam No. 20 to GOST 8239-89, simply supported, span \(L = 4\) m, characteristic uniform load \(q = 10\) kN/m, \(E = 2.06\cdot10^{11}\) Pa, \(I = 1840\cdot10^{-8}\) m⁴.

1. \( f = \dfrac{5\cdot 10\,000\cdot 4^4}{384\cdot 2.06\cdot10^{11}\cdot 1840\cdot10^{-8}} = 8.79 \) mm, that is \(L/455\).
2. Deflection limit for 4 m: interpolating between 20 mm (3 m, \(L/150\)) and 30 mm (6 m, \(L/200\)) gives 23.3 mm.
3. \(8.79 < 23.3\) mm: the stiffness is sufficient with a margin of 2.65.

For comparison: a 20 kN force at midspan of the same span gives 7.04 mm, and a 5 kN force at the tip of a 2 m cantilever gives 3.52 mm.

{{calculator}}

## Common mistakes

- Substituting \(I\) in cm⁴ and \(E\) in Pa without conversion: an error of 10⁸ times.
- Calculating deflection from the design load with the load factor. Under SP 20, deflection is checked against the characteristic loads listed in Table D.1 [проверить формулировку у инженера].
- Mixing up \(I_x\) and \(I_y\): an I-beam laid flat is 16 times more flexible (\(I_y = 115\) cm⁴ according to [GOST 8239-89](https://www.metall-energy.ru/data/file/gosty/balka/gost_8239-89.pdf)).
- Applying the simply supported formula to a fixed-end beam: the deflection is overestimated 5 times (\(qL^4/384EI\) versus \(5qL^4/384EI\)).

{{lab}}

## Applications

Floor and platform beams, machine brackets and cantilevers, equipment frames, and housing parts designed and printed at the ZAPUSK Factory.

## Related pages

- [Second moment of area](/spravochnik/raschety/moment-inercii-secheniya)
- [Beam strength check](/spravochnik/raschety/raschet-balki-na-prochnost)
- [Young's modulus](/spravochnik/svoystva/modul-yunga)
- [Steel 09G2S](/spravochnik/materialy/stal-09g2s)

## FAQ

**How do you calculate beam deflection?** Choose the support scheme and the load, find the second moment of area of the section and substitute it into the formula: for a simply supported beam with a uniform load \(f = 5qL^4/(384EI)\). Compare the result with the deflection limit of SP 20.13330.2016.

**What beam deflection is allowed?** For floor beams open to view, from \(L/120\) for spans up to 1 m to \(L/200\) for 6 m, with interpolation in between ([SP 20.13330.2016, Table D.1](https://mchs.gov.ru/uploads/document/2025-04-18/8816d4293b285b2e72e149f6cea13cf2.pdf)).

**How do you calculate beam deflection online?** Enter the span, load, modulus of elasticity and second moment of area into the calculator above. It shows the deflection in mm and compares it with the limit.

**Why does a cantilever deflect more than a beam on two supports?** For the same length and load, a cantilever gives \(qL^4/8EI\) against \(5qL^4/384EI\) for a simply supported beam: 9.6 times more.

## Sources

1. Khokhlov V. A. et al. Strength of Materials (in Russian). Tomsk: TPU, 2011 — https://portal.tpu.ru/files/departments/publish/YuTI_Hohlov.pdf
2. SP 16.13330.2017 "Steel Structures", Table B.1 — https://internet-law.ru/documents/prod/pravila/0/sp_16.html
3. SP 20.13330.2016 "Loads and Actions", Table D.1 — https://mchs.gov.ru/uploads/document/2025-04-18/8816d4293b285b2e72e149f6cea13cf2.pdf
4. GOST 8239-89 "Hot-rolled steel I-beams" — https://www.metall-energy.ru/data/file/gosty/balka/gost_8239-89.pdf
5. Omni Calculator, Beam Deflection — https://www.omnicalculator.com/construction/beam-deflection
6. ZAPUSK knowledge core: the graph has no separate "beam deflection" node; the closest is "Structural steels" (273 sources) — https://zapusk.io/api/knowledge/graph
