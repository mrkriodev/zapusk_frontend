---
title: "40Kh 钢（相当于 AISI 5140）：性能、硬度、淬火、GOST"
description: "GOST 4543-2016 的 40Kh 钢：化学成分、调质后的力学性能、HB 和 HRC 硬度、热处理，对应牌号 41Cr4 和 5140。"
h1: "40Kh 钢：性能、硬度、淬火、对应牌号"
lab_prompt: "为 {零件} 选择 40Kh 的热处理制度，直径 {d} mm，要求硬度 {HRC}，屈服强度 {σ}；校核淬透性"
lab_note: ""
ask: "40Kh 淬火并 200 °C 回火后硬度是多少？"
---
40Kh（相当于 AISI 5140）是 GOST 4543-2016 规定的合金结构铬钢，含碳约 0.40 %，含铬约 1 %。调质（淬火加高温回火）后用于轴、车轴、齿轮和螺栓。860 °C 油淬并 500 °C 回火后，屈服强度不低于 785 MPa，抗拉强度不低于 980 MPa。退火状态硬度不高于 217 HB。

## 化学成分

质量分数，%，按 GOST 4543-2016 表 1（[引自 inner.su](https://inner.su/services/stal-40h/)）[проверить по тексту стандарта и право цитирования]：

| C | Si | Mn | Cr | Ni | Cu | S | P |
|---|---|---|---|---|---|---|---|
| 0.36–0.44 | 0.17–0.37 | 0.50–0.80 | 0.80–1.10 | ≤ 0.30 | ≤ 0.30 | ≤ 0.035 | ≤ 0.035 |

高级优质钢 40KhA 的硫和磷均不超过 0.025 %（[GOST 4543-2016 表 2，引自 inner.su](https://inner.su/services/stal-40h/)）。

## 力学性能（汇总）

| 状态 | \(\sigma_y\)，MPa | \(\sigma_u\)，MPa | \(\delta_5\)，% | \(\psi\)，% | KCU，J/cm² | 来源 |
|---|---|---|---|---|---|---|
| 860 °C 油淬；500 °C 回火，水冷或油冷；试样取自 25 mm 毛坯（性能适用于不超过 80 mm 的产品） | ≥ 785 | ≥ 980 | ≥ 10 | ≥ 45 | ≥ 59 | [GOST 4543-2016，表 8，第 7.1.7.1 条](https://base.garant.ru/71808866/) |
| 锻件，正火，截面 500–800 mm | 245 | 470 | 15 | 30 | 34 | 参考：[gmzmetal.ru，按 GOST 8479](https://www.gmzmetal.ru/blog/stal-40h-rasshifrovka-harakteristiki-himicheskiy-sostav) [проверить] |

对于 80 至 150 mm 的产品，GOST 允许降低：δ 降低 2 个百分点，ψ 降低 5 个百分点，KCU 降低 10 %；超过 150 mm 时分别为 3 个百分点、10 个百分点和 15 %（[GOST 4543-2016，表 8 注](https://base.garant.ru/71808866/)）。

退火或高温回火产品的硬度不高于 217 HB（[GOST 4543-2016，表 6](https://base.garant.ru/71808866/)）。末端淬火（Jominy）淬透性带：距端面 1.5 mm 处 49–59.5 HRC，9 mm 处 38.5–54 HRC，参考值（[引自 inner.su](https://inner.su/services/stal-40h/)）[проверить по прил. Б ГОСТ 4543-2016]。

## 物理性能

| 性能 | 20 °C 时的数值 | 来源 |
|---|---|---|
| 密度 | 7820 kg/m³，参考值（SP 16 中钢的通用值为 7850） | [splav-kharkov 牌号手册](http://www.splav-kharkov.com/mat_start.php?name_id=32) |
| 弹性模量 | 214 GPa，参考值 | [splav-kharkov 牌号手册](http://www.splav-kharkov.com/mat_start.php?name_id=32) |
| 泊松比 | 0.29，参考值（按对应牌号 SAE 5140） | [MakeItFrom](https://www.makeitfrom.com/material-properties/SAE-AISI-5140-SCr440-G51400-Chromium-Steel) |
| 剪切模量 | 83 GPa，按 \(G = E/(2(1+\nu))\) 计算 | 由上两行得出 |
| 100 °C 时的导热系数 | 46 W/(m·K)，参考值 | [splav-kharkov 牌号手册](http://www.splav-kharkov.com/mat_start.php?name_id=32) |
| 比热容，20–100 °C | 466 J/(kg·K)，参考值 | 同上 |
| 线膨胀系数，20–100 °C | 11.9·10⁻⁶ 1/K，参考值 | 同上 |

GOST 4543-2016 未规定物理性能，因此表中数值均为参考值。

## 热处理

- 标准试验热处理：860 °C 油淬，500 °C 回火后水冷或油冷（[GOST 4543-2016，表 8](https://base.garant.ru/71808866/)）。
- 高温回火后加速冷却，因为 40Kh 有回火脆性倾向（[inner.su](https://inner.su/services/stal-40h/)）。
- 临界点，参考值（GOST 未给出）：Ac1 743 °C，Ac3 782 °C，Ar3 730 °C，Ar1 693 °C（[splav-kharkov 牌号手册](http://www.splav-kharkov.com/mat_start.php?name_id=32)）。牌号手册未给出马氏体转变开始温度 Ms，因此本页不列出 [проверить по справочнику термиста]。

## 对应牌号

41Cr4（EN）、SCr440（JIS）、5140（AISI）成分相近，但欧洲牌号按截面尺寸范围规定性能（[inner.su](https://inner.su/services/stal-40h/)）。

## 计算示例

调质 40Kh（\(\sigma_y = 785\) MPa）轴 \(d = 30\) mm 受扭，安全系数 \(n = 2\)（仅为示例）。

1. 按 von Mises 准则的剪切屈服强度：\( \tau_y = \sigma_y/\sqrt3 = 453 \) MPa。
2. 抗扭截面模量：\( W_p = \pi d^3/16 = 5301 \) mm³。
3. 许用扭矩：\( T = \tau_y W_p / n = 1.20 \) kN·m。

同样的轴若用正火锻件（245 MPa）制造，承载能力小 3.2 倍：不经热处理使用 40Kh 意义不大。

## 常见错误

- 以轧制状态使用 40Kh，却按调质后的性能设计。
- 按旧标准 GOST 4543-71 写成 780 MPa。这是以前对 80 kgf/mm²（精确为 784.5 MPa）的圆整；现行 GOST 4543-2016 给出 785 MPa。
- 把 Ø25 mm 试样的性能用于大截面：直径大时心部淬硬程度较低。
- 不预热就焊接：40Kh 焊接性差，需预热至 200–300 °C 并在焊后退火，参考值（[splav-kharkov 牌号手册](http://www.splav-kharkov.com/mat_start.php?name_id=32)）；GOST 对此未作规定。

{{lab}}

## 相关页面

- [屈服强度](/spravochnik/svoystva/predel-tekuchesti)
- [杨氏模量](/spravochnik/svoystva/modul-yunga)
- [09G2S 钢](/spravochnik/materialy/stal-09g2s)
- 金属疲劳（第 2 批）

## FAQ

**40Kh 钢的硬度是多少？** 按 GOST 4543-2016，退火状态不高于 217 HB；淬火后按淬透性带，试样端部为 49–59.5 HRC（参考）。

**40Kh 钢如何淬火？** 标准制度是加热到 860 °C、油冷，然后回火；回火温度决定最终硬度。

**40Kh 牌号的含义是什么？** 含碳 0.40 %（0.36–0.44 %），含铬约 1 %（Kh 是俄文中表示铬的字母的拉丁转写）。

**40Kh 的国外对应牌号有哪些？** 41Cr4、SCr440、AISI 5140：相近但不完全相同的牌号。

## 参考资料

1. GOST 4543-2016《合金结构钢材》，表 6、8，第 7.1.7.1 条（Garant，俄文）— https://base.garant.ru/71808866/
2. 钢和合金牌号手册，40Kh，参考 — http://www.splav-kharkov.com/mat_start.php?name_id=32
3. MakeItFrom，SAE-AISI 5140（40Kh 对应牌号），参考 — https://www.makeitfrom.com/material-properties/SAE-AISI-5140-SCr440-G51400-Chromium-Steel
4. SP 16.13330.2017，表 B.1（FAU FCS 官方文本，俄文）— https://api.faufcc.ru/api/assets/1eca6904-b356-4fa6-8659-9ba0d0b356e1
5. 40Kh 钢，inner.su（成分和淬透性，参考，俄文）— https://inner.su/services/stal-40h/
6. 40Kh 钢，gmzmetal.ru（按 GOST 8479 的锻件，参考，俄文）— https://www.gmzmetal.ru/blog/stal-40h-rasshifrovka-harakteristiki-himicheskiy-sostav
7. ZAPUSK 知识核心 GOST 参考资料，牌号 ST-02（spec/material_data/gost_wave1，PR #157，尚未合并）
8. ZAPUSK 知识核心，节点"结构钢"、"疲劳 / 使用寿命"（201 个来源）— https://zapusk.io/api/knowledge/graph
