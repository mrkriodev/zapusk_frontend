---
title: "Yield strength of steel: σy and σ0.2, table of grades"
description: "Yield strength: the physical σy and the offset σ0.2 to GOST 1497-2023. Values for St3 (S245), 09G2S, 40Kh, 12Kh18N10T, D16T with GOST references."
h1: "Yield strength: definition, formula, values for steels"
lab_prompt: "Select a steel grade for {part}: working stress {σ} MPa, temperature {T} °C, safety factor {n}. Compare 09G2S, 40Kh and 12Kh18N10T by yield strength, price and weldability"
lab_note: ""
ask: "What is the yield strength of Inconel 718 after SLM and ageing?"
---
Yield strength is the stress at which a metal starts to deform plastically without an increase in load (the physical yield point \(\sigma_y\)) or at which the permanent strain reaches 0.2 % (the offset yield strength \(\sigma_{0.2}\)). It is the key property for strength calculations: a part must not work above it. For 09G2S of strength class 345 the yield strength is at least 345 MPa, for the austenitic 12Kh18N10T (AISI 321 analog) at least 196 MPa.

## Formula

Test methods are given in [GOST 1497-2023 "Metals. Methods of tension test"](https://protect.gost.ru/gost/details/97f88333-117c-46a9-b7e3-f08871aa8829) (replaced GOST 1497-84). The offset yield strength according to [GOST 1497-84, clause 4.5.4](https://www.ozis-venture.ru/files/docs/norm/ispit/GOST_1497-84.pdf):

\[
\sigma_{0.2} = \frac{F_{0.2}}{A_0}, \qquad [\sigma] = \frac{\sigma_y}{n_y}
\]

| Symbol | Quantity | SI unit |
|---|---|---|
| \(\sigma_y\) | physical yield point | Pa (MPa = N/mm²) |
| \(\sigma_{0.2}\) | offset yield strength at 0.2 % | Pa |
| \(F_{0.2}\) | force at 0.2 % permanent strain | N |
| \(A_0\) | initial cross-sectional area of the specimen | m² |
| \([\sigma]\), \(n_y\) | allowable stress and safety factor against yielding | Pa, — |

GOST 1497-2023 keeps the symbols \(\sigma_y\) and \(\sigma_{0.2}\); in ISO 6892-1:2019 they correspond to \(R_{eH}\), \(R_{eL}\) (upper and lower yield strength) and \(R_{p0.2}\) ([GOST 1497-2023, Annex A, Table A.1](https://base.garant.ru/408519207/53f89421bbdaf741eb2d1ecc4ddb4c33/)).

## Values (minimum requirements)

| Material and condition | Yield strength, MPa | Source |
|---|---|---|
| S245, rolled sections 4–20 mm (\(R_{yn}\)) | 245 | [SP 16.13330.2017, Table V.5](https://internet-law.ru/documents/prod/pravila/0/sp_16.html) |
| 09G2S, class 345, plate up to 100 mm (over 100 to 160 with a footnote) | 345 | [GOST 19281-2025, Table 10](https://base.garant.ru/413611208/) [проверить право цитирования] |
| 09G2S, class 345, bars and sections up to 140 mm | 345 | [GOST 19281-2025, Table 9](https://base.garant.ru/413611208/) |
| 09G2S, class 375, plate up to 50 mm (over 50 to 160 with a footnote) | 375 | [GOST 19281-2025, Table 10](https://base.garant.ru/413611208/) |
| 09G2S, class 375, bars up to 50 mm | 375 | [GOST 19281-2025, Table 9](https://base.garant.ru/413611208/) |
| 09G2S, class 355, plate up to 100 mm (over 100 to 160 with a footnote), bars up to 140 mm | 355 | [GOST 19281-2025, Tables 9, 10](https://base.garant.ru/413611208/) |
| 09G2S, class 265, plate up to 160 mm | 265 | [GOST 19281-2025, Table 10](https://base.garant.ru/413611208/) |
| 40Kh (AISI 5140 analog), oil quenching from 860 °C, tempering at 500 °C (25 mm blank) | 785 | [GOST 4543-2016, Table 8](https://base.garant.ru/71808866/) |
| 12Kh18N10T, bars up to 60 mm, quenched from 1020–1100 °C (\(\sigma_{0.2}\)) | 196 | [GOST 5949-2018, Table 3](https://base.garant.ru/72192300/) |
| 12Kh18N10T, plate over 4 mm, heat-treated (\(\sigma_{0.2}\)) | 235 | [GOST 7350-77, Table 2](https://base.garant.ru/3924237/) |
| D16T (AA2024 analog), unclad sheet 0.5–10.5 mm (\(\sigma_{0.2}\)) | 290 | [GOST 21631-2023, Table 7](https://base.garant.ru/408272399/) |

## Worked example

1. Specimen \(d_0 = 10\) mm, force at 0.2 % permanent elongation \(F_{0.2} = 27.1\) kN: \( A_0 = 78.54 \) mm², \( \sigma_{0.2} = 27\,100/78.54 = 345 \) MPa, which matches class 345.
2. A tension rod \(d = 16\) mm of 09G2S, \(\sigma_y = 345\) MPa, safety factor \(n_y = 1.5\) (for illustration; the factor is set by industry codes): \([\sigma] = 230\) MPa; \(A = 201\) mm²; allowable force 46.2 kN; force at onset of yielding 69.4 kN.

## Common mistakes

- Confusing yield strength with tensile (ultimate) strength \(\sigma_u\): for 09G2S class 345 they are 345 MPa and 480 MPa (bars) or 490 MPa (plate) according to GOST 19281-2025.
- Applying the value for thin products to thick plate: the requirements decrease as thickness grows (down to 265 MPa for 09G2S).
- Using \(\sigma_y\) in a structural calculation instead of the design resistance \(R_y = R_{yn}/\gamma_m\).
- Ignoring temperature: yield strength drops when the metal is heated.

{{lab}}

## Applications

Static strength calculations of parts, selection of grade and heat treatment, acceptance of metal by mill certificate; for SLM parts, verification of properties after printing and heat treatment (linked to the "Residual stresses" and "Hot isostatic pressing" nodes of the knowledge core).

## Related pages

- [Steel 09G2S](/spravochnik/materialy/stal-09g2s)
- [Steel 40Kh](/spravochnik/materialy/stal-40h)
- [Beam strength check](/spravochnik/raschety/raschet-balki-na-prochnost)
- [Young's modulus](/spravochnik/svoystva/modul-yunga)

## FAQ

**What is the yield strength of 09G2S steel?** 345 MPa for the common class 345 and 375 MPa for class 375 according to GOST 19281-2025, in force since 01.12.2026 ([Rosstandart](https://protect.gost.ru/gost/details/285c2ff3-99d2-4255-9ea6-6c9fb32c3c21)); before that date GOST 19281-2014 applied. Plate is also available in classes 265–355.

**What is the yield strength of ordinary St3 steel?** For the structural steel S245 the characteristic resistance is 245 MPa at a thickness of 4–20 mm ([SP 16.13330.2017, Table V.5](https://internet-law.ru/documents/prod/pravila/0/sp_16.html)).

**How does σy differ from σ0.2?** \(\sigma_y\) is determined from the yield plateau of the stress-strain curve; if there is no plateau (stainless steel, aluminium, hardened steel), the offset \(\sigma_{0.2}\) is determined instead ([GOST 5949-2018, note to Table 3](https://base.garant.ru/72192300/)).

**Are yield strength and tensile strength the same thing?** No. Tensile strength \(\sigma_u\) is the maximum stress before fracture; it is always higher than the yield strength.

## Sources

1. GOST 1497-2023 "Metals. Methods of tension test", Rosstandart — https://protect.gost.ru/gost/details/97f88333-117c-46a9-b7e3-f08871aa8829
2. GOST 1497-84 (superseded, cited for the formula) — https://www.ozis-venture.ru/files/docs/norm/ispit/GOST_1497-84.pdf
3. GOST 19281-2025 "High-strength rolled steel", in force from 01.12.2026, order No. 1628-st of 04.12.2025 (Rosstandart) — https://protect.gost.ru/gost/details/285c2ff3-99d2-4255-9ea6-6c9fb32c3c21; GOST 19281-2014 applied until 01.12.2026 — https://protect.gost.ru/gost/details/70f2c2d1-8390-4c37-840c-735e0654f3e2, text (Garant) — https://base.garant.ru/71032914/
4. GOST 5949-2018, Table 3 (Garant) — https://base.garant.ru/72192300/
5. GOST 21631-2023, Table 7 (Garant); the 2019 edition is suspended — https://base.garant.ru/408272399/
6. GOST 4543-2016, Table 8 (Garant) — https://base.garant.ru/71808866/
7. GOST 7350-77, Table 2 (Garant) — https://base.garant.ru/3924237/
8. SP 16.13330.2017 — https://internet-law.ru/documents/prod/pravila/0/sp_16.html
9. ZAPUSK knowledge core, nodes "Structural steels", "Residual stresses" — https://zapusk.io/api/knowledge/graph
10. ZAPUSK knowledge core GOST reference, grades ST-01…AL-01 (spec/material_data/gost_wave1, PR #157, not merged yet)
