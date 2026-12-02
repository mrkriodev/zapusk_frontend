import Settings from "../pages/Settings/Settings";
import MyIdeas from "../pages/Ideas/MyIdeas";
import Activity from "../pages/Activity/Activity";
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import Profile from '../pages/Profile/Profile';
import NotFound from '../pages/NotFound/NotFound';
import Creating from '../pages/Home/Creating/Creating';
import Stats from '../pages/Stats/Stats';
import FactoryJoin from '../pages/Factory/Join';
import FactoryVendor from '../pages/Factory/Vendor';
import FactoryInvite from '../pages/Factory/Invite';
import Catalog from '../pages/Modelplace/Catalog';
import ListingPage from '../pages/Modelplace/ListingPage';
import MyPurchases from '../pages/Modelplace/MyPurchases';
import LegalIndex from '../pages/Legal/LegalIndex';
import LegalDoc from '../pages/Legal/LegalDoc';
import PageMeta from '../seo/PageMeta';
import {
    FactoryPage, OrdersPage, PersonalCorePage, PlanPage, StudioPage,
} from '../pages/ComingSoon/sections';


export default function AppRouter(){
    return(
        <>
            <BrowserRouter>
                <PageMeta />
                <Routes>
                    <Route path="/" element={<Creating />} />
                    <Route path="/profile" element={<Profile />} />
                    {/* <Route path="/creating" element={<Creating />} /> */}
                    <Route path="/statistics" element={<Stats />} />
                    {/* Разделы из дизайна, для которых пока нет backend API */}
                    <Route path="/modelplace" element={<Catalog />} />
                    <Route path="/modelplace/:id" element={<ListingPage />} />
                    <Route path="/account/purchases" element={<MyPurchases />} />
                    <Route path="/factory" element={<FactoryPage />} />
                    <Route path="/factory/join" element={<FactoryJoin />} />
                    <Route path="/factory/vendor" element={<FactoryVendor />} />
                    <Route path="/factory/vendor/invite" element={<FactoryInvite />} />
                    <Route path="/studio" element={<StudioPage />} />
                    <Route path="/account/activity" element={<Activity />} />
                    <Route path="/account/orders" element={<OrdersPage />} />
                    <Route path="/account/knowledge" element={<PersonalCorePage />} />
                    <Route path="/account/plan" element={<PlanPage />} />
                    <Route path="/account/settings" element={<Settings />} />
                    <Route path="/account/ideas" element={<MyIdeas />} />
                    <Route path="/legal" element={<LegalIndex />} />
                    <Route path="/legal/:doc" element={<LegalDoc />} />
                    <Route path="*" element={<NotFound />} />
                </Routes>
            </BrowserRouter>
        </>
    )
}
