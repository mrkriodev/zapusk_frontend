---
title: "梁的强度在线计算：公式和示例"
description: "按正应力和剪应力计算梁的强度：按 SP 16.13330 校核 M/W ≤ Ry·γc。在线计算器，20 号工字钢算例。"
h1: "梁的强度计算：公式、示例、计算器"
lab_prompt: "按 SP 16.13330.2017 校核梁 {截面}（{钢材}）的强度和稳定性：跨度 {L} m，设计荷载 {q} kN/m，侧向支撑 {支撑方案}。列出全部校核和利用率"
lab_note: ""
ask: "跨度 6 m 承受 3 t 需要哪号工字钢？"
---
梁的强度计算是校核最大弯曲正应力不超过钢材的设计强度：\( \sigma = M/W \le R_y\gamma_c \)。对于钢结构，这是 SP 16.13330.2017 的式 (41)。横向力产生的剪应力单独校核，刚度按挠度校核。

## 公式

根据 [SP 16.13330.2017 第 8.2.1 条](https://internet-law.ru/documents/prod/pravila/0/sp_16.html)，弹性阶段的 1 类梁：

\[
\frac{M_x}{W_{x}} \le R_y\gamma_c \quad (41), \qquad \frac{Q\,S_x}{I_x\,t_w} \le R_s\gamma_c \quad (42)
\]

均布荷载简支梁 \( M_{max} = qL^2/8 \)，\( Q_{max} = qL/2 \)；跨中集中力 \( M_{max} = PL/4 \)（[托木斯克理工大学《材料力学》（俄文）](https://portal.tpu.ru/files/departments/publish/YuTI_Hohlov.pdf)）。

| 符号 | 物理量 | SI 单位 |
|---|---|---|
| \(M_x\) | 弯矩 | N·m |
| \(Q\) | 剪力 | N |
| \(W_x\) | 弹性截面模量 | m³ |
| \(S_x\) | 半截面面积矩 | m³ |
| \(I_x\) | 截面惯性矩 | m⁴ |
| \(t_w\) | 腹板厚度 | m |
| \(R_y\)，\(R_s\) | 抗拉（按屈服强度）和抗剪设计强度 | Pa |
| \(\gamma_c\) | 工作条件系数 | — |

## 数值

| 参数 | 数值 | 来源 |
|---|---|---|
| S245 钢 \(R_y\)，型钢 4–20 mm | 240 N/mm²（\(R_{yn}\) = 245） | [SP 16.13330.2017，表 V.5](https://internet-law.ru/documents/prod/pravila/0/sp_16.html) |
| S345 钢 \(R_y\)，4–10 mm / 10–20 mm | 340 / 320 N/mm² | [SP 16.13330.2017，表 V.5](https://internet-law.ru/documents/prod/pravila/0/sp_16.html) |
| \(R_s\) | \(0.58\,R_y\) [проверить по табл. 2 СП 16] | SP 16.13330.2017 |
| \(\gamma_c\) | 大厅、看台和档案库下的梁为 0.90；其他按表 1 | [SP 16.13330.2017，表 1](https://internet-law.ru/documents/prod/pravila/0/sp_16.html) |
| 20 号工字钢：\(W_x\)、\(S_x\)、\(I_x\)、\(s\) | 184 cm³、104 cm³、1840 cm⁴、5.2 mm | [GOST 8239-89](https://www.metall-energy.ru/data/file/gosty/balka/gost_8239-89.pdf) [проверить право цитирования] |

## 计算示例

S245 钢 20 号工字钢，简支梁 \(L = 4\) m，设计荷载 \(q = 10\) kN/m，\(\gamma_c = 1.0\) [проверить для конкретного объекта]。

1. \( M = 10\cdot 4^2/8 = 20.0 \) kN·m；\( Q = 10\cdot 4/2 = 20.0 \) kN。
2. \( \sigma = 20\,000 / 184\cdot10^{-6} = 108.7 \) MPa；\( 108.7 / 240 = 0.45 \)：校核通过。
3. \( \tau = 20\,000\cdot104\cdot10^{-6} / (1840\cdot10^{-8}\cdot 5.2\cdot10^{-3}) = 21.7 \) MPa；\( R_s = 139 \) MPa；利用率 0.16。
4. 当 \(q = 25\) kN/m 时需要 \( W \ge 208.3 \) cm³：20 号工字钢不满足，需要大一号（22 号，\(W_x\) = 232 cm³ [проверить по ГОСТ 8239]）。

{{calculator}}

## 常见错误

- 用屈服强度代替设计强度 \(R_y\)，并忽略 \(\gamma_c\)。
- 忘记弯扭屈曲校核：无侧向支撑的长工字钢在达到 \(R_y\) 之前就会失稳。
- 按标准荷载校核：强度按设计荷载校核，挠度按标准荷载校核。
- 混淆 \(W_x\) 和 \(I_x\)：\(W = I/y_{max}\)，单位 cm³ 与 cm⁴。

{{lab}}

## 应用

平台梁和楼面梁、吊梁和单轨梁、设备框架；对于机械零件采用同一公式 \(M/W\)，但用许用应力代替 \(R_y\)。

## 相关页面

- [梁的挠度](/spravochnik/raschety/progib-balki)
- [截面惯性矩](/spravochnik/raschety/moment-inercii-secheniya)
- [屈服强度](/spravochnik/svoystva/predel-tekuchesti)
- [09G2S 钢](/spravochnik/materialy/stal-09g2s)

## FAQ

**如何校核梁的强度？** 求最大弯矩，除以截面模量，与 \(R_y\gamma_c\) 比较。然后校核剪应力和挠度。

**如何在线进行强度计算？** 在上方计算器中输入支承方式、荷载、跨度和截面：计算器按 SP 16 的式 (41) 和 (42) 计算应力并选择工字钢。

**强度计算和挠度计算有什么区别？** 强度是在设计荷载下将应力与 \(R_y\) 比较；挠度是在标准荷载下将位移与 \(L/n\) 比较。梁必须同时满足两项校核。

**管道强度如何校核？** 按其他规范：管道和压力容器有各自采用许用应力的方法。这将是单独的手册页面（第 2 批）。

## 参考资料

1. SP 16.13330.2017《钢结构》，第 8.2.1 条，表 1、V.5、B.1（俄文）— https://internet-law.ru/documents/prod/pravila/0/sp_16.html
2. GOST 8239-89《热轧钢工字钢》（俄文）— https://www.metall-energy.ru/data/file/gosty/balka/gost_8239-89.pdf
3. Khokhlov V. A. 等《材料力学》。托木斯克理工大学，2011（俄文）— https://portal.tpu.ru/files/departments/publish/YuTI_Hohlov.pdf
4. ZAPUSK 知识核心，节点"结构钢"— https://zapusk.io/api/knowledge/graph
