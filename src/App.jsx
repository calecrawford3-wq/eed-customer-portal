import SiteSEOArticle from './pages/publicsite/SiteSEOArticle';
import SiteResources from './pages/publicsite/SiteResources';
import SiteBrandAssets from './pages/publicsite/SiteBrandAssets';
import SiteGearCharts from './pages/publicsite/SiteGearCharts';
import SiteGearingCalculator from './pages/publicsite/SiteGearingCalculator';
import WebsiteSEOManager from './pages/WebsiteSEOManager';
import SiteSEOService from './pages/publicsite/SiteSEOService';
import React, { useState, useEffect } from 'react'
import SiteShell from './pages/publicsite/SiteShell';
import WebsiteEnginePricing from './pages/WebsiteEnginePricing';
import WebsiteAnalytics from './pages/WebsiteAnalytics';
import WebsiteStoreCatalog from './pages/WebsiteStoreCatalog';
import WebsiteOrderFulfillment from './pages/WebsiteOrderFulfillment';
import WebsiteOperations from './pages/WebsiteOperations';
import PublicOrderTracking from './pages/PublicOrderTracking';
import WebsiteMediaManager from './pages/WebsiteMediaManager';
import WebsiteCartOrders from './pages/WebsiteCartOrders';
import WebsiteManualOrder from './pages/WebsiteManualOrder';
import WebsiteManager from './pages/WebsiteManager';
import WebsiteShippingBoxes from './pages/WebsiteShippingBoxes';
import SiteHome from './pages/publicsite/SiteHome';
import SiteBuilder from './pages/publicsite/SiteBuilder';
import SiteEngines from './pages/publicsite/SiteEngines';
import SiteMachining from './pages/publicsite/SiteMachining';
import SiteInjection from './pages/publicsite/SiteInjection';
import SiteHarnessTech from './pages/publicsite/SiteHarnessTech';
import SiteResults from './pages/publicsite/SiteResults';
import SiteAbout from './pages/publicsite/SiteAbout';
import SiteDevelopment from './pages/publicsite/SiteDevelopment';
import SiteContact from './pages/publicsite/SiteContact';
import SiteShowcase from './pages/publicsite/SiteShowcase';
import SiteInquiry from './pages/publicsite/SiteInquiry';
import SiteMachiningForm from './pages/publicsite/SiteMachiningForm';
import SiteSuperfinishingForm from './pages/publicsite/SiteSuperfinishingForm';
import WebsiteMachiningRequests from './pages/WebsiteMachiningRequests';
import WebsiteInquiries from './pages/WebsiteInquiries';
import WebsiteTestimonials from './pages/WebsiteTestimonials';
import SiteTestimonials from './pages/publicsite/SiteTestimonials';
import SiteStore from './pages/publicsite/SiteStore';
import SiteStoreProduct from './pages/publicsite/SiteStoreProduct';
import SiteCart from './pages/publicsite/SiteCart';
import SiteAccount from './pages/publicsite/SiteAccount';
import SiteFullPortal from './pages/publicsite/SiteFullPortal';
import SiteOrderSuccess from './pages/publicsite/SiteOrderSuccess';
import { Toaster } from "@/components/ui/toaster"
import { Toaster as SonnerToaster } from "@/components/ui/sonner"
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClientInstance } from '@/lib/query-client'
import NavigationTracker from '@/lib/NavigationTracker'
import { pagesConfig } from './pages.config'
import { createBrowserRouter, createRoutesFromElements, Route, RouterProvider, Outlet, Navigate, useLocation } from 'react-router-dom';
import PageNotFound from './lib/PageNotFound';
import { AuthProvider, useAuth } from '@/lib/AuthContext';
import { MessagingProvider } from "@/contexts/MessagingContext";
import CustomerPortal from './pages/CustomerPortal';
import PortalAccess from './pages/PortalAccess';
import PortalResetPassword from './pages/PortalResetPassword';
import GuestPayment from './pages/GuestPayment';
import HRAdmin from './pages/HRAdmin';
import OwnerEarnings from './pages/OwnerEarnings';
import EmployeePortal from './pages/EmployeePortal';
import StaffWorkspace from './pages/StaffWorkspace';
import PaymentMigration from './pages/PaymentMigration';
import RefreshRequests from './pages/RefreshRequests';
import Credits from './pages/Credits';
import DebugServiceWorker from './pages/DebugServiceWorker';
import CustomerSuccess from './pages/CustomerSuccess';
import CalendarPage from './pages/CalendarPage';
import BarcodeScan from './pages/BarcodeScan';
import Messaging from './pages/Messaging';
import Emails from './pages/Emails';
import Communications from './pages/Communications';
import Approvals from './pages/Approvals';
import Simulator from './pages/Simulator';
import DynoImport from './pages/DynoImport';
import DevelopmentData from './pages/DevelopmentData';
import ModelAccuracy from './pages/ModelAccuracy';
import DynoComparison from './pages/DynoComparison';
import PredictionRules from './pages/PredictionRules';
import SimilarBuilds from './pages/SimilarBuilds';
import ControlledChanges from './pages/ControlledChanges';
import RnDEngineDeveloper from './pages/RnDEngineDeveloper';
import BuildWorkflow from './pages/BuildWorkflow';
import CannedJobs from './pages/CannedJobs';
import Addons from './pages/Addons';
import VoipPhonebookSettings from './pages/VoipPhonebookSettings';
import VoipPhonebookSyncHistory from './pages/VoipPhonebookSyncHistory';
import UserNotRegisteredError from '@/components/UserNotRegisteredError';
import OAuthConsent from './pages/OAuthConsent';
import Jobs from './pages/Jobs';
import JobCard from './pages/JobCard';
import ReplacementRules from './pages/ReplacementRules';
import ExceptionDashboard from './pages/ExceptionDashboard';
import MachiningStation from './pages/MachiningStation';
import AdditionalWorkViewer from './pages/AdditionalWorkViewer';
import EstimateViewer from './pages/EstimateViewer';
import EngineAssistance from './pages/EngineAssistance';
import EngineAssistanceDetail from './pages/EngineAssistanceDetail';
import EngineAssistanceApply from './pages/EngineAssistanceApply';
import EngineAssistanceOffer from './pages/EngineAssistanceOffer';
import AssistanceGuestPayment from './pages/AssistanceGuestPayment';
import EngineAssistanceStatus from './pages/EngineAssistanceStatus';
import EngineAssistanceAgreement from './pages/EngineAssistanceAgreement';
import EngineAssistanceDemo from './pages/EngineAssistanceDemo';
import EngineAssistanceCollections from './pages/EngineAssistanceCollections';
import InvoiceViewer from './pages/InvoiceViewer';
import PublicStageComparison from './pages/PublicStageComparison';
import PublicLegalViewer from './pages/PublicLegalViewer';
import SiteLegal from './pages/publicsite/SiteLegal';
import SiteAEFPrivacyPolicy from './pages/publicsite/SiteAEFPrivacyPolicy';
import SiteFinancingNotice from "@/pages/publicsite/SiteFinancingNotice";

