---
section: raschety
slug: poteri-davleniya-v-truboprovode
order: 3
title: "Потери давления в трубопроводе: калькулятор онлайн"
description: "Гидравлический расчёт трубопровода онлайн: потери давления по формуле Дарси–Вейсбаха, коэффициент трения по Колбруку, местные сопротивления, пример."
h1: "Потери давления в трубопроводе: калькулятор и формулы"
keywords: "гидравлический расчет трубопровода (1 743 / 180; онлайн 261); потери давления в трубопроводе (728 / 18); расчет потери давления (106); калькулятор (74)"
updated: 2026-12-06
# Страница видна в поиске только после проверки инженером: reviewed: true
reviewed: false
calculator: pipe
lab_prompt: "Сделай гидравлический расчёт трубопровода: среда {среда}, расход {Q}, трасса {участки с длинами и диаметрами}, арматура {список}. Найди потери давления и подбери насос"
lab_note: "Разветвлённые сети и сжимаемые газы — только в Лаборатории."
ask: "Какая скорость воды в трубе допустима, чтобы потери были не больше 100 Па/м?"
---
Потери давления на трение по длине трубы считают по формуле Дарси–Вейсбаха: \( \Delta p = \lambda \frac{L}{d}\frac{\rho v^2}{2} \). Коэффициент гидравлического трения \(\lambda\) зависит от числа Рейнольдса и относительной шероховатости трубы. К потерям по длине добавляют местные потери на отводах, задвижках и сужениях.

## Формулы

