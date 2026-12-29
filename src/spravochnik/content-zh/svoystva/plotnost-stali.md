---
title: "钢的密度：7850 kg/m³，各牌号数值表"
description: "钢的密度为 7850 kg/m³（7.85 g/cm³），是 GOST 产品标准和 SP 16 采用的数值。不锈钢、40Kh、铸铁、铝的密度。钢板和钢管的质量计算。"
h1: "钢的密度：7850 kg/m³ 及不同牌号的数值"
lab_prompt: "计算零件 {CAD 文件或尺寸}（材料 {材料}）的质量，求质心和质量惯性矩"
lab_note: "对于带点阵填充的 SLM 零件，会考虑填充率和孔隙率。"
ask: "SLM 成形后 316L 钢的密度是多少？"
---
计算中钢的密度取 7850 kg/m³，即 7.85 g/cm³。SP 16.13330.2017 对轧制钢材和铸钢给出这一数值，GOST 产品标准的质量表也以此为基础。奥氏体不锈钢密度更大，为 7900–7920 kg/m³；合金结构钢略轻，例如 40Kh（相当于 AISI 5140，参考）为 7820 kg/m³。

## 公式

\[
\rho = \frac{m}{V}, \qquad m = \rho V, \qquad m_{1\,m} = \rho A
\]

| 符号 | 物理量 | SI 单位 |
|---|---|---|
| \(\rho\) | 密度 | kg/m³ |
| \(m\) | 质量 | kg |
| \(V\) | 体积 | m³ |
| \(A\) | 截面面积 | m² |
| \(m_{1\,m}\) | 每米型材质量 | kg/m |

## 20 °C 时的数值

| 材料 | \(\rho\)，kg/m³ | 来源 |
|---|---|---|
| 轧制钢材和铸钢（结构设计），包括 09G2S | 7850 | [SP 16.13330.2017，表 B.1](https://api.faufcc.ru/api/assets/1eca6904-b356-4fa6-8659-9ba0d0b356e1) |
| 铸铁件 | 7200 | [SP 16.13330.2017，表 B.1](https://internet-law.ru/documents/prod/pravila/0/sp_16.html) |
| 型材质量表中的碳素钢和低合金钢（GOST 2591-2006、GOST 8732） | 7850 | [vestametall.ru](https://vestametall.ru/o-nas/plotnost-metallov-tablica/) [проверить по первоисточникам] |
| 40Kh | 7820，参考值（GOST 4543-2016 未给出密度） | [splav-kharkov 牌号手册](http://www.splav-kharkov.com/mat_start.php?name_id=32) |
| 12Kh18N10T（相当于 AISI 321） | 7920，参考值（GOST 5632 未给出密度） | [splav-kharkov 牌号手册](http://www.splav-kharkov.com/mat_start.php?name_id=329) |
| 钢管质量表中的 08Kh18N10、12Kh18N10T | 7900 | [GOST 9941-2022 附录 A，引自 vestametall.ru](https://vestametall.ru/o-nas/plotnost-metallov-tablica/) [проверить] |
| 08Kh13、12Kh13、12Kh17 | 7700 | 同上 |
| 对比：铝合金 D16 | 2770 | [GOST 4784-2019，表 2](https://base.garant.ru/73542582/) |
| 纯铁 α-Fe | ≈ 7874 | [uralpipe.ru](https://uralpipe.ru/metallopedia/plotnost-i-ves-stali) [проверить] |

由于热膨胀，密度随温度升高而降低：40Kh 在 20 °C 时为 7820，在 500 °C 时为 7670 kg/m³（参考，[promkrepez.ru](https://promkrepez.ru/info/steel-grades/stal-marki-40kh/)、[splav-kharkov 牌号手册](http://www.splav-kharkov.com/mat_start.php?name_id=32)）。

## 计算示例

1. 钢板 2000×1000×10 mm：\( m = 7850\cdot2.0\cdot1.0\cdot0.010 = 157.0 \) kg。
2. 圆钢 \(d = 20\) mm，长 1 m：\( m = 7850\cdot\pi\cdot0.02^2/4 = 2.466 \) kg；GOST 2590-2006 表中为 2.47 kg（[metalguide.ru](https://metalguide.ru/sortament/krug/20)）。
3. 钢管 57×3.5 mm，长 1 m：\( m = 7850\cdot\pi(0.057^2 - 0.050^2)/4 = 4.62 \) kg。
4. 同样尺寸的 12Kh18N10T 钢板（7920 kg/m³，参考）重 158.4 kg，重 0.9 %。估算质量时，不同钢牌号之间的差异几乎总是小于型材的厚度公差。

## 常见错误

- 混淆 kg/m³ 和 g/cm³：7850 kg/m³ = 7.85 g/cm³ = 7.85 t/m³。
- 有些牌号手册写成"7850 kg/cm³"：这是笔误，正确单位是 kg/m³。
- 按外径把钢管当作实心棒计算质量。
- 照搬模板对铝合金也用 7850：根据 GOST 4784-2019，D16 为 2770 kg/m³（D16ch 为 2780）。

{{lab}}

## 应用

型材和毛坯的质量、结构自重、物流所需的零件质量以及 ZAPUSK 工厂的打印成本；SLM 成形后的密度是孔隙率的指标。

## 相关页面

- [12Kh18N10T 钢](/spravochnik/materialy/stal-12h18n10t)
- [40Kh 钢](/spravochnik/materialy/stal-40h)
- [D16T 合金](/spravochnik/materialy/splav-d16t)
- [截面惯性矩](/spravochnik/raschety/moment-inercii-secheniya)

## FAQ

**钢的密度是多少 kg/m³？** 7850 kg/m³，这是 SP 16.13330.2017 和 GOST 产品标准中的设计值。

**不锈钢的密度是多少？** 08Kh18N10 和 12Kh18N10T 为 7900–7920 kg/m³（参考），铬钢 12Kh13 和 12Kh17 为 7700 kg/m³。

**钢的密度是多少 g/cm³？** 7.85 g/cm³。

**1 m³ 钢有多重？** 7.85 t。

## 参考资料

1. SP 16.13330.2017，表 B.1（FAU FCS 官方文本，俄文）— https://api.faufcc.ru/api/assets/1eca6904-b356-4fa6-8659-9ba0d0b356e1
2. 金属密度表，Vesta Metall（引用 GOST 2591、GOST 8732、GOST 9941，俄文）— https://vestametall.ru/o-nas/plotnost-metallov-tablica/
3. 40Kh 钢，加热时的密度，promkrepez.ru，参考（俄文）— https://promkrepez.ru/info/steel-grades/stal-marki-40kh/
4. 钢和合金牌号手册：40Kh — http://www.splav-kharkov.com/mat_start.php?name_id=32；12Kh18N10T — http://www.splav-kharkov.com/mat_start.php?name_id=329
5. GOST 4784-2019，表 2（Garant，俄文）— https://base.garant.ru/73542582/
6. ZAPUSK 知识核心 GOST 参考资料第 1 批（spec/material_data/gost_wave1，PR #157，尚未合并）
7. GOST 2590-2006 圆钢 20，metalguide.ru（俄文）— https://metalguide.ru/sortament/krug/20
8. ZAPUSK 知识核心：材料表（/api/materials）给出 Inconel 718（8220）、SS316L（8000）、CuCrZr（8840–8940）、Ti-6Al-4V（4420）kg/m³ 的密度 — https://zapusk.io/api/materials?lang=ru；节点"孔隙率"（151 个来源）— https://zapusk.io/api/knowledge/graph
