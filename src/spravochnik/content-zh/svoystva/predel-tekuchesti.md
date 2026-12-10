---
title: "钢的屈服强度：σy 和 σ0.2，牌号表"
description: "屈服强度：按 GOST 1497-2023 的物理屈服点 σy 和规定塑性延伸强度 σ0.2。St3（S245）、09G2S、40Kh、12Kh18N10T、D16T 的数值及 GOST 出处。"
h1: "屈服强度：定义、公式、钢的数值"
lab_prompt: "为 {零件} 选择钢牌号：工作应力 {σ} MPa，温度 {T} °C，安全系数 {n}。按屈服强度、价格和焊接性比较 09G2S、40Kh 和 12Kh18N10T"
lab_note: ""
ask: "SLM 成形并时效后 Inconel 718 的屈服强度是多少？"
---
屈服强度是金属在载荷不增加的情况下开始塑性变形时的应力（物理屈服点 \(\sigma_y\)），或残余应变达到 0.2 % 时的应力（规定塑性延伸强度 \(\sigma_{0.2}\)）。它是强度计算的关键性能：零件的工作应力不得超过它。强度等级 345 的 09G2S 屈服强度不低于 345 MPa，奥氏体钢 12Kh18N10T（相当于 AISI 321）不低于 196 MPa。

## 公式

