---
title: "D16T（相当于 AA2024）：硬铝性能、GOST 4784、成分"
description: "D16T 合金（硬铝）：GOST 4784-2019 的成分、GOST 21631-2023 的板材性能、密度 2770 kg/m³、弹性模量、对应牌号 2024。"
h1: "D16T：成分、性能、GOST、对应牌号 2024"
lab_prompt: "用同等刚度的 D16T 替换钢制零件 {描述}；估算质量、强度和挠度"
lab_note: "用于打印时，与 SLM 成形的 AlSi10Mg 进行比较。"
ask: "D16T 和 AMg6 有什么区别，哪种更适合做框架？"
---
D16T（相当于 AA2024）是 Al–Cu–Mg 系变形铝合金（硬铝），处于固溶处理加自然时效状态："T"表示热处理状态，而不是另一个牌号。D16 合金的成分由 GOST 4784-2019 规定。按 GOST 21631-2023，厚度 0.5–10.5 mm 的无包铝 D16T 板材抗拉强度不低于 440 MPa，屈服强度不低于 290 MPa；按 GOST 4784-2019，D16 合金的密度为 2770 kg/m³。国际对应牌号为 AA 2024。

## 化学成分

质量分数，%，按 GOST 4784-2019（[引自 metallosplav.ru](https://metallosplav.ru/spravochnik/splavy/d16/)）[проверить по тексту ГОСТ и право цитирования]：

| Cu | Mg | Mn | Si | Fe | Zn | Ti | Cr | Al |
|---|---|---|---|---|---|---|---|---|
| 3.8–4.9 | 1.2–1.8 | 0.30–0.9 | ≤ 0.50 | ≤ 0.50 | ≤ 0.25 | ≤ 0.15 | ≤ 0.10 | 余量 |

其他杂质：单个 ≤ 0.05 %，合计 ≤ 0.15 %；Ti + Zr ≤ 0.20 %。

## 力学性能（汇总）

板材，固溶处理加自然时效，最低值按现行 [GOST 21631-2023 第 5.4 条，表 7](https://base.garant.ru/408272399/) [проверить право цитирования]。伸长率 δ 在 \(l_0 = 11.3\sqrt{F}\) 的试样上测定：

| 牌号状态 | 厚度，mm | \(\sigma_u\)，MPa | \(\sigma_{0.2}\)，MPa | \(\delta\)，% |
|---|---|---|---|---|
| D16T | 0.5–1.5 | 440 | 290 | 13 |
| D16T | 1.5 以上至 6.0 | 440 | 290 | 11 |
| D16T | 6.0 以上至 10.5 | 440 | 290 | 10 |
| D16AT（包铝） | 0.5–1.5 | 405 | 270 | 13 |
| D16AT（包铝） | 1.5 以上至 6.0 | 425 | 275 | 11 |
| D16AT（包铝） | 6.0 以上至 10.5 | 425 | 275 | 10 |

标准状态：GOST 21631-2019 已由 Rosstandart 2020 年 12 月 23 日第 1374-st 号令暂停（[Garant](https://base.garant.ru/74696970/)），自该日起恢复适用 GOST 21631-76（[Garant](https://base.garant.ru/6177631/)）。自 2024 年 2 月 1 日起实施 GOST 21631-2023，第 1251-st 号令（[Rosstandart](https://protect.gost.ru/gost/details/68bcabaa-fe23-4a9b-b7cc-adcefbd02702)）。棒材、厚板和管材另有要求（GOST 51834、GOST 17232、GOST 18482）[проверить актуальные редакции]。

## 物理性能

| 性能 | 数值 | 来源 |
|---|---|---|
| 密度 | 2770 kg/m³（2.77 kg/dm³）；2780 kg/m³ 为高纯牌号 D16ch | [GOST 4784-2019，表 2](https://base.garant.ru/73542582/) |
| 弹性模量 | 72 GPa；GOST 4784 和 21631 未规定 | [GOST 34233.1-2017，资料性附录 V，表 V.1](https://base.garant.ru/72222584/3e22e51c74db8e0b182fad67b502e640/)；[牌号手册](https://splav-kharkov.com/mat_start.php?name_id=1438)中数值相同 |
| 泊松比 | 0.33，参考值（按对应牌号 2024-T3） | [ASM / MatWeb](https://asm.matweb.com/search/SpecificMaterial.asp?bassnum=ma2024t3) |
| 剪切模量 | 28 GPa，参考值（2024-T3） | [ASM / MatWeb](https://asm.matweb.com/search/SpecificMaterial.asp?bassnum=ma2024t3) |
| 导热系数 | 25 °C 时 121 W/(m·K)（2024-T3），100 °C 时 130（牌号手册），参考值 | [ASM / MatWeb](https://asm.matweb.com/search/SpecificMaterial.asp?bassnum=ma2024t3)，[牌号手册](https://splav-kharkov.com/mat_start.php?name_id=1438) |
| 线膨胀系数，20–100 °C | 22.9·10⁻⁶ 1/K，参考值 | [牌号手册](https://splav-kharkov.com/mat_start.php?name_id=1438) |
| 硬度 | 105 HB，参考值 | [牌号手册](https://splav-kharkov.com/mat_start.php?name_id=1438) |
| 最高使用温度 | 自然时效合金为 80 °C（受耐蚀性限制），参考值；也有资料给出 120 °C [проверить] | [metallalloy.info](https://www.metallalloy.info/14spr_alum.php)，[inner.su](https://inner.su/articles/alyuminievye-splavy-tablitsa-marok-amg-d16-v95-ad31/) |

## 计算示例：D16T 与钢

比较 D16T（\(\sigma_{0.2}\) = 290 MPa，\(\rho\) = 2770，\(E\) = 72 GPa）和 09G2S（\(\sigma_y\) = 345 MPa，\(\rho\) = 7850，\(E\) = 206 GPa）。

1. 比强度 \(\sigma/\rho\)：D16T 为 105 kN·m/kg，09G2S 为 44 kN·m/kg；按单位质量强度，硬铝高 2.4 倍。
2. 等弯曲刚度的板：D16T 板厚 \( (206/72)^{1/3} = 1.42 \) 倍，质量为钢板的 0.50。
3. 等轴向刚度的杆：质量为钢杆的 1.01，没有收益。铝合金在以弯曲为主且重视质量的场合才有优势。

## 常见错误

- 把 D16T 当作单独的牌号：它是"T"状态的 D16 合金。
- 对 D16T 进行熔焊：不推荐；点焊和缝焊可以，连接通常采用铆接，参考（[metallalloy.info](https://www.metallalloy.info/14spr_alum.php)）；GOST 对此未作规定。
- 加热超过使用温度（例如烘箱固化涂料时）：自然时效 D16T 的保守限值为 80 °C（参考）；超过后强度和耐蚀性下降。
- 不做防腐保护就使用：为此有包铝 D16AT 和阳极氧化。

{{lab}}

## 相关页面

- [杨氏模量](/spravochnik/svoystva/modul-yunga)
- [屈服强度](/spravochnik/svoystva/predel-tekuchesti)
- [09G2S 钢](/spravochnik/materialy/stal-09g2s)
- AMg6、AlSi10Mg（第 2 批）

## FAQ

**D16T 中的字母 T 是什么意思？** 热处理状态：固溶处理和自然时效。

**D16T 适用哪个 GOST？** 牌号和成分：GOST 4784-2019；板材：GOST 21631-2023（2024 年 2 月 1 日起实施，2019 版已暂停）；厚板、棒材和管材：各自的标准。

**D16T 的密度是多少？** 按 GOST 4784-2019 为 2770 kg/m³，比钢（7850）小 2.8 倍。2780 是 D16ch 的数值。

**D16T 的对应牌号是什么？** 按成分为 AA 2024 / EN AW-2024；半成品的性能要求有所不同（[metalguide.ru](https://metalguide.ru/materialy/splav-d16-harakteristiki-i-primenenie)）。

## 参考资料

1. GOST 4784-2019 的 D16 合金，metallosplav.ru（俄文）— https://metallosplav.ru/spravochnik/splavy/d16/
2. GOST 4784-2019，表 2，密度（Garant，俄文）— https://base.garant.ru/73542582/
3. GOST 21631-2023《铝及铝合金板材》，第 5.4 条，表 7（Garant，俄文）— https://base.garant.ru/408272399/
4. GOST 21631-2023，Rosstandart 登记信息 — https://protect.gost.ru/gost/details/68bcabaa-fe23-4a9b-b7cc-adcefbd02702
5. GOST 21631-2019，状态"暂停"（Garant，俄文）— https://base.garant.ru/74696970/
6. GOST 21631-76，状态（Garant，俄文）— https://base.garant.ru/6177631/
7. GOST 34233.1-2017，附录 V，表 V.1（Garant，俄文）— https://base.garant.ru/72222584/3e22e51c74db8e0b182fad67b502e640/
8. 钢和合金牌号手册，D16，参考 — https://splav-kharkov.com/mat_start.php?name_id=1438
9. ASM / MatWeb，Aluminum 2024-T3（对应牌号），参考 — https://asm.matweb.com/search/SpecificMaterial.asp?bassnum=ma2024t3
10. metallalloy.info，铝合金（焊接、使用温度），参考（俄文）— https://www.metallalloy.info/14spr_alum.php
11. ZAPUSK 知识核心 GOST 参考资料，牌号 AL-01（spec/material_data/gost_wave1，PR #157，尚未合并）
12. ZAPUSK 知识核心，节点"铝合金"（233 个来源）、"AlSi10Mg"— https://zapusk.io/api/knowledge/graph
