---
title: "Density of steel: 7850 kg/m³, table by grade"
description: "Steel density is 7850 kg/m³ (7.85 g/cm³), the value used in GOST product standards and SP 16. Density of stainless steel, 40Kh, cast iron, aluminium. Mass of a plate and a pipe."
h1: "Density of steel: 7850 kg/m³ and values for different grades"
lab_prompt: "Calculate the mass of the part {CAD file or dimensions} made of {material}, find the centre of mass and the mass moments of inertia"
lab_note: "For SLM parts with lattice infill, the fill fraction and porosity are taken into account."
ask: "What is the density of 316L steel after SLM?"
---
In calculations the density of steel is taken as 7850 kg/m³, or 7.85 g/cm³. This value is given in SP 16.13330.2017 for rolled steel and steel castings and is built into the mass tables of GOST product standards. Austenitic stainless steels are denser, 7900–7920 kg/m³, and alloyed structural steels slightly lighter, for example 7820 kg/m³ for 40Kh (AISI 5140 analog, for reference).

## Formula

\[
\rho = \frac{m}{V}, \qquad m = \rho V, \qquad m_{1\,m} = \rho A
\]

| Symbol | Quantity | SI unit |
|---|---|---|
| \(\rho\) | density | kg/m³ |
| \(m\) | mass | kg |
| \(V\) | volume | m³ |
| \(A\) | cross-sectional area | m² |
| \(m_{1\,m}\) | mass of one metre of rolled product | kg/m |

## Values at 20 °C

| Material | \(\rho\), kg/m³ | Source |
|---|---|---|
| Rolled steel and steel castings (structural design), including 09G2S | 7850 | [SP 16.13330.2017, Table B.1](https://api.faufcc.ru/api/assets/1eca6904-b356-4fa6-8659-9ba0d0b356e1) |
| Iron castings | 7200 | [SP 16.13330.2017, Table B.1](https://internet-law.ru/documents/prod/pravila/0/sp_16.html) |
| Carbon and low-alloy steel in rolled product mass tables (GOST 2591-2006, GOST 8732) | 7850 | [vestametall.ru](https://vestametall.ru/o-nas/plotnost-metallov-tablica/) [проверить по первоисточникам] |
| 40Kh | 7820, for reference (GOST 4543-2016 does not give density) | [splav-kharkov grade guide](http://www.splav-kharkov.com/mat_start.php?name_id=32) |
| 12Kh18N10T (AISI 321 analog) | 7920, for reference (GOST 5632 does not give density) | [splav-kharkov grade guide](http://www.splav-kharkov.com/mat_start.php?name_id=329) |
| 08Kh18N10, 12Kh18N10T in pipe mass tables | 7900 | [GOST 9941-2022, Annex A, via vestametall.ru](https://vestametall.ru/o-nas/plotnost-metallov-tablica/) [проверить] |
| 08Kh13, 12Kh13, 12Kh17 | 7700 | ibid. |
| For comparison: aluminium alloy D16 | 2770 | [GOST 4784-2019, Table 2](https://base.garant.ru/73542582/) |
| Pure iron α-Fe | ≈ 7874 | [uralpipe.ru](https://uralpipe.ru/metallopedia/plotnost-i-ves-stali) [проверить] |

Density decreases on heating due to thermal expansion: for 40Kh, from 7820 at 20 °C to 7670 kg/m³ at 500 °C, for reference ([promkrepez.ru](https://promkrepez.ru/info/steel-grades/stal-marki-40kh/), [splav-kharkov steel database](http://www.splav-kharkov.com/mat_start.php?name_id=32)).

## Worked example

1. Plate 2000×1000×10 mm: \( m = 7850\cdot2.0\cdot1.0\cdot0.010 = 157.0 \) kg.
2. Round bar \(d = 20\) mm, 1 m: \( m = 7850\cdot\pi\cdot0.02^2/4 = 2.466 \) kg; the GOST 2590-2006 table gives 2.47 kg ([metalguide.ru](https://metalguide.ru/sortament/krug/20)).
3. Pipe 57×3.5 mm, 1 m: \( m = 7850\cdot\pi(0.057^2 - 0.050^2)/4 = 4.62 \) kg.
4. The same plate of 12Kh18N10T (7920 kg/m³, for reference) weighs 158.4 kg, 0.9 % heavier. For mass estimates, the difference between steel grades is almost always smaller than the thickness tolerance of the product.

## Common mistakes

- Confusing kg/m³ and g/cm³: 7850 kg/m³ = 7.85 g/cm³ = 7.85 t/m³.
- Grade guides sometimes write "7850 kg/cm³": this is a typo, the correct unit is kg/m³.
- Calculating the mass of a pipe by its outer diameter as a solid bar.
- Using 7850 for aluminium alloys by template error: D16 has 2770 kg/m³ according to GOST 4784-2019 (2780 for D16ch).

{{lab}}

## Applications

Mass of rolled products and blanks, self-weight of structures, part mass for logistics and the cost of printing at the ZAPUSK Factory; density after SLM is an indicator of porosity.

## Related pages

- [Steel 12Kh18N10T](/spravochnik/materialy/stal-12h18n10t)
- [Steel 40Kh](/spravochnik/materialy/stal-40h)
- [Alloy D16T](/spravochnik/materialy/splav-d16t)
- [Second moment of area](/spravochnik/raschety/moment-inercii-secheniya)

## FAQ

**What is the density of steel in kg/m³?** 7850 kg/m³, the design value in SP 16.13330.2017 and GOST product standards.

**What is the density of stainless steel?** 7900–7920 kg/m³ for 08Kh18N10 and 12Kh18N10T (for reference), 7700 kg/m³ for the chromium steels 12Kh13 and 12Kh17.

**What is the density of steel in g/cm³?** 7.85 g/cm³.

**How much does 1 m³ of steel weigh?** 7.85 t.

## Sources

1. SP 16.13330.2017, Table B.1 (official copy by FAU FCS) — https://api.faufcc.ru/api/assets/1eca6904-b356-4fa6-8659-9ba0d0b356e1
2. Density of metals: table, Vesta Metall (with references to GOST 2591, GOST 8732, GOST 9941) — https://vestametall.ru/o-nas/plotnost-metallov-tablica/
3. Steel grade 40Kh, density on heating, promkrepez.ru, for reference — https://promkrepez.ru/info/steel-grades/stal-marki-40kh/
4. Steel and alloy grade guide: 40Kh — http://www.splav-kharkov.com/mat_start.php?name_id=32; 12Kh18N10T — http://www.splav-kharkov.com/mat_start.php?name_id=329
5. GOST 4784-2019, Table 2 (Garant) — https://base.garant.ru/73542582/
6. ZAPUSK knowledge core GOST reference, wave 1 (spec/material_data/gost_wave1, PR #157, not merged yet)
7. Round bar 20 to GOST 2590-2006, metalguide.ru — https://metalguide.ru/sortament/krug/20
8. ZAPUSK knowledge core: the materials table (/api/materials) gives densities of Inconel 718 (8220), SS316L (8000), CuCrZr (8840–8940), Ti-6Al-4V (4420) kg/m³ — https://zapusk.io/api/materials?lang=ru; node "Porosity" (151 sources) — https://zapusk.io/api/knowledge/graph
