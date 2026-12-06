import { lazy, Suspense } from "react";
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import NotFound from '../pages/NotFound/NotFound';
import Creating from '../pages/Home/Creating/Creating';
import PageMeta from '../seo/PageMeta';
import MetrikaRouteTracker from '../analytics/MetrikaRouteTracker';
import CookieBanner from '../analytics/CookieBanner';
import RouteFallback from './RouteFallback';

// S17: редко открываемые разделы грузятся по требованию, отдельными чанками.
// Кабинет и разделы-заглушки — отдельными чанками (T75): в главном остаётся только «Создание» и 404
const Profile = lazy(() => import("../pages/Profile/Profile"));
const Activity = lazy(() => import("../pages/Activity/Activity"));
const MyIdeas = lazy(() => import("../pages/Ideas/MyIdeas"));
const NotificationsPage = lazy(() => import("../pages/Notifications/NotificationsPage"));
const sections = () => import("../pages/ComingSoon/sections");
const FactoryPage = lazy(() => sections().then((m) => ({ default: m.FactoryPage })));
const PersonalCorePage = lazy(() => sections().then((m) => ({ default: m.PersonalCorePage })));
// T146: «Мои файлы» за флагом VITE_USER_FILES_ENABLED; без флага — прежняя заглушка «Личное ядро знаний»
const UserFilesPage = lazy(() => import("../userFiles/UserFilesPage"));
const USER_FILES = import.meta.env.VITE_USER_FILES_ENABLED === "1";
const PlanPage = lazy(() => import("../pages/Plan/PlanPage"));
// Тарифы v2: команда «Бюро» — за флагом оплаты VITE_BILLING_ENABLED
const TeamPage = lazy(() => import("../pages/Team/TeamPage"));
const BILLING = import.meta.env.VITE_BILLING_ENABLED === "1";
const Settings = lazy(() => import("../pages/Settings/Settings"));
const Stats = lazy(() => import("../pages/Stats/Stats"));
const FactoryJoin = lazy(() => import("../pages/Factory/Join"));
const FactoryVendor = lazy(() => import("../pages/Factory/Vendor"));
const FactoryInvite = lazy(() => import("../pages/Factory/Invite"));
const Catalog = lazy(() => import("../pages/Modelplace/Catalog"));
const ListingPage = lazy(() => import("../pages/Modelplace/ListingPage"));
const MyPurchases = lazy(() => import("../pages/Modelplace/MyPurchases"));
const PayPage = lazy(() => import("../pages/Billing/PayPage"));
const CancelAutorenewPage = lazy(() => import("../pages/Billing/CancelAutorenewPage"));
const LegalIndex = lazy(() => import("../pages/Legal/LegalIndex"));
const LegalDoc = lazy(() => import("../pages/Legal/LegalDoc"));
const OpenSourcePage = lazy(() => import("../pages/OpenSource/OpenSourcePage"));
// «Инструкция»: статьи из src/help/content/*.md
const HelpIndex = lazy(() => import("../pages/Help/HelpIndex"));
const HelpArticle = lazy(() => import("../pages/Help/HelpArticle"));
const PricingPage = lazy(() => import("../pages/Pricing/PricingPage"));
const AboutPage = lazy(() => import("../pages/About/AboutPage"));
// Инженерный справочник: главная, раздел и страница — один ленивый чанк (материалы, KaTeX, калькуляторы)
const SpravochnikIndex = lazy(() => import("../pages/Spravochnik/SpravochnikIndex"));
const SpravochnikPage = lazy(() => import("../pages/Spravochnik/SpravochnikPage"));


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
                    <Route path="/" element={<Creating />} />
                    <Route path="/profile" element={<Profile />} />
                    {/* <Route path="/creating" element={<Creating />} /> */}
                    <Route path="/knowledge" element={<Stats />} />
                    {/* S19: старый адрес раздела «Ядро знаний» */}
                    <Route path="/statistics" element={<StatisticsRedirect />} />
                    {/* Лаборатория — на главной; на prod /lab → / отдаёт nginx (301), здесь — для preview и переходов внутри SPA */}
                    <Route path="/lab" element={<Navigate to="/" replace />} />
                    {/* Разделы из дизайна, для которых пока нет backend API */}
                    <Route path="/modelplace" element={<Catalog />} />
                    <Route path="/modelplace/:id" element={<ListingPage />} />
                    <Route path="/account/purchases" element={<MyPurchases />} />
                    <Route path="/factory" element={<FactoryPage />} />
                    <Route path="/factory/join" element={<FactoryJoin />} />
                    <Route path="/factory/vendor" element={<FactoryVendor />} />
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