Дарси–Вейсбах ([ТПУ, «Гидравлические сопротивления», ф. 2.80](https://portal.tpu.ru/SHARED/s/SMAILOV/teaching/hydraulics/Tab1/hydraulic_friction.pdf)):

\[
\Delta p_{тр} = \lambda\,\frac{L}{d}\,\frac{\rho v^2}{2}, \qquad \Delta p_{м} = \sum\zeta\,\frac{\rho v^2}{2}, \qquad \mathrm{Re} = \frac{v d}{\nu}
\]

Коэффициент \(\lambda\) по режимам:

| Режим | Формула | Источник |
|---|---|---|
| Ламинарный, \(\mathrm{Re} < 2300\) | \( \lambda = 64/\mathrm{Re} \) | [ТПУ](https://portal.tpu.ru/SHARED/s/SMAILOV/teaching/hydraulics/Tab1/hydraulic_friction.pdf) |
| Гладкие трубы, \(4000 < \mathrm{Re} < 10^5\) | Блазиус: \( \lambda = 0{,}3164/\mathrm{Re}^{0{,}25} \) | [КФУ, Киреев Б. Н.](https://kpfu.ru//staff_files/F70400431/Lab.pr._zan.po_osn.gidr.gidr_i_pnevm.sist.pech.pdf) |
| Турбулентный, любая шероховатость | Колбрук–Уайт: \( \dfrac{1}{\sqrt\lambda} = -2\lg\left(\dfrac{\Delta/d}{3{,}7} + \dfrac{2{,}51}{\mathrm{Re}\sqrt\lambda}\right) \) | [ScienceDirect, обзор](https://www.sciencedirect.com/science/article/pii/S0093641321001026) |
| Явная замена Колбрука | Хааланд: \( \dfrac{1}{\sqrt\lambda} = -1{,}8\lg\left[\left(\dfrac{\Delta/d}{3{,}7}\right)^{1{,}11} + \dfrac{6{,}9}{\mathrm{Re}}\right] \), отличие менее ±1,5 % | [ScienceDirect](https://www.sciencedirect.com/science/article/pii/S0093641321001026), [HAL](https://hal.science/hal-01586547v1/file/article.pdf) |
| Переходная зона, инженерная | Альтшуль: \( \lambda = 0{,}11\left(\Delta/d + 68/\mathrm{Re}\right)^{0{,}25} \) | [КФУ](https://kpfu.ru//staff_files/F70400431/Lab.pr._zan.po_osn.gidr.gidr_i_pnevm.sist.pech.pdf) |

| Обозначение | Величина | Единица СИ |
|---|---|---|
| \(\Delta p\) | потери давления | Па |
| \(\lambda\) | коэффициент гидравлического трения (Дарси) | — |
| \(L\), \(d\) | длина и внутренний диаметр трубы | м |
| \(v\) | средняя скорость, \(v = 4Q/(\pi d^2)\) | м/с |
| \(\rho\), \(\nu\) | плотность и кинематическая вязкость | кг/м³, м²/с |
| \(\Delta\) | эквивалентная шероховатость | м |
| \(\zeta\) | коэффициент местного сопротивления | — |

## Значения

| Параметр | Значение | Источник |
|---|---|---|
| Вода 20 °C: \(\nu\) | 1,0034 мм²/с (\(\eta\) = 1,0016 мПа·с) | [ISO/TR 3666 через NIST](https://pmc.ncbi.nlm.nih.gov/articles/PMC6463310/pdf/nihms-1506514.pdf), [iTeh](https://standards.iteh.ai/catalog/standards/iso/70adf4f5-8a88-432a-8746-78563375a952/iso-tr-3666-1998) |
| Вода 20 °C: \(\rho\) | 998,2 кг/м³ | [PMC, табл. 2](https://pmc.ncbi.nlm.nih.gov/articles/PMC11819911/table/materials-18-00719-t002/) |
| \(\Delta\): стальные цельнотянутые новые | 0,02–0,05 мм | [учебник ТИИИМСХ, табл. к ф. 1.122](https://staff.tiiame.uz/storage/users/53/books/4lWS1p6F7R9PWkkHbnxutNk4ICYrm1TvNc4ApmO6.pdf) |
| \(\Delta\): стальные сварные новые | 0,04–0,1 мм | там же |
| \(\Delta\): стальные после эксплуатации | 0,15–0,3 мм | там же |

## Пример расчёта

Вода 20 °C, стальная сварная труба \(d = 50\) мм (внутренний), \(L = 100\) м, расход \(Q = 5\) м³/ч, \(\Delta = 0{,}05\) мм.

1. \( v = \dfrac{5/3600}{\pi\cdot0{,}05^2/4} = 0{,}707 \) м/с.
2. \( \mathrm{Re} = 0{,}707\cdot0{,}05/1{,}0034\cdot10^{-6} = 35\,248 \) — турбулентный режим.
3. Колбрук: \(\lambda = 0{,}0253\) (Хааланд 0,0250, Альтшуль 0,0256; Блазиус для гладкой трубы 0,0231).
4. \( \Delta p = 0{,}0253\cdot\dfrac{100}{0{,}05}\cdot\dfrac{998{,}2\cdot0{,}707^2}{2} = 12{,}6 \) кПа, или 1,29 м вод. ст.
5. Местные сопротивления, иллюстрация: 4 отвода по \(\zeta = 0{,}3\) и задвижка \(\zeta = 0{,}5\) [проверить коэффициенты по справочнику Идельчика] дают ещё 0,42 кПа; итого 13,1 кПа.

{{calculator}}

## Частые ошибки

- Берут наружный диаметр вместо внутреннего: для трубы 57×3,5 ошибка в диаметре 14 %, в потерях — около 2 раз.
- Используют Блазиуса для шероховатой стальной трубы — потери занижаются.
- Путают коэффициент Дарси и коэффициент Фаннинга: \(\lambda = 4f_F\).
- Забывают, что вязкость воды при 5 °C примерно в 1,5 раза выше, чем при 20 °C (1,52 против 1,004 мм²/с, [aquafresca.ru](https://aquafresca.ru/articles/obsluzhivanie-nastroyka-proektirovanie/gidravlicheskiy-raschyet-sistemy-vodoochistki/)) [проверить].

{{lab}}

## Где применяется

Водо- и маслосистемы, гидроприводы, каналы охлаждения деталей, напечатанных методом SLM: шероховатость таких каналов выше, чем у тянутых труб, это связь узлов «Шероховатость» и «SLM» в ядре знаний.

## Связанные страницы

- [Число Рейнольдса](/spravochnik/svoystva/chislo-reynoldsa)
- [Уравнение Бернулли](/spravochnik/formuly/uravnenie-bernulli)
- Вязкость жидкости (волна 2)
- Шероховатость Ra (волна 2)

## FAQ

**Как рассчитать потери давления в трубопроводе?** Найдите скорость и число Рейнольдса, определите \(\lambda\) по Колбруку или Альтшулю и подставьте в формулу Дарси–Вейсбаха. Добавьте местные потери \(\sum\zeta\,\rho v^2/2\).

**Как сделать гидравлический расчёт трубопровода онлайн?** Введите расход, диаметр, длину, материал трубы и арматуру в калькулятор выше — он вернёт потери давления и режим течения.

**Какую шероховатость брать для стальной трубы?** Для новой цельнотянутой — 0,02–0,05 мм, для новой сварной — 0,04–0,1 мм, для бывшей в эксплуатации — 0,15–0,3 мм ([учебник ТИИИМСХ](https://staff.tiiame.uz/storage/users/53/books/4lWS1p6F7R9PWkkHbnxutNk4ICYrm1TvNc4ApmO6.pdf)).

**Чем потери давления отличаются от потерь напора?** Это одна величина в разных единицах: \(h = \Delta p/(\rho g)\). 10 кПа для воды — около 1 м вод. ст.

## Источники

1. Смаилов, ТПУ. Гидравлические сопротивления — https://portal.tpu.ru/SHARED/s/SMAILOV/teaching/hydraulics/Tab1/hydraulic_friction.pdf
2. Киреев Б. Н. Учебное пособие, КФУ — https://kpfu.ru//staff_files/F70400431/Lab.pr._zan.po_osn.gidr.gidr_i_pnevm.sist.pech.pdf
3. Uncertainty of pipe flow friction factor equations, ScienceDirect — https://www.sciencedirect.com/science/article/pii/S0093641321001026
4. Brkić D. Review of explicit approximations to the Colebrook relation, HAL — https://hal.science/hal-01586547v1/file/article.pdf
5. ISO/TR 3666:1998 Viscosity of water (по NIST) — https://pmc.ncbi.nlm.nih.gov/articles/PMC6463310/pdf/nihms-1506514.pdf
6. Учебник по гидравлике, ТИИИМСХ (эквивалентная шероховатость) — https://staff.tiiame.uz/storage/users/53/books/4lWS1p6F7R9PWkkHbnxutNk4ICYrm1TvNc4ApmO6.pdf
7. Ядро знаний ZAPUSK, узлы «Турбулентность», «Вязкость», «Шероховатость» — https://zapusk.io/api/knowledge/graph
