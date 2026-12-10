---
title: "泊松比：公式及数值表"
description: "泊松比 ν：横向应变与轴向应变之比。钢（0.3）、铝、铜、橡胶、软木的数值。E、G 与 ν 的关系，计算示例。"
h1: "泊松比：公式、各种材料的数值"
lab_prompt: "考虑泊松比，确定零件 {描述} 在载荷 {载荷} 作用下的尺寸变化，材料 {材料}"
lab_note: "对于点阵结构（TPMS、螺旋二十四面体），等效 \\(\\nu\\) 取决于单胞，请在实验室中计算。"
ask: "SLM 成形后 AlSi10Mg 的泊松比是多少？"
---
泊松比 \(\nu\)（俄文文献中也记作 \(\mu\)）是单向拉伸或压缩时横向应变与轴向应变之比的负值。钢的计算取 \(\nu = 0.3\)。大多数材料的 \(\nu\) 在 0 到 0.5 之间：软木约为 0，橡胶约为 0.5。

## 公式

\[
\nu = -\frac{\varepsilon_{\perp}}{\varepsilon_{\parallel}}, \qquad G = \frac{E}{2(1+\nu)}, \qquad K = \frac{E}{3(1-2\nu)}
\]

| 符号 | 物理量 | SI 单位 |
|---|---|---|
| \(\nu\) | 泊松比 | — |
| \(\varepsilon_{\perp}\) | 横向应变，\(\Delta d/d\) | — |
| \(\varepsilon_{\parallel}\) | 轴向应变，\(\Delta L/L\) | — |
| \(E\)，\(G\)，\(K\) | 杨氏模量、剪切模量和体积模量 | Pa |

对于各向同性弹性材料 \(-1 < \nu \le 0.5\)；当 \(\nu = 0.5\) 时变形过程中体积不变（[chemeurope.com](https://www.chemeurope.com/en/encyclopedia/Poisson's_ratio.html)）。

## 数值

| 材料 | \(\nu\) | 来源 |
|---|---|---|
| 轧制钢材（结构设计） | 0.3 | [SP 16.13330.2017，表 B.1](https://internet-law.ru/documents/prod/pravila/0/sp_16.html) |
| 结构钢，参考范围 | 0.28–0.30 | [inner.su，表 1](https://inner.su/articles/modul-uprugosti-yunga-materialov-tablitsa/) [проверить] |
| 铝 | 0.34 | [托木斯克理工大学手册](https://portal.tpu.ru/SHARED/s/SMIT/addition/addition_tab_1/%D0%A1%D0%9F%D0%A0%D0%90%D0%92%D0%9E%D0%A7%D0%9D%D0%98%D0%9A.%D0%A4%D0%A3%D0%9D%D0%94%D0%90%D0%9C%D0%95%D0%9D%D0%A2%D0%90%D0%9B%D0%AC%D0%9D%D0%AB%D0%95%20%D0%A4%D0%98.doc)，[weldworld.ru](https://weldworld.ru/theory/summary/koefficient-puassona.html) |
| D16T（相当于 AA2024） | 0.33 | [鲍曼莫斯科国立技术大学学报，2014](https://vestnikprib.bmstu.ru/articles/503/eng/503.pdf) |
| 轧制硬铝 | 0.31 | [weldworld.ru](https://weldworld.ru/theory/summary/koefficient-puassona.html) |
| 橡胶 | ≈ 0.5 | [chemeurope.com](https://www.chemeurope.com/en/encyclopedia/Poisson's_ratio.html) |
| 软木 | ≈ 0 | [chemeurope.com](https://www.chemeurope.com/en/encyclopedia/Poisson's_ratio.html) |

土的泊松比在地基与基础规范中单独规定；这些数值将在工程师审核后补充 [待解决问题]。

## 计算示例

钢杆 \(d = 20\) mm，受 50 kN 拉力（与"杨氏模量"页面相同）：\(\varepsilon_{\parallel} = 7.73\cdot10^{-4}\)，\(\nu = 0.3\)。

1. \( \varepsilon_{\perp} = -0.3\cdot7.73\cdot10^{-4} = -2.32\cdot10^{-4} \)。
2. \( \Delta d = -2.32\cdot10^{-4}\cdot20 \) mm \( = -4.64 \) µm：直径减小 4.6 µm。
3. 规范数值的一致性校核：\( G = 206/(2\cdot1.3) = 79.2 \) GPa；SP 16.13330.2017 给出剪切模量 0.79·10⁵ MPa（[表 B.1](https://internet-law.ru/documents/prod/pravila/0/sp_16.html)），二者一致。
4. 杆的体积增加 \( \varepsilon_{\parallel}(1-2\nu) = 3.09\cdot10^{-4} \)，即 0.03 %。

## 常见错误

- 横向应变公式中漏掉负号，得出杆件受拉变粗的结论。
- 混淆符号：旧教材中的 \(\mu\) 即 \(\nu\)，不是摩擦系数或黏度。
- 在 FEM 模型中对橡胶设定 \(\nu = 0.5\)：求解器会除以 \(1-2\nu = 0\)。应取 0.49 或使用杂交单元。
- 把弹性阶段的 \(\nu\) 用于塑性阶段：塑性流动时体积几乎不变，等效值趋近 0.5。

{{lab}}

## 应用

过盈配合、薄壁壳体、应变片、FEM 中的材料定义；SLM 点阵结构中设计负 \(\nu\) 材料（拉胀材料）。

## 相关页面

- [杨氏模量](/spravochnik/svoystva/modul-yunga)
- [屈服强度](/spravochnik/svoystva/predel-tekuchesti)
- [12Kh18N10T 钢](/spravochnik/materialy/stal-12h18n10t)
- 螺旋二十四面体与 TPMS（第 3 批）

## FAQ

**钢的泊松比是多少？** 0.3，这是 SP 16.13330.2017 对轧制钢材的取值；参考范围为 0.28–0.30。

**泊松比可以大于 0.5 吗？** 对于各向同性弹性材料不可以。拉胀材料和特殊点阵结构可以出现负值。

**如何测量泊松比？** 拉伸试样，在弹性范围内用应变片同时测量轴向和横向应变。

**土的泊松比是多少？** 取决于土的类别，由基础规范规定；数值将在工程师审核后补充。

## 参考资料

1. SP 16.13330.2017，表 B.1（俄文）— https://internet-law.ru/documents/prod/pravila/0/sp_16.html
2. Poisson's ratio，chemeurope.com — https://www.chemeurope.com/en/encyclopedia/Poisson's_ratio.html
3. 泊松比，weldworld.ru（俄文）— https://weldworld.ru/theory/summary/koefficient-puassona.html
4. 托木斯克理工大学手册《基本物理常数》（俄文）— https://portal.tpu.ru/SHARED/s/SMIT/addition/addition_tab_1/%D0%A1%D0%9F%D0%A0%D0%90%D0%92%D0%9E%D0%A7%D0%9D%D0%98%D0%9A.%D0%A4%D0%A3%D0%9D%D0%94%D0%90%D0%9C%D0%95%D0%9D%D0%A2%D0%90%D0%9B%D0%AC%D0%9D%D0%AB%D0%95%20%D0%A4%D0%98.doc
5. ZAPUSK 知识核心，节点"点阵结构（TPMS、螺旋二十四面体）"（65 个来源）— https://zapusk.io/api/knowledge/graph
