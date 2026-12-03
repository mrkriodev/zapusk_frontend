// T133: тарифы, использование и платежи (backend: GET /account/usage, GET /account/plans, /billing/*)

export type PlanLimits = { generations?: number | null; llm_tokens?: number | null };

export type PlanInfo = {
  id: string;
  title: string;
  price_rub: number;
  currency: "RUB";
  period_days: number;
  paid: boolean;
  limits: PlanLimits;
};

export type AccountPlans = {
  plans: PlanInfo[];
  current: string;
  paid_plan: string;
  billing_enabled: boolean;
  provider: string | null;
};

export type UsageDay = { day: string; tokens_in: number; tokens_out: number; calls: number };

export type AccountUsage = {
  plan: string;
  plan_title: string;
  paid: boolean;
  period: { start: string; end: string; basis: "calendar_month" | "paid_period" };
  limits: PlanLimits;
  usage: { generations: number; llm_tokens: number; llm_tokens_in: number; llm_tokens_out: number; llm_calls: number };
  percent: { generations: number | null; llm_tokens: number | null };
  days: UsageDay[];
  billing_enabled: boolean;
};

export type PaymentStatus = "pending" | "succeeded" | "canceled" | "failed";

export type Payment = {
  id: string;
  plan: string;
  amount_rub: number;
  currency: "RUB";
  period_days: number;
  provider: string;
  status: PaymentStatus;
  created_at: string | null;
  paid_at: string | null;
  plan_applied: boolean;
  confirmation_url: string | null;
};
