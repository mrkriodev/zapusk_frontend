export type Role =
  | "superadmin"
  | "support"
  | "moderator"
  | "technologist"
  | "export_control"
  | "finance"
  | "core_engineer"
  | "agent_owner";

export type AdminMe = { user_id: string; email: string; name: string | null; roles: Role[]; is_bootstrap: boolean };

export type LoginResponse =
  | { status: "totp_setup"; challenge: string; secret: string; otpauth_uri: string }
  | { status: "totp_required"; challenge: string };

export type TotpResponse = { token: string; expires_at: string; me: AdminMe };

export type Stats = {
  users: { total: number; new_1d: number; new_7d: number; new_30d: number; active_7d: number; blocked: number };
  anonymous_owners: number;
  conversations: { total: number; new_7d: number };
  cad_versions: { total: number; new_7d: number };
  jobs: { queued: number; running: number; failed_24h: number; done_24h: number; avg_wait_s_24h: number | null; avg_run_s_24h: number | null };
  fem_runs: { total: number; failed_24h: number };
  registrations_by_day: { date: string; count: number }[];
};

export type AdminUser = {
  id: string;
  email: string;
  name: string | null;
  status: "active" | "blocked";
  created_at: string;
  last_login_at: string | null;
  conversation_count: number;
  device_count: number;
  session_count: number;
  admin_roles: Role[];
};

export type UserList = { total: number; anonymous_owners: number; items: AdminUser[] };

export type ConversationShort = { id: string; title: string | null; created_at: string; updated_at: string; message_count: number; version_count: number };

export type AdminUserDetail = AdminUser & {
  devices: { device_id_masked: string; created_at: string }[];
  sessions: { id_prefix: string; created_at: string; expires_at: string }[];
  conversations: ConversationShort[];
  blocked_reason: string | null;
  blocked_at: string | null;
  blocked_by: string | null;
  blocked_by_email?: string | null;
};

export type ConversationItem = ConversationShort & { owner: string; owner_email: string | null; last_job_status: string | null };
export type ConversationList = { total: number; items: ConversationItem[] };

export type Job = {
  id: string;
  conversation_id: string | null;
  kind: string;
  status: string;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
  wait_s: number | null;
  run_s: number | null;
  error: string | null;
};
export type JobList = { total: number; items: Job[] };

export type Message = { id: string; role: string; content: string; created_at: string; cad_version: number | null };
export type Version = {
  version: number;
  created_at: string;
  params: Record<string, unknown> | null;
  generation_report: unknown;
  stl_url: string | null;
  step_url: string | null;
};
export type FemRun = { id: string; version: number; status: string; created_at: string; error: string | null };

export type ConversationDetail = {
  id: string;
  title: string | null;
  owner: string;
  owner_email: string | null;
  messages: Message[];
  versions: Version[];
  jobs: Job[];
  fem_runs: FemRun[];
};

export type Member = {
  user_id: string;
  email: string;
  name: string | null;
  roles: Role[];
  is_bootstrap: boolean;
  totp_enabled: boolean;
  added_by_email: string | null;
  created_at: string | null;
};

export type AuditItem = {
  id: number;
  at: string;
  actor_email: string | null;
  action: string;
  target_type: string | null;
  target_id: string | null;
  reason: string | null;
  details: unknown;
  ip: string | null;
};
export type AuditList = { total: number; items: AuditItem[] };
