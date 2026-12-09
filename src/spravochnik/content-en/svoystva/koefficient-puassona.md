---
title: "Poisson's ratio: formula and table of values"
description: "Poisson's ratio ν: the ratio of lateral to axial strain. Values for steel (0.3), aluminium, copper, rubber, cork. The relation between E, G and ν, worked example."
h1: "Poisson's ratio: formula, values for materials"
lab_prompt: "Determine the change in dimensions of the part {description} under the load {load} taking Poisson's ratio into account, material {material}"
lab_note: "For lattice structures (TPMS, gyroid), where the effective \\(\\nu\\) depends on the cell, the calculation is done in the Lab."
ask: "What is Poisson's ratio of AlSi10Mg after SLM?"
---
Poisson's ratio \(\nu\) (also written \(\mu\) in Russian literature) is the negative ratio of lateral to axial strain in uniaxial tension or compression. For steel, \(\nu = 0.3\) is used in calculations. For most materials \(\nu\) lies between 0 and 0.5: about 0 for cork and about 0.5 for rubber.

## Formula

\[
\nu = -\frac{\varepsilon_{\perp}}{\varepsilon_{\parallel}}, \qquad G = \frac{E}{2(1+\nu)}, \qquad K = \frac{E}{3(1-2\nu)}
\]

| Symbol | Quantity | SI unit |
|---|---|---|
| \(\nu\) | Poisson's ratio | — |
| \(\varepsilon_{\perp}\) | lateral strain, \(\Delta d/d\) | — |
| \(\varepsilon_{\parallel}\) | axial strain, \(\Delta L/L\) | — |
| \(E\), \(G\), \(K\) | Young's, shear and bulk moduli | Pa |

For an isotropic elastic material \(-1 < \nu \le 0.5\); at \(\nu = 0.5\) the volume does not change during deformation ([chemeurope.com](https://www.chemeurope.com/en/encyclopedia/Poisson's_ratio.html)).

## Values

| Material | \(\nu\) | Source |
|---|---|---|
| Rolled steel (structural design) | 0.3 | [SP 16.13330.2017, Table B.1](https://internet-law.ru/documents/prod/pravila/0/sp_16.html) |
| Structural steels, reference range | 0.28–0.30 | [inner.su, Table 1](https://inner.su/articles/modul-uprugosti-yunga-materialov-tablitsa/) [проверить] |
| Aluminium | 0.34 | [TPU reference book](https://portal.tpu.ru/SHARED/s/SMIT/addition/addition_tab_1/%D0%A1%D0%9F%D0%A0%D0%90%D0%92%D0%9E%D0%A7%D0%9D%D0%98%D0%9A.%D0%A4%D0%A3%D0%9D%D0%94%D0%90%D0%9C%D0%95%D0%9D%D0%A2%D0%90%D0%9B%D0%AC%D0%9D%D0%AB%D0%95%20%D0%A4%D0%98.doc), [weldworld.ru](https://weldworld.ru/theory/summary/koefficient-puassona.html) |
| D16T (AA2024 analog) | 0.33 | [Vestnik of BMSTU, 2014](https://vestnikprib.bmstu.ru/articles/503/eng/503.pdf) |
| Rolled duralumin | 0.31 | [weldworld.ru](https://weldworld.ru/theory/summary/koefficient-puassona.html) |
| Rubber | ≈ 0.5 | [chemeurope.com](https://www.chemeurope.com/en/encyclopedia/Poisson's_ratio.html) |
| Cork | ≈ 0 | [chemeurope.com](https://www.chemeurope.com/en/encyclopedia/Poisson's_ratio.html) |

For soils, Poisson's ratio is specified separately in the codes for bases and foundations; these values will be added after an engineer's review [open question].

## Worked example

A steel rod \(d = 20\) mm under a tensile force of 50 kN (as on the "Young's modulus" page): \(\varepsilon_{\parallel} = 7.73\cdot10^{-4}\), \(\nu = 0.3\).

1. \( \varepsilon_{\perp} = -0.3\cdot7.73\cdot10^{-4} = -2.32\cdot10^{-4} \).
2. \( \Delta d = -2.32\cdot10^{-4}\cdot20 \) mm \( = -4.64 \) µm: the diameter decreases by 4.6 µm.
3. Consistency check of the code values: \( G = 206/(2\cdot1.3) = 79.2 \) GPa; SP 16.13330.2017 gives a shear modulus of 0.79·10⁵ MPa ([Table B.1](https://internet-law.ru/documents/prod/pravila/0/sp_16.html)), which matches.
4. The rod volume increases by \( \varepsilon_{\parallel}(1-2\nu) = 3.09\cdot10^{-4} \), that is by 0.03 %.

## Common mistakes

- Dropping the minus sign in the lateral strain formula and getting a rod that thickens in tension.
- Confusing symbols: \(\mu\) in older textbooks is \(\nu\), not the friction coefficient or viscosity.
- Setting \(\nu = 0.5\) for rubber in an FEM model: the solver divides by \(1-2\nu = 0\). Use 0.49 or hybrid elements.
- Carrying the elastic \(\nu\) over to the plastic range: in plastic flow the volume hardly changes, and the effective value tends to 0.5.

{{lab}}

## Applications

Interference fits, thin-walled shells, strain gauges, material definition in FEM; in SLM lattice structures, design of materials with negative \(\nu\) (auxetics).

## Related pages

- [Young's modulus](/spravochnik/svoystva/modul-yunga)
- [Yield strength](/spravochnik/svoystva/predel-tekuchesti)
- [Steel 12Kh18N10T](/spravochnik/materialy/stal-12h18n10t)
- Gyroid and TPMS (wave 3)

## FAQ

**What is Poisson's ratio for steel?** 0.3, the value in SP 16.13330.2017 for rolled steel; the reference range is 0.28–0.30.

**Can Poisson's ratio be greater than 0.5?** Not for an isotropic elastic material. Negative values are possible for auxetics and special lattice structures.

**How is Poisson's ratio measured?** Stretch a specimen and measure the axial and lateral strains simultaneously with strain gauges in the elastic range.

**What is Poisson's ratio of soils?** It depends on the soil type and is set by the codes for foundations; the values will be added after an engineer's review.

## Sources

1. SP 16.13330.2017, Table B.1 — https://internet-law.ru/documents/prod/pravila/0/sp_16.html
2. Poisson's ratio, chemeurope.com — https://www.chemeurope.com/en/encyclopedia/Poisson's_ratio.html
3. Poisson's ratio, weldworld.ru (in Russian) — https://weldworld.ru/theory/summary/koefficient-puassona.html
4. Reference book "Fundamental physical constants", TPU (in Russian) — https://portal.tpu.ru/SHARED/s/SMIT/addition/addition_tab_1/%D0%A1%D0%9F%D0%A0%D0%90%D0%92%D0%9E%D0%A7%D0%9D%D0%98%D0%9A.%D0%A4%D0%A3%D0%9D%D0%94%D0%90%D0%9C%D0%95%D0%9D%D0%A2%D0%90%D0%9B%D0%AC%D0%9D%D0%AB%D0%95%20%D0%A4%D0%98.doc
5. ZAPUSK knowledge core, node "Lattice structures (TPMS, gyroid)" (65 sources) — https://zapusk.io/api/knowledge/graph