试验方法见 [GOST 1497-2023《金属 拉伸试验方法》](https://protect.gost.ru/gost/details/97f88333-117c-46a9-b7e3-f08871aa8829)（替代 GOST 1497-84）。规定塑性延伸强度按 [GOST 1497-84 第 4.5.4 条](https://www.ozis-venture.ru/files/docs/norm/ispit/GOST_1497-84.pdf)：

\[
\sigma_{0.2} = \frac{F_{0.2}}{A_0}, \qquad [\sigma] = \frac{\sigma_y}{n_y}
\]

| 符号 | 物理量 | SI 单位 |
|---|---|---|
| \(\sigma_y\) | 物理屈服点 | Pa（MPa = N/mm²） |
| \(\sigma_{0.2}\) | 0.2 % 规定塑性延伸强度 | Pa |
| \(F_{0.2}\) | 残余应变 0.2 % 时的力 | N |
| \(A_0\) | 试样原始截面面积 | m² |
| \([\sigma]\)，\(n_y\) | 许用应力和屈服安全系数 | Pa，— |

新标准使用符号 \(R_e\)（物理屈服）和 \(R_{p0.2}\)（规定延伸）[проверить по тексту ГОСТ 1497-2023]。

## 数值（最低要求）

| 材料及状态 | 屈服强度，MPa | 来源 |
|---|---|---|
| S245，型钢 4–20 mm（\(R_{yn}\)） | 245 | [SP 16.13330.2017，表 V.5](https://internet-law.ru/documents/prod/pravila/0/sp_16.html) |
| 09G2S，等级 345，钢板厚度不超过 100 mm（100 至 160 mm 见标准脚注） | 345 | [GOST 19281-2025](https://protect.gost.ru/gost/details/285c2ff3-99d2-4255-9ea6-6c9fb32c3c21)，表 [проверить] [проверить право цитирования] |
| 09G2S，等级 345，棒材和型材不超过 140 mm | 345 | [GOST 19281-2025](https://protect.gost.ru/gost/details/285c2ff3-99d2-4255-9ea6-6c9fb32c3c21)，表 [проверить] |
| 09G2S，等级 375，钢板不超过 160 mm | 375 | [GOST 19281-2025](https://protect.gost.ru/gost/details/285c2ff3-99d2-4255-9ea6-6c9fb32c3c21) |
| 09G2S，等级 375，棒材不超过 50 mm | 375 | [GOST 19281-2025](https://protect.gost.ru/gost/details/285c2ff3-99d2-4255-9ea6-6c9fb32c3c21) |
| 09G2S，等级 355，仅限厚度不超过 50 mm 的钢板（按 GOST 19281-2014；2025 版 [проверить]） | 355 | [GOST 19281-2014，表 10](https://base.garant.ru/71032914/) |
| 09G2S，等级 265，钢板不超过 160 mm（按 GOST 19281-2014；2025 版 [проверить]） | 265 | [GOST 19281-2014，表 10](https://base.garant.ru/71032914/) |
| 40Kh（相当于 AISI 5140），860 °C 油淬，500 °C 回火（25 mm 毛坯） | 785 | [GOST 4543-2016，表 8](https://base.garant.ru/71808866/) |
| 12Kh18N10T，棒材不超过 60 mm，1020–1100 °C 淬火（\(\sigma_{0.2}\)） | 196 | [GOST 5949-2018，表 3](https://base.garant.ru/72192300/) |
| 12Kh18N10T，厚度大于 4 mm 的钢板，热处理态（\(\sigma_{0.2}\)） | 235 | [GOST 7350-77，表 2](https://base.garant.ru/3924237/) |
| D16T（相当于 AA2024），无包铝板 0.5–10.5 mm（\(\sigma_{0.2}\)） | 290 | [GOST 21631-2023，表 7](https://base.garant.ru/408272399/) |

## 计算示例

1. 试样 \(d_0 = 10\) mm，残余伸长 0.2 % 时的力 \(F_{0.2} = 27.1\) kN：\( A_0 = 78.54 \) mm²，\( \sigma_{0.2} = 27\,100/78.54 = 345 \) MPa，符合等级 345。
2. 09G2S 拉杆 \(d = 16\) mm，\(\sigma_y = 345\) MPa，安全系数 \(n_y = 1.5\)（仅为示例；系数由行业规范规定）：\([\sigma] = 230\) MPa；\(A = 201\) mm²；许用力 46.2 kN；开始屈服时的力 69.4 kN。

## 常见错误

- 混淆屈服强度与抗拉强度 \(\sigma_u\)：按 GOST 19281-2025，09G2S 等级 345 分别为 345 MPa 和 480 MPa（棒材）或 490 MPa（钢板）。
- 把薄规格产品的数值用于厚板：要求值随厚度增加而降低（09G2S 可降至 265 MPa）。
- 结构计算中用 \(\sigma_y\) 代替设计强度 \(R_y = R_{yn}/\gamma_m\)。
- 忽略温度：金属受热时屈服强度下降。

{{lab}}

## 应用

零件静强度计算、牌号和热处理的选择、按质量证明书验收金属；对于 SLM 零件，验证打印和热处理后的性能（与知识核心的"残余应力"和"热等静压"节点相关）。

## 相关页面

- [09G2S 钢](/spravochnik/materialy/stal-09g2s)
- [40Kh 钢](/spravochnik/materialy/stal-40h)
- [梁的强度计算](/spravochnik/raschety/raschet-balki-na-prochnost)
- [杨氏模量](/spravochnik/svoystva/modul-yunga)

## FAQ

**09G2S 钢的屈服强度是多少？** 按 2026 年 12 月 1 日起实施的 GOST 19281-2025，常用等级 345 为 345 MPa，等级 375 为 375 MPa（[Rosstandart](https://protect.gost.ru/gost/details/285c2ff3-99d2-4255-9ea6-6c9fb32c3c21)）；此前适用 GOST 19281-2014，其中钢板还有 265–355 等级。

**普通 St3 钢的屈服强度是多少？** 结构钢 S245 在厚度 4–20 mm 时的标准强度为 245 MPa（[SP 16.13330.2017，表 V.5](https://internet-law.ru/documents/prod/pravila/0/sp_16.html)）。

**σy 和 σ0.2 有什么区别？** \(\sigma_y\) 由应力-应变曲线上的屈服平台确定；没有屈服平台时（不锈钢、铝、淬火钢），测定规定延伸强度 \(\sigma_{0.2}\)（[GOST 5949-2018，表 3 注](https://base.garant.ru/72192300/)）。

**屈服强度和抗拉强度是一回事吗？** 不是。抗拉强度 \(\sigma_u\) 是断裂前的最大应力，总是高于屈服强度。

## 参考资料

1. GOST 1497-2023《金属 拉伸试验方法》，Rosstandart（俄文）— https://protect.gost.ru/gost/details/97f88333-117c-46a9-b7e3-f08871aa8829
2. GOST 1497-84（已废止，引用其公式，俄文）— https://www.ozis-venture.ru/files/docs/norm/ispit/GOST_1497-84.pdf
3. GOST 19281-2025《高强度轧制钢材》，2026 年 12 月 1 日起实施，2025 年 12 月 4 日第 1628-st 号令（Rosstandart，俄文）— https://protect.gost.ru/gost/details/285c2ff3-99d2-4255-9ea6-6c9fb32c3c21；GOST 19281-2014 适用至 2026 年 12 月 1 日 — https://protect.gost.ru/gost/details/70f2c2d1-8390-4c37-840c-735e0654f3e2，文本（Garant）— https://base.garant.ru/71032914/
4. GOST 5949-2018，表 3（Garant，俄文）— https://base.garant.ru/72192300/
5. GOST 21631-2023，表 7（Garant，俄文）；2019 版已暂停 — https://base.garant.ru/408272399/
6. GOST 4543-2016，表 8（Garant，俄文）— https://base.garant.ru/71808866/
7. GOST 7350-77，表 2（Garant，俄文）— https://base.garant.ru/3924237/
8. SP 16.13330.2017（俄文）— https://internet-law.ru/documents/prod/pravila/0/sp_16.html
9. ZAPUSK 知识核心，节点"结构钢"、"残余应力"— https://zapusk.io/api/knowledge/graph
10. ZAPUSK 知识核心 GOST 参考资料，牌号 ST-01…AL-01（spec/material_data/gost_wave1，PR #157，尚未合并）