import JobCardErrorBoundary from '@/components/jobs/JobCardErrorBoundary';
import SplashScreen from '@/components/SplashScreen';
import Layout from './Layout.jsx';
import {base44} from '@/api/base44Client';
import FormerEmployeeTaxPortal from './pages/FormerEmployeeTaxPortal';
import {canStaffVisit,STAFF_SAFE_WORKSPACE_PAGES} from '@/lib/staff-page-permissions';

const EngineBalance = React.lazy(() => import('./pages/EngineBalance'));
const CamTiming = React.lazy(() => import('./pages/CamTiming'));
const ShopManuals = React.lazy(() => import('./pages/ShopManuals'));

const { Pages, mainPage } = pagesConfig;
const mainPageKey = mainPage ?? Object.keys(Pages)[0];
const MainPage = mainPageKey ? Pages[mainPageKey] : null;

const EXPLICIT_PAGE_NAMES = [
  "Credits", "RefreshRequests", "CustomerSuccess", "Calendar", "BarcodeScan",
  "Messaging", "Emails", "Communications", "Approvals", "Simulator", "DynoImport",
  "DevelopmentData", "ModelAccuracy", "DynoComparison", "PredictionRules",
  "SimilarBuilds", "ControlledChanges", "RnDEngineDeveloper", "BuildWorkflow",
  "CannedJobs", "Addons", "VoipPhonebookSettings", "VoipPhonebookSyncHistory",
  "Jobs", "JobCard", "ReplacementRules", "ExceptionDashboard", "MachiningStation", "ShopManuals", "EngineBalance", "CamTiming",
];
const ALL_PAGE_NAMES = [...new Set([...Object.keys(Pages), ...EXPLICIT_PAGE_NAMES])];

