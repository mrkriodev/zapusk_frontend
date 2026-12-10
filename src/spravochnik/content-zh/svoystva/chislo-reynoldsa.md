---
title: "雷诺数：公式和临界值"
description: "雷诺数 Re = vd/ν：公式、物理意义、管道临界值 2300、层流与湍流。水和空气的算例。"
h1: "雷诺数：公式、临界值、流动状态"
lab_prompt: "确定通道 {尺寸、形状} 中的流动状态和压力损失，介质 {介质}，流量 {Q}，温度 {T}"
lab_note: "对于 SLM 打印的复杂形状冷却通道，计算采用水力直径和壁面粗糙度。"
ask: "液体火箭发动机燃烧室冷却通道中的雷诺数是多少？"
---
雷诺数 \( \mathrm{Re} = vd/\nu \) 是无量纲准则数，等于流动中惯性力与黏性力之比。它决定流动状态：在圆管中 \(\mathrm{Re}\) 低于约 2300 时为层流，更高时转为湍流。流动状态决定压力损失和传热采用哪个公式。

## 公式

\[
\mathrm{Re} = \frac{\rho v L}{\mu} = \frac{v L}{\nu}
\]

| 符号 | 物理量 | SI 单位 |
|---|---|---|
| \(\mathrm{Re}\) | 雷诺数 | — |
| \(v\) | 特征（平均）速度 | m/s |
| \(L\) | 特征长度：管道取内径 \(d\)，通道取水力直径 \(d_h = 4A/P\) | m |
| \(\rho\) | 密度 | kg/m³ |
| \(\mu\) | 动力黏度 | Pa·s |
| \(\nu = \mu/\rho\) | 运动黏度 | m²/s |

非圆形通道采用水力直径（[Wikipedia，Reynolds number](https://en.wikipedia.org/wiki/Reynolds_number)）。

## 数值

| 物理量 | 数值 | 来源 |
|---|---|---|
| 圆管临界 \(\mathrm{Re}\)（俄罗斯教材） | 2320 | [托木斯克理工大学《流体流动状态》（俄文），表 2.1](https://portal.tpu.ru/SHARED/s/SMAILOV/teaching/hydraulics/Tab1/fluid_motion_conditions.pdf)，[TIIAME，第 5 章（俄文）](https://staff.tiiame.uz/storage/users/4/books/RxfRVfhxdsFsbZln0bpfvDgfX9OoqVP9y5yz6CQX.pdf) |
| 管内层流 / 完全湍流 | \(\mathrm{Re} < 2300\) / \(\mathrm{Re} > 2900\) | [Wikipedia](https://en.wikipedia.org/wiki/Reynolds_number) |
| 软管临界 \(\mathrm{Re}\) | 1600 | [托木斯克理工大学，表 2.1](https://portal.tpu.ru/SHARED/s/SMAILOV/teaching/hydraulics/Tab1/fluid_motion_conditions.pdf) |
| 20 °C 水，\(\nu\) | 1.0034·10⁻⁶ m²/s | [ISO/TR 3666，引自 NIST](https://pmc.ncbi.nlm.nih.gov/articles/PMC6463310/pdf/nihms-1506514.pdf)，[iTeh](https://standards.iteh.ai/catalog/standards/iso/70adf4f5-8a88-432a-8746-78563375a952/iso-tr-3666-1998) |
| 20 °C 空气，\(\mu\) / \(\nu\) | 1.81·10⁻⁵ Pa·s / 1.51·10⁻⁵ m²/s | [inner.su](https://inner.su/services/chislo-reynoldsa/) [проверить по первоисточнику] |

## 计算示例

1. 20 °C 水在 \(d = 25\) mm 管中，\(v = 1\) m/s：\( \mathrm{Re} = 1\cdot0.025/1.0034\cdot10^{-6} = 24\,915 \)：湍流。
2. 速度多少时流动状态改变？\( v_{cr} = 2300\cdot1.0034\cdot10^{-6}/0.025 = 9.2 \) cm/s（\(\mathrm{Re}_{cr} = 2320\) 时为 9.3 cm/s）。
3. 20 °C 空气在 \(d = 100\) mm 风管中，\(v = 5\) m/s，\(\rho = 1.204\) kg/m³ [проверить]：\( \mathrm{Re} = 1.204\cdot5\cdot0.1/1.81\cdot10^{-5} = 33\,260 \)。

结论：常规尺寸的水管和风管中几乎总是湍流；层流出现在黏性油、微通道和极低流速的情况下。

## 常见错误

- 把动力黏度 \(\mu\) 代入含 \(\nu\) 的公式：误差为 \(\rho\) 倍（对水为 1000 倍）。
- 用管道外径代替内径。
- 矩形通道用宽度代替水力直径。
- 把临界值 2300 用于平板边界层，而其转捩发生在 \(\mathrm{Re}_x\) 为 \(10^5\)–\(10^6\) 量级（[Wikipedia](https://en.wikipedia.org/wiki/Reynolds_number)）[проверить]。

{{lab}}

## 应用

管道水力计算、传热关联式（Dittus–Boelter、Gnielinski）的选择、风洞模型试验中的相似性、冷却通道设计。

## 相关页面

- [管道压力损失](/spravochnik/raschety/poteri-davleniya-v-truboprovode)
- [伯努利方程](/spravochnik/formuly/uravnenie-bernulli)
- 流体黏度（第 2 批）
- 努塞尔数（第 2 批）

## FAQ

**雷诺数的公式是什么？** \(\mathrm{Re} = vd/\nu = \rho v d/\mu\)，其中 \(d\) 为管道内径。

**管道的临界雷诺数是多少？** 俄罗斯水力学教材为 2320；国际文献给出 \(\mathrm{Re} < 2300\) 为层流，\(\mathrm{Re} > 2900\)–4000 为完全湍流。

**雷诺数表示什么？** 惯性力与黏性力之比：数值越大，流动越容易变为湍流。

**雷诺数有单位吗？** 没有，它是无量纲数。

## 参考资料

1. Smailov，托木斯克理工大学。流体流动状态（俄文）— https://portal.tpu.ru/SHARED/s/SMAILOV/teaching/hydraulics/Tab1/fluid_motion_conditions.pdf
2. 水力学，第 5 章"水力阻力"，TIIAME（俄文）— https://staff.tiiame.uz/storage/users/4/books/RxfRVfhxdsFsbZln0bpfvDgfX9OoqVP9y5yz6CQX.pdf
3. Reynolds number，Wikipedia — https://en.wikipedia.org/wiki/Reynolds_number
4. ISO/TR 3666:1998 Viscosity of water（引自 NIST）— https://pmc.ncbi.nlm.nih.gov/articles/PMC6463310/pdf/nihms-1506514.pdf
5. ZAPUSK 知识核心，节点"湍流"（219 个来源）、"黏度"（269 个）、"Dittus–Boelter"、"Gnielinski"— https://zapusk.io/api/knowledge/graph
