---
title: "杨氏模量：公式及钢和合金的数值"
description: "杨氏模量（弹性模量）E = σ/ε：公式、单位，钢、不锈钢、D16T、铜、钛的数值。杆件伸长计算示例。"
h1: "杨氏模量：公式、钢和合金的数值"
lab_prompt: "为 {零件} 选择材料，挠度限值 {数值}，质量限值 {数值}；按 \\(E\\) 和 \\(E/\\rho\\) 比较钢、D16T 和钛"
lab_note: "对于 SLM 零件，会考虑打印后的各向异性。"
ask: "钢在 400 °C 时的弹性模量是多少？"
---
杨氏模量 \(E\)，即拉伸弹性模量，是材料在弹性范围内拉伸或压缩时应力与应变之间的比例系数：\( \sigma = E\varepsilon \)。轧制钢材的结构计算采用 \(E = 2.06\cdot10^5\) MPa；铝合金约为 70 GPa。\(E\) 越大，材料越刚。

## 公式

\[
E = \frac{\sigma}{\varepsilon} = \frac{F\,L_0}{A\,\Delta L}, \qquad \Delta L = \frac{F L_0}{E A}
\]

| 符号 | 物理量 | SI 单位 |
|---|---|---|
| \(E\) | 杨氏模量 | Pa（实际常用 MPa、GPa） |
| \(\sigma\) | 正应力，\(F/A\) | Pa |
| \(\varepsilon\) | 应变，\(\Delta L/L_0\) | — |
| \(F\) | 轴向力 | N |
| \(A\) | 截面面积 | m² |
| \(L_0\)，\(\Delta L\) | 原始长度和伸长量 | m |

各向同性材料中与剪切模量和泊松比的关系：\( G = \dfrac{E}{2(1+\nu)} \)。

## 20 °C 时的数值

