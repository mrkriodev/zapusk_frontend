/* Фикстура прототипа T57: агрегаты среза ядра (без текстов и названий файлов). Генерируется из graph.json. */
import type { GraphData } from '../components/graphModel';

const graph: GraphData = {
 "meta": {
  "snapshot": "2026-12-02",
  "method": "словарь понятий (регулярные выражения RU/EN) + совместное упоминание во фрагменте",
  "dictionary_size": 214,
  "fragments_scanned": 686074,
  "fragments_with_concept": 248222,
  "coverage": 0.3618,
  "min_node_fragments": 100,
  "min_edge_fragments": 10,
  "top_k": 4,
  "edge_score": "npmi"
 },
 "nodes": [
  {
   "id": "bartz",
   "name_ru": "Формула Бартца",
   "name_en": "Bartz equation",
   "type": "law",
   "domain": "heat_transfer",
   "fragments": 35,
   "sources": 9,
   "collections": {
    "general": 5,
    "thermodynamics": 20,
    "hydraulics": 10
   }
  },
  {
   "id": "dittus_boelter",
   "name_ru": "Диттус–Бёлтер",
   "name_en": "Dittus–Boelter",
   "type": "law",
   "domain": "heat_transfer",
   "fragments": 102,
   "sources": 12,
   "collections": {
    "general": 1,
    "structural": 1,
    "thermodynamics": 97,
    "hydraulics": 2,
    "geometry": 1
   }
  },
  {
   "id": "gnielinski",
   "name_ru": "Гнелински",
   "name_en": "Gnielinski",
   "type": "law",
   "domain": "heat_transfer",
   "fragments": 65,
   "sources": 3,
   "collections": {
    "thermodynamics": 62,
    "hydraulics": 3
   }
  },
  {
   "id": "isentropic",
   "name_ru": "Изэнтропическое течение",
   "name_en": "Isentropic flow",
   "type": "law",
   "domain": "gasdynamics",
   "fragments": 1046,
   "sources": 61,
   "collections": {
    "general": 8,
    "structural": 57,
    "thermodynamics": 504,
    "hydraulics": 472,
    "geometry": 5
   }
  },
  {
   "id": "tsiolkovsky",
   "name_ru": "Формула Циолковского",
   "name_en": "Tsiolkovsky equation",
   "type": "law",
   "domain": "propulsion",
   "fragments": 256,
   "sources": 40,
   "collections": {
    "general": 134,
    "structural": 6,
    "thermodynamics": 21,
    "hydraulics": 94,
    "geometry": 1
   }
  },
  {
   "id": "mach_relations",
   "name_ru": "Нормальный скачок уплотнения",
   "name_en": "Normal shock relations",
   "type": "law",
   "domain": "gasdynamics",
   "fragments": 3928,
   "sources": 110,
   "collections": {
    "general": 242,
    "structural": 79,
    "thermodynamics": 828,
    "hydraulics": 2744,
    "geometry": 35
   }
  },
  {
   "id": "second_law",
   "name_ru": "Второе начало / энтропия",
   "name_en": "Second law / entropy",
   "type": "law",
   "domain": "thermochemistry",
   "fragments": 2899,
   "sources": 110,
   "collections": {
    "general": 115,
    "structural": 220,
    "thermodynamics": 1674,
    "hydraulics": 885,
    "geometry": 5
   }
  },
  {
   "id": "griffith",
   "name_ru": "Критерий Гриффитса / вязкость разрушения",
   "name_en": "Griffith / fracture toughness",
   "type": "law",
   "domain": "structural",
   "fragments": 2506,
   "sources": 60,
   "collections": {
    "general": 56,
    "structural": 2375,
    "thermodynamics": 39,
    "hydraulics": 23,
    "geometry": 13
   }
  },
  {
   "id": "navier_stokes",
   "name_ru": "Уравнения Навье–Стокса",
   "name_en": "Navier–Stokes",
   "type": "law",
   "domain": "gasdynamics",
   "fragments": 2148,
   "sources": 79,
   "collections": {
    "general": 69,
    "structural": 131,
    "thermodynamics": 762,
    "hydraulics": 1150,
    "geometry": 36
   }
  },
  {
   "id": "ideal_gas",
   "name_ru": "Уравнение состояния идеального газа",
   "name_en": "Ideal gas law",
   "type": "law",
   "domain": "thermochemistry",
   "fragments": 1822,
   "sources": 115,
   "collections": {
    "general": 88,
    "structural": 67,
    "thermodynamics": 995,
    "hydraulics": 667,
    "geometry": 5
   }
  },
  {
   "id": "continuity",
   "name_ru": "Уравнение неразрывности",
   "name_en": "Continuity equation",
   "type": "law",
   "domain": "gasdynamics",
   "fragments": 1583,
   "sources": 87,
   "collections": {
    "general": 203,
    "structural": 47,
    "thermodynamics": 488,
    "hydraulics": 832,
    "geometry": 13
   }
  },
  {
   "id": "euler_eq",
   "name_ru": "Уравнения Эйлера (течение)",
   "name_en": "Euler equations",
   "type": "law",
   "domain": "gasdynamics",
   "fragments": 1292,
   "sources": 84,
   "collections": {
    "general": 261,
    "structural": 83,
    "thermodynamics": 250,
    "hydraulics": 688,
    "geometry": 10
   }
  },
  {
   "id": "log_law",
   "name_ru": "Логарифмический закон стенки",
   "name_en": "Law of the wall",
   "type": "law",
   "domain": "hydraulics",
   "fragments": 794,
   "sources": 123,
   "collections": {
    "general": 119,
    "structural": 97,
    "thermodynamics": 181,
    "hydraulics": 386,
    "geometry": 11
   }
  },
  {
   "id": "bernoulli",
   "name_ru": "Уравнение Бернулли",
   "name_en": "Bernoulli equation",
   "type": "law",
   "domain": "hydraulics",
   "fragments": 743,
   "sources": 87,
   "collections": {
    "general": 31,
    "structural": 108,
    "thermodynamics": 64,
    "hydraulics": 530,
    "geometry": 10
   }
  },
  {
   "id": "cea_equilibrium",
   "name_ru": "Химическое равновесие (CEA)",
   "name_en": "Chemical equilibrium (CEA)",
   "type": "law",
   "domain": "thermochemistry",
   "fragments": 615,
   "sources": 54,
   "collections": {
    "general": 85,
    "structural": 10,
    "thermodynamics": 343,
    "hydraulics": 171,
    "geometry": 6
   }
  },
  {
   "id": "gibbs",
   "name_ru": "Энергия Гиббса / равновесие",
   "name_en": "Gibbs free energy / equilibrium",
   "type": "law",
   "domain": "thermochemistry",
   "fragments": 601,
   "sources": 61,
   "collections": {
    "general": 126,
    "structural": 80,
    "thermodynamics": 338,
    "hydraulics": 53,
    "geometry": 4
   }
  },
  {
   "id": "hooke",
   "name_ru": "Закон Гука",
   "name_en": "Hooke's law",
   "type": "law",
   "domain": "structural",
   "fragments": 547,
   "sources": 57,
   "collections": {
    "general": 38,
    "structural": 473,
    "thermodynamics": 16,
    "hydraulics": 17,
    "geometry": 3
   }
  },
  {
   "id": "kolmogorov",
   "name_ru": "Колмогоров (турбулентность)",
   "name_en": "Kolmogorov scaling",
   "type": "law",
   "domain": "hydraulics",
   "fragments": 378,
   "sources": 47,
   "collections": {
    "general": 142,
    "structural": 3,
    "thermodynamics": 144,
    "hydraulics": 86,
    "geometry": 3
   }
  },
  {
   "id": "grcop84",
   "name_ru": "GRCop-84",
   "name_en": "GRCop-84",
   "type": "material",
   "domain": "materials",
   "fragments": 36,
   "sources": 3,
   "collections": {
    "geometry": 36
   }
  },
  {
   "id": "in718",
   "name_ru": "Inconel 718",
   "name_en": "Inconel 718",
   "type": "material",
   "domain": "materials",
   "fragments": 335,
   "sources": 21,
   "collections": {
    "general": 1,
    "structural": 298,
    "thermodynamics": 4,
    "geometry": 32
   }
  },
  {
   "id": "alsi10mg",
   "name_ru": "AlSi10Mg",
   "name_en": "AlSi10Mg",
   "type": "material",
   "domain": "materials",
   "fragments": 35,
   "sources": 8,
   "collections": {
    "general": 5,
    "structural": 12,
    "hydraulics": 2,
    "geometry": 16
   }
  },
  {
   "id": "ti64",
   "name_ru": "Ti-6Al-4V (ВТ6)",
   "name_en": "Ti-6Al-4V",
   "type": "material",
   "domain": "materials",
   "fragments": 570,
   "sources": 32,
   "collections": {
    "general": 28,
    "structural": 505,
    "thermodynamics": 27,
    "hydraulics": 2,
    "geometry": 8
   }
  },
  {
   "id": "lox",
   "name_ru": "Жидкий кислород",
   "name_en": "Liquid oxygen (LOX)",
   "type": "material",
   "domain": "propulsion",
   "fragments": 615,
   "sources": 47,
   "collections": {
    "general": 238,
    "structural": 37,
    "thermodynamics": 170,
    "hydraulics": 129,
    "geometry": 41
   }
  },
  {
   "id": "methane",
   "name_ru": "Метан / СПГ",
   "name_en": "Methane / LNG",
   "type": "material",
   "domain": "propulsion",
   "fragments": 760,
   "sources": 74,
   "collections": {
    "general": 218,
    "structural": 47,
    "thermodynamics": 415,
    "hydraulics": 77,
    "geometry": 3
   }
  },
  {
   "id": "steel",
   "name_ru": "Конструкционные стали",
   "name_en": "Structural steels",
   "type": "material",
   "domain": "materials",
   "fragments": 13725,
   "sources": 186,
   "collections": {
    "general": 1486,
    "structural": 11058,
    "thermodynamics": 773,
    "hydraulics": 252,
    "geometry": 156
   }
  },
  {
   "id": "aluminum",
   "name_ru": "Алюминиевые сплавы",
   "name_en": "Aluminium alloys",
   "type": "material",
   "domain": "materials",
   "fragments": 8382,
   "sources": 163,
   "collections": {
    "general": 1459,
    "structural": 5295,
    "thermodynamics": 1267,
    "hydraulics": 230,
    "geometry": 131
   }
  },
  {
   "id": "composites",
   "name_ru": "Композиты (УУКМ, углепластик)",
   "name_en": "Composites (C/C, CFRP)",
   "type": "material",
   "domain": "materials",
   "fragments": 6783,
   "sources": 113,
   "collections": {
    "general": 419,
    "structural": 5856,
    "thermodynamics": 355,
    "hydraulics": 93,
    "geometry": 60
   }
  },
  {
   "id": "copper_alloys",
   "name_ru": "Медные сплавы",
   "name_en": "Copper alloys",
   "type": "material",
   "domain": "materials",
   "fragments": 4019,
   "sources": 144,
   "collections": {
    "general": 494,
    "structural": 2719,
    "thermodynamics": 643,
    "hydraulics": 90,
    "geometry": 73
   }
  },
  {
   "id": "inconel_generic",
   "name_ru": "Никелевые жаропрочные сплавы",
   "name_en": "Nickel superalloys",
   "type": "material",
   "domain": "materials",
   "fragments": 3848,
   "sources": 60,
   "collections": {
    "general": 108,
    "structural": 3589,
    "thermodynamics": 100,
    "hydraulics": 14,
    "geometry": 37
   }
  },
  {
   "id": "titanium",
   "name_ru": "Титановые сплавы",
   "name_en": "Titanium alloys",
   "type": "material",
   "domain": "materials",
   "fragments": 3825,
   "sources": 114,
   "collections": {
    "general": 547,
    "structural": 2899,
    "thermodynamics": 291,
    "hydraulics": 58,
    "geometry": 30
   }
  },
  {
   "id": "ceramics_tbc",
   "name_ru": "Теплозащитные покрытия / керамика",
   "name_en": "Thermal barrier coatings / ceramics",
   "type": "material",
   "domain": "materials",
   "fragments": 3768,
   "sources": 101,
   "collections": {
    "general": 489,
    "structural": 2622,
    "thermodynamics": 505,
    "hydraulics": 107,
    "geometry": 45
   }
  },
  {
   "id": "refractory",
   "name_ru": "Тугоплавкие металлы (W, Mo, Ta, Re)",
   "name_en": "Refractory metals",
   "type": "material",
   "domain": "materials",
   "fragments": 3344,
   "sources": 129,
   "collections": {
    "general": 527,
    "structural": 2331,
    "thermodynamics": 362,
    "hydraulics": 89,
    "geometry": 35
   }
  },
  {
   "id": "solid_propellant",
   "name_ru": "Твёрдое топливо",
   "name_en": "Solid propellant",
   "type": "material",
   "domain": "propulsion",
   "fragments": 2735,
   "sources": 78,
   "collections": {
    "general": 1173,
    "structural": 304,
    "thermodynamics": 456,
    "hydraulics": 697,
    "geometry": 105
   }
  },
  {
   "id": "slm",
   "name_ru": "SLM / LPBF (селективное лазерное сплавление)",
   "name_en": "SLM / LPBF",
   "type": "method",
   "domain": "additive",
   "fragments": 171,
   "sources": 19,
   "collections": {
    "general": 22,
    "structural": 41,
    "thermodynamics": 9,
    "geometry": 99
   }
  },
  {
   "id": "regen_cooling",
   "name_ru": "Регенеративное охлаждение",
   "name_en": "Regenerative cooling",
   "type": "method",
   "domain": "heat_transfer",
   "fragments": 177,
   "sources": 23,
   "collections": {
    "general": 47,
    "structural": 8,
    "thermodynamics": 69,
    "hydraulics": 45,
    "geometry": 8
   }
  },
  {
   "id": "film_cooling",
   "name_ru": "Плёночное (завесное) охлаждение",
   "name_en": "Film cooling",
   "type": "method",
   "domain": "heat_transfer",
   "fragments": 181,
   "sources": 33,
   "collections": {
    "general": 36,
    "structural": 9,
    "thermodynamics": 70,
    "hydraulics": 59,
    "geometry": 7
   }
  },
  {
   "id": "cooling_channels",
   "name_ru": "Каналы охлаждения",
   "name_en": "Cooling channels",
   "type": "method",
   "domain": "heat_transfer",
   "fragments": 325,
   "sources": 39,
   "collections": {
    "general": 35,
    "structural": 42,
    "thermodynamics": 115,
    "hydraulics": 69,
    "geometry": 64
   }
  },
  {
   "id": "topology_opt",
   "name_ru": "Топологическая оптимизация",
   "name_en": "Topology optimization",
   "type": "method",
   "domain": "geometry",
   "fragments": 384,
   "sources": 24,
   "collections": {
    "general": 12,
    "structural": 14,
    "thermodynamics": 2,
    "hydraulics": 1,
    "geometry": 355
   }
  },
  {
   "id": "lattice",
   "name_ru": "Решётчатые структуры (TPMS, гироид)",
   "name_en": "Lattice structures (TPMS)",
   "type": "method",
   "domain": "geometry",
   "fragments": 374,
   "sources": 39,
   "collections": {
    "general": 28,
    "structural": 34,
    "thermodynamics": 16,
    "hydraulics": 4,
    "geometry": 292
   }
  },
  {
   "id": "additive_generic",
   "name_ru": "Аддитивное производство",
   "name_en": "Additive manufacturing",
   "type": "method",
   "domain": "additive",
   "fragments": 727,
   "sources": 41,
   "collections": {
    "general": 133,
    "structural": 254,
    "thermodynamics": 59,
    "hydraulics": 8,
    "geometry": 273
   }
  },
  {
   "id": "hip",
   "name_ru": "Горячее изостатическое прессование",
   "name_en": "Hot isostatic pressing (HIP)",
   "type": "method",
   "domain": "additive",
   "fragments": 417,
   "sources": 23,
   "collections": {
    "general": 27,
    "structural": 356,
    "thermodynamics": 17,
    "hydraulics": 11,
    "geometry": 6
   }
  },
  {
   "id": "injector",
   "name_ru": "Смесительная головка / форсунки",
   "name_en": "Injector",
   "type": "method",
   "domain": "propulsion",
   "fragments": 1283,
   "sources": 59,
   "collections": {
    "general": 245,
    "structural": 64,
    "thermodynamics": 505,
    "hydraulics": 433,
    "geometry": 36
   }
  },
  {
   "id": "engine_cycle",
   "name_ru": "Схема двигателя (газогенератор, дожигание, экспандер)",
   "name_en": "Engine cycle",
   "type": "method",
   "domain": "propulsion",
   "fragments": 1131,
   "sources": 38,
   "collections": {
    "general": 368,
    "structural": 86,
    "thermodynamics": 226,
    "hydraulics": 428,
    "geometry": 23
   }
  },
  {
   "id": "turbopump",
   "name_ru": "Турбомашины (ТНА, турбины, насосы)",
   "name_en": "Turbomachinery (turbopumps, turbines, pumps)",
   "type": "method",
   "domain": "propulsion",
   "fragments": 9124,
   "sources": 194,
   "collections": {
    "general": 1976,
    "structural": 1694,
    "thermodynamics": 1939,
    "hydraulics": 3274,
    "geometry": 241
   }
  },
  {
   "id": "nozzle",
   "name_ru": "Сопло",
   "name_en": "Nozzle",
   "type": "method",
   "domain": "gasdynamics",
   "fragments": 7578,
   "sources": 156,
   "collections": {
    "general": 561,
    "structural": 389,
    "thermodynamics": 1435,
    "hydraulics": 4841,
    "geometry": 352
   }
  },
  {
   "id": "heat_treatment",
   "name_ru": "Термообработка",
   "name_en": "Heat treatment",
   "type": "method",
   "domain": "materials",
   "fragments": 6024,
   "sources": 139,
   "collections": {
    "general": 753,
    "structural": 4803,
    "thermodynamics": 311,
    "hydraulics": 112,
    "geometry": 45
   }
  },
  {
   "id": "welding_brazing",
   "name_ru": "Сварка / пайка",
   "name_en": "Welding / brazing",
   "type": "method",
   "domain": "materials",
   "fragments": 5136,
   "sources": 137,
   "collections": {
    "general": 647,
    "structural": 3902,
    "thermodynamics": 353,
    "hydraulics": 138,
    "geometry": 96
   }
  },
  {
   "id": "mesh",
   "name_ru": "Сетка (дискретизация)",
   "name_en": "Mesh",
   "type": "method",
   "domain": "numerical",
   "fragments": 4074,
   "sources": 138,
   "collections": {
    "general": 829,
    "structural": 559,
    "thermodynamics": 1222,
    "hydraulics": 1100,
    "geometry": 364
   }
  },
  {
   "id": "mechanical_testing",
   "name_ru": "Механические испытания образцов",
   "name_en": "Mechanical testing",
   "type": "method",
   "domain": "materials",
   "fragments": 3918,
   "sources": 91,
   "collections": {
    "general": 69,
    "structural": 3684,
    "thermodynamics": 90,
    "hydraulics": 23,
    "geometry": 52
   }
  },
  {
   "id": "parametric_modeling",
   "name_ru": "Параметрическое моделирование",
   "name_en": "Parametric modeling",
   "type": "method",
   "domain": "geometry",
   "fragments": 3873,
   "sources": 185,
   "collections": {
    "general": 973,
    "structural": 1602,
    "thermodynamics": 652,
    "hydraulics": 482,
    "geometry": 164
   }
  },
  {
   "id": "fdm",
   "name_ru": "Метод конечных разностей",
   "name_en": "Finite difference method",
   "type": "method",
   "domain": "numerical",
   "fragments": 3535,
   "sources": 121,
   "collections": {
    "general": 1100,
    "structural": 155,
    "thermodynamics": 1073,
    "hydraulics": 1153,
    "geometry": 54
   }
  },
  {
   "id": "fem",
   "name_ru": "Метод конечных элементов (МКЭ)",
   "name_en": "Finite element method (FEM)",
   "type": "method",
   "domain": "numerical",
   "fragments": 3208,
   "sources": 134,
   "collections": {
    "general": 484,
    "structural": 1544,
    "thermodynamics": 689,
    "hydraulics": 337,
    "geometry": 154
   }
  },
  {
   "id": "combustion_chamber",
   "name_ru": "Камера сгорания",
   "name_en": "Combustion chamber",
   "type": "method",
   "domain": "propulsion",
   "fragments": 3150,
   "sources": 85,
   "collections": {
    "general": 606,
    "structural": 266,
    "thermodynamics": 1154,
    "hydraulics": 1004,
    "geometry": 120
   }
  },
  {
   "id": "isp",
   "name_ru": "Удельный импульс",
   "name_en": "Specific impulse",
   "type": "parameter",
   "domain": "propulsion",
   "fragments": 2556,
   "sources": 92,
   "collections": {
    "general": 1006,
    "structural": 107,
    "thermodynamics": 592,
    "hydraulics": 756,
    "geometry": 95
   }
  },
  {
   "id": "cstar",
   "name_ru": "Характеристическая скорость c*",
   "name_en": "Characteristic velocity c*",
   "type": "parameter",
   "domain": "propulsion",
   "fragments": 514,
   "sources": 64,
   "collections": {
    "general": 48,
    "structural": 20,
    "thermodynamics": 127,
    "hydraulics": 312,
    "geometry": 7
   }
  },
  {
   "id": "expansion_ratio",
   "name_ru": "Степень расширения сопла",
   "name_en": "Nozzle expansion ratio",
   "type": "parameter",
   "domain": "gasdynamics",
   "fragments": 716,
   "sources": 64,
   "collections": {
    "general": 23,
    "structural": 11,
    "thermodynamics": 208,
    "hydraulics": 382,
    "geometry": 92
   }
  },
  {
   "id": "chamber_pressure",
   "name_ru": "Давление в камере",
   "name_en": "Chamber pressure",
   "type": "parameter",
   "domain": "propulsion",
   "fragments": 1999,
   "sources": 115,
   "collections": {
    "general": 284,
    "structural": 172,
    "thermodynamics": 478,
    "hydraulics": 1014,
    "geometry": 51
   }
  },
  {
   "id": "wall_temperature",
   "name_ru": "Температура стенки",
   "name_en": "Wall temperature",
   "type": "parameter",
   "domain": "heat_transfer",
   "fragments": 2048,
   "sources": 75,
   "collections": {
    "general": 52,
    "structural": 19,
    "thermodynamics": 1571,
    "hydraulics": 387,
    "geometry": 19
   }
  },
  {
   "id": "heat_flux",
   "name_ru": "Тепловой поток",
   "name_en": "Heat flux",
   "type": "parameter",
   "domain": "heat_transfer",
   "fragments": 4784,
   "sources": 122,
   "collections": {
    "general": 302,
    "structural": 134,
    "thermodynamics": 3840,
    "hydraulics": 453,
    "geometry": 55
   }
  },
  {
   "id": "htc",
   "name_ru": "Коэффициент теплоотдачи",
   "name_en": "Heat transfer coefficient",
   "type": "parameter",
   "domain": "heat_transfer",
   "fragments": 2216,
   "sources": 81,
   "collections": {
    "general": 65,
    "structural": 47,
    "thermodynamics": 1886,
    "hydraulics": 169,
    "geometry": 49
   }
  },
  {
   "id": "roughness",
   "name_ru": "Шероховатость",
   "name_en": "Roughness",
   "type": "parameter",
   "domain": "additive",
   "fragments": 2208,
   "sources": 146,
   "collections": {
    "general": 286,
    "structural": 643,
    "thermodynamics": 834,
    "hydraulics": 362,
    "geometry": 83
   }
  },
  {
   "id": "porosity",
   "name_ru": "Пористость",
   "name_en": "Porosity",
   "type": "parameter",
   "domain": "materials",
   "fragments": 1121,
   "sources": 86,
   "collections": {
    "general": 118,
    "structural": 648,
    "thermodynamics": 227,
    "hydraulics": 86,
    "geometry": 42
   }
  },
  {
   "id": "residual_stress",
   "name_ru": "Остаточные напряжения",
   "name_en": "Residual stress",
   "type": "parameter",
   "domain": "additive",
   "fragments": 1196,
   "sources": 51,
   "collections": {
    "general": 15,
    "structural": 1132,
    "thermodynamics": 16,
    "hydraulics": 4,
    "geometry": 29
   }
  },
  {
   "id": "turbulence",
   "name_ru": "Турбулентность",
   "name_en": "Turbulence",
   "type": "parameter",
   "domain": "hydraulics",
   "fragments": 11545,
   "sources": 140,
   "collections": {
    "general": 471,
    "structural": 109,
    "thermodynamics": 5464,
    "hydraulics": 5400,
    "geometry": 101
   }
  },
  {
   "id": "thermal_conductivity",
   "name_ru": "Теплопроводность",
   "name_en": "Thermal conductivity",
   "type": "parameter",
   "domain": "heat_transfer",
   "fragments": 9658,
   "sources": 190,
   "collections": {
    "general": 595,
    "structural": 1436,
    "thermodynamics": 6694,
    "hydraulics": 767,
    "geometry": 166
   }
  },
  {
   "id": "convection",
   "name_ru": "Конвективный теплообмен",
   "name_en": "Convective heat transfer",
   "type": "parameter",
   "domain": "heat_transfer",
   "fragments": 9277,
   "sources": 147,
   "collections": {
    "general": 579,
    "structural": 123,
    "thermodynamics": 6540,
    "hydraulics": 1932,
    "geometry": 103
   }
  },
  {
   "id": "viscosity",
   "name_ru": "Вязкость",
   "name_en": "Viscosity",
   "type": "parameter",
   "domain": "hydraulics",
   "fragments": 9228,
   "sources": 189,
   "collections": {
    "general": 546,
    "structural": 932,
    "thermodynamics": 3112,
    "hydraulics": 4515,
    "geometry": 123
   }
  },
  {
   "id": "thrust",
   "name_ru": "Тяга двигателя",
   "name_en": "Thrust",
   "type": "parameter",
   "domain": "propulsion",
   "fragments": 8203,
   "sources": 169,
   "collections": {
    "general": 3315,
    "structural": 649,
    "thermodynamics": 1320,
    "hydraulics": 2612,
    "geometry": 307
   }
  },
  {
   "id": "fatigue",
   "name_ru": "Усталость / ресурс",
   "name_en": "Fatigue",
   "type": "parameter",
   "domain": "structural",
   "fragments": 7872,
   "sources": 102,
   "collections": {
    "general": 257,
    "structural": 7466,
    "thermodynamics": 99,
    "hydraulics": 32,
    "geometry": 18
   }
  },
  {
   "id": "boundary_layer",
   "name_ru": "Пограничный слой",
   "name_en": "Boundary layer",
   "type": "parameter",
   "domain": "gasdynamics",
   "fragments": 7393,
   "sources": 126,
   "collections": {
    "general": 263,
    "structural": 116,
    "thermodynamics": 2840,
    "hydraulics": 4125,
    "geometry": 49
   }
  },
  {
   "id": "specific_heat",
   "name_ru": "Теплоёмкость",
   "name_en": "Specific heat",
   "type": "parameter",
   "domain": "thermochemistry",
   "fragments": 5484,
   "sources": 164,
   "collections": {
    "general": 343,
    "structural": 628,
    "thermodynamics": 3563,
    "hydraulics": 918,
    "geometry": 32
   }
  },
  {
   "id": "mass_flow",
   "name_ru": "Массовый расход",
   "name_en": "Mass flow rate",
   "type": "parameter",
   "domain": "hydraulics",
   "fragments": 5121,
   "sources": 173,
   "collections": {
    "general": 240,
    "structural": 133,
    "thermodynamics": 1785,
    "hydraulics": 2884,
    "geometry": 79
   }
  },
  {
   "id": "microstructure",
   "name_ru": "Микроструктура",
   "name_en": "Microstructure",
   "type": "parameter",
   "domain": "materials",
   "fragments": 3985,
   "sources": 74,
   "collections": {
    "general": 170,
    "structural": 3578,
    "thermodynamics": 172,
    "hydraulics": 29,
    "geometry": 36
   }
  }
 ],
 "edges": [
  {
   "source": "grcop84",
   "target": "slm",
   "fragments": 24,
   "pmi": 7.892,
   "npmi": 0.769,
   "jaccard": 0.1311
  },
  {
   "source": "slm",
   "target": "additive_generic",
   "fragments": 75,
   "pmi": 6.026,
   "npmi": 0.661,
   "jaccard": 0.0911
  },
  {
   "source": "chamber_pressure",
   "target": "combustion_chamber",
   "fragments": 706,
   "pmi": 4.343,
   "npmi": 0.631,
   "jaccard": 0.1589
  },
  {
   "source": "regen_cooling",
   "target": "cooling_channels",
   "fragments": 37,
   "pmi": 6.09,
   "npmi": 0.62,
   "jaccard": 0.0796
  },
  {
   "source": "in718",
   "target": "alsi10mg",
   "fragments": 12,
   "pmi": 6.554,
   "npmi": 0.598,
   "jaccard": 0.0335
  },
  {
   "source": "expansion_ratio",
   "target": "nozzle",
   "fragments": 505,
   "pmi": 4.157,
   "npmi": 0.576,
   "jaccard": 0.0648
  },
  {
   "source": "in718",
   "target": "inconel_generic",
   "fragments": 189,
   "pmi": 4.611,
   "npmi": 0.563,
   "jaccard": 0.0473
  },
  {
   "source": "expansion_ratio",
   "target": "chamber_pressure",
   "fragments": 202,
   "pmi": 4.573,
   "npmi": 0.562,
   "jaccard": 0.0804
  },
  {
   "source": "isp",
   "target": "thrust",
   "fragments": 1106,
   "pmi": 3.589,
   "npmi": 0.558,
   "jaccard": 0.1146
  },
  {
   "source": "topology_opt",
   "target": "additive_generic",
   "fragments": 67,
   "pmi": 5.104,
   "npmi": 0.553,
   "jaccard": 0.0642
  },
  {
   "source": "regen_cooling",
   "target": "film_cooling",
   "fragments": 16,
   "pmi": 5.837,
   "npmi": 0.547,
   "jaccard": 0.0468
  },
  {
   "source": "grcop84",
   "target": "additive_generic",
   "fragments": 14,
   "pmi": 5.905,
   "npmi": 0.547,
   "jaccard": 0.0187
  },
  {
   "source": "lattice",
   "target": "additive_generic",
   "fragments": 63,
   "pmi": 5.069,
   "npmi": 0.545,
   "jaccard": 0.0607
  },
  {
   "source": "injector",
   "target": "combustion_chamber",
   "fragments": 340,
   "pmi": 4.056,
   "npmi": 0.533,
   "jaccard": 0.0831
  },
  {
   "source": "in718",
   "target": "slm",
   "fragments": 20,
   "pmi": 5.479,
   "npmi": 0.525,
   "jaccard": 0.0412
  },
  {
   "source": "turbopump",
   "target": "engine_cycle",
   "fragments": 595,
   "pmi": 3.678,
   "npmi": 0.522,
   "jaccard": 0.0616
  },
  {
   "source": "cstar",
   "target": "chamber_pressure",
   "fragments": 129,
   "pmi": 4.456,
   "npmi": 0.519,
   "jaccard": 0.0541
  },
  {
   "source": "ti64",
   "target": "titanium",
   "fragments": 209,
   "pmi": 4.186,
   "npmi": 0.517,
   "jaccard": 0.0499
  },
  {
   "source": "thrust",
   "target": "combustion_chamber",
   "fragments": 1040,
   "pmi": 3.318,
   "npmi": 0.511,
   "jaccard": 0.1008
  },
  {
   "source": "engine_cycle",
   "target": "combustion_chamber",
   "fragments": 267,
   "pmi": 3.94,
   "npmi": 0.502,
   "jaccard": 0.0665
  },
  {
   "source": "combustion_chamber",
   "target": "nozzle",
   "fragments": 917,
   "pmi": 3.272,
   "npmi": 0.494,
   "jaccard": 0.0935
  },
  {
   "source": "boundary_layer",
   "target": "turbulence",
   "fragments": 2137,
   "pmi": 2.844,
   "npmi": 0.493,
   "jaccard": 0.1272
  },
  {
   "source": "titanium",
   "target": "aluminum",
   "fragments": 1093,
   "pmi": 3.152,
   "npmi": 0.489,
   "jaccard": 0.0983
  },
  {
   "source": "isp",
   "target": "expansion_ratio",
   "fragments": 152,
   "pmi": 4.043,
   "npmi": 0.48,
   "jaccard": 0.0487
  },
  {
   "source": "cstar",
   "target": "expansion_ratio",
   "fragments": 50,
   "pmi": 4.535,
   "npmi": 0.476,
   "jaccard": 0.0424
  },
  {
   "source": "regen_cooling",
   "target": "injector",
   "fragments": 35,
   "pmi": 4.661,
   "npmi": 0.472,
   "jaccard": 0.0246
  },
  {
   "source": "thrust",
   "target": "nozzle",
   "fragments": 1576,
   "pmi": 2.856,
   "npmi": 0.47,
   "jaccard": 0.1109
  },
  {
   "source": "cooling_channels",
   "target": "injector",
   "fragments": 51,
   "pmi": 4.43,
   "npmi": 0.466,
   "jaccard": 0.0328
  },
  {
   "source": "porosity",
   "target": "hip",
   "fragments": 53,
   "pmi": 4.354,
   "npmi": 0.46,
   "jaccard": 0.0357
  },
  {
   "source": "copper_alloys",
   "target": "aluminum",
   "fragments": 987,
   "pmi": 3.001,
   "npmi": 0.459,
   "jaccard": 0.0865
  },
  {
   "source": "titanium",
   "target": "refractory",
   "fragments": 499,
   "pmi": 3.287,
   "npmi": 0.455,
   "jaccard": 0.0748
  },
  {
   "source": "chamber_pressure",
   "target": "engine_cycle",
   "fragments": 151,
   "pmi": 3.825,
   "npmi": 0.454,
   "jaccard": 0.0507
  },
  {
   "source": "isp",
   "target": "cstar",
   "fragments": 104,
   "pmi": 3.995,
   "npmi": 0.454,
   "jaccard": 0.0351
  },
  {
   "source": "regen_cooling",
   "target": "engine_cycle",
   "fragments": 28,
   "pmi": 4.564,
   "npmi": 0.452,
   "jaccard": 0.0219
  },
  {
   "source": "chamber_pressure",
   "target": "nozzle",
   "fragments": 539,
   "pmi": 3.195,
   "npmi": 0.447,
   "jaccard": 0.0596
  },
  {
   "source": "cooling_channels",
   "target": "combustion_chamber",
   "fragments": 83,
   "pmi": 4.019,
   "npmi": 0.446,
   "jaccard": 0.0245
  },
  {
   "source": "thrust",
   "target": "chamber_pressure",
   "fragments": 543,
   "pmi": 3.123,
   "npmi": 0.437,
   "jaccard": 0.0562
  },
  {
   "source": "isp",
   "target": "chamber_pressure",
   "fragments": 241,
   "pmi": 3.477,
   "npmi": 0.437,
   "jaccard": 0.0559
  },
  {
   "source": "grcop84",
   "target": "combustion_chamber",
   "fragments": 17,
   "pmi": 4.633,
   "npmi": 0.437,
   "jaccard": 0.0054
  },
  {
   "source": "solid_propellant",
   "target": "combustion_chamber",
   "fragments": 345,
   "pmi": 3.313,
   "npmi": 0.436,
   "jaccard": 0.0623
  },
  {
   "source": "ti64",
   "target": "hip",
   "fragments": 28,
   "pmi": 4.392,
   "npmi": 0.435,
   "jaccard": 0.0292
  },
  {
   "source": "heat_flux",
   "target": "wall_temperature",
   "fragments": 373,
   "pmi": 3.263,
   "npmi": 0.434,
   "jaccard": 0.0577
  },
  {
   "source": "navier_stokes",
   "target": "euler_eq",
   "fragments": 152,
   "pmi": 3.626,
   "npmi": 0.431,
   "jaccard": 0.0462
  },
  {
   "source": "solid_propellant",
   "target": "nozzle",
   "fragments": 618,
   "pmi": 3.018,
   "npmi": 0.43,
   "jaccard": 0.0637
  },
  {
   "source": "ceramics_tbc",
   "target": "composites",
   "fragments": 699,
   "pmi": 2.932,
   "npmi": 0.426,
   "jaccard": 0.071
  },
  {
   "source": "griffith",
   "target": "fatigue",
   "fragments": 581,
   "pmi": 3.006,
   "npmi": 0.425,
   "jaccard": 0.0593
  },
  {
   "source": "griffith",
   "target": "mechanical_testing",
   "fragments": 351,
   "pmi": 3.2,
   "npmi": 0.422,
   "jaccard": 0.0578
  },
  {
   "source": "injector",
   "target": "engine_cycle",
   "fragments": 91,
   "pmi": 3.762,
   "npmi": 0.421,
   "jaccard": 0.0392
  },
  {
   "source": "film_cooling",
   "target": "injector",
   "fragments": 25,
   "pmi": 4.302,
   "npmi": 0.421,
   "jaccard": 0.0174
  },
  {
   "source": "isentropic",
   "target": "ideal_gas",
   "fragments": 109,
   "pmi": 3.67,
   "npmi": 0.42,
   "jaccard": 0.0395
  },
  {
   "source": "topology_opt",
   "target": "slm",
   "fragments": 10,
   "pmi": 4.649,
   "npmi": 0.417,
   "jaccard": 0.0183
  },
  {
   "source": "topology_opt",
   "target": "lattice",
   "fragments": 17,
   "pmi": 4.397,
   "npmi": 0.415,
   "jaccard": 0.0229
  },
  {
   "source": "fem",
   "target": "mesh",
   "fragments": 409,
   "pmi": 3.067,
   "npmi": 0.413,
   "jaccard": 0.0595
  },
  {
   "source": "isentropic",
   "target": "second_law",
   "fragments": 144,
   "pmi": 3.484,
   "npmi": 0.411,
   "jaccard": 0.0379
  },
  {
   "source": "chamber_pressure",
   "target": "solid_propellant",
   "fragments": 216,
   "pmi": 3.3,
   "npmi": 0.409,
   "jaccard": 0.0478
  },
  {
   "source": "thermal_conductivity",
   "target": "convection",
   "fragments": 1570,
   "pmi": 2.487,
   "npmi": 0.409,
   "jaccard": 0.0904
  },
  {
   "source": "lox",
   "target": "injector",
   "fragments": 52,
   "pmi": 3.811,
   "npmi": 0.402,
   "jaccard": 0.0282
  },
  {
   "source": "fatigue",
   "target": "residual_stress",
   "fragments": 306,
   "pmi": 3.105,
   "npmi": 0.402,
   "jaccard": 0.0349
  },
  {
   "source": "thrust",
   "target": "solid_propellant",
   "fragments": 563,
   "pmi": 2.846,
   "npmi": 0.401,
   "jaccard": 0.0543
  },
  {
   "source": "steel",
   "target": "heat_treatment",
   "fragments": 1425,
   "pmi": 2.47,
   "npmi": 0.4,
   "jaccard": 0.0778
  },
  {
   "source": "lox",
   "target": "methane",
   "fragments": 35,
   "pmi": 3.939,
   "npmi": 0.399,
   "jaccard": 0.0261
  },
  {
   "source": "fatigue",
   "target": "mechanical_testing",
   "fragments": 699,
   "pmi": 2.744,
   "npmi": 0.398,
   "jaccard": 0.063
  },
  {
   "source": "fem",
   "target": "fdm",
   "fragments": 339,
   "pmi": 3.021,
   "npmi": 0.397,
   "jaccard": 0.0529
  },
  {
   "source": "cstar",
   "target": "nozzle",
   "fragments": 157,
   "pmi": 3.32,
   "npmi": 0.396,
   "jaccard": 0.0198
  },
  {
   "source": "navier_stokes",
   "target": "viscosity",
   "fragments": 496,
   "pmi": 2.843,
   "npmi": 0.393,
   "jaccard": 0.0456
  },
  {
   "source": "ideal_gas",
   "target": "specific_heat",
   "fragments": 302,
   "pmi": 3.032,
   "npmi": 0.392,
   "jaccard": 0.0431
  },
  {
   "source": "gibbs",
   "target": "second_law",
   "fragments": 86,
   "pmi": 3.522,
   "npmi": 0.392,
   "jaccard": 0.0252
  },
  {
   "source": "microstructure",
   "target": "heat_treatment",
   "fragments": 564,
   "pmi": 2.78,
   "npmi": 0.391,
   "jaccard": 0.0597
  },
  {
   "source": "cstar",
   "target": "mass_flow",
   "fragments": 115,
   "pmi": 3.4,
   "npmi": 0.391,
   "jaccard": 0.0208
  },
  {
   "source": "inconel_generic",
   "target": "hip",
   "fragments": 80,
   "pmi": 3.532,
   "npmi": 0.39,
   "jaccard": 0.0191
  },
  {
   "source": "thermal_conductivity",
   "target": "specific_heat",
   "fragments": 979,
   "pmi": 2.54,
   "npmi": 0.388,
   "jaccard": 0.0691
  },
  {
   "source": "viscosity",
   "target": "boundary_layer",
   "fragments": 1169,
   "pmi": 2.464,
   "npmi": 0.387,
   "jaccard": 0.0757
  },
  {
   "source": "htc",
   "target": "convection",
   "fragments": 494,
   "pmi": 2.803,
   "npmi": 0.387,
   "jaccard": 0.0449
  },
  {
   "source": "heat_flux",
   "target": "convection",
   "fragments": 853,
   "pmi": 2.579,
   "npmi": 0.386,
   "jaccard": 0.0646
  },
  {
   "source": "dittus_boelter",
   "target": "turbulence",
   "fragments": 61,
   "pmi": 3.571,
   "npmi": 0.383,
   "jaccard": 0.0053
  },
  {
   "source": "grcop84",
   "target": "copper_alloys",
   "fragments": 13,
   "pmi": 4.121,
   "npmi": 0.379,
   "jaccard": 0.0032
  },
  {
   "source": "film_cooling",
   "target": "combustion_chamber",
   "fragments": 35,
   "pmi": 3.74,
   "npmi": 0.378,
   "jaccard": 0.0106
  },
  {
   "source": "chamber_pressure",
   "target": "lox",
   "fragments": 60,
   "pmi": 3.511,
   "npmi": 0.376,
   "jaccard": 0.0235
  },
  {
   "source": "griffith",
   "target": "ti64",
   "fragments": 67,
   "pmi": 3.471,
   "npmi": 0.376,
   "jaccard": 0.0223
  },
  {
   "source": "additive_generic",
   "target": "cooling_channels",
   "fragments": 18,
   "pmi": 3.956,
   "npmi": 0.375,
   "jaccard": 0.0174
  },
  {
   "source": "thrust",
   "target": "mass_flow",
   "fragments": 774,
   "pmi": 2.537,
   "npmi": 0.374,
   "jaccard": 0.0617
  },
  {
   "source": "kolmogorov",
   "target": "turbulence",
   "fragments": 148,
   "pmi": 3.147,
   "npmi": 0.373,
   "jaccard": 0.0126
  },
  {
   "source": "htc",
   "target": "wall_temperature",
   "fragments": 152,
   "pmi": 3.135,
   "npmi": 0.373,
   "jaccard": 0.037
  },
  {
   "source": "isp",
   "target": "mass_flow",
   "fragments": 330,
   "pmi": 2.851,
   "npmi": 0.373,
   "jaccard": 0.0449
  },
  {
   "source": "isp",
   "target": "lox",
   "fragments": 70,
   "pmi": 3.419,
   "npmi": 0.372,
   "jaccard": 0.0226
  },
  {
   "source": "topology_opt",
   "target": "cooling_channels",
   "fragments": 11,
   "pmi": 4.102,
   "npmi": 0.372,
   "jaccard": 0.0158
  },
  {
   "source": "tsiolkovsky",
   "target": "isp",
   "fragments": 36,
   "pmi": 3.631,
   "npmi": 0.368,
   "jaccard": 0.013
  },
  {
   "source": "microstructure",
   "target": "hip",
   "fragments": 70,
   "pmi": 3.364,
   "npmi": 0.366,
   "jaccard": 0.0162
  },
  {
   "source": "fdm",
   "target": "mesh",
   "fragments": 338,
   "pmi": 2.779,
   "npmi": 0.365,
   "jaccard": 0.0465
  },
  {
   "source": "heat_flux",
   "target": "thermal_conductivity",
   "fragments": 792,
   "pmi": 2.465,
   "npmi": 0.364,
   "jaccard": 0.058
  },
  {
   "source": "ti64",
   "target": "heat_treatment",
   "fragments": 117,
   "pmi": 3.152,
   "npmi": 0.363,
   "jaccard": 0.0181
  },
  {
   "source": "turbopump",
   "target": "combustion_chamber",
   "fragments": 550,
   "pmi": 2.575,
   "npmi": 0.361,
   "jaccard": 0.0469
  },
  {
   "source": "copper_alloys",
   "target": "refractory",
   "fragments": 312,
   "pmi": 2.768,
   "npmi": 0.36,
   "jaccard": 0.0442
  },
  {
   "source": "chamber_pressure",
   "target": "mass_flow",
   "fragments": 252,
   "pmi": 2.827,
   "npmi": 0.357,
   "jaccard": 0.0367
  },
  {
   "source": "heat_flux",
   "target": "htc",
   "fragments": 252,
   "pmi": 2.792,
   "npmi": 0.353,
   "jaccard": 0.0373
  },
  {
   "source": "viscosity",
   "target": "turbulence",
   "fragments": 1386,
   "pmi": 2.189,
   "npmi": 0.353,
   "jaccard": 0.0715
  },
  {
   "source": "residual_stress",
   "target": "welding_brazing",
   "fragments": 163,
   "pmi": 2.902,
   "npmi": 0.348,
   "jaccard": 0.0264
  },
  {
   "source": "steel",
   "target": "welding_brazing",
   "fragments": 993,
   "pmi": 2.268,
   "npmi": 0.347,
   "jaccard": 0.0556
  },
  {
   "source": "isentropic",
   "target": "bernoulli",
   "fragments": 35,
   "pmi": 3.431,
   "npmi": 0.347,
   "jaccard": 0.02
  },
  {
   "source": "microstructure",
   "target": "inconel_generic",
   "fragments": 319,
   "pmi": 2.658,
   "npmi": 0.346,
   "jaccard": 0.0425
  },
  {
   "source": "refractory",
   "target": "steel",
   "fragments": 718,
   "pmi": 2.373,
   "npmi": 0.346,
   "jaccard": 0.0439
  },
  {
   "source": "isentropic",
   "target": "mach_relations",
   "fragments": 118,
   "pmi": 2.981,
   "npmi": 0.344,
   "jaccard": 0.0243
  },
  {
   "source": "mach_relations",
   "target": "second_law",
   "fragments": 251,
   "pmi": 2.716,
   "npmi": 0.343,
   "jaccard": 0.0382
  },
  {
   "source": "hip",
   "target": "parametric_modeling",
   "fragments": 57,
   "pmi": 3.187,
   "npmi": 0.339,
   "jaccard": 0.0135
  },
  {
   "source": "inconel_generic",
   "target": "turbopump",
   "fragments": 564,
   "pmi": 2.4,
   "npmi": 0.338,
   "jaccard": 0.0455
  },
  {
   "source": "fatigue",
   "target": "ti64",
   "fragments": 121,
   "pmi": 2.918,
   "npmi": 0.338,
   "jaccard": 0.0145
  },
  {
   "source": "inconel_generic",
   "target": "refractory",
   "fragments": 264,
   "pmi": 2.644,
   "npmi": 0.336,
   "jaccard": 0.0381
  },
  {
   "source": "aluminum",
   "target": "steel",
   "fragments": 1353,
   "pmi": 2.088,
   "npmi": 0.335,
   "jaccard": 0.0652
  },
  {
   "source": "titanium",
   "target": "hip",
   "fragments": 53,
   "pmi": 3.127,
   "npmi": 0.33,
   "jaccard": 0.0127
  },
  {
   "source": "microstructure",
   "target": "in718",
   "fragments": 46,
   "pmi": 3.163,
   "npmi": 0.329,
   "jaccard": 0.0108
  },
  {
   "source": "ideal_gas",
   "target": "second_law",
   "fragments": 129,
   "pmi": 2.819,
   "npmi": 0.329,
   "jaccard": 0.0281
  },
  {
   "source": "titanium",
   "target": "heat_treatment",
   "fragments": 389,
   "pmi": 2.449,
   "npmi": 0.328,
   "jaccard": 0.0411
  },
  {
   "source": "navier_stokes",
   "target": "turbulence",
   "fragments": 409,
   "pmi": 2.426,
   "npmi": 0.327,
   "jaccard": 0.0308
  },
  {
   "source": "navier_stokes",
   "target": "boundary_layer",
   "fragments": 291,
   "pmi": 2.531,
   "npmi": 0.326,
   "jaccard": 0.0315
  },
  {
   "source": "porosity",
   "target": "ceramics_tbc",
   "fragments": 104,
   "pmi": 2.827,
   "npmi": 0.321,
   "jaccard": 0.0217
  },
  {
   "source": "gnielinski",
   "target": "turbulence",
   "fragments": 28,
   "pmi": 3.243,
   "npmi": 0.321,
   "jaccard": 0.0024
  },
  {
   "source": "heat_treatment",
   "target": "welding_brazing",
   "fragments": 465,
   "pmi": 2.333,
   "npmi": 0.32,
   "jaccard": 0.0435
  },
  {
   "source": "aluminum",
   "target": "refractory",
   "fragments": 432,
   "pmi": 2.358,
   "npmi": 0.32,
   "jaccard": 0.0383
  },
  {
   "source": "refractory",
   "target": "welding_brazing",
   "fragments": 296,
   "pmi": 2.47,
   "npmi": 0.319,
   "jaccard": 0.0362
  },
  {
   "source": "cea_equilibrium",
   "target": "cstar",
   "fragments": 14,
   "pmi": 3.414,
   "npmi": 0.316,
   "jaccard": 0.0126
  },
  {
   "source": "mass_flow",
   "target": "turbopump",
   "fragments": 616,
   "pmi": 2.202,
   "npmi": 0.314,
   "jaccard": 0.0452
  },
  {
   "source": "bartz",
   "target": "nozzle",
   "fragments": 12,
   "pmi": 3.435,
   "npmi": 0.314,
   "jaccard": 0.0016
  },
  {
   "source": "wall_temperature",
   "target": "regen_cooling",
   "fragments": 15,
   "pmi": 3.346,
   "npmi": 0.312,
   "jaccard": 0.0068
  },
  {
   "source": "wall_temperature",
   "target": "specific_heat",
   "fragments": 204,
   "pmi": 2.523,
   "npmi": 0.311,
   "jaccard": 0.0278
  },
  {
   "source": "tsiolkovsky",
   "target": "thrust",
   "fragments": 56,
   "pmi": 2.907,
   "npmi": 0.309,
   "jaccard": 0.0067
  },
  {
   "source": "cea_equilibrium",
   "target": "expansion_ratio",
   "fragments": 17,
   "pmi": 3.277,
   "npmi": 0.309,
   "jaccard": 0.0129
  },
  {
   "source": "cea_equilibrium",
   "target": "nozzle",
   "fragments": 103,
   "pmi": 2.719,
   "npmi": 0.309,
   "jaccard": 0.0127
  },
  {
   "source": "copper_alloys",
   "target": "titanium",
   "fragments": 255,
   "pmi": 2.432,
   "npmi": 0.308,
   "jaccard": 0.0336
  },
  {
   "source": "composites",
   "target": "additive_generic",
   "fragments": 107,
   "pmi": 2.7,
   "npmi": 0.308,
   "jaccard": 0.0145
  },
  {
   "source": "wall_temperature",
   "target": "convection",
   "fragments": 286,
   "pmi": 2.335,
   "npmi": 0.3,
   "jaccard": 0.0259
  },
  {
   "source": "film_cooling",
   "target": "nozzle",
   "fragments": 38,
   "pmi": 2.945,
   "npmi": 0.3,
   "jaccard": 0.0049
  },
  {
   "source": "porosity",
   "target": "microstructure",
   "fragments": 93,
   "pmi": 2.659,
   "npmi": 0.299,
   "jaccard": 0.0186
  },
  {
   "source": "htc",
   "target": "thermal_conductivity",
   "fragments": 309,
   "pmi": 2.293,
   "npmi": 0.298,
   "jaccard": 0.0267
  },
  {
   "source": "fem",
   "target": "topology_opt",
   "fragments": 34,
   "pmi": 2.941,
   "npmi": 0.297,
   "jaccard": 0.0096
  },
  {
   "source": "bartz",
   "target": "boundary_layer",
   "fragments": 10,
   "pmi": 3.278,
   "npmi": 0.294,
   "jaccard": 0.0013
  },
  {
   "source": "navier_stokes",
   "target": "continuity",
   "fragments": 71,
   "pmi": 2.662,
   "npmi": 0.29,
   "jaccard": 0.0194
  },
  {
   "source": "ideal_gas",
   "target": "cea_equilibrium",
   "fragments": 30,
   "pmi": 2.911,
   "npmi": 0.29,
   "jaccard": 0.0125
  },
  {
   "source": "log_law",
   "target": "boundary_layer",
   "fragments": 108,
   "pmi": 2.535,
   "npmi": 0.29,
   "jaccard": 0.0134
  },
  {
   "source": "log_law",
   "target": "turbulence",
   "fragments": 152,
   "pmi": 2.432,
   "npmi": 0.289,
   "jaccard": 0.0125
  },
  {
   "source": "steel",
   "target": "mechanical_testing",
   "fragments": 593,
   "pmi": 2.024,
   "npmi": 0.287,
   "jaccard": 0.0348
  },
  {
   "source": "second_law",
   "target": "specific_heat",
   "fragments": 227,
   "pmi": 2.282,
   "npmi": 0.285,
   "jaccard": 0.0278
  },
  {
   "source": "roughness",
   "target": "residual_stress",
   "fragments": 56,
   "pmi": 2.678,
   "npmi": 0.284,
   "jaccard": 0.0167
  },
  {
   "source": "residual_stress",
   "target": "heat_treatment",
   "fragments": 122,
   "pmi": 2.453,
   "npmi": 0.284,
   "jaccard": 0.0172
  },
  {
   "source": "ceramics_tbc",
   "target": "hip",
   "fragments": 37,
   "pmi": 2.782,
   "npmi": 0.283,
   "jaccard": 0.0089
  },
  {
   "source": "isentropic",
   "target": "euler_eq",
   "fragments": 32,
   "pmi": 2.788,
   "npmi": 0.28,
   "jaccard": 0.0139
  },
  {
   "source": "ideal_gas",
   "target": "mach_relations",
   "fragments": 115,
   "pmi": 2.4,
   "npmi": 0.276,
   "jaccard": 0.0204
  },
  {
   "source": "griffith",
   "target": "microstructure",
   "fragments": 147,
   "pmi": 2.312,
   "npmi": 0.274,
   "jaccard": 0.0232
  },
  {
   "source": "porosity",
   "target": "lattice",
   "fragments": 12,
   "pmi": 2.977,
   "npmi": 0.272,
   "jaccard": 0.0081
  },
  {
   "source": "bernoulli",
   "target": "continuity",
   "fragments": 27,
   "pmi": 2.757,
   "npmi": 0.272,
   "jaccard": 0.0117
  },
  {
   "source": "roughness",
   "target": "slm",
   "fragments": 11,
   "pmi": 2.995,
   "npmi": 0.271,
   "jaccard": 0.0046
  },
  {
   "source": "navier_stokes",
   "target": "hooke",
   "fragments": 10,
   "pmi": 1.765,
   "npmi": 0.158,
   "jaccard": 0.0037
  }
 ]
}
;

export default graph;
