// Каталог Моделплейса (ТЗ §6; modelplace-catalog-contract.md §3)
import type { ListingLicense } from "./ListingTypes";

export type ModelCategory = "engine_chamber" | "nozzle" | "turbopump" | "heat_exchanger" | "bracket" | "housing" | "manifold" | "other";
export type CatalogSort = "new" | "price_asc" | "price_desc" | "popular";

export type SpecItem = { key?: string; label: string; value: string | number; unit?: string | null };
export type SpecGroup = { key?: string; title: string; items: SpecItem[] };

export type CatalogAuthor = { name: string | null; name_hidden?: boolean; is_agent: boolean; agent_name: string | null; label?: string | null };

export type CatalogTile = {
  id: string;
  title: string;
  summary: string | null;
  category: ModelCategory | string | null;
  /** Подпись категории на языке запроса (от сервера) */
  category_label?: string | null;
  preview_png_url: string | null;
  key_specs: SpecItem[];
  price_rub: number;
  license: ListingLicense;
  author: CatalogAuthor;
  lre_label: boolean;
  published_at: string;
  views: number;
};

export type FacetCounts = Record<string, number>;
export type CatalogFacets = {
  category?: FacetCounts;
  license?: FacetCounts;
  material?: FacetCounts;
  technology?: FacetCounts;
  price?: { min: number | null; max: number | null };
};

export type FacetLabels = Partial<Record<"category" | "license" | "material" | "technology", Record<string, string>>>;
export type CatalogResponse = { items: CatalogTile[]; total: number; page?: number; page_size?: number; facets?: CatalogFacets; facet_labels?: FacetLabels };

export type CatalogQuery = {
  q?: string;
  category?: string;
  license?: string;
  material?: string;
  technology?: string;
  price_min?: number;
  price_max?: number;
  free?: boolean;
  lre?: boolean;
  sort?: CatalogSort;
  page?: number;
  page_size?: number;
  lang: string;
};

export type Distribution = {
  factory_serial_allowed: boolean;
  max_units: number | null;
  modification_allowed: boolean;
  attribution_required: boolean;
  resale_forbidden: boolean;
  territory: "world" | "ru";
  term: string; // perpetual | years:N
  notes?: string | null;
  /** Человекочитаемые пункты на языке запроса (только в ответе) */
  points?: string[];
};

export type LicenseTerms = { code: ListingLicense; title: string; body: string; version: number; draft?: boolean; updated_at?: string };

export type PurchaseStatus = "new" | "contacted" | "closed" | "cancelled";
export type PurchaseRequest = {
  id: string;
  listing_id: string;
  listing_title?: string | null;
  revision_id?: string;
  license: ListingLicense;
  units: number | null;
  comment: string | null;
  status: PurchaseStatus;
  created_at: string;
  updated_at?: string | null;
};

export type CatalogCard = CatalogTile & {
  description: string;
  tech_specs: SpecGroup[] | { groups: SpecGroup[] } | null;
  distribution: Distribution | null;
  distribution_points?: string[];
  license_terms: LicenseTerms | null;
  versions: { n?: number; version: number; published_at: string }[];
  moderation: { checked_at: string | null } | null;
  preview: { status?: "pending" | "ready" | "failed" | string; mesh_url: string | null; png_url: string | null; triangles: number | null } | null;
  can_request: boolean;
  is_own?: boolean;
  my_request: PurchaseRequest | null;
  tags?: string[];
};

export type CreatePurchaseArgs = { id: string; license: ListingLicense; units: number | null; comment: string };

/** Поля размещения (POST/PUT /listings), шаг каталога */
export type TechSpecsInput = {
  material?: string | null;
  technology?: string | null;
  dims_mm?: { x: number | null; y: number | null; z: number | null } | null;
  mass_g?: number | null;
  volume_cm3?: number | null;
  purpose?: string | null;
  recommended_tech?: string[];
  params?: SpecItem[];
};

export type ListingCatalogFields = {
  category: ModelCategory;
  summary: string;
  tags: string[];
  tech_specs: TechSpecsInput;
  distribution: Distribution;
};

/** Ключи tech_specs, которые сервер берёт из модели: в форме только для чтения */
export type LockedSpecKey = "material" | "dims_mm" | "volume_cm3" | "params" | "mass_g" | "technology";
export type ListingDraft = Partial<ListingCatalogFields> & { title?: string; category_label?: string | null; model_fields_locked?: LockedSpecKey[] };
