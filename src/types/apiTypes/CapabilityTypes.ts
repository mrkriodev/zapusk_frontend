export interface CapabilityField {
  key: string;
  label: string;
  /** Подпись как пришла с бэкенда (по-русски), когда `label` переведена на язык сайта; уходит в /chat (T151-15) */
  label_raw?: string;
  type: 'number' | 'integer' | 'enum' | 'boolean' | 'string';
  required: boolean;
  unit?: string | null;
  /** Единица как пришла с бэкенда (мм, шт…), когда `unit` переведена на язык сайта (T151-15) */
  unit_raw?: string | null;
  options?: string[] | null;
  /** T191: единица на языке запроса (?lang) — «мм» / «mm»; `unit` остаётся кодом. Старый бэкенд не присылает. */
  unit_label?: string | null;
  /** T191: подписи вариантов на языке запроса: {"Kerosene": "керосин"}; `options` остаются кодами. */
  option_labels?: Record<string, string> | null;
  minimum?: number | null;
  maximum?: number | null;
}
export interface ProductCapability {
  id: string;
  label: string;
  fields: CapabilityField[];
  result_kind?: 'cad';
  supports_fem?: boolean;
  input_policy?: 'required_fields' | 'dimensions_or_engine_conditions';
}
/** Допустимые пары топливо + окислитель (коды, как в options полей fuel/oxidizer). */
export interface PropellantPair { fuel: string; oxidizer: string }
/** T184: возможности сервера; старый сервер поля не отдаёт */
/** chat_attach — файлы из чатов (T184); project_delete — DELETE /projects/{id} (zapusk #174). Нет поля — сервер не умеет */
/** credits_estimate_visible — C4 (zapusk #226): показывать кредиты в оценке запуска; само поле есть — сервер умеет C4 */
/** credits_ledger / credits_enforced / credits_visible — учёт кредитов (zapusk docs/contracts/credits_ledger.md, раздел 5);
 *  раздел «Кредиты» в профиле — только при credits_visible (= CREDITS_LEDGER && CREDITS_ESTIMATE_VISIBLE) */
/** design_variants — B2 «Показать варианты» (zapusk #249, LAB_DESIGN_VARIANTS); нет поля или false — кнопки нет */
/** export_package — C6 / T93 (zapusk #253, LAB_EXPORT_PACKAGE_ENABLED): пакет с паспортом и «Отправить на Фабрику» в «Моих объектах» */
/** project_task_files, file_download, stored_formats — файлы проекта и задач (zapusk docs/contracts/project_files.md, §0) */
/** project_object_sharing — уровень «Редактирование» у объектов проекта (zapusk docs/contracts/projects_p1.md, §10) */
export interface CapabilityFeatures {
  project_object_sharing?: boolean;
  export_package?: boolean;
  project_task_files?: boolean;
  file_download?: boolean;
  stored_formats?: boolean;
  chat_attach?: boolean;
  project_delete?: boolean;
  credits_estimate_visible?: boolean;
  credits_ledger?: boolean;
  credits_enforced?: boolean;
  credits_visible?: boolean;
  design_variants?: boolean;
}

export interface Capabilities { products: ProductCapability[]; propellant_pairs?: PropellantPair[]; features?: CapabilityFeatures }
