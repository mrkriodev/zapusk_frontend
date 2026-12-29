---
title: "Young's modulus: formula and values for steel and alloys"
description: "Young's modulus (modulus of elasticity) E = σ/ε: formula, units, values for steel, stainless steel, D16T, copper, titanium. Example of rod elongation."
h1: "Young's modulus: formula, values for steels and alloys"
lab_prompt: "Select a material for {part} with a deflection limit of {value} and a mass limit of {value}; compare steel, D16T and titanium by \\(E\\) and \\(E/\\rho\\)"
lab_note: "For SLM parts, anisotropy after printing is taken into account."
ask: "What is the modulus of elasticity of steel at 400 °C?"
---
Young's modulus \(E\), or the modulus of elasticity in tension, is the proportionality factor between stress and strain in tension or compression in the elastic range: \( \sigma = E\varepsilon \). For rolled steel, structural calculations use \(E = 2.06\cdot10^5\) MPa; for aluminium alloys about 70 GPa. The larger \(E\), the stiffer the material.

## Formula

\[
E = \frac{\sigma}{\varepsilon} = \frac{F\,L_0}{A\,\Delta L}, \qquad \Delta L = \frac{F L_0}{E A}
\]

| Symbol | Quantity | SI unit |
|---|---|---|
| \(E\) | Young's modulus | Pa (MPa, GPa in practice) |
| \(\sigma\) | normal stress, \(F/A\) | Pa |
| \(\varepsilon\) | strain, \(\Delta L/L_0\) | — |
| \(F\) | axial force | N |
| \(A\) | cross-sectional area | m² |
| \(L_0\), \(\Delta L\) | initial length and elongation | m |

Relation to the shear modulus and Poisson's ratio for an isotropic material: \( G = \dfrac{E}{2(1+\nu)} \).

## Values at 20 °C

