---
title: "梁的挠度：在线计算器和公式"
description: "梁挠度在线计算器：简支梁和悬臂梁，均布荷载和集中荷载。公式、20 号工字钢算例、SP 20 挠度限值。"
h1: "梁的挠度：计算器和公式"
lab_prompt: "计算梁的挠度：支承方式 {支承方式}，跨度 {L} m，荷载 {q} kN/m，截面 {截面}，材料 {材料}。与 SP 20.13330 比较，并选择裕度 1.2 的截面"
lab_note: "连续梁、变截面和组合荷载只能在实验室中计算。"
ask: "跨度 5 m 的楼面梁允许多大挠度？"
---
梁的挠度是荷载作用下梁轴线的最大竖向位移。对于承受均布荷载的简支梁，挠度为 \( f = \frac{5qL^4}{384EI} \)：挠度随跨度的四次方增长，并与截面刚度 \(EI\) 成反比。计算结果与 SP 20.13330.2016 的挠度限值比较，例如 6 m 跨度为 \(L/200\)。

## 公式

基本情况（线弹性、小位移、等截面）依据[托木斯克理工大学教材《材料力学》（俄文）](https://portal.tpu.ru/files/departments/publish/YuTI_Hohlov.pdf)和 [Omni Calculator 公式汇总](https://www.omnicalculator.com/construction/beam-deflection)：

| 支承方式 | 最大挠度 | 位置 |
|---|---|---|
| 简支梁，均布荷载 \(q\) | \( f = \dfrac{5qL^4}{384EI} \) | 跨中 |
| 简支梁，跨中集中力 \(P\) | \( f = \dfrac{PL^3}{48EI} \) | 跨中 |
| 悬臂梁，端部集中力 \(P\) | \( f = \dfrac{PL^3}{3EI} \) | 自由端 |
| 悬臂梁，均布荷载 \(q\) | \( f = \dfrac{qL^4}{8EI} \) | 自由端 |

任意支承方式的通用方法是对挠曲线方程 \( EI\,y'' = M(x) \) 进行两次积分（[托木斯克理工大学，式 7.33](https://portal.tpu.ru/files/departments/publish/YuTI_Hohlov.pdf)）。

| 符号 | 物理量 | SI 单位 |
|---|---|---|
| \(f\) | 挠度 | m |
| \(q\) | 均布荷载 | N/m |
| \(P\) | 集中荷载 | N |
| \(L\) | 跨度或悬臂长度 | m |
| \(E\) | 材料的杨氏模量 | Pa |
| \(I\) | 截面惯性矩 | m⁴ |

## 设计数值

| 参数 | 数值 | 来源 |
|---|---|---|
| 轧制钢材的 \(E\) | 2.06·10⁵ MPa | [SP 16.13330.2017，表 B.1](https://internet-law.ru/documents/prod/pravila/0/sp_16.html) |
| 20 号工字钢的 \(I_x\) | 1840 cm⁴ | [GOST 8239-89，表 1](https://www.metall-energy.ru/data/file/gosty/balka/gost_8239-89.pdf) [проверить право цитирования] |
| 外露楼面梁的挠度限值 | \(L \le 1\) m 时为 \(L/120\)；3 m 时为 \(L/150\)；6 m 时为 \(L/200\) | [SP 20.13330.2016，表 D.1](https://mchs.gov.ru/uploads/document/2025-04-18/8816d4293b285b2e72e149f6cea13cf2.pdf) |

中间跨度的限值按线性插值确定（[SP 20.13330.2016，表 D.1](https://mchs.gov.ru/uploads/document/2025-04-18/8816d4293b285b2e72e149f6cea13cf2.pdf)）。

## 计算示例

GOST 8239-89 的 20 号工字钢，简支，跨度 \(L = 4\) m，标准均布荷载 \(q = 10\) kN/m，\(E = 2.06\cdot10^{11}\) Pa，\(I = 1840\cdot10^{-8}\) m⁴。

1. \( f = \dfrac{5\cdot 10\,000\cdot 4^4}{384\cdot 2.06\cdot10^{11}\cdot 1840\cdot10^{-8}} = 8.79 \) mm，即 \(L/455\)。
2. 4 m 的挠度限值：在 20 mm（3 m，\(L/150\)）和 30 mm（6 m，\(L/200\)）之间插值得 23.3 mm。
3. \(8.79 < 23.3\) mm：刚度满足要求，裕度为 2.65。

对比：同一跨度跨中施加 20 kN 集中力，挠度为 7.04 mm；2 m 悬臂端部施加 5 kN 集中力，挠度为 3.52 mm。

{{calculator}}

## 常见错误

- \(I\) 用 cm⁴、\(E\) 用 Pa 而不换算：误差 10⁸ 倍。
- 用含荷载分项系数的设计荷载计算挠度。按 SP 20，挠度按表 D.1 所列的标准荷载校核 [проверить формулировку у инженера]。
- 混淆 \(I_x\) 和 \(I_y\)：工字钢平放时柔度大 16 倍（据 [GOST 8239-89](https://www.metall-energy.ru/data/file/gosty/balka/gost_8239-89.pdf)，\(I_y = 115\) cm⁴）。
- 对两端固定梁使用简支梁公式：挠度被高估 5 倍（\(qL^4/384EI\) 与 \(5qL^4/384EI\)）。

{{lab}}

## 应用

楼面梁和平台梁、机器支架和悬臂、设备框架，以及在 ZAPUSK 工厂设计和打印的壳体零件。

## 相关页面

- [截面惯性矩](/spravochnik/raschety/moment-inercii-secheniya)
- [梁的强度计算](/spravochnik/raschety/raschet-balki-na-prochnost)
- [杨氏模量](/spravochnik/svoystva/modul-yunga)
- [09G2S 钢](/spravochnik/materialy/stal-09g2s)

## FAQ

**如何计算梁的挠度？** 选择支承方式和荷载，求截面惯性矩并代入公式：均布荷载简支梁 \(f = 5qL^4/(384EI)\)。将结果与 SP 20.13330.2016 的挠度限值比较。

**梁允许多大挠度？** 外露楼面梁从跨度不超过 1 m 时的 \(L/120\) 到 6 m 时的 \(L/200\)，中间插值（[SP 20.13330.2016，表 D.1](https://mchs.gov.ru/uploads/document/2025-04-18/8816d4293b285b2e72e149f6cea13cf2.pdf)）。

**如何在线计算梁的挠度？** 在上方计算器中输入跨度、荷载、弹性模量和惯性矩。计算器给出以 mm 表示的挠度并与限值比较。

**为什么悬臂梁的挠度比两端支承梁大？** 在相同长度和荷载下，悬臂梁为 \(qL^4/8EI\)，简支梁为 \(5qL^4/384EI\)：大 9.6 倍。

## 参考资料

1. Khokhlov V. A. 等《材料力学》。托木斯克：托木斯克理工大学，2011（俄文）— https://portal.tpu.ru/files/departments/publish/YuTI_Hohlov.pdf
2. SP 16.13330.2017《钢结构》，表 B.1（俄文）— https://internet-law.ru/documents/prod/pravila/0/sp_16.html
3. SP 20.13330.2016《荷载与作用》，表 D.1（俄文）— https://mchs.gov.ru/uploads/document/2025-04-18/8816d4293b285b2e72e149f6cea13cf2.pdf
4. GOST 8239-89《热轧钢工字钢》（俄文）— https://www.metall-energy.ru/data/file/gosty/balka/gost_8239-89.pdf
5. Omni Calculator，Beam Deflection — https://www.omnicalculator.com/construction/beam-deflection
6. ZAPUSK 知识核心：图谱中没有单独的"梁的挠度"节点；最接近的是"结构钢"（273 个来源）— https://zapusk.io/api/knowledge/graph
