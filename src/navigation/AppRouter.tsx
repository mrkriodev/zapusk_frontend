import { Suspense } from "react";
import { lazyChunk } from "../utils/lazyChunk";
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import NotFound from '../pages/NotFound/NotFound';
import LandingPage from '../pages/Landing/LandingPage';
// Лаборатория (с 07.12 на /lab) — в главном чанке, как и раньше на «/»: открывается сразу, без подмены шапки заглушкой загрузки
import Creating from '../pages/Home/Creating/Creating';
import PageMeta from '../seo/PageMeta';
import MetrikaRouteTracker from '../analytics/MetrikaRouteTracker';
import CookieBanner from '../analytics/CookieBanner';
import RouteFallback from './RouteFallback';
import { HelpArticle, HelpIndex, SpravochnikIndex, SpravochnikPage } from './routeChunks';
import { FACTORY_AGENT_ENABLED, PROJECTS } from '../config/features';

// S17: редко открываемые разделы грузятся по требованию, отдельными чанками.
// Кабинет и разделы-заглушки — отдельными чанками (T75): в главном остаются лендинг «/», Лаборатория и 404.
const Profile = lazyChunk(() => import("../pages/Profile/Profile"));
const Activity = lazyChunk(() => import("../pages/Activity/Activity"));
const MyIdeas = lazyChunk(() => import("../pages/Ideas/MyIdeas"));
const NotificationsPage = lazyChunk(() => import("../pages/Notifications/NotificationsPage"));
const sections = () => import("../pages/ComingSoon/sections");
const FactoryPage = lazyChunk(() => sections().then((m) => ({ default: m.FactoryPage })));
const PersonalCorePage = lazyChunk(() => sections().then((m) => ({ default: m.PersonalCorePage })));
// T146: «Мои файлы» за флагом VITE_USER_FILES_ENABLED; без флага — прежняя заглушка «Личное ядро знаний»
const UserFilesPage = lazyChunk(() => import("../userFiles/UserFilesPage"));
const USER_FILES = import.meta.env.VITE_USER_FILES_ENABLED === "1";
const PlanPage = lazyChunk(() => import("../pages/Plan/PlanPage"));
// Тарифы v2: команда «Бюро» — за флагом оплаты VITE_BILLING_ENABLED
const TeamPage = lazyChunk(() => import("../pages/Team/TeamPage"));
const BILLING = import.meta.env.VITE_BILLING_ENABLED === "1";
// P2 (ТЗ 9.6): «Проекты» — за флагом VITE_PROJECTS_ENABLED, пока backend P1 не выкатан
const ProjectsList = lazyChunk(() => import("../pages/Projects/ProjectsList"));
const ProjectCreate = lazyChunk(() => import("../pages/Projects/ProjectCreate"));
const ProjectPage = lazyChunk(() => import("../pages/Projects/ProjectPage"));
const ProjectInvitePage = lazyChunk(() => import("../pages/Projects/ProjectInvitePage"));
const PublicProjectPage = lazyChunk(() => import("../pages/Projects/PublicProjectPage"));
const Settings = lazyChunk(() => import("../pages/Settings/Settings"));
const Stats = lazyChunk(() => import("../pages/Stats/Stats"));
const FactoryJoin = lazyChunk(() => import("../pages/Factory/Join"));
const FactoryVendor = lazyChunk(() => import("../pages/Factory/Vendor"));
const FactoryInvite = lazyChunk(() => import("../pages/Factory/Invite"));
const Catalog = lazyChunk(() => import("../pages/Modelplace/Catalog"));
const ListingPage = lazyChunk(() => import("../pages/Modelplace/ListingPage"));
const MyPurchases = lazyChunk(() => import("../pages/Modelplace/MyPurchases"));
const PayPage = lazyChunk(() => import("../pages/Billing/PayPage"));
const CancelAutorenewPage = lazyChunk(() => import("../pages/Billing/CancelAutorenewPage"));
const LegalIndex = lazyChunk(() => import("../pages/Legal/LegalIndex"));
const LegalDoc = lazyChunk(() => import("../pages/Legal/LegalDoc"));
const OpenSourcePage = lazyChunk(() => import("../pages/OpenSource/OpenSourcePage"));
// «Инструкция»: статьи из src/help/content/*.md
// (HelpIndex, HelpArticle — в routeChunks.ts)
const PricingPage = lazyChunk(() => import("../pages/Pricing/PricingPage"));
const AboutPage = lazyChunk(() => import("../pages/About/AboutPage"));
// SpravochnikIndex, SpravochnikPage — в routeChunks.ts (предзагрузка до первого рендера)


/** Параметры и state, с которыми на «/» приходили в Лабораторию (до 07.12 она была на главной).
 *  В query Лаборатория читает только conversation (открытый объект) и version (одноразовая версия из уведомления);
 *  ?lang и прочие метки (utm_*, yclid) остаются на лендинге. */
const LAB_PARAMS = ['conversation', 'version'];
const LAB_STATE = ['chatId', 'prefill', 'openCreate', 'newProject'];