/**
 * Auth-gated layout route. Checks auth, shows splash/errors, renders
 * CustomerPortal (non-admin) or admin Layout + <Outlet/> (admin).
 */
function AdminLayout() {
  const { isLoadingAuth, isLoadingPublicSettings, authError, navigateToLogin, user } = useAuth();
  const location = useLocation();
  const [splashGone, setSplashGone] = useState(false);
  const [staffAccess,setStaffAccess]=useState({access:'checking',allowed_pages:[]});
  useEffect(()=>{
    if(!user?.email){setStaffAccess({access:'checking',allowed_pages:[]});return;}
    let live=true;
    setStaffAccess({access:'checking',allowed_pages:[]});
    base44.functions.invoke('staffAccessGate',{}).then(r=>{if(live)setStaffAccess(r.data?.access?r.data:{access:'blocked',allowed_pages:[]})}).catch(()=>{if(live)setStaffAccess({access:'blocked',allowed_pages:[]})});
    return ()=>{live=false};
  },[user?.email,user?.role]);
  const loading = isLoadingPublicSettings || isLoadingAuth;

  useEffect(() => {
    if (!loading) {
      const t = setTimeout(() => setSplashGone(true), 700);
      return () => clearTimeout(t);
    }
  }, [loading]);

  // Public marketing hostname must never send anonymous search visitors to staff sign-in.
  // This guard also catches legacy paths not covered by an explicit redirect.
  // Declared after all hooks so hook order stays identical on every render.
  if (['eliteenginedevelopment.com','www.eliteenginedevelopment.com'].includes(window.location.hostname.toLowerCase())) {
    return <Navigate to="/site" replace />;
  }

  if (loading) return <SplashScreen ready={false} />;

  if (authError) {
    if (authError.type === 'user_not_registered') return <UserNotRegisteredError />;
    if (authError.type === 'auth_required') {
      // Customer portal uses Elite's own email/password form, not Base44's hosted login.
      if (location.pathname.toLowerCase().startsWith('/customerportal')) {
        return <Navigate to="/PortalAccess?mode=signin" replace />;
      }
      navigateToLogin(); return null;
    }
    return <UserNotRegisteredError />;
  }

  // A first-time/incognito visitor has no authenticated user. The staff
  // access check only runs for signed-in users, so never wait for it here.
  if(!user?.email) return <Navigate to="/PortalAccess?mode=signin" replace />;
  if(staffAccess.access==='checking') return <SplashScreen ready={false} />;
  if(staffAccess.access==='blocked') return <main className="p-8 max-w-xl mx-auto"><h1 className="text-2xl font-bold">Account access disabled</h1><p>Your company login is no longer active, or your account requires an administrator review. Former employees must use their personal email to sign in for tax documents.</p></main>;
  if(staffAccess.access==='tax_only') return <><NavigationTracker /><FormerEmployeeTaxPortal /></>;
  const isAdmin = user?.role === 'admin';
  const splashOverlay = !splashGone ? <SplashScreen ready={true} /> : null;

  if (!isAdmin) {
    const segment=location.pathname.replace(/^\//,'').split('/')[0];
    if(staffAccess.destination==='/CustomerPortal')return (<>{splashOverlay}<NavigationTracker /><CustomerPortal /></>);
    if(!segment)return <Navigate to="/EmployeePortal" replace />;
    const page=ALL_PAGE_NAMES.find(p=>p.toLowerCase()===segment.toLowerCase())||segment;
    if(!canStaffVisit(page,staffAccess.allowed_pages))return <main className="p-8 max-w-xl mx-auto"><h1 className="text-2xl font-bold">Page access not granted</h1><p>Your owner has not enabled this page for your account.</p><a className="text-blue-700 underline" href="/EmployeePortal">Return to my time clock</a></main>;
    if(!STAFF_SAFE_WORKSPACE_PAGES.includes(page))return <main className="p-8 max-w-xl mx-auto"><h1 className="text-2xl font-bold">Page selected, data access pending</h1><p>Your owner has selected this page, but the module's staff-safe data permissions have not yet been enabled. This prevents employee accounts from receiving administrator-only records.</p><a className="text-blue-700 underline" href="/EmployeePortal">Return to my time clock</a></main>;
    if(page==='EmployeePortal')return (<>{splashOverlay}<NavigationTracker /><EmployeePortal /></>);
    if(page==='StaffWorkspace')return (<>{splashOverlay}<NavigationTracker /><StaffWorkspace /></>);
    return (<>{splashOverlay}<NavigationTracker /><Layout currentPageName={page} staffAllowedPages={staffAccess.allowed_pages} staffMode><Outlet /></Layout></>);
  }

  const pathSegment = location.pathname.replace(/^\//, '').split('/')[0];
  const currentPageName = !pathSegment
    ? mainPageKey
    : ALL_PAGE_NAMES.find(k => k.toLowerCase() === pathSegment.toLowerCase()) || pathSegment;

  // CustomerPortal: render without admin sidebar (preserves prior behavior)
  if (location.pathname === '/CustomerPortal') {
    return (<>{splashOverlay}<NavigationTracker /><Outlet /></>);
  }

  return (
    <>
      {splashOverlay}
      <NavigationTracker />
      <Layout currentPageName={currentPageName}>
        <Outlet />
      </Layout>
    </>
  );
}

// Build <Route> elements for pagesConfig pages
const configPageRoutes = Object.entries(Pages).map(([path, Page]) =>
  <Route key={path} path={path} element={<Page />} />
);

const isPublicWebsiteDomain = ['eliteenginedevelopment.com','www.eliteenginedevelopment.com'].includes(window.location.hostname.toLowerCase());

const routes = createRoutesFromElements(
  <>
    {isPublicWebsiteDomain && <Route path="/" element={<SiteShell />}><Route index element={<SiteHome />} /></Route>}
    {isPublicWebsiteDomain && <Route path="/product-page/elite-600cc-micro-sprint-race-engine" element={<Navigate to="/site/engines" replace />} />}
    {isPublicWebsiteDomain && <Route path="/shop" element={<Navigate to="/site/store/index.html" replace />} />}
    {isPublicWebsiteDomain && <Route path="/cart" element={<Navigate to="/site/cart" replace />} />}
    {isPublicWebsiteDomain && <Route path="/checkout" element={<Navigate to="/site/cart" replace />} />}
    {isPublicWebsiteDomain && <Route path="/site/checkout" element={<Navigate to="/site/cart" replace />} />}
    {isPublicWebsiteDomain && <Route path="/contact" element={<Navigate to="/site/contact" replace />} />}
    {isPublicWebsiteDomain && <Route path="/builds" element={<Navigate to="/site/showcase" replace />} />}

    <Route path="/legal" element={<SiteShell />}><Route index element={<SiteLegal />} /></Route>
    <Route path="/site" element={<SiteShell />}>
      <Route index element={<SiteHome />} />
      <Route path="builder" element={<SiteBuilder />} />
      <Route path="services/:slug" element={<SiteSEOService />} />
      <Route path="articles/:slug" element={<SiteSEOArticle />} />
      <Route path="resources" element={<SiteResources />} />
      <Route path="logos" element={<SiteBrandAssets />} />
      <Route path="gear-charts" element={<SiteGearCharts />} />
      <Route path="gearing-calculator" element={<SiteGearingCalculator />} />
      <Route path="gear-charts/:slug" element={<SiteGearCharts />} />
      <Route path="engines" element={<SiteEngines />} />
      <Route path="machining" element={<SiteMachining />} />
      <Route path="injection" element={<SiteInjection />} />
      <Route path="harnesstech-partnership" element={<SiteHarnessTech />} />
      <Route path="results" element={<SiteResults />} />
      <Route path="about" element={<SiteAbout />} />
      <Route path="development" element={<SiteDevelopment />} />
      <Route path="contact" element={<SiteContact />} />
      <Route path="showcase" element={<SiteShowcase />} />
      <Route path="testimonials" element={<SiteTestimonials />} />
      <Route path="inquiry" element={<SiteInquiry />} />
      <Route path="machining/work-order" element={<SiteMachiningForm />} />
      <Route path="machining/superfinishing-work-order" element={<SiteSuperfinishingForm />} />
      <Route path="store" element={<SiteStore />} />
      <Route path="store/index.html" element={<SiteStore />} />
      <Route path="store/product/:id" element={<SiteStoreProduct />} />
      <Route path="store/product/:id/index.html" element={<SiteStoreProduct />} />
      <Route path="cart" element={<SiteCart />} />
      <Route path="account" element={<SiteAccount />} />
      <Route path="portal" element={<SiteFullPortal />} />
      <Route path="cart/success" element={<SiteOrderSuccess />} />
      <Route path="legal" element={<SiteLegal />} />
      <Route path="aef-privacy-policy" element={<SiteAEFPrivacyPolicy />} />
          <Route path="financing" element={<SiteFinancingNotice />} />
          <Route path="financing/index.html" element={<SiteFinancingNotice />} />
          <Route path="engine-assistance" element={<SiteFinancingNotice />} />
          <Route path="affordable-engine-fund" element={<SiteFinancingNotice />} />
    </Route>
    <Route path="/debug-sw" element={<DebugServiceWorker />} />
    <Route path="/PortalAccess" element={isPublicWebsiteDomain ? <Navigate to="/site" replace /> : <PortalAccess />} />
    <Route path="/guest/:type/:token" element={<GuestPayment />} />
    <Route path="/forgot-password" element={<PortalAccess initialMode="forgot" />} />
    <Route path="/reset-password" element={<PortalResetPassword />} />
    <Route path="/oauth/consent" element={<OAuthConsent />} />
    <Route path="/AdditionalWorkViewer/:token" element={<AdditionalWorkViewer />} />
    <Route path="/additional-work/:token" element={<AdditionalWorkViewer />} />
    <Route path="/estimate/:token" element={<EstimateViewer />} />
    <Route path="/invoice/:token" element={<InvoiceViewer />} />
    <Route path="/track/:token" element={<SiteShell />}><Route index element={<PublicOrderTracking />} /></Route>
    <Route path="/comparison/:token" element={<PublicStageComparison />} />
    <Route path="/legal/:token" element={<PublicLegalViewer />} />
    <Route path="/engine-assistance/apply/:token" element={<EngineAssistanceApply />} />
    <Route path="/engine-assistance/offer/:token" element={<EngineAssistanceOffer />} />
    <Route path="/engine-assistance/pay/:token" element={<AssistanceGuestPayment />} />
    <Route path="/engine-assistance/status/:token" element={<EngineAssistanceStatus />} />
    <Route path="/engine-assistance/agreement/:token" element={<EngineAssistanceAgreement />} />
    <Route path="/engine-assistance/demo/:token" element={<EngineAssistanceDemo />} />
    <Route path="/" element={<AdminLayout />}>
      {mainPageKey && MainPage && <Route index element={<MainPage />} />}
      {configPageRoutes}
      <Route path="Credits" element={<Credits />} />
      <Route path="EngineAssistance" element={<EngineAssistance />} />
      <Route path="EngineAssistance/:id" element={<EngineAssistanceDetail />} />
      <Route path="EngineAssistanceCollections" element={<EngineAssistanceCollections />} />
      <Route path="WebsiteEnginePricing" element={<WebsiteEnginePricing />} />
      <Route path="WebsiteAnalytics" element={<WebsiteAnalytics />} />
      <Route path="WebsiteSEOManager" element={<WebsiteSEOManager />} />
      <Route path="WebsiteStoreCatalog" element={<WebsiteStoreCatalog />} />
      <Route path="WebsiteOrderFulfillment" element={<WebsiteOrderFulfillment />} />
      <Route path="WebsiteOperations" element={<WebsiteOperations />} />
      <Route path="WebsiteMediaManager" element={<WebsiteMediaManager />} />
      <Route path="WebsiteManager" element={<WebsiteManager />} />
      <Route path="WebsiteShippingBoxes" element={<WebsiteShippingBoxes />} />
      <Route path="WebsiteCartOrders" element={<WebsiteCartOrders />} />
      <Route path="WebsiteManualOrder" element={<WebsiteManualOrder />} />
      <Route path="WebsiteMachiningRequests" element={<WebsiteMachiningRequests />} />
      <Route path="WebsiteInquiries" element={<WebsiteInquiries />} />
      <Route path="WebsiteTestimonials" element={<WebsiteTestimonials />} />
      <Route path="PaymentMigration" element={<Navigate to="/Settings?tab=payments" replace />} />
      <Route path="CustomerPortal" element={<CustomerPortal />} />
      <Route path="EmployeePortal" element={<EmployeePortal />} />
      <Route path="FormerEmployeeTaxPortal" element={<FormerEmployeeTaxPortal />} />
      <Route path="StaffWorkspace" element={<StaffWorkspace />} />
      <Route path="HRAdmin" element={<HRAdmin />} />
      <Route path="OwnerEarnings" element={<OwnerEarnings />} />
      <Route path="RefreshRequests" element={<RefreshRequests />} />
      <Route path="CustomerSuccess" element={<CustomerSuccess />} />
      <Route path="Calendar" element={<CalendarPage />} />
      <Route path="BarcodeScan" element={<BarcodeScan />} />
      <Route path="Messaging" element={<Messaging />} />
      <Route path="Emails" element={<Emails />} />
      <Route path="Communications" element={<Communications />} />
      <Route path="Approvals" element={<Approvals />} />
      <Route path="Simulator" element={<Simulator />} />
      <Route path="DynoImport" element={<DynoImport />} />
      <Route path="DevelopmentData" element={<DevelopmentData />} />
      <Route path="ModelAccuracy" element={<ModelAccuracy />} />
      <Route path="DynoComparison" element={<DynoComparison />} />
      <Route path="PredictionRules" element={<PredictionRules />} />
      <Route path="SimilarBuilds" element={<SimilarBuilds />} />
      <Route path="ControlledChanges" element={<ControlledChanges />} />
      <Route path="RnDEngineDeveloper" element={<RnDEngineDeveloper />} />
      <Route path="BuildWorkflow" element={<BuildWorkflow />} />
      <Route path="CannedJobs" element={<CannedJobs />} />
      <Route path="Addons" element={<Addons />} />
      <Route path="VoipPhonebookSettings" element={<VoipPhonebookSettings />} />
      <Route path="VoipPhonebookSyncHistory" element={<VoipPhonebookSyncHistory />} />
      <Route path="Jobs" element={<Jobs />} />
      <Route path="JobCard" element={<JobCardErrorBoundary><JobCard /></JobCardErrorBoundary>} />
      <Route path="ReplacementRules" element={<ReplacementRules />} />
      <Route path="ExceptionDashboard" element={<ExceptionDashboard />} />
      <Route path="MachiningStation" element={<MachiningStation />} />
      <Route path="EngineBalance" element={<React.Suspense fallback={<main className="p-8">Opening engine balance…</main>}><EngineBalance /></React.Suspense>} />
      <Route path="CamTiming" element={<React.Suspense fallback={<main className="p-8">Opening cam timing…</main>}><CamTiming /></React.Suspense>} />
      <Route path="ShopManuals" element={<React.Suspense fallback={<main className="p-8">Opening shop manuals…</main>}><ShopManuals /></React.Suspense>} />
      <Route path="*" element={<PageNotFound />} />
    </Route>
  </>
);

const router = createBrowserRouter(routes);


function App() {
  return (
    <QueryClientProvider client={queryClientInstance}>
      <MessagingProvider>
        <AuthProvider>
          <RouterProvider router={router} />
        </AuthProvider>
      </MessagingProvider>
      <Toaster />
      <SonnerToaster position="bottom-right" richColors />
    </QueryClientProvider>
  )
}

export default App