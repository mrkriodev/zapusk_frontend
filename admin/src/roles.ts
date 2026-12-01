import type { Role } from "./types";

export const ROLES: { id: Role; label: string }[] = [
  { id: "superadmin", label: "Суперадминистратор" },
  { id: "support", label: "Поддержка" },
  { id: "moderator", label: "Модератор Моделплейса" },
  { id: "technologist", label: "Технолог Фабрики" },
  { id: "export_control", label: "Экспортный контроль и комплаенс" },
  { id: "finance", label: "Финансовый контролёр" },
  { id: "core_engineer", label: "Инженер ядра" },
  { id: "agent_owner", label: "Владелец агентов" },
];

export const roleLabel = (r: string) => ROLES.find((x) => x.id === r)?.label ?? r;

export type Section = "dashboard" | "users" | "objects" | "jobs" | "members" | "audit";

/** Права этапа 1 — по контракту API. */
const ACCESS: Record<Section, Role[] | "any"> = {
  dashboard: "any",
  jobs: "any",
  users: ["superadmin", "support"],
  objects: ["superadmin", "support"],
  members: ["superadmin"],
  audit: ["superadmin"],
};

export function canAccess(roles: readonly string[] | undefined, section: Section) {
  const need = ACCESS[section];
  if (!roles?.length) return false;
  return need === "any" ? true : roles.some((r) => (need as string[]).includes(r));
}