/** «/» — лендинг. Старые ссылки Лаборатории (/?conversation=…&version=…, переход с state) → /lab с теми же query, hash и state */
function HomeRoute() {
    const { search, hash, state } = useLocation();
    const q = new URLSearchParams(search);
    const fromLab = LAB_PARAMS.some((k) => q.has(k))
        || (state != null && typeof state === 'object' && LAB_STATE.some((k) => k in state));
    if (fromLab) return <Navigate to={{ pathname: '/lab', search, hash }} state={state} replace />;
    return <LandingPage />;
}

/** /statistics → /knowledge с сохранением query и hash */
function StatisticsRedirect() {
    const { search, hash } = useLocation();
    return <Navigate to={{ pathname: '/knowledge', search, hash }} replace />;
}

export default function AppRouter(){
    return(
        <>
            <BrowserRouter>
                <PageMeta />
                <MetrikaRouteTracker />
                <CookieBanner />
                <Suspense fallback={<RouteFallback />}>
                <Routes>
                    {/* «/» — лендинг (07.12); Лаборатория — /lab */}
                    <Route path="/" element={<HomeRoute />} />
                    <Route path="/lab" element={<Creating />} />
                    <Route path="/profile" element={<Profile />} />
                    {/* <Route path="/creating" element={<Creating />} /> */}
                    <Route path="/knowledge" element={<Stats />} />
                    {/* S19: старый адрес раздела «Ядро знаний» */}
                    <Route path="/statistics" element={<StatisticsRedirect />} />
                    {/* Разделы из дизайна, для которых пока нет backend API */}
                    <Route path="/modelplace" element={<Catalog />} />
                    <Route path="/modelplace/:id" element={<ListingPage />} />
                    <Route path="/account/purchases" element={<MyPurchases />} />
                    <Route path="/factory" element={<FactoryPage />} />
                    <Route path="/factory/join" element={<FactoryJoin />} />
                    <Route path="/factory/vendor" element={<FactoryVendor />} />
                    {FACTORY_AGENT_ENABLED && <Route path="/factory/vendor/agent" element={<FactoryVendor />} />}
                    <Route path="/factory/vendor/invite" element={<FactoryInvite />} />
                    {/* T151-10: у отдельной Студии и Заказов нет API — разделы скрыты. Студия открывается у модели (Мои объекты, Лаборатория),
                        заказы на производство — следующий шаг Фабрики */}
                    <Route path="/studio" element={<Navigate to="/profile" replace />} />
                    <Route path="/account/activity" element={<Activity />} />
                    <Route path="/account/orders" element={<Navigate to="/factory" replace />} />
                    <Route path="/account/knowledge" element={USER_FILES ? <UserFilesPage /> : <PersonalCorePage />} />
                    {USER_FILES && <Route path="/account/files" element={<Navigate to="/account/knowledge" replace />} />}
                    <Route path="/account/plan" element={<PlanPage />} />
                    {BILLING && <Route path="/account/team" element={<TeamPage />} />}
                    {/* T179: экран оплаты СБП и отключение автопродления по ссылке из письма — только со сборкой оплаты */}
                    {BILLING && <Route path="/billing/pay/:id" element={<PayPage />} />}
                    {BILLING && <Route path="/billing/cancel" element={<CancelAutorenewPage />} />}
                    {PROJECTS && <Route path="/projects" element={<ProjectsList />} />}
                    {PROJECTS && <Route path="/projects/new" element={<ProjectCreate />} />}
                    {PROJECTS && <Route path="/projects/:id" element={<ProjectPage />} />}
                    {PROJECTS && <Route path="/projects/:id/tasks/:taskId" element={<ProjectPage />} />}
                    {PROJECTS && <Route path="/projects/:id/assemblies/:assemblyId" element={<ProjectPage />} />}
                    {/* invite_url из контракта P1 — /invite/project/{token}; /project-invites/{token} — как путь API */}
                    {PROJECTS && <Route path="/invite/project/:token" element={<ProjectInvitePage />} />}
                    {PROJECTS && <Route path="/project-invites/:token" element={<ProjectInvitePage />} />}
                    {/* P5: внешняя ссылка на проект (url из POST /projects/{id}/links) — только просмотр, без входа */}
                    {PROJECTS && <Route path="/p/:token" element={<PublicProjectPage />} />}
                    <Route path="/account/settings" element={<Settings />} />
                    <Route path="/account/ideas" element={<MyIdeas />} />
                    <Route path="/account/notifications" element={<NotificationsPage />} />
                    <Route path="/legal" element={<LegalIndex />} />
                    <Route path="/legal/:doc" element={<LegalDoc />} />
                    <Route path="/open-source" element={<OpenSourcePage />} />
                    <Route path="/help" element={<HelpIndex />} />
                    <Route path="/help/:slug" element={<HelpArticle />} />
                    <Route path="/pricing" element={<PricingPage />} />
                    <Route path="/about" element={<AboutPage />} />
                    <Route path="/spravochnik" element={<SpravochnikIndex />} />
                    <Route path="/spravochnik/:section" element={<SpravochnikPage />} />
                    <Route path="/spravochnik/:section/:slug" element={<SpravochnikPage />} />
                    <Route path="*" element={<NotFound />} />
                </Routes>
                </Suspense>
            </BrowserRouter>
        </>
    )
}