| 材料 | \(E\)，GPa | 来源 |
|---|---|---|
| 轧制钢材、铸钢（钢结构设计） | 206 | [SP 16.13330.2017，表 B.1](https://internet-law.ru/documents/prod/pravila/0/sp_16.html) |
| 压力容器计算用 09G2S 钢 | 199 | [GOST 34233.1-2017，资料性附录 V，表 V.1](https://base.garant.ru/72222584/3e22e51c74db8e0b182fad67b502e640/) |
| 40Kh 钢（相当于 AISI 5140） | 214，参考值（GOST 4543 未给出） | [splav-kharkov 牌号手册](http://www.splav-kharkov.com/mat_start.php?name_id=32) |
| 12Kh18N10T 钢（相当于 AISI 321；奥氏体钢） | 200（牌号手册给出 198） | [GOST 34233.1-2017，资料性附录 V，表 V.1](https://base.garant.ru/72222584/3e22e51c74db8e0b182fad67b502e640/) |
| D16T（相当于 AA2024；铝合金） | 72 | [GOST 34233.1-2017，表 V.1](https://base.garant.ru/72222584/3e22e51c74db8e0b182fad67b502e640/)；[鲍曼莫斯科国立技术大学学报，2014，第 4 期](https://vestnikprib.bmstu.ru/articles/503/eng/503.pdf) |
| 铝 | 70 | [托木斯克理工大学手册](https://portal.tpu.ru/SHARED/s/SMIT/addition/addition_tab_1/%D0%A1%D0%9F%D0%A0%D0%90%D0%92%D0%9E%D0%A7%D0%9D%D0%98%D0%9A.%D0%A4%D0%A3%D0%9D%D0%94%D0%90%D0%9C%D0%95%D0%9D%D0%A2%D0%90%D0%9B%D0%AC%D0%9D%D0%AB%D0%95%20%D0%A4%D0%98.doc) |
| 铜 | 110 | [isopromat.ru，表 1](https://isopromat.ru/sopromat/teoria/modul-unga) |
| 钛 | 120 | [isopromat.ru](https://isopromat.ru/sopromat/teoria/modul-unga) |
| 灰铸铁 | 90–160 | [inner.su，表 1](https://inner.su/articles/modul-uprugosti-yunga-materialov-tablitsa/) |

杨氏模量随温度升高而降低：40Kh 从 20 °C 时的 214 GPa 降至 600 °C 时的 164 GPa（[promkrepez.ru](https://promkrepez.ru/info/steel-grades/stal-marki-40kh/)、[splav-kharkov 牌号手册](http://www.splav-kharkov.com/mat_start.php?name_id=32)）。

## 计算示例

钢杆 \(d = 20\) mm，\(L_0 = 1\) m，拉力 \(F = 50\) kN，\(E = 2.06\cdot10^{11}\) Pa。

1. \( A = \pi\cdot0.02^2/4 = 314.2 \) mm²。
2. \( \sigma = 50\,000/314.2\cdot10^{-6} = 159.2 \) MPa：低于屈服强度，胡克定律适用。
3. \( \varepsilon = 159.2/206\,000 = 7.73\cdot10^{-4} \)。
4. \( \Delta L = 7.73\cdot10^{-4}\cdot1000 = 0.773 \) mm。

同样的 D16T 杆（\(E\) = 72 GPa）伸长 2.21 mm，几乎是钢的 3 倍。

## 常见错误

- 在比例极限以上仍使用胡克定律。
- 混淆杨氏模量与抗拉强度：\(E\) 决定刚度而非强度。淬火的 40Kh 和低碳钢的 \(E\) 几乎相同。
- 单位混用：2.06·10⁵ MPa = 206 GPa = 2.06·10¹¹ Pa。
- 压力容器计算中采用建筑规范的数值，而容器规范另有规定值。

{{lab}}

## 应用

挠度、固有频率、稳定性和热应力计算；在 FEM 模型中，\(E\) 和 \(\nu\) 是弹性材料的最少参数。

## 相关页面

- [泊松比](/spravochnik/svoystva/koefficient-puassona)
- [屈服强度](/spravochnik/svoystva/predel-tekuchesti)
- [梁的挠度](/spravochnik/raschety/progib-balki)
- [D16T 合金](/spravochnik/materialy/splav-d16t)

## FAQ

**钢的杨氏模量是多少？** 钢结构设计中为 2.06·10⁵ MPa（[SP 16.13330.2017](https://internet-law.ru/documents/prod/pravila/0/sp_16.html)）；手册中不同牌号为 190–215 GPa。

**杨氏模量的单位是什么？** 与应力相同，为帕斯卡。实际中用 MPa 或 GPa。

**杨氏模量和弹性模量是一回事吗？** 是的，杨氏模量就是拉伸弹性模量 \(E\)。剪切模量 \(G\) 是另一个物理量。

**如何通过试验测定杨氏模量？** 拉伸试样，在弹性范围内测量力和伸长量，求 \(\sigma\)–\(\varepsilon\) 曲线的斜率。

## 参考资料

1. SP 16.13330.2017，表 B.1（俄文）— https://internet-law.ru/documents/prod/pravila/0/sp_16.html
2. 鲍曼莫斯科国立技术大学学报·仪器制造，2014，第 4 期（D16T）— https://vestnikprib.bmstu.ru/articles/503/eng/503.pdf
3. 托木斯克理工大学手册《基本物理常数》（俄文）— https://portal.tpu.ru/SHARED/s/SMIT/addition/addition_tab_1/%D0%A1%D0%9F%D0%A0%D0%90%D0%92%D0%9E%D0%A7%D0%9D%D0%98%D0%9A.%D0%A4%D0%A3%D0%9D%D0%94%D0%90%D0%9C%D0%95%D0%9D%D0%A2%D0%90%D0%9B%D0%AC%D0%9D%D0%AB%D0%95%20%D0%A4%D0%98.doc
4. isopromat.ru，《杨氏模量》（俄文）— https://isopromat.ru/sopromat/teoria/modul-unga
5. GOST 34233.1-2017，附录 V，表 V.1（Garant，俄文）— https://base.garant.ru/72222584/3e22e51c74db8e0b182fad67b502e640/；MARKMET，12Kh18N10T（俄文）— https://markmet.ru/encyclopedia/12x18n10t
6. ZAPUSK 知识核心，节点"结构钢"（273 个来源）、"铝合金"（233 个）— https://zapusk.io/api/knowledge/graph
