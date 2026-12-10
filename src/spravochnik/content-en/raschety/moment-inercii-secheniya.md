---
title: "Second moment of area of a section: formulas and calculator"
description: "Second moment of area and section modulus of a rectangle, circle, tube and I-beam. The bh³/12 and πd⁴/64 formulas, the parallel axis theorem, an online calculator."
h1: "Second moment of area: formulas for a rectangle, circle, tube and I-beam"
lab_prompt: "Find the geometric properties of the section {sketch or dimensions}: centroid, \\(I_x\\), \\(I_y\\), \\(W\\), principal axes"
lab_note: "Arbitrary and thin-walled sections, as well as sections from a CAD model, are handled in the Lab."
ask: "Which profile is stiffer for the same mass: a tube or an I-beam?"
---
The second moment of area (area moment of inertia) of a section \(I_x = \int_A y^2\,dA\) is a geometric property that shows how well a section resists bending about the \(x\) axis. For a rectangle \(I_x = bh^3/12\), for a circle \(\pi d^4/64\). The farther the material is from the axis, the larger \(I\): this is why an I-beam is stiffer than a solid bar of the same mass.

## Formulas

Based on the [TSTU textbook by Demin and Bulanov (in Russian)](https://www.tstu.ru/book/elib/pdf/2009/bulanov-a.pdf) and the [guidelines "Geometric properties of plane figures" (in Russian)](https://nizrp.narod.ru/opreggeomxar.pdf):

| Section | \(I_x\) | \(W_x = I_x/y_{max}\) |
|---|---|---|
| Rectangle \(b\times h\) | \( \dfrac{bh^3}{12} \) | \( \dfrac{bh^2}{6} \) |
| Circle \(d\) | \( \dfrac{\pi d^4}{64} \) | \( \dfrac{\pi d^3}{32} \) |
| Annulus (tube) \(D\), \(d\) | \( \dfrac{\pi(D^4 - d^4)}{64} \) | \( \dfrac{\pi(D^4 - d^4)}{32D} \) |
| Composite section | \( I_x = \sum\left(I_{ci} + A_i a_i^2\right) \), parallel axis (Steiner) theorem | \( I_x / y_{max} \) |

The polar moment of inertia of a circle \( I_p = \pi d^4/32 = 2I_x \) is used in torsion.

| Symbol | Quantity | SI unit |
|---|---|---|
| \(I_x\) | second moment of area | m⁴ (cm⁴ in tables) |
| \(W_x\) | section modulus | m³ (cm³) |
| \(b\), \(h\) | width and height | m |
| \(d\), \(D\) | diameters | m |
| \(A_i\), \(a_i\) | area of a part and distance from its centroid to the axis | m², m |
| \(y_{max}\) | distance to the extreme fibre | m |

## Values for typical sections

| Section | \(I_x\), cm⁴ | \(W_x\), cm³ | Source |
|---|---|---|---|
| Rectangle 100×200 mm | 6667 | 667 | calculated with \(bh^3/12\) |
| Circle 50 mm | 30.68 | 12.27 | calculated with \(\pi d^4/64\) |
| Tube 57×3.5 mm | 21.14 | 7.42 | calculated |
| I-beam No. 20 (GOST 8239-89) | 1840 | 184 | [GOST 8239-89, Table 1](https://www.metall-energy.ru/data/file/gosty/balka/gost_8239-89.pdf) [проверить право цитирования] |

## Worked example

1. Rectangle 100×200 mm with the height vertical: \( I_x = 100\cdot200^3/12 = 6.667\cdot10^7 \) mm⁴ = 6667 cm⁴. Laid flat: \( 200\cdot100^3/12 = 1667 \) cm⁴, 4 times less.
2. I-beam No. 20 built from rectangles (without root radii and flange taper): \(h = 200\), \(b = 100\), \(s = 5.2\), \(t = 8.4\) mm.
   - Flanges by the parallel axis theorem: \( 2\left[\dfrac{100\cdot8.4^3}{12} + 100\cdot8.4\cdot\left(\dfrac{200-8.4}{2}\right)^2\right] \).
   - Web: \( 5.2\cdot(200-2\cdot8.4)^3/12 \).
   - Total: 1809 cm⁴ versus 1840 cm⁴ in GOST 8239-89, a −1.7 % difference that comes from the root radii and flange taper.

{{calculator}}

## Common mistakes

- Confusing the second moment of area (cm⁴) with the section modulus (cm³).
- Swapping \(b\) and \(h\): the cubed dimension is the one in the bending direction.
- Adding the second moments of the parts without the parallel axis term \(A a^2\).
- Confusing the axial and polar moments of a circle: \(I_p = 2I_x\).

{{lab}}

## Applications

Selecting beams and frames, shafts in bending and torsion, stiffening ribs of housing parts; topology optimization of parts for SLM follows the same idea: move material away from the neutral axis.

## Related pages

- [Beam deflection](/spravochnik/raschety/progib-balki)
- [Beam strength check](/spravochnik/raschety/raschet-balki-na-prochnost)
- [Density of steel](/spravochnik/svoystva/plotnost-stali)
- Topology optimization (wave 2)

## FAQ

**How do you find the second moment of area of a rectangular section?** \(I_x = bh^3/12\), where \(h\) is the dimension in the plane of bending. For 100×200 mm it is 6667 cm⁴.

**How does the second moment of area differ from the section modulus?** The second moment of area \(I\) is used to calculate deflection, the section modulus \(W = I/y_{max}\) to calculate stresses.

**How do you calculate the second moment of area of a complex section?** Split it into simple shapes, find the common centroid and sum \(I_{ci} + A_i a_i^2\) using the parallel axis theorem.

**Where can I find the second moment of area of an I-beam or a channel?** In section tables: for I-beams, GOST 8239-89 or GOST R 57837 [проверить актуальность]; the calculator fills them in automatically.

## Sources

1. Demin O. V., Bulanov V. E. Mechanics: fundamentals of static strength calculations (in Russian). TSTU, 2009 — https://www.tstu.ru/book/elib/pdf/2009/bulanov-a.pdf
2. Determining the geometric properties of plane figures, guidelines (in Russian) — https://nizrp.narod.ru/opreggeomxar.pdf
3. GOST 8239-89 "Hot-rolled steel I-beams" — https://www.metall-energy.ru/data/file/gosty/balka/gost_8239-89.pdf
4. ZAPUSK knowledge core: the graph has no "moment of inertia" node; the closest is "Topology optimization" (42 sources) — https://zapusk.io/api/knowledge/graph
