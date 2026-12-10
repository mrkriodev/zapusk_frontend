---
title: "管道压力损失：在线计算器"
description: "管道水力在线计算：按达西–魏斯巴赫方程计算压力损失、Colebrook 摩擦系数、局部损失、计算示例。"
h1: "管道压力损失：计算器和公式"
lab_prompt: "进行管道水力计算：介质 {介质}，流量 {Q}，管路 {各管段长度和直径}，管件 {管件清单}。求压力损失并选择水泵"
lab_note: "分支管网和可压缩气体只能在实验室中计算。"
ask: "管内水流速多大时损失低于 100 Pa/m？"
---
沿程摩擦压力损失按达西–魏斯巴赫方程计算：\( \Delta p = \lambda \frac{L}{d}\frac{\rho v^2}{2} \)。达西摩擦系数 \(\lambda\) 取决于雷诺数和管道的相对粗糙度。弯头、阀门和收缩处的局部损失加到摩擦损失上。

## 公式

达西–魏斯巴赫（[托木斯克理工大学《水力阻力》（俄文），式 2.80](https://portal.tpu.ru/SHARED/s/SMAILOV/teaching/hydraulics/Tab1/hydraulic_friction.pdf)）：

\[
\Delta p_{fr} = \lambda\,\frac{L}{d}\,\frac{\rho v^2}{2}, \qquad \Delta p_{loc} = \sum\zeta\,\frac{\rho v^2}{2}, \qquad \mathrm{Re} = \frac{v d}{\nu}
\]

各流动状态下的系数 \(\lambda\)：

| 流动状态 | 公式 | 来源 |
|---|---|---|
| 层流，\(\mathrm{Re} < 2300\) | \( \lambda = 64/\mathrm{Re} \) | [托木斯克理工大学](https://portal.tpu.ru/SHARED/s/SMAILOV/teaching/hydraulics/Tab1/hydraulic_friction.pdf) |
| 光滑管，\(4000 < \mathrm{Re} < 10^5\) | 布拉休斯：\( \lambda = 0.3164/\mathrm{Re}^{0.25} \) | [喀山联邦大学 Kireev B. N.（俄文）](https://kpfu.ru//staff_files/F70400431/Lab.pr._zan.po_osn.gidr.gidr_i_pnevm.sist.pech.pdf) |
| 湍流，任意粗糙度 | Colebrook–White：\( \dfrac{1}{\sqrt\lambda} = -2\lg\left(\dfrac{\Delta/d}{3.7} + \dfrac{2.51}{\mathrm{Re}\sqrt\lambda}\right) \) | [ScienceDirect，综述](https://www.sciencedirect.com/science/article/pii/S0093641321001026) |
| Colebrook 的显式替代 | Haaland：\( \dfrac{1}{\sqrt\lambda} = -1.8\lg\left[\left(\dfrac{\Delta/d}{3.7}\right)^{1.11} + \dfrac{6.9}{\mathrm{Re}}\right] \)，偏差小于 ±1.5 % | [ScienceDirect](https://www.sciencedirect.com/science/article/pii/S0093641321001026)，[HAL](https://hal.science/hal-01586547v1/file/article.pdf) |
| 过渡区，工程计算 | Altshul：\( \lambda = 0.11\left(\Delta/d + 68/\mathrm{Re}\right)^{0.25} \) | [喀山联邦大学](https://kpfu.ru//staff_files/F70400431/Lab.pr._zan.po_osn.gidr.gidr_i_pnevm.sist.pech.pdf) |

| 符号 | 物理量 | SI 单位 |
|---|---|---|
| \(\Delta p\) | 压力损失 | Pa |
| \(\lambda\) | 达西摩擦系数 | — |
| \(L\)，\(d\) | 管长和管道内径 | m |
| \(v\) | 平均流速，\(v = 4Q/(\pi d^2)\) | m/s |
| \(\rho\)，\(\nu\) | 密度和运动黏度 | kg/m³，m²/s |
| \(\Delta\) | 当量粗糙度 | m |
| \(\zeta\) | 局部阻力系数 | — |

## 数值

| 参数 | 数值 | 来源 |
|---|---|---|
| 20 °C 水：\(\nu\) | 1.0034 mm²/s（\(\eta\) = 1.0016 mPa·s） | [ISO/TR 3666，引自 NIST](https://pmc.ncbi.nlm.nih.gov/articles/PMC6463310/pdf/nihms-1506514.pdf)，[iTeh](https://standards.iteh.ai/catalog/standards/iso/70adf4f5-8a88-432a-8746-78563375a952/iso-tr-3666-1998) |
| 20 °C 水：\(\rho\) | 998.2 kg/m³ | [PMC，表 2](https://pmc.ncbi.nlm.nih.gov/articles/PMC11819911/table/materials-18-00719-t002/) |
| \(\Delta\)：新无缝钢管 | 0.02–0.05 mm | [TIIAME 教材（俄文），式 1.122 附表](https://staff.tiiame.uz/storage/users/53/books/4lWS1p6F7R9PWkkHbnxutNk4ICYrm1TvNc4ApmO6.pdf) |
| \(\Delta\)：新焊接钢管 | 0.04–0.1 mm | 同上 |
| \(\Delta\)：使用过的钢管 | 0.15–0.3 mm | 同上 |

## 计算示例

20 °C 水，焊接钢管 \(d = 50\) mm（内径），\(L = 100\) m，流量 \(Q = 5\) m³/h，\(\Delta = 0.05\) mm。

1. \( v = \dfrac{5/3600}{\pi\cdot0.05^2/4} = 0.707 \) m/s。
2. \( \mathrm{Re} = 0.707\cdot0.05/1.0034\cdot10^{-6} = 35\,248 \)：湍流。
3. Colebrook：\(\lambda = 0.0253\)（Haaland 0.0250，Altshul 0.0256；光滑管布拉休斯公式 0.0231）。
4. \( \Delta p = 0.0253\cdot\dfrac{100}{0.05}\cdot\dfrac{998.2\cdot0.707^2}{2} = 12.6 \) kPa，即 1.29 m H₂O。
5. 局部损失（仅为示例）：4 个弯头各 \(\zeta = 0.3\)，1 个闸阀 \(\zeta = 0.5\) [проверить коэффициенты по справочнику Идельчика]，再增加 0.42 kPa；合计 13.1 kPa。

{{calculator}}

## 常见错误

- 用外径代替内径：对 57×3.5 钢管，直径误差 14 %，损失误差约 2 倍。
- 对粗糙钢管使用布拉休斯公式：损失被低估。
- 混淆达西和范宁摩擦系数：\(\lambda = 4f_F\)。
- 忘记 5 °C 时水的黏度约为 20 °C 时的 1.5 倍（1.52 与 1.004 mm²/s，[aquafresca.ru](https://aquafresca.ru/articles/obsluzhivanie-nastroyka-proektirovanie/gidravlicheskiy-raschyet-sistemy-vodoochistki/)）[проверить]。

{{lab}}

## 应用

水和油系统、液压传动、SLM 打印零件中的冷却通道：这类通道比拉制管更粗糙，这在知识核心中把"粗糙度"和"SLM"节点联系起来。

## 相关页面

- [雷诺数](/spravochnik/svoystva/chislo-reynoldsa)
- [伯努利方程](/spravochnik/formuly/uravnenie-bernulli)
- 流体黏度（第 2 批）
- 表面粗糙度 Ra（第 2 批）

## FAQ

**如何计算管道压力损失？** 求流速和雷诺数，用 Colebrook 或 Altshul 公式确定 \(\lambda\)，代入达西–魏斯巴赫方程。再加上局部损失 \(\sum\zeta\,\rho v^2/2\)。

**如何在线进行管道水力计算？** 在上方计算器中输入流量、直径、长度、管材和管件：计算器给出压力损失和流动状态。

**钢管应取多大粗糙度？** 新无缝钢管 0.02–0.05 mm，新焊接钢管 0.04–0.1 mm，使用过的钢管 0.15–0.3 mm（[TIIAME 教材（俄文）](https://staff.tiiame.uz/storage/users/53/books/4lWS1p6F7R9PWkkHbnxutNk4ICYrm1TvNc4ApmO6.pdf)）。

**压力损失和水头损失有什么区别？** 二者是同一个量的不同单位：\(h = \Delta p/(\rho g)\)。对于水，10 kPa 约为 1 m H₂O。

## 参考资料

1. Smailov，托木斯克理工大学。《水力阻力》（俄文）— https://portal.tpu.ru/SHARED/s/SMAILOV/teaching/hydraulics/Tab1/hydraulic_friction.pdf
2. Kireev B. N. 教学指导书，喀山联邦大学（俄文）— https://kpfu.ru//staff_files/F70400431/Lab.pr._zan.po_osn.gidr.gidr_i_pnevm.sist.pech.pdf
3. Uncertainty of pipe flow friction factor equations，ScienceDirect — https://www.sciencedirect.com/science/article/pii/S0093641321001026
4. Brkić D. Review of explicit approximations to the Colebrook relation，HAL — https://hal.science/hal-01586547v1/file/article.pdf
5. ISO/TR 3666:1998 Viscosity of water（引自 NIST）— https://pmc.ncbi.nlm.nih.gov/articles/PMC6463310/pdf/nihms-1506514.pdf
6. TIIAME 水力学教材（当量粗糙度，俄文）— https://staff.tiiame.uz/storage/users/53/books/4lWS1p6F7R9PWkkHbnxutNk4ICYrm1TvNc4ApmO6.pdf
7. ZAPUSK 知识核心，节点"湍流"、"黏度"、"粗糙度"— https://zapusk.io/api/knowledge/graph
