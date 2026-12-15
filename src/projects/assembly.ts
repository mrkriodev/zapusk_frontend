import type { ProjectRole } from "../api/repository/ProjectsApi";
import type { AssemblyPart, PartIn, Transform } from "../api/repository/ProjectAssembliesApi";
import { sameUserId } from "../utils/userId";

// P3: положение детали в сборке. Пользователь вводит смещение X, Y, Z (мм) и углы поворота (°),
// на сервер уходит матрица 4×4 по строкам — жёсткое преобразование (поворот без масштаба, det = +1).
// Порядок поворота: сначала вокруг X, затем Y, затем Z — по осям сборки: R = Rz · Ry · Rx.

export type Pose = { x: number; y: number; z: number; rx: number; ry: number; rz: number };

export const IDENTITY: Transform = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
export const ZERO_POSE: Pose = { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0 };
/** |смещение| ≤ 100 000 мм (контракт P3.1) */
export const MAX_OFFSET_MM = 100_000;
export const MAX_QUANTITY = 1000;
export const MAX_PARTS = 200;

const RAD = Math.PI / 180;
/** убираем шум вычислений: cos 90° = 6e-17 → 0 */
const clean = (v: number) => (Math.abs(v) < 1e-12 ? 0 : v);

export function poseToMatrix(pose: Pose): Transform {
  const [a, b, c] = [pose.rx * RAD, pose.ry * RAD, pose.rz * RAD];
  const [ca, sa, cb, sb, cc, sc] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b), Math.cos(c), Math.sin(c)];
  return [
    cc * cb, cc * sb * sa - sc * ca, cc * sb * ca + sc * sa, pose.x,
    sc * cb, sc * sb * sa + cc * ca, sc * sb * ca - cc * sa, pose.y,
    -sb, cb * sa, cb * ca, pose.z,
    0, 0, 0, 1,
  ].map(clean);
}

const round = (v: number, digits = 3) => {
  const k = 10 ** digits;
  const r = Math.round(v * k) / k;
  return Object.is(r, -0) ? 0 : r;
};

/** Обратно: матрица с сервера → смещение и углы для полей формы (округлено до 0,001) */
export function matrixToPose(m: Transform): Pose {
  const r20 = Math.max(-1, Math.min(1, m[8]));
  const b = Math.asin(-r20);
  let a: number, c: number;
  if (Math.abs(Math.cos(b)) > 1e-6) {
    a = Math.atan2(m[9], m[10]);
    c = Math.atan2(m[4], m[0]);
  } else {
    // «замок» при ±90° вокруг Y: весь поворот относим к X
    a = Math.atan2(-m[6], m[5]);
    c = 0;
  }
  return { x: round(m[3]), y: round(m[7]), z: round(m[11]), rx: round(a / RAD), ry: round(b / RAD), rz: round(c / RAD) };
}

/** Та же проверка, что на сервере (допуск 1e-4): ортонормированный поворот, det = +1, смещение в пределах */
export function isRigid(m: Transform): boolean {
  if (m.length !== 16 || !m.every(Number.isFinite)) return false;
  if ([m[12], m[13], m[14], m[15] - 1].some((v) => Math.abs(v) > 1e-4)) return false;
  const r = [m.slice(0, 3), m.slice(4, 7), m.slice(8, 11)];
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 3; j++) {
      const dot = r[i][0] * r[j][0] + r[i][1] * r[j][1] + r[i][2] * r[j][2];
      if (Math.abs(dot - (i === j ? 1 : 0)) > 1e-4) return false;
    }
  const det = r[0][0] * (r[1][1] * r[2][2] - r[1][2] * r[2][1]) - r[0][1] * (r[1][0] * r[2][2] - r[1][2] * r[2][0]) + r[0][2] * (r[1][0] * r[2][1] - r[1][1] * r[2][0]);
  return det > 0 && Math.hypot(m[3], m[7], m[11]) <= MAX_OFFSET_MM;
}

export const isIdentity = (m: Transform) => m.every((v, i) => Math.abs(v - IDENTITY[i]) < 1e-9);

