---
title: "理想气体状态方程：pV = nRT"
description: "克拉珀龙–门捷列夫方程 pV = nRT 和 p = ρRT：公式、气体常数 R = 8.314 J/(mol·K)、空气 R 为 287 J/(kg·K)，示例及适用范围。"
h1: "理想气体状态方程：公式和示例"
lab_prompt: "计算 {气体} 在 {p} 和 {T} 下的质量和密度，估算与理想气体的偏差和压缩因子"
lab_note: "混合物和燃烧产物在实验室中通过化学平衡（CEA）计算。"
ask: "10 MPa 下的甲烷可以视为理想气体吗？"
---
理想气体状态方程（克拉珀龙–门捷列夫方程）描述气体压力、体积、温度和物质的量之间的关系：\( pV = nRT \)，其中 \(R = 8.314\,462\,618\) J/(mol·K) 为摩尔气体常数。工程上用密度表示：\( p = \rho R_{sp} T \)；干空气 \(R_{sp} \approx 287.05\) J/(kg·K)。该方程对稀薄气体准确，在高压和低温下精度下降。

## 公式

根据[圣彼得堡彼得大帝理工大学讲义《热力学》（俄文），式 15.2–15.3](https://physics.spbstu.ru/userfiles/files/edu_methodical_polygroups/lecture15thermodynamic.pdf)：

\[
pV = nRT = \frac{m}{M}RT, \qquad p = \rho R_{sp} T, \qquad R_{sp} = \frac{R}{M}
\]

| 符号 | 物理量 | SI 单位 |
|---|---|---|
| \(p\) | 绝对压力 | Pa |
| \(V\) | 体积 | m³ |
| \(n\) | 物质的量 | mol |
| \(m\) | 气体质量 | kg |
| \(M\) | 摩尔质量 | kg/mol |
| \(T\) | 热力学温度 | K |
| \(R\) | 摩尔气体常数 | J/(mol·K) |
| \(R_{sp}\) | 比气体常数 | J/(kg·K) |
| \(\rho\) | 密度 | kg/m³ |

## 数值

| 物理量 | 数值 | 来源 |
|---|---|---|
| \(R\)，CODATA 2018/2022（精确值） | 8.314 462 618… J/(mol·K) | [NIST CODATA](https://physics.nist.gov/cgi-bin/cuu/Value?r) |
| 标准大气模型中的 \(R^*\)（US Standard Atmosphere 1976） | 8.31432 J/(mol·K) | [C. D. Griffin，依据 US Std Atm 1976](https://cdgriffin.me/stdatm.php)，[鲍曼莫斯科国立技术大学学报，2004](https://vestniken.bmstu.ru/articles/425/425.pdf) |
| 干空气 \(M\) | 0.0289644 kg/mol | [C. D. Griffin](https://cdgriffin.me/stdatm.php)；[GOST 4401-81 表 1：28.964420 kg/kmol](https://meganorm.ru/mega_doc/norm/gost_gosudarstvennyj-standart/24/gost_4401-81_mezhgosudarstvennyy_standart_atmosfera.html) |
| 干空气 \(R_{sp}\) | 287.05 J/(kg·K) | [鲍曼莫斯科国立技术大学学报，式 6](https://vestniken.bmstu.ru/articles/425/425.pdf)；[Wikipedia：287.052874](https://en.wikipedia.org/wiki/Gas_constant) |
| 101 325 Pa、15 °C 时的空气密度 | 1.225 kg/m³ | 见下文计算；标准大气 [GOST 4401-81](https://docs.cntd.ru/document/1200009588)：海平面 1.2250 kg/m³（[标准文本，俄文](https://meganorm.ru/mega_doc/norm/gost_gosudarstvennyj-standart/24/gost_4401-81_mezhgosudarstvennyy_standart_atmosfera.html)） |

## 计算示例

1. 空气的比气体常数：\( R_{sp} = 8.314462618/0.0289644 = 287.06 \) J/(kg·K)。采用"大气"常数 \(R^* = 8.31432\) 时结果为 287.05：0.002 % 的差异不影响工程计算。
2. 海平面空气密度：\( \rho = \dfrac{101\,325}{287.06\cdot288.15} = 1.2250 \) kg/m³，与标准大气值一致。
3. 0 °C、101 325 Pa 时的摩尔体积：\( V_m = RT/p = 22.414 \) L/mol。
4. 40 L 气瓶在 15 MPa、20 °C 时的空气质量：\( m = \dfrac{15\cdot10^6\cdot0.040}{287.06\cdot293.15} = 7.13 \) kg。在 15 MPa 下空气已不是理想气体；精确结果需要压缩因子 \(Z\) [проверить величину поправки у инженера]。

## 常见错误

- 温度用 °C 而不是 K 代入。
- 用表压代替绝对压力。
- 混淆摩尔常数 \(R\)（J/(mol·K)）与比常数 \(R_{sp}\)（J/(kg·K)）：对空气误差约 29 倍。
- 摩尔质量用 g/mol 而 \(R\) 用 J/(mol·K)：误差 1000 倍。
- 对压缩气体和接近饱和的蒸气不加 \(Z\) 修正就使用该方程。

{{lab}}

## 应用

气瓶和储气罐设计、空气动力学中的空气密度、气动系统、发动机燃气通道；在知识核心中，该方程最常与等熵流动和激波一同出现。

## 相关页面

- [伯努利方程](/spravochnik/formuly/uravnenie-bernulli)
- [雷诺数](/spravochnik/svoystva/chislo-reynoldsa)
- 吉布斯自由能（第 2 批）
- 激波（第 3 批）

## FAQ

**理想气体状态方程怎么写？** \( pV = nRT \) 或 \( pV = \frac{m}{M}RT \)：即克拉珀龙–门捷列夫方程。

**通用气体常数是多少？** \( R = 8.314\,462\,618 \) J/(mol·K)；自 2019 年起为精确值（[NIST CODATA](https://physics.nist.gov/cgi-bin/cuu/Value?r)）。

**空气的气体常数是多少？** 约 287.05 J/(kg·K)。

**什么情况下气体不能视为理想气体？** 高压、低温以及接近凝结时。这时采用压缩因子或实际气体状态方程。

## 参考资料

1. NIST CODATA，摩尔气体常数 — https://physics.nist.gov/cgi-bin/cuu/Value?r
2. 第 15 讲《热力学》，圣彼得堡彼得大帝理工大学（俄文）— https://physics.spbstu.ru/userfiles/files/edu_methodical_polygroups/lecture15thermodynamic.pdf
3. 鲍曼莫斯科国立技术大学学报·自然科学，2004（标准大气、空气 R）— https://vestniken.bmstu.ru/articles/425/425.pdf
4. US Standard Atmosphere 1976，常数（C. D. Griffin）— https://cdgriffin.me/stdatm.php
5. GOST 4401-81《标准大气 参数》（俄文）— https://docs.cntd.ru/document/1200009588
6. ZAPUSK 知识核心，节点"理想气体状态方程"：140 个来源，1929 个片段 — https://zapusk.io/api/knowledge/graph
