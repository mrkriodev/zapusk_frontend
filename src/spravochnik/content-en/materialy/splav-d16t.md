---
title: "D16T (AA2024 analog): duralumin properties, GOST 4784, composition"
description: "Alloy D16T (duralumin): composition to GOST 4784-2019, sheet properties to GOST 21631-2023, density 2770 kg/m³, modulus of elasticity, equivalent 2024."
h1: "D16T: composition, properties, GOST, equivalent 2024"
lab_prompt: "Replace the steel part {description} with D16T of the same stiffness; estimate the mass, strength and deflection"
lab_note: "For printing, a comparison with AlSi10Mg after SLM."
ask: "How does D16T differ from AMg6, and which is better for a frame?"
---
D16T (AA2024 analog) is a wrought aluminium alloy of the Al–Cu–Mg system (duralumin) in the solution-treated and naturally aged condition: the letter "T" denotes the temper, not a different grade. The composition of alloy D16 is set by GOST 4784-2019. Unclad D16T sheets 0.5–10.5 mm thick according to GOST 21631-2023 have a tensile strength of at least 440 MPa and a yield strength of at least 290 MPa; the density of alloy D16 is 2770 kg/m³ according to GOST 4784-2019. The international equivalent is AA 2024.

## Chemical composition

Mass fraction, %, according to GOST 4784-2019 ([via metallosplav.ru](https://metallosplav.ru/spravochnik/splavy/d16/)) [проверить по тексту ГОСТ и право цитирования]:

| Cu | Mg | Mn | Si | Fe | Zn | Ti | Cr | Al |
|---|---|---|---|---|---|---|---|---|
| 3.8–4.9 | 1.2–1.8 | 0.30–0.9 | ≤ 0.50 | ≤ 0.50 | ≤ 0.25 | ≤ 0.15 | ≤ 0.10 | balance |

Other impurities: each ≤ 0.05 %, total ≤ 0.15 %; Ti + Zr ≤ 0.20 %.

## Mechanical properties (summary)

Sheets, solution-treated and naturally aged, minimum values according to the current [GOST 21631-2023, clause 5.4, Table 7](https://base.garant.ru/408272399/) [проверить право цитирования]. Elongation δ is measured on specimens with \(l_0 = 11.3\sqrt{F}\):

| Designation | Thickness, mm | \(\sigma_u\), MPa | \(\sigma_{0.2}\), MPa | \(\delta\), % |
|---|---|---|---|---|
| D16T | 0.5–1.5 | 440 | 290 | 13 |
| D16T | over 1.5 to 6.0 | 440 | 290 | 11 |
| D16T | over 6.0 to 10.5 | 440 | 290 | 10 |
| D16AT (clad) | 0.5–1.5 | 405 | 270 | 13 |
| D16AT (clad) | over 1.5 to 6.0 | 425 | 275 | 11 |
| D16AT (clad) | over 6.0 to 10.5 | 425 | 275 | 10 |

Status of the standard: GOST 21631-2019 was suspended by Rosstandart order No. 1374-st of 23.12.2020 ([Garant](https://base.garant.ru/74696970/)), and from that date the reinstated GOST 21631-76 applied ([Garant](https://base.garant.ru/6177631/)). Since 01.02.2024 GOST 21631-2023 has been in force, order No. 1251-st ([Rosstandart](https://protect.gost.ru/gost/details/68bcabaa-fe23-4a9b-b7cc-adcefbd02702)). Bars, plates and tubes have their own requirements (GOST 51834, GOST 17232, GOST 18482) [проверить актуальные редакции].

## Physical properties

| Property | Value | Source |
|---|---|---|
| Density | 2770 kg/m³ (2.77 kg/dm³); 2780 kg/m³ is the high-purity grade D16ch | [GOST 4784-2019, Table 2](https://base.garant.ru/73542582/) |
| Modulus of elasticity | 72 GPa; not specified by GOST 4784 and 21631 | [GOST 34233.1-2017, informative Annex V, Table V.1](https://base.garant.ru/72222584/3e22e51c74db8e0b182fad67b502e640/); the same in the [grade guide](https://splav-kharkov.com/mat_start.php?name_id=1438) |
| Poisson's ratio | 0.33, for reference (per the 2024-T3 analog) | [ASM / MatWeb](https://asm.matweb.com/search/SpecificMaterial.asp?bassnum=ma2024t3) |
| Shear modulus | 28 GPa, for reference (2024-T3) | [ASM / MatWeb](https://asm.matweb.com/search/SpecificMaterial.asp?bassnum=ma2024t3) |
| Thermal conductivity | 121 W/(m·K) at 25 °C (2024-T3), 130 at 100 °C (grade guide), for reference | [ASM / MatWeb](https://asm.matweb.com/search/SpecificMaterial.asp?bassnum=ma2024t3), [grade guide](https://splav-kharkov.com/mat_start.php?name_id=1438) |
| Coefficient of linear expansion, 20–100 °C | 22.9·10⁻⁶ 1/K, for reference | [grade guide](https://splav-kharkov.com/mat_start.php?name_id=1438) |
| Hardness | 105 HB, for reference | [grade guide](https://splav-kharkov.com/mat_start.php?name_id=1438) |
| Maximum service temperature | 80 °C for the naturally aged alloy (limited by corrosion resistance), for reference; 120 °C is also quoted [проверить] | [metallalloy.info](https://www.metallalloy.info/14spr_alum.php), [inner.su](https://inner.su/articles/alyuminievye-splavy-tablitsa-marok-amg-d16-v95-ad31/) |

## Worked example: D16T versus steel

Compare D16T (\(\sigma_{0.2}\) = 290 MPa, \(\rho\) = 2770, \(E\) = 72 GPa) and 09G2S (\(\sigma_y\) = 345 MPa, \(\rho\) = 7850, \(E\) = 206 GPa).

1. Specific strength \(\sigma/\rho\): D16T 105 kN·m/kg, 09G2S 44 kN·m/kg; duralumin is 2.4 times better in strength per unit mass.
2. A plate of equal bending stiffness: the D16T plate is \( (206/72)^{1/3} = 1.42 \) times thicker and weighs 0.50 of the steel one.
3. A rod of equal axial stiffness: the mass is 1.01 of the steel one, so there is no gain. Aluminium pays off where bending governs and mass matters.

## Common mistakes

- Treating D16T as a separate grade: it is alloy D16 in the "T" temper.
- Fusion welding D16T: it is not recommended; spot and seam welding are acceptable, and joints are usually riveted, for reference ([metallalloy.info](https://www.metallalloy.info/14spr_alum.php)); the GOST does not regulate this.
- Heating above the service temperature (for example, during oven paint curing): the conservative limit for naturally aged D16T is 80 °C (for reference); above it strength and corrosion resistance drop.
- Using it without corrosion protection: clad D16AT and anodizing exist for this purpose.

{{lab}}

## Related pages

- [Young's modulus](/spravochnik/svoystva/modul-yunga)
- [Yield strength](/spravochnik/svoystva/predel-tekuchesti)
- [Steel 09G2S](/spravochnik/materialy/stal-09g2s)
- AMg6, AlSi10Mg (wave 2)

## FAQ

**What does the letter T in D16T mean?** The temper: solution treatment and natural ageing.

**Which GOST covers D16T?** Grade and composition: GOST 4784-2019; sheets: GOST 21631-2023 (in force since 01.02.2024, the 2019 edition is suspended); plates, bars and tubes: separate standards.

**What is the density of D16T?** 2770 kg/m³ according to GOST 4784-2019, 2.8 times less than steel (7850). The value 2780 refers to D16ch.

**What is the equivalent of D16T?** AA 2024 / EN AW-2024 by composition; the property requirements for semi-finished products differ ([metalguide.ru](https://metalguide.ru/materialy/splav-d16-harakteristiki-i-primenenie)).

## Sources

1. Alloy D16 to GOST 4784-2019, metallosplav.ru — https://metallosplav.ru/spravochnik/splavy/d16/
2. GOST 4784-2019, Table 2, density (Garant) — https://base.garant.ru/73542582/
3. GOST 21631-2023 "Sheets of aluminium and aluminium alloys", clause 5.4, Table 7 (Garant) — https://base.garant.ru/408272399/
4. GOST 21631-2023, Rosstandart record — https://protect.gost.ru/gost/details/68bcabaa-fe23-4a9b-b7cc-adcefbd02702
5. GOST 21631-2019, status "suspended" (Garant) — https://base.garant.ru/74696970/
6. GOST 21631-76, status (Garant) — https://base.garant.ru/6177631/
7. GOST 34233.1-2017, Annex V, Table V.1 (Garant) — https://base.garant.ru/72222584/3e22e51c74db8e0b182fad67b502e640/
8. Steel and alloy grade guide, D16, for reference — https://splav-kharkov.com/mat_start.php?name_id=1438
9. ASM / MatWeb, Aluminum 2024-T3 (equivalent), for reference — https://asm.matweb.com/search/SpecificMaterial.asp?bassnum=ma2024t3
10. metallalloy.info, aluminium alloys (welding, service temperature), for reference — https://www.metallalloy.info/14spr_alum.php
11. ZAPUSK knowledge core GOST reference, grade AL-01 (spec/material_data/gost_wave1, PR #157, not merged yet)
12. ZAPUSK knowledge core, nodes "Aluminium alloys" (233 sources), "AlSi10Mg" — https://zapusk.io/api/knowledge/graph