/** Цвета деталей на превью и в списке состава — по порядку детали в сборке */
export const PART_COLORS = ["#3b82f6", "#f97316", "#10b981", "#e11d48", "#8b5cf6", "#eab308", "#06b6d4", "#d946ef", "#84cc16", "#64748b"];
export const partColor = (index: number) => PART_COLORS[index % PART_COLORS.length];

/** Право assemble (P3.3): создавать — owner, architect, engineer; менять и удалять — owner, architect, инженер — свою.
 *  В архиве — ничего. Окончательно решает сервер (can_edit у сборки). */
export function assemblyRights(role: ProjectRole | undefined, archived: boolean) {
  const manage = role === "owner" || role === "architect";
  const live = !archived;
  return {
    create: live && (manage || role === "engineer"),
    edit: (authorId: string | null | undefined, myId?: string) => live && (manage || (role === "engineer" && sameUserId(authorId, myId))),
  };
}

// ---------- Черновик состава в форме ----------


export type PoseFields = Record<keyof Pose, string>;
export const POSE_KEYS: (keyof Pose)[] = ["x", "y", "z", "rx", "ry", "rz"];

/** Деталь в форме: поля — строки как в полях ввода; transform — исходная матрица, уходит без изменений, если положение не трогали */
export type PartDraft = {
  key: string;
  partId?: string;
  objectId: string | null;
  title: string | null;
  version: string;
  quantity: string;
  pose: PoseFields;
  transform: Transform;
  status: AssemblyPart["status"];
  reason: AssemblyPart["missing_reason"];
};

let seq = 0;
const nextKey = () => `d${++seq}`;
const poseFields = (pose: Pose): PoseFields => Object.fromEntries(POSE_KEYS.map((k) => [k, String(pose[k])])) as PoseFields;

export const draftFromPart = (p: AssemblyPart): PartDraft => ({
  key: nextKey(), partId: p.part_id, objectId: p.object_id, title: p.title, version: p.version == null ? "" : String(p.version),
  quantity: String(p.quantity), pose: poseFields(matrixToPose(p.transform)), transform: p.transform, status: p.status, reason: p.missing_reason,
});

export const newDraft = (objectId = "", title: string | null = null): PartDraft => ({
  key: nextKey(), objectId, title, version: "", quantity: "1", pose: poseFields(ZERO_POSE), transform: IDENTITY, status: "ok", reason: null,
});

/** Копия детали: тот же объект в другом положении — новая деталь, без part_id */
export const copyDraft = (d: PartDraft): PartDraft => ({ ...d, key: nextKey(), partId: undefined, pose: { ...d.pose }, status: "ok", reason: null });

const num = (s: string) => (s.trim() === "" ? 0 : Number(s.replace(",", ".")));

/** Черновик → PartIn для PATCH/POST или текст ошибки (ключ словаря и номер детали) */
export function draftToPart(d: PartDraft, index: number): { part: PartIn } | { error: string; vars: Record<string, string | number> } {
  const n = index + 1;
  if (!d.objectId) return { error: "Деталь {n}: выберите объект.", vars: { n } };
  const quantity = Number(d.quantity);
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QUANTITY) return { error: "Деталь {n}: количество — целое число от 1 до 1000.", vars: { n } };
  const version = d.version.trim() === "" ? null : Number(d.version);
  if (version !== null && (!Number.isInteger(version) || version < 1)) return { error: "Деталь {n}: версия — целое число от 1 или пусто (последняя).", vars: { n } };
  const values = POSE_KEYS.map((k) => num(d.pose[k]));
  if (!values.every(Number.isFinite)) return { error: "Деталь {n}: смещение и углы — числа.", vars: { n } };
  const pose = Object.fromEntries(POSE_KEYS.map((k, i) => [k, values[i]])) as Pose;
  const same = POSE_KEYS.every((k) => num(d.pose[k]) === matrixToPose(d.transform)[k]);
  const transform = same ? d.transform : poseToMatrix(pose);
  if (!isRigid(transform)) return { error: "Деталь {n}: смещение не больше 100 000 мм.", vars: { n } };
  return { part: { ...(d.partId ? { part_id: d.partId } : {}), object_id: d.objectId, version, transform, quantity } };
}
