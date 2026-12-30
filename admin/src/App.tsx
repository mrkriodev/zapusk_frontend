import { Suspense, useEffect, type ReactNode } from "react";
import { lazyChunk } from "../../src/utils/lazyChunk";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { api } from "./api";
import Layout from "./components/Layout";
import { Forbidden, Spinner } from "./components/ui";
import { canAccess, type Section } from "./roles";
import { session, useSession } from "./session";
import type { AdminMe } from "./types";
import Login from "./pages/Login";
import Dashboard from "./pages/Dashboard";
import Users from "./pages/Users";
import UserCard from "./pages/UserCard";
import Objects from "./pages/Objects";
import ObjectCard from "./pages/ObjectCard";
import Jobs from "./pages/Jobs";
import Members from "./pages/Members";
import Audit from "./pages/Audit";
import Moderation from "./pages/Moderation";
import ModerationCard from "./pages/ModerationCard";
import Reasons from "./pages/Reasons";
import Terms from "./pages/Terms";
import Ideas from "./pages/Ideas";
import IdeaCard from "./pages/IdeaCard";
import IdeaTemplates from "./pages/IdeaTemplates";
import KnowledgeMonitor from "./pages/knowledge/Monitor";
import KnowledgeSources from "./pages/knowledge/Sources";
import KnowledgeSourceCard from "./pages/knowledge/SourceCard";
import KnowledgeUpload from "./pages/knowledge/Upload";
import KnowledgeJobs from "./pages/knowledge/Jobs";
import KnowledgeQuality from "./pages/knowledge/Quality";
import FactoryOrgs from "./pages/factory/Orgs";
import FactoryOrgCard from "./pages/factory/OrgCard";
import FactoryAgents from "./pages/factory/Agents";
import FactoryAgentCard from "./pages/factory/AgentCard";
import { FACTORY_AGENTS_ENABLED } from "./factoryAgents";
import MpPublished from "./pages/modelplace/Published";
import MpRequests from "./pages/modelplace/Requests";
import MpLicenses from "./pages/modelplace/Licenses";
import AgentsList from "./pages/agents/List";
import AgentsLog from "./pages/agents/Log";
import AgentsReview from "./pages/agents/Review";
import AgentCard from "./pages/agents/AgentCard";

// Инфраструктура — отдельный чанк: не утяжеляет остальные экраны
const SpravochnikDrafts = lazyChunk(() => import("./pages/knowledge/Drafts"));
const SpravochnikDraftCard = lazyChunk(() => import("./pages/knowledge/DraftCard"));
const InfraSummary = lazyChunk(() => import("./pages/infra/Summary"));
const InfraServers = lazyChunk(() => import("./pages/infra/Servers"));
const InfraServices = lazyChunk(() => import("./pages/infra/Services"));
const InfraLater = lazyChunk(() => import("./pages/infra/Later"));
// Обновления платформы — свои маршруты в отдельном чанке (Markdown, KaTeX, галерея)
const UpdatesRoutes = lazyChunk(() => import("./pages/updates/Routes"));
// Запуски исполнителей агентов (T147) — отдельный чанк
const AgentRunners = lazyChunk(() => import("./pages/agents/runners/Routes"));
// Платежи СБП (T179) — отдельный чанк, за флагом billing_enabled
const BillingRoutes = lazyChunk(() => import("./pages/billing/Routes"));
// Кредиты (ТЗ 9.2.6) — отдельный чанк: журнал, начисление с 2FA, сверка
const CreditsRoutes = lazyChunk(() => import("./pages/credits/Routes"));
const INFRA_LATER = ["queues", "data", "security", "deploys", "incidents", "alert-rules"];

function Guard({ section, children }: { section: Section; children: ReactNode }) {
  const { me } = useSession();
  return canAccess(me?.roles, section) ? <Suspense fallback={<Spinner />}>{children}</Suspense> : <Forbidden />;
}

