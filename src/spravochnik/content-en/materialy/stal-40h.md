---
title: "Steel 40Kh (AISI 5140 analog): properties, hardness, quenching, GOST"
description: "Steel 40Kh to GOST 4543-2016: chemical composition, mechanical properties after quenching and tempering, HB and HRC hardness, heat treatment, equivalents 41Cr4 and 5140."
h1: "Steel 40Kh: properties, hardness, quenching, equivalents"
lab_prompt: "Select a heat treatment for 40Kh for {part}, diameter {d} mm, required hardness {HRC} and yield strength {σ}; check the hardenability"
lab_note: ""
ask: "What is the hardness of 40Kh after quenching and tempering at 200 °C?"
---
40Kh (AISI 5140 analog) is an alloyed structural chromium steel to GOST 4543-2016 with about 0.40 % carbon and about 1 % chromium. It is used after hardening and high tempering for shafts, axles, gears and bolts. After oil quenching from 860 °C and tempering at 500 °C, the yield strength is at least 785 MPa and the tensile strength at least 980 MPa. In the annealed condition the hardness is at most 217 HB.

## Chemical composition

Mass fraction, %, according to GOST 4543-2016, Table 1 ([via inner.su](https://inner.su/services/stal-40h/)) [проверить по тексту стандарта и право цитирования]:

| C | Si | Mn | Cr | Ni | Cu | S | P |
|---|---|---|---|---|---|---|---|
| 0.36–0.44 | 0.17–0.37 | 0.50–0.80 | 0.80–1.10 | ≤ 0.30 | ≤ 0.30 | ≤ 0.035 | ≤ 0.035 |

The high-grade 40KhA has at most 0.025 % sulphur and phosphorus ([GOST 4543-2016, Table 2, via inner.su](https://inner.su/services/stal-40h/)).

## Mechanical properties (summary)

| Condition | \(\sigma_y\), MPa | \(\sigma_u\), MPa | \(\delta_5\), % | \(\psi\), % | KCU, J/cm² | Source |
|---|---|---|---|---|---|---|
| Oil quenching from 860 °C; tempering at 500 °C, water or oil cooling; specimens from a 25 mm blank (properties apply to products up to 80 mm) | ≥ 785 | ≥ 980 | ≥ 10 | ≥ 45 | ≥ 59 | [GOST 4543-2016, Table 8, clause 7.1.7.1](https://base.garant.ru/71808866/) |
| Forging, normalized, section 500–800 mm | 245 | 470 | 15 | 30 | 34 | for reference: [gmzmetal.ru, per GOST 8479](https://www.gmzmetal.ru/blog/stal-40h-rasshifrovka-harakteristiki-himicheskiy-sostav) [проверить] |

For products over 80 to 150 mm the GOST allows reductions: δ by 2 abs. %, ψ by 5 abs. %, KCU by 10 %; over 150 mm, by 3 abs. %, 10 abs. % and 15 % ([GOST 4543-2016, note to Table 8](https://base.garant.ru/71808866/)).

The hardness of annealed or high-tempered products is at most 217 HB ([GOST 4543-2016, Table 6](https://base.garant.ru/71808866/)). Jominy end-quench hardenability band: 49–59.5 HRC at 1.5 mm from the end, 38.5–54 HRC at 9 mm, for reference ([via inner.su](https://inner.su/services/stal-40h/)) [проверить по прил. Б ГОСТ 4543-2016].

## Physical properties

| Property | Value at 20 °C | Source |
|---|---|---|
| Density | 7820 kg/m³, for reference (the general value for steel in SP 16 is 7850) | [splav-kharkov grade guide](http://www.splav-kharkov.com/mat_start.php?name_id=32) |
| Modulus of elasticity | 214 GPa, for reference | [splav-kharkov grade guide](http://www.splav-kharkov.com/mat_start.php?name_id=32) |
| Poisson's ratio | 0.29, for reference (per the SAE 5140 analog) | [MakeItFrom](https://www.makeitfrom.com/material-properties/SAE-AISI-5140-SCr440-G51400-Chromium-Steel) |
| Shear modulus | 83 GPa, calculated as \(G = E/(2(1+\nu))\) | from the two rows above |
| Thermal conductivity at 100 °C | 46 W/(m·K), for reference | [splav-kharkov grade guide](http://www.splav-kharkov.com/mat_start.php?name_id=32) |
| Specific heat, 20–100 °C | 466 J/(kg·K), for reference | ibid. |
| Coefficient of linear expansion, 20–100 °C | 11.9·10⁻⁶ 1/K, for reference | ibid. |

GOST 4543-2016 does not specify physical properties, so all values in the table are for reference.

## Heat treatment

- Standard test treatment: oil quenching from 860 °C, tempering at 500 °C with water or oil cooling ([GOST 4543-2016, Table 8](https://base.garant.ru/71808866/)).
- Cooling after high tempering is accelerated because 40Kh is prone to temper embrittlement ([inner.su](https://inner.su/services/stal-40h/)).
- Critical points, for reference (not given in the GOST): Ac1 743 °C, Ac3 782 °C, Ar3 730 °C, Ar1 693 °C ([splav-kharkov grade guide](http://www.splav-kharkov.com/mat_start.php?name_id=32)). The grade guide does not give the martensite start temperature Ms, so it is not stated on this page [проверить по справочнику термиста].

## Equivalents

41Cr4 (EN), SCr440 (JIS), 5140 (AISI) are close in composition, but the European grades specify properties by section size ranges ([inner.su](https://inner.su/services/stal-40h/)).

## Worked example

A shaft \(d = 30\) mm of hardened and tempered 40Kh (\(\sigma_y = 785\) MPa) in torsion, safety factor \(n = 2\) (for illustration).

1. Shear yield strength by the von Mises criterion: \( \tau_y = \sigma_y/\sqrt3 = 453 \) MPa.
2. Polar section modulus: \( W_p = \pi d^3/16 = 5301 \) mm³.
3. Allowable torque: \( T = \tau_y W_p / n = 1.20 \) kN·m.

The same shaft made from a normalized forging (245 MPa) carries 3.2 times less: without heat treatment 40Kh makes little sense.

## Common mistakes

- Using 40Kh in the as-rolled condition and designing with the properties after hardening and tempering.
- Writing 780 MPa per the old GOST 4543-71. This is the former rounding of 80 kgf/mm² (exactly 784.5 MPa); the current GOST 4543-2016 gives 785 MPa.
- Transferring the properties of a Ø25 mm specimen to large sections: with a large diameter the core hardens less.
- Welding without preheating: 40Kh has poor weldability and needs preheating to 200–300 °C and annealing after welding, for reference ([splav-kharkov grade guide](http://www.splav-kharkov.com/mat_start.php?name_id=32)); the GOST does not regulate this.

{{lab}}

## Related pages

- [Yield strength](/spravochnik/svoystva/predel-tekuchesti)
- [Young's modulus](/spravochnik/svoystva/modul-yunga)
- [Steel 09G2S](/spravochnik/materialy/stal-09g2s)
- Metal fatigue (wave 2)

## FAQ

**What is the hardness of 40Kh steel?** At most 217 HB in the annealed condition according to GOST 4543-2016; after quenching, 49–59.5 HRC at the specimen end per the hardenability band (for reference).

**How is 40Kh steel quenched?** The standard treatment is heating to 860 °C, oil cooling and then tempering; the tempering temperature determines the final hardness.

**What does the designation 40Kh mean?** 0.40 % carbon (0.36–0.44 %) and about 1 % chromium (Kh, the transliterated Russian letter for chromium).

**What are the foreign equivalents of 40Kh?** 41Cr4, SCr440, AISI 5140: close but not identical grades.

## Sources

1. GOST 4543-2016 "Structural alloy steel products", Tables 6, 8, clause 7.1.7.1 (Garant) — https://base.garant.ru/71808866/
2. Steel and alloy grade guide, 40Kh, for reference — http://www.splav-kharkov.com/mat_start.php?name_id=32
3. MakeItFrom, SAE-AISI 5140 (40Kh analog), for reference — https://www.makeitfrom.com/material-properties/SAE-AISI-5140-SCr440-G51400-Chromium-Steel
4. SP 16.13330.2017, Table B.1 (official copy by FAU FCS) — https://api.faufcc.ru/api/assets/1eca6904-b356-4fa6-8659-9ba0d0b356e1
5. Steel 40Kh, inner.su (composition and hardenability, for reference) — https://inner.su/services/stal-40h/
6. Steel 40Kh, gmzmetal.ru (forgings per GOST 8479, for reference) — https://www.gmzmetal.ru/blog/stal-40h-rasshifrovka-harakteristiki-himicheskiy-sostav
7. ZAPUSK knowledge core GOST reference, grade ST-02 (spec/material_data/gost_wave1, PR #157, not merged yet)
8. ZAPUSK knowledge core, nodes "Structural steels", "Fatigue / service life" (201 sources) — https://zapusk.io/api/knowledge/graph