| Material | \(E\), GPa | Source |
|---|---|---|
| Rolled steel, steel castings (design of steel structures) | 206 | [SP 16.13330.2017, Table B.1](https://internet-law.ru/documents/prod/pravila/0/sp_16.html) |
| Steel 09G2S for pressure vessel design | 199 | [GOST 34233.1-2017, informative Annex V, Table V.1](https://base.garant.ru/72222584/3e22e51c74db8e0b182fad67b502e640/) |
| Steel 40Kh (AISI 5140 analog) | 214, for reference (not given in GOST 4543) | [splav-kharkov grade guide](http://www.splav-kharkov.com/mat_start.php?name_id=32) |
| Steel 12Kh18N10T (AISI 321 analog; austenitic steels) | 200 (grade guides give 198) | [GOST 34233.1-2017, informative Annex V, Table V.1](https://base.garant.ru/72222584/3e22e51c74db8e0b182fad67b502e640/) |
| D16T (AA2024 analog; aluminium alloys) | 72 | [GOST 34233.1-2017, Table V.1](https://base.garant.ru/72222584/3e22e51c74db8e0b182fad67b502e640/); [Vestnik of BMSTU, 2014, No. 4](https://vestnikprib.bmstu.ru/articles/503/eng/503.pdf) |
| Aluminium | 70 | [TPU reference book](https://portal.tpu.ru/SHARED/s/SMIT/addition/addition_tab_1/%D0%A1%D0%9F%D0%A0%D0%90%D0%92%D0%9E%D0%A7%D0%9D%D0%98%D0%9A.%D0%A4%D0%A3%D0%9D%D0%94%D0%90%D0%9C%D0%95%D0%9D%D0%A2%D0%90%D0%9B%D0%AC%D0%9D%D0%AB%D0%95%20%D0%A4%D0%98.doc) |
| Copper | 110 | [isopromat.ru, Table 1](https://isopromat.ru/sopromat/teoria/modul-unga) |
| Titanium | 120 | [isopromat.ru](https://isopromat.ru/sopromat/teoria/modul-unga) |
| Grey cast iron | 90–160 | [inner.su, Table 1](https://inner.su/articles/modul-uprugosti-yunga-materialov-tablitsa/) |

Young's modulus decreases on heating: for 40Kh, from 214 GPa at 20 °C to 164 GPa at 600 °C ([promkrepez.ru](https://promkrepez.ru/info/steel-grades/stal-marki-40kh/), [splav-kharkov steel database](http://www.splav-kharkov.com/mat_start.php?name_id=32)).

## Worked example

Steel rod \(d = 20\) mm, \(L_0 = 1\) m, tensile force \(F = 50\) kN, \(E = 2.06\cdot10^{11}\) Pa.

1. \( A = \pi\cdot0.02^2/4 = 314.2 \) mm².
2. \( \sigma = 50\,000/314.2\cdot10^{-6} = 159.2 \) MPa: below the yield strength, so Hooke's law applies.
3. \( \varepsilon = 159.2/206\,000 = 7.73\cdot10^{-4} \).
4. \( \Delta L = 7.73\cdot10^{-4}\cdot1000 = 0.773 \) mm.

The same rod of D16T (\(E\) = 72 GPa) elongates by 2.21 mm, almost 3 times more.

## Common mistakes

- Applying Hooke's law above the proportional limit.
- Confusing Young's modulus with tensile strength: \(E\) governs stiffness, not strength. Hardened 40Kh and mild steel have almost the same \(E\).
- Mixing units: 2.06·10⁵ MPa = 206 GPa = 2.06·10¹¹ Pa.
- Taking the value from building codes for a pressure vessel calculation, where the vessel codes give their own value.

{{lab}}

## Applications

Calculations of deflections, natural frequencies, stability and thermal stresses; in an FEM model, \(E\) and \(\nu\) are the minimum set for an elastic material.

## Related pages

- [Poisson's ratio](/spravochnik/svoystva/koefficient-puassona)
- [Yield strength](/spravochnik/svoystva/predel-tekuchesti)
- [Beam deflection](/spravochnik/raschety/progib-balki)
- [Alloy D16T](/spravochnik/materialy/splav-d16t)

## FAQ

**What is Young's modulus of steel?** For the design of steel structures, 2.06·10⁵ MPa ([SP 16.13330.2017](https://internet-law.ru/documents/prod/pravila/0/sp_16.html)); reference books give 190–215 GPa for different grades.

**What is Young's modulus measured in?** In pascals, like stress. In practice, in MPa or GPa.

**Are Young's modulus and the modulus of elasticity the same thing?** Yes, Young's modulus is the modulus of elasticity in tension \(E\). The shear modulus \(G\) is a different quantity.

**How is Young's modulus determined experimentally?** Stretch a specimen, measure the force and elongation in the elastic range and find the slope of the \(\sigma\)–\(\varepsilon\) curve.

## Sources

1. SP 16.13330.2017, Table B.1 — https://internet-law.ru/documents/prod/pravila/0/sp_16.html
2. Vestnik of Bauman Moscow State Technical University. Instrument Engineering, 2014, No. 4 (D16T) — https://vestnikprib.bmstu.ru/articles/503/eng/503.pdf
3. Reference book "Fundamental physical constants", TPU (in Russian) — https://portal.tpu.ru/SHARED/s/SMIT/addition/addition_tab_1/%D0%A1%D0%9F%D0%A0%D0%90%D0%92%D0%9E%D0%A7%D0%9D%D0%98%D0%9A.%D0%A4%D0%A3%D0%9D%D0%94%D0%90%D0%9C%D0%95%D0%9D%D0%A2%D0%90%D0%9B%D0%AC%D0%9D%D0%AB%D0%95%20%D0%A4%D0%98.doc
4. isopromat.ru, "Young's modulus" (in Russian) — https://isopromat.ru/sopromat/teoria/modul-unga
5. GOST 34233.1-2017, Annex V, Table V.1 (Garant) — https://base.garant.ru/72222584/3e22e51c74db8e0b182fad67b502e640/; MARKMET, 12Kh18N10T — https://markmet.ru/encyclopedia/12x18n10t
6. ZAPUSK knowledge core, nodes "Structural steels" (273 sources), "Aluminium alloys" (233) — https://zapusk.io/api/knowledge/graph