export default function App() {
  const { token } = useSession();

  // Освежаем профиль (роли могли измениться). 401 обработает api() — вернёт на вход.
  useEffect(() => {
    if (!token) return;
    api<AdminMe>("/admin/me")
      .then((me) => session.setMe(me))
      .catch(() => {});
  }, [token]);

  if (!token) return <Login />;

  return (
    <BrowserRouter>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Guard section="dashboard"><Dashboard /></Guard>} />
          <Route path="users" element={<Guard section="users"><Users /></Guard>} />
          <Route path="users/:id" element={<Guard section="users"><UserCard /></Guard>} />
          <Route path="objects" element={<Guard section="objects"><Objects /></Guard>} />
          <Route path="objects/:id" element={<Guard section="objects"><ObjectCard /></Guard>} />
          <Route path="jobs" element={<Guard section="jobs"><Jobs /></Guard>} />
          <Route path="members" element={<Guard section="members"><Members /></Guard>} />
          <Route path="audit" element={<Guard section="audit"><Audit /></Guard>} />
          <Route path="moderation" element={<Guard section="moderation"><Moderation /></Guard>} />
          <Route path="factory" element={<Guard section="factory"><FactoryOrgs /></Guard>} />
          {FACTORY_AGENTS_ENABLED && <Route path="factory/agents" element={<Guard section="factory_agents"><FactoryAgents /></Guard>} />}
          {FACTORY_AGENTS_ENABLED && <Route path="factory/agents/:orgId" element={<Guard section="factory_agents"><FactoryAgentCard /></Guard>} />}
          <Route path="factory/:id" element={<Guard section="factory"><FactoryOrgCard /></Guard>} />
          <Route path="moderation/:id" element={<Guard section="moderation"><ModerationCard /></Guard>} />
          <Route path="modelplace" element={<Guard section="modelplace"><MpPublished /></Guard>} />
          <Route path="modelplace/requests" element={<Guard section="modelplace"><MpRequests /></Guard>} />
          <Route path="modelplace/licenses" element={<Guard section="modelplace"><MpLicenses /></Guard>} />
          <Route path="reasons" element={<Guard section="reasons"><Reasons /></Guard>} />
          <Route path="terms" element={<Guard section="terms"><Terms /></Guard>} />
          <Route path="ideas" element={<Guard section="ideas"><Ideas /></Guard>} />
          <Route path="ideas/:id" element={<Guard section="ideas"><IdeaCard /></Guard>} />
          <Route path="idea-templates" element={<Guard section="idea_templates"><IdeaTemplates /></Guard>} />
          <Route path="knowledge/report" element={<Guard section="analyst_report"><AgentRunners report /></Guard>} />
          <Route path="knowledge" element={<Guard section="knowledge"><KnowledgeMonitor /></Guard>} />
          <Route path="knowledge/sources" element={<Guard section="knowledge"><KnowledgeSources /></Guard>} />
          <Route path="knowledge/sources/:id" element={<Guard section="knowledge"><KnowledgeSourceCard /></Guard>} />
          <Route path="knowledge/upload" element={<Guard section="knowledge"><KnowledgeUpload /></Guard>} />
          <Route path="knowledge/jobs" element={<Guard section="knowledge"><KnowledgeJobs /></Guard>} />
          <Route path="knowledge/quality" element={<Guard section="knowledge"><KnowledgeQuality /></Guard>} />
          <Route path="knowledge/drafts" element={<Guard section="spravochnik_drafts"><SpravochnikDrafts /></Guard>} />
          <Route path="knowledge/drafts/:id" element={<Guard section="spravochnik_drafts"><SpravochnikDraftCard /></Guard>} />
          <Route path="agents" element={<Guard section="agents"><AgentsList /></Guard>} />
          <Route path="agents/log" element={<Guard section="agents"><AgentsLog /></Guard>} />
          <Route path="agents/review" element={<Guard section="agents"><AgentsReview /></Guard>} />
          <Route path="agents/runners/*" element={<Guard section="agents"><AgentRunners /></Guard>} />
          <Route path="agents/:key" element={<Guard section="agents"><AgentCard /></Guard>} />
          <Route path="billing/*" element={<Guard section="billing"><BillingRoutes /></Guard>} />
          <Route path="credits/*" element={<Guard section="credits"><CreditsRoutes /></Guard>} />
          <Route path="updates/*" element={<Guard section="updates"><UpdatesRoutes /></Guard>} />
          <Route path="infra" element={<Guard section="infra"><InfraSummary /></Guard>} />
          <Route path="infra/servers" element={<Guard section="infra_details"><InfraServers /></Guard>} />
          <Route path="infra/services" element={<Guard section="infra_details"><InfraServices /></Guard>} />
          {INFRA_LATER.map((p) => (
            <Route key={p} path={`infra/${p}`} element={<Guard section="infra_details"><InfraLater /></Guard>} />
          ))}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
