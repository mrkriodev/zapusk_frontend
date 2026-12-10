---
title: "伯努利方程：公式、意义、计算示例"
description: "理想流体和实际流体的伯努利方程：以水头和压力表示的公式、物理意义、适用条件，文丘里管算例。"
h1: "伯努利方程：公式、物理意义、示例"
lab_prompt: "计算 {管路示意} 各截面的压力和速度，介质 {介质}，流量 {Q}，考虑损失"
lab_note: "对于高速气流，采用等熵流动计算。"
ask: "为什么伯努利方程不适用于拉瓦尔喷管？"
---
伯努利方程描述不可压缩流体定常流动中压力、速度和高程之间的关系：沿流线 \( z + \frac{p}{\rho g} + \frac{v^2}{2g} \) 之和保持不变。它是流动的机械能守恒定律：速度越高的地方压力越低。对于实际流体，方程中要加上水头损失。

## 公式

理想流体（[托木斯克理工大学《水力学基础》（俄文），式 3.14](https://portal.tpu.ru/SHARED/g/GUSEV9690/usheba/Metodika/Osnovi_gidravliki.pdf)；[喀山联邦大学 Fokeeva L. Kh.，§ 2.4（俄文）](https://kpfu.ru/staff_files/F838930680/Posobie2_KFU.pdf)）：

\[
z_1 + \frac{p_1}{\rho g} + \frac{v_1^2}{2g} = z_2 + \frac{p_2}{\rho g} + \frac{v_2^2}{2g}
\]

以压力表示：\( p_1 + \rho g z_1 + \frac{\rho v_1^2}{2} = p_2 + \rho g z_2 + \frac{\rho v_2^2}{2} \)。

实际流体的流动：\( z_1 + \frac{p_1}{\rho g} + \frac{\alpha_1 v_1^2}{2g} = z_2 + \frac{p_2}{\rho g} + \frac{\alpha_2 v_2^2}{2g} + h_{1-2} \)。

| 符号 | 物理量 | SI 单位 |
|---|---|---|
| \(z\) | 高程（位置水头） | m |
| \(p\) | 压力 | Pa |
| \(p/(\rho g)\) | 压力水头 | m |
| \(v\) | 速度 | m/s |
| \(v^2/(2g)\) | 速度水头 | m |
| \(\rho\) | 流体密度 | kg/m³ |
| \(g\) | 重力加速度，9.80665 | m/s² |
| \(\alpha\) | 科里奥利（动能修正）系数（湍流约 1.0–1.1，层流为 2）[проверить] | — |
| \(h_{1-2}\) | 两截面间的水头损失 | m |

适用条件：定常流动、不可压缩介质、同一流线（或渐变流）、两截面之间无泵输入能量。对于气体，马赫数低于约 0.3 时适用 [проверить]。

## 设计数值

| 物理量 | 数值 | 来源 |
|---|---|---|
| 20 °C 水的密度 | 998.2 kg/m³ | [PMC，表 2](https://pmc.ncbi.nlm.nih.gov/articles/PMC11819911/table/materials-18-00719-t002/) |
| 标准 \(g\) | 9.80665 m/s² | [CODATA/NIST](https://physics.nist.gov/cgi-bin/cuu/Value?gn) |

## 计算示例：文丘里管

20 °C 水，流量 \(Q = 10\) L/s，直径 \(d_1 = 100\) mm 和 \(d_2 = 50\) mm，水平轴线，忽略损失。

1. 由连续性方程求速度：\( v_1 = Q/A_1 = 1.273 \) m/s，\( v_2 = 5.093 \) m/s。
2. 压差：\( \Delta p = \frac{\rho}{2}(v_2^2 - v_1^2) = \frac{998.2}{2}(5.093^2 - 1.273^2) = 12.14 \) kPa，即 1.24 m H₂O。
3. 反问题（流量计）：\( Q = A_2\sqrt{\dfrac{2\Delta p}{\rho\,(1-(d_2/d_1)^4)}} = 10.0 \) L/s。实际流量计采用差压装置标准中的流出系数。

第二个例子是容器出流（托里拆利定律）：水头 \(h = 2\) m 时，\( v = \sqrt{2gh} = 6.26 \) m/s。

## 常见错误

- 在有旋流动中对不同流线上的点应用该方程。
- 长管道中忘记损失 \(h_{1-2}\)："压力损失"页面示例中 100 m 管道的损失为 1.3 m，大于文丘里管中的压降。
- 在一个方程中混用绝对压力和表压。
- 用于密度发生变化的高速气流。

{{lab}}

## 应用

文丘里流量计和孔板、皮托管、喷射器、容器出流、喷嘴；在火箭技术中，用于估算喷注器头部喷嘴的压降。

## 相关页面

在知识核心图谱中，伯努利方程与等熵流动、连续性方程和理想气体定律相关联。

- [理想气体状态方程](/spravochnik/formuly/uravnenie-sostoyaniya-idealnogo-gaza)
- [管道压力损失](/spravochnik/raschety/poteri-davleniya-v-truboprovode)
- [雷诺数](/spravochnik/svoystva/chislo-reynoldsa)
- 连续性方程（第 2 批）

## FAQ

**伯努利方程的含义是什么？** 沿流线单位重量流体的总机械能保持不变：位置水头、压力水头和速度水头之和不变。

**液体的伯努利方程怎么写？** \( z + p/(\rho g) + v^2/(2g) = \mathrm{const} \)；对于实际流体，在右侧加上水头损失 \(h_{1-2}\)。

**为什么狭窄截面处压力较低？** 根据连续性方程，该处速度更高，而压力与 \(\rho v^2/2\) 之和保持不变。

**伯努利方程可以用于气体吗？** 可以，前提是气体可视为不可压缩（低速）。否则需要可压缩气体的能量方程。

## 参考资料

1. Gusev，托木斯克理工大学。《水力学基础》，§ 3.3（俄文）— https://portal.tpu.ru/SHARED/g/GUSEV9690/usheba/Metodika/Osnovi_gidravliki.pdf
2. Fokeeva L. Kh.《水力学与油气水力学》第 2 部分。喀山联邦大学，2017（俄文）— https://kpfu.ru/staff_files/F838930680/Posobie2_KFU.pdf
3. Tsynaeva E. A.《水力学：理论与实践》。乌里扬诺夫斯克国立大学，2021（俄文）— https://www.ulsu.ru/media/uploads/kif@ulsu.ru/2022/11/03/%D0%93%D0%B8%D0%B4%D1%80%D0%B0%D0%B2%D0%BB%D0%B8%D0%BA%D0%B0.pdf
4. ZAPUSK 知识核心，节点"伯努利方程"：94 个来源，754 个片段；关联：等熵流动、连续性方程、理想气体 — https://zapusk.io/api/knowledge/graph
