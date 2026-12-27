import React, { useState, useEffect, useRef } from "react";
import { useSearchParams } from 'react-router-dom';
import { base44, base44Public } from "@/api/base44Client";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import {
  Receipt, ClipboardList, Wrench, DollarSign, Download, RefreshCw,
  User, LogOut, CheckCircle, Clock, FileText, AlertTriangle, Cpu,
  Award, TrendingUp, TrendingDown, BookOpen
} from "lucide-react";
import { toast } from "sonner";
import PrintableBuildSheet from "@/components/PrintableBuildSheet";
import {flushSync} from "react-dom";
import {printCustomerDocument} from "@/lib/printCustomerDocument";
import PrintableInvoice from "@/components/PrintableInvoice";
import BuildProgressModal from "@/components/portal/BuildProgressModal";
import PrintableBuildBook from "@/components/builds/PrintableBuildBook";
import PortalLegalDocument from "@/components/legal/PortalLegalDocument";
import PortalDynoSheet from "@/components/engines/PortalDynoSheet";
import PortalFindingsSection from "@/components/portal/PortalFindingsSection";
import PortalDocumentDialog from '@/components/portal/PortalDocumentDialog';
import CardOnFileSettings from '@/components/portal/CardOnFileSettings';
import AccountSetup, { accountContactComplete } from '@/components/portal/AccountSetup';
import RacingGarage from '@/components/portal/RacingGarage';
import PortalWebsiteOrders from '@/components/portal/PortalWebsiteOrders';
import PortalTour from '@/components/portal/PortalTour';
import { useAuth } from "@/lib/AuthContext";
import {resolveCompanyLogo} from "@/lib/companyLogo";

const STATUS_COLORS = {
  draft: "bg-slate-100 text-slate-600",
  sent: "bg-blue-100 text-blue-700",
  approved: "bg-emerald-100 text-emerald-700",
  declined: "bg-red-100 text-red-700",
  expired: "bg-slate-100 text-slate-400",
  paid: "bg-emerald-100 text-emerald-700",
  partial: "bg-amber-100 text-amber-700",
  overdue: "bg-red-100 text-red-700",
  void: "bg-slate-100 text-slate-400",
  queued: "bg-slate-100 text-slate-600",
  in_progress: "bg-blue-100 text-blue-700",
  assembly: "bg-purple-100 text-purple-700",
  testing: "bg-amber-100 text-amber-700",
  complete: "bg-emerald-100 text-emerald-700",
  shipped: "bg-teal-100 text-teal-700",
};

const BUILD_PROGRESS = {
  queued: 10,
  in_progress: 35,
  assembly: 60,
  testing: 85,
  complete: 100,
  shipped: 100,
};

export default function CustomerPortal() {
  const { user } = useAuth();
  const portalSignInUrl = `${window.location.origin}/PortalAccess?mode=signin`;
  const portalActivateUrl = `${window.location.origin}/PortalAccess?mode=activate`;
  const portalForgotUrl = `${window.location.origin}/PortalAccess?mode=forgot`;
  const signOutToPortal = () => base44.auth.logout(portalSignInUrl);
  const [searchParams, setSearchParams] = useSearchParams();
  const [portalDocument, setPortalDocument] = useState(null);
  const [portalTab, setPortalTab] = useState(() => new URLSearchParams(window.location.search).get('tab')==='website-orders'?'website-orders':'home');
  const portalSection = ['engines','builds'].includes(portalTab) ? 'engines' : ['invoices','estimates','findings','credits','tax'].includes(portalTab) ? 'documents' : portalTab;
  const goPortalSection = section => setPortalTab(section === 'documents' ? 'invoices' : section === 'engines' ? 'engines' : section);
  useEffect(() => {
    const type = searchParams.get('document');
    const id = searchParams.get('id');
    if (['estimate', 'invoice'].includes(type) && id) {
      setPortalDocument({ type, id });
      setPortalTab(type === 'estimate' ? 'estimates' : 'invoices');
    } else {
      setPortalDocument(null);
      const tab = searchParams.get('tab');
      if (['home','account','engines', 'builds', 'invoices', 'estimates', 'findings', 'credits', 'tax'].includes(tab)) setPortalTab(tab);
    }
  }, [searchParams]);
  const openDocument = (type, id) => {
    const params = new URLSearchParams(searchParams);
    params.set('document', type); params.set('id', id);
    setSearchParams(params);
  };
  const closeDocument = () => {
    const params = new URLSearchParams(searchParams);
    params.delete('document'); params.delete('id'); params.delete('payment'); params.delete('session_id');
    params.set('tab', portalTab);
    setSearchParams(params, { replace: true });
    setPortalDocument(null);
  };
  const [selectedCustomerId, setSelectedCustomerId] = useState(null);
  const [profileOpen, setProfileOpen] = useState(false);
  const [accountSetupOpen, setAccountSetupOpen] = useState(false);
  const [garageOpen, setGarageOpen] = useState(false);
  const [tourOpen, setTourOpen] = useState(false);
  const [tourFromOnboarding, setTourFromOnboarding] = useState(false);
  const [accountSetupSection, setAccountSetupSection] = useState('contact');
  const showOnboardingSecurity = () => {setTourOpen(false);setTourFromOnboarding(false);setAccountSetupSection('security');setAccountSetupOpen(true);};
  const [profileForm, setProfileForm] = useState(/** @type {Record<string, any>} */ ({}));
  const [refreshOpen, setRefreshOpen] = useState(false);
  const [refreshBuild, setRefreshBuild] = useState(null);
  const [refreshMessage, setRefreshMessage] = useState("");
  const [printBuild, setPrintBuild] = useState(null);
  const buildPrintRef = useRef(null);
  const [detailInvoice, setDetailInvoice] = useState(null);
  const [printInvoice, setPrintInvoice] = useState(false);
  const [progressBuild, setProgressBuild] = useState(null);
  const [printBookBuild, setPrintBookBuild] = useState(null);
  const invoicePdfRef = useRef(null);
  const qc = useQueryClient();

  const handlePrintInvoice = () => {
    if (detailInvoice?.is_legacy && detailInvoice?.legacy_pdf_url) {
      if (invoicePdfRef.current?.contentWindow) {
        try { invoicePdfRef.current.contentWindow.print(); return; } catch { /* fall through */ }
      }
      window.open(detailInvoice.legacy_pdf_url, "_blank");
      return;
    }
    setPrintInvoice(true);
    setTimeout(() => window.print(), 300);
  };

  // All portal data comes from the allowlisted, ownership-checked getPortalData
  // backend. Direct SDK reads are blocked by admin-only RLS on source entities,
  // so internal costs, margins, private notes, and tokens never reach the client.
  const { data: portalRes, isLoading: portalLoading, error: portalError, refetch: retryPortal } = useQuery({
    queryKey: ["portal-data", selectedCustomerId, user?.id],
    queryFn: async () => {
      if (user.role !== "admin") {
        const res = await base44.functions.invoke("linkCustomerUser", {});
        const link = res.data || res;
        if (!link.linked) {
          if (link.reason === "no_customer") return { not_linked: true };
          throw new Error(link.reason === "duplicate_email"
            ? "Your email matches multiple customer records. The shop needs to link your account."
            : "We couldn't finish linking your portal account. Please try again.");
        }
      }
      const res = await base44.functions.invoke("getPortalData", { customer_id: selectedCustomerId || undefined });
      if (res.data?.error) throw new Error("We couldn't load your portal. Please try again.");
      return res.data;
    },
    retry: false,
    enabled: !!user,
  });

  const customers = portalRes?.customers || [];
  const customer = portalRes?.data?.customer || null;
  const estimates = portalRes?.data?.estimates || [];
  const invoices = portalRes?.data?.invoices || [];
  const builds = portalRes?.data?.builds || [];
  const customerEngines = portalRes?.data?.engines || [];
  const credits = portalRes?.data?.credits || [];
  const legalDocs = portalRes?.data?.legalDocs || [];
  const currentDynoSheets = portalRes?.data?.dynoSheets || [];
  const refreshRequests = portalRes?.data?.refreshRequests || [];
  const platforms = portalRes?.data?.platforms || [];
  const specSheets = portalRes?.data?.specSheets || [];

  // Initialize profile form when customer data arrives
  useEffect(() => {
    if (customer) setProfileForm({ ...customer });
  }, [customer?.id]);

  const { data: settingsData = [] } = useQuery({
    queryKey: ["app-settings"],
    queryFn: async () => {
      const res = await base44Public.functions.invoke("getPublicSettings", {});
      return [res?.data?.settings || {}];
    },
    enabled: !!customer,
  });

  const portalLogo = resolveCompanyLogo(settingsData?.[0], 'light');

  // Build Book data (loaded on demand when printing) — fetched through the
  // ownership-checked getPortalBuildBook backend so the admin-only entities
  // (BuildTask, TeardownFinding, ComponentReplacement) are never read directly.
  const { data: bookData } = useQuery({
    queryKey: ["portal-build-book", printBookBuild?.id],
    queryFn: () =>
      base44.functions.invoke("getPortalBuildBook", { build_id: printBookBuild.id }).then((r) => r.data),
    enabled: !!printBookBuild?.id,
  });
  const bookJob = bookData?.job || null;

  const handlePrintBuildBook = (b) => {
    setPrintBookBuild(b);
    setTimeout(() => window.print(), 600);
  };

  const profileMutation = useMutation({
    mutationFn: /** @param {Record<string, any>} data */ (data) => base44.functions.invoke("updateCustomerProfile", data).then((r) => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["portal-data"] });
      setProfileOpen(false);
      toast.success("Profile updated");
    },
  });

  const refreshMutation = useMutation({
    mutationFn: /** @param {Record<string, any>} data */ (data) => base44.entities.RefreshRequest.create(data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["portal-data"] });
      setRefreshOpen(false);
      setRefreshMessage("");
      setRefreshBuild(null);
      toast.success("Refresh request submitted! We'll be in touch soon.");
    },
  });

  const handleRequestRefresh = (build) => {
    setRefreshBuild(build);
    setRefreshMessage("");
    setRefreshOpen(true);
  };

  const submitRefresh = () => {
    if (!refreshBuild) return;
    refreshMutation.mutate({
      customer_id: customer.id,
      build_id: refreshBuild.id,
      customer_name: `${customer.first_name} ${customer.last_name}`,
      build_serial: refreshBuild.engine_serial_number,
      message: refreshMessage,
      status: "pending",
      requested_date: new Date().toISOString().split("T")[0],
    });
  };

  const handlePrintBuildSheet = (build) => {
    flushSync(()=>setPrintBuild(build));
    if(!printCustomerDocument(buildPrintRef.current,"Elite Engine Development - Engine Build Sheet"))toast.error("Allow pop-ups to print the build sheet.");
    setPrintBuild(null);
  };

  // Tax year summary
  const billingInvoices = invoices.filter(i => i.status !== 'void' && !i.combined_parent_id);
  const currentYear = new Date().getFullYear();
  const yearlyInvoices = billingInvoices.filter(i => i.issue_date?.startsWith(String(currentYear)));
  const yearTotal = yearlyInvoices.reduce((s, i) => s + (Number(i.total) || 0), 0);
  const yearPaid = yearlyInvoices.reduce((s, i) => s + (Number(i.amount_paid) || 0), 0);

  const totalBalance = billingInvoices.reduce((s, i) => s + (Number(i.balance_due) || 0), 0);

  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 px-4">
        <Card className="w-full max-w-md border-0 shadow-lg">
          <CardContent className="p-8">
            <img
              src={portalLogo}
              alt="Elite Engine Development"
              className="h-14 mx-auto mb-6"
            />
            <h1 className="text-2xl font-bold text-slate-900 mb-1 text-center">Customer Portal</h1>
            <p className="text-slate-500 mb-6 text-center text-sm">
              View your engine builds, invoices, estimates, and inspection photos.
            </p>

            {/* Sign In */}
            <Button
              className="w-full bg-[#e20404] hover:bg-[#c00303] text-white mb-3"
              onClick={() => window.location.assign(portalSignInUrl)}
            >
              Already registered? Sign In
            </Button>

            {/* Activate */}
            <Button
              variant="outline"
              className="w-full border-[#e20404] text-[#e20404] hover:bg-red-50 mb-4"
              onClick={() => window.location.assign(portalActivateUrl)}
            >
              First time here? Activate Your Account
            </Button>

            {/* Forgot password */}
            <button
              className="w-full text-sm text-slate-500 hover:text-[#e20404] transition-colors mb-6"
              onClick={() => window.location.assign(portalForgotUrl)}
            >
              Forgot Password?
            </button>

            {/* Guidance */}
            <div className="border-t border-slate-100 pt-4 space-y-2">
              <p className="text-xs text-slate-500 text-center">
                <strong>Important:</strong> Use the email address on file with your customer record.
                Your portal access is linked to that email.
              </p>
              <p className="text-xs text-slate-400 text-center">
                New to the portal? Click <strong>Activate Your Account</strong>, then use your
                email address to sign up. You'll receive a verification code by email to confirm
                your address before signing in.
              </p>
              <p className="text-xs text-slate-400 text-center">
                Don't have portal access yet? Contact us and we'll send you an invitation.
              </p>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (portalLoading && !customer) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="w-8 h-8 border-4 border-slate-200 border-t-[#e20404] rounded-full animate-spin" />
      </div>
    );
  }

  if (portalError) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 px-4">
        <Card className="w-full max-w-md border-0 shadow-lg">
          <CardContent className="p-8 text-center space-y-4">
            <h2 className="text-xl font-bold text-slate-900">Portal connection needs attention</h2>
            <p className="text-slate-600">{portalError.message}</p>
            <Button onClick={() => retryPortal()}>Try Again</Button>
            <Button variant="outline" className="ml-2" onClick={signOutToPortal}>Sign Out</Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (portalRes?.not_linked && user?.role !== "admin") {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <Card className="w-full max-w-md border-0 shadow-lg">
          <CardContent className="p-8 text-center">
            <AlertTriangle className="w-12 h-12 text-amber-400 mx-auto mb-4" />
            <h2 className="text-xl font-bold text-slate-900 mb-2">No Account Found</h2>
            <p className="text-slate-500 mb-4">
              We couldn't find a customer account linked to <strong>{user.email}</strong>. Please contact us to set up your portal access.
            </p>
            <Button variant="outline" onClick={signOutToPortal}>Sign Out</Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (!selectedCustomerId && user?.role === "admin" && customers.length > 0) {
    return (
      <div className="min-h-screen bg-slate-50">
        <header className="bg-white border-b border-slate-200">
          <div className="max-w-5xl mx-auto px-4 md:px-6 py-4 flex items-center justify-between">
            <img
              src={portalLogo}
              alt="Elite Engine Development"
              className="h-8 md:h-10"
            />
            <span className="text-sm text-slate-500">Admin — Customer Portal Preview</span>
          </div>
        </header>
        <div className="max-w-5xl mx-auto px-4 md:px-6 py-8 md:py-12">
          <h2 className="text-xl font-bold text-slate-900 mb-2">Select a Customer to Preview</h2>
          <p className="text-slate-500 mb-6">As an admin, you can view the portal as any customer.</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {customers.sort((a, b) => a.last_name?.localeCompare(b.last_name)).map(c => (
              <button
                key={c.id}
                className="text-left bg-white border border-slate-200 rounded-xl p-4 hover:border-[#e20404] hover:shadow-sm transition-all"
                onClick={() => setSelectedCustomerId(c.id)}
              >
                <p className="font-semibold text-slate-900">{c.first_name} {c.last_name}</p>
                {c.company_name && <p className="text-sm text-slate-500">{c.company_name}</p>}
                <p className="text-xs text-slate-400 mt-1">{c.email}</p>
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Print-only build sheet */}
      {printBuild && (
        <div hidden><div ref={buildPrintRef}>
          <PrintableBuildSheet
            build={{
              ...printBuild,
              customer_name: printBuild.customer_name || (customer ? `${customer.first_name} ${customer.last_name}`.trim() : ""),
            }}
            platform={platforms.find(p => p.id === printBuild.platform_id)}
            specSheet={specSheets.find(s => s.id === printBuild.spec_sheet_id)}
          />
        </div></div>
      )}

      {/* Print-only invoice */}
      {printInvoice && detailInvoice && (
        <div className="hidden print:block">
          <PrintableInvoice
            invoice={detailInvoice}
            customer={customer}
            settings={settingsData?.[0]}
            customerEngine={customerEngines.find(e => e.id === detailInvoice.customer_engine_id)}
            platform={platforms.find(p => p.id === customerEngines.find(e => e.id === detailInvoice.customer_engine_id)?.platform_id)}
          />
        </div>
      )}

      {/* Print-only Build Book */}
      {printBookBuild && (
        <div className="hidden print:block">
          <PrintableBuildBook
            build={printBookBuild}
            platform={platforms.find(p => p.id === printBookBuild.platform_id)}
            specSheet={specSheets.find(s => s.id === printBookBuild.spec_sheet_id)}
            customer={customer}
            job={bookJob}
            tasks={bookData?.tasks || []}
            findings={(bookData?.findings || []).filter(f => f.status !== "declined" && f.status !== "canceled")}
            replacements={bookData?.replacements || []}
          />
        </div>
      )}

      {/* Header */}
      <header className="bg-white border-b border-slate-200 print:hidden">
        <div className="max-w-5xl mx-auto px-4 md:px-6 py-3 md:py-4 flex flex-wrap items-center justify-between gap-2">
          <img
            src={portalLogo}
            alt="Elite Engine Development"
            className="h-8 md:h-10"
          />
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            {user?.role !== "admin" && (
              <Button variant="ghost" size="sm" onClick={() => setPortalTab('account')}>
                <User className="w-4 h-4 mr-1" /> {customer.first_name} {customer.last_name}
              </Button>
            )}
            {user?.role === "admin" && (
              <Button variant="outline" size="sm" onClick={() => setSelectedCustomerId(null)}>
                <User className="w-4 h-4 mr-1" /> Switch Customer
              </Button>
            )}
            <Button variant="outline" size="sm" onClick={signOutToPortal}>
              <LogOut className="w-4 h-4 mr-1" /> Sign Out
            </Button>
          </div>
        </div>
      </header>

      <div className="max-w-5xl mx-auto px-4 md:px-6 py-6 md:py-8 print:hidden">
        {/* Welcome + Summary */}
        <div className="mb-8">
          <h1 className="text-2xl font-bold text-slate-900">Welcome back, {customer.first_name}!</h1>
          <p className="text-slate-500 mt-1">Your engine build & service history</p>
        </div>

        {user?.role !== 'admin' && !customer?.onboarding_profile_completed && portalSection !== 'account' && <div className="mb-6">{accountSetupOpen ? <AccountSetup customer={customer} engines={customerEngines} initialSection={accountSetupSection} onSaved={async () => { await qc.invalidateQueries({queryKey:['portal-data']}); }} onStartTour={()=>{setAccountSetupOpen(false);setTourFromOnboarding(true);setTourOpen(true);}} onClose={()=>{setAccountSetupOpen(false);setAccountSetupSection('contact');}} /> : <Card className="border-red-100"><CardContent className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"><div><p className="font-semibold">{accountContactComplete(customer) ? 'My Account' : 'Account setup'}</p><p className="text-sm text-slate-600">{accountContactComplete(customer) ? 'Review your profile and racing information whenever you like.' : 'Confirm your contact information. You can still use all estimates, approvals and payments.'}</p></div><Button onClick={()=>setAccountSetupOpen(true)}>{accountContactComplete(customer) ? 'Review profile' : 'Continue setup'}</Button></CardContent></Card>}</div>}
        {user?.role !== 'admin' && <div className="mb-4 flex justify-end"><Button variant="ghost" size="sm" onClick={()=>{setTourFromOnboarding(false);setTourOpen(v=>!v);}}>Portal tour</Button></div>}
        {user?.role !== 'admin' && tourOpen && <div className="mb-6"><PortalTour onNavigate={setPortalTab} onFinish={async()=>{try{const response=await base44.functions.invoke('updateCustomerProfile',{onboarding_tour_completed:true,onboarding_tour_skipped:false});if(response?.data?.error)throw Error(response.data.error);await qc.invalidateQueries({queryKey:['portal-data']});toast.success('Tour complete');if(tourFromOnboarding)showOnboardingSecurity();else setTourOpen(false);}catch{toast.error('Could not save tour progress');}}} onClose={async()=>{if(tourFromOnboarding){try{const response=await base44.functions.invoke('updateCustomerProfile',{onboarding_tour_skipped:true});if(response?.data?.error)throw Error(response.data.error);await qc.invalidateQueries({queryKey:['portal-data']});showOnboardingSecurity();}catch{toast.error('Could not save tour preference');}}else setTourOpen(false);}}/></div>}
        {portalSection === 'home' && <div data-tour="home-summary" className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-8">
          <Card className="border-0 shadow-sm bg-white">
            <CardContent className="p-5">
              <div className="flex items-center gap-3 mb-2">
                <div className="bg-blue-100 p-2 rounded-lg"><Receipt className="w-4 h-4 text-blue-600" /></div>
                <span className="text-sm text-slate-500">Total Invoiced</span>
              </div>
              <p className="text-2xl font-bold text-slate-900">
                ${billingInvoices.reduce((s, i) => s + (Number(i.total) || 0), 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </p>
            </CardContent>
          </Card>
          <Card className="border-0 shadow-sm bg-white">
            <CardContent className="p-5">
              <div className="flex items-center gap-3 mb-2">
                <div className="bg-emerald-100 p-2 rounded-lg"><CheckCircle className="w-4 h-4 text-emerald-600" /></div>
                <span className="text-sm text-slate-500">Total Paid</span>
              </div>
              <p className="text-2xl font-bold text-emerald-700">
                ${billingInvoices.reduce((s, i) => s + (Number(i.amount_paid) || 0), 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </p>
            </CardContent>
          </Card>
          <Card className={`border-0 shadow-sm ${totalBalance > 0 ? "bg-red-50" : "bg-white"}`}>
            <CardContent className="p-5">
              <div className="flex items-center gap-3 mb-2">
                <div className={`${totalBalance > 0 ? "bg-red-100" : "bg-slate-100"} p-2 rounded-lg`}>
                  <DollarSign className={`w-4 h-4 ${totalBalance > 0 ? "text-red-500" : "text-slate-500"}`} />
                </div>
                <span className="text-sm text-slate-500">Balance Due</span>
              </div>
              <p className={`text-2xl font-bold ${totalBalance > 0 ? "text-[#e20404]" : "text-slate-400"}`}>
                ${totalBalance.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </p>
            </CardContent>
          </Card>
        </div>}

        {portalSection === 'home' && <section className="mb-5 rounded-xl border border-slate-200 bg-white p-4 space-y-3">
          <h2 className="font-semibold text-slate-900">What would you like to do?</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <Button variant="outline" className="min-h-11 whitespace-normal" onClick={() => setPortalTab('estimates')}>Review Estimates</Button>
            <Button variant="outline" className="min-h-11 whitespace-normal" onClick={() => setPortalTab('findings')}>Review Findings & Approvals</Button>
            <Button className="min-h-11 whitespace-normal bg-[#e20404] hover:bg-red-700" onClick={() => setPortalTab('invoices')}>View & Pay Invoices</Button>
          </div>
        </section>}
        <div className="mb-5 grid grid-cols-2 sm:grid-cols-5 gap-1 rounded-xl border border-slate-200 bg-white p-1" aria-label="Portal navigation">
          <button data-tour="home" onClick={()=>goPortalSection('home')} className={`min-h-11 rounded-lg px-2 text-xs sm:text-sm font-semibold ${portalSection==='home'?'bg-slate-900 text-white':'text-slate-600 hover:bg-slate-50'}`}>Home</button>
          <button data-tour="engines" onClick={()=>goPortalSection('engines')} className={`min-h-11 rounded-lg px-2 text-xs sm:text-sm font-semibold ${portalSection==='engines'?'bg-slate-900 text-white':'text-slate-600 hover:bg-slate-50'}`}>My Engines</button>
          <button data-tour="documents" onClick={()=>goPortalSection('documents')} className={`min-h-11 rounded-lg px-2 text-xs sm:text-sm font-semibold ${portalSection==='documents'?'bg-slate-900 text-white':'text-slate-600 hover:bg-slate-50'}`}>Documents & Payments</button>
          <button onClick={()=>goPortalSection('website-orders')} className={`min-h-11 rounded-lg px-2 text-xs sm:text-sm font-semibold ${portalSection==='website-orders'?'bg-slate-900 text-white':'text-slate-600 hover:bg-slate-50'}`}>Store Orders</button>
          <button data-tour="account" onClick={()=>goPortalSection('account')} className={`min-h-11 rounded-lg px-2 text-xs sm:text-sm font-semibold ${portalSection==='account'?'bg-slate-900 text-white':'text-slate-600 hover:bg-slate-50'}`}>Account</button>
        </div>
        {portalSection === 'engines' && <div className="mb-4 flex gap-2"><Button size="sm" variant={portalTab==='engines'?'default':'outline'} onClick={()=>setPortalTab('engines')}>Engines</Button><Button size="sm" variant={portalTab==='builds'?'default':'outline'} onClick={()=>setPortalTab('builds')}>Build History</Button></div>}
        {portalSection === 'documents' && <div className="mb-4 flex gap-2 overflow-x-auto pb-1"><Button size="sm" variant={portalTab==='invoices'?'default':'outline'} onClick={()=>setPortalTab('invoices')}>Invoices</Button><Button size="sm" variant={portalTab==='estimates'?'default':'outline'} onClick={()=>setPortalTab('estimates')}>Estimates</Button><Button size="sm" variant={portalTab==='findings'?'default':'outline'} onClick={()=>setPortalTab('findings')}>Findings</Button><Button size="sm" variant={portalTab==='credits'?'default':'outline'} onClick={()=>setPortalTab('credits')}>Credits</Button><Button size="sm" variant={portalTab==='tax'?'default':'outline'} onClick={()=>setPortalTab('tax')}>Tax</Button></div>}
        <Tabs value={portalTab} onValueChange={setPortalTab}>
          <TabsContent value="home" className="mt-0">
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <h2 className="font-bold text-slate-900">Your Elite portal</h2>
              <p className="mt-1 text-sm text-slate-600">Use Home for what needs attention. My Engines keeps engine and build history together. Documents & Payments contains approvals, estimates, findings, invoices, credits and tax records.</p>
            </div>
          </TabsContent>

          <TabsContent value="website-orders" className="mt-0"><PortalWebsiteOrders /></TabsContent>

          {/* ─── My Engines ─── */}
          <TabsContent value="engines">
            {customerEngines.length === 0 ? (
              <div className="text-center py-16 text-slate-400">
                <Cpu className="w-10 h-10 mx-auto mb-3 opacity-40" />
                <p>No engines registered</p>
              </div>
            ) : (
              <div className="space-y-4">
                {customerEngines.map(engine => {
                  const platform = platforms.find(p => p.id === engine.platform_id);
                  const engineLegalDocs = legalDocs.filter(d => d.customer_engine_id === engine.id && d.status !== "void");
                  const engineBuilds = builds
                    .filter(b => b.engine_serial_number === engine.engine_serial_number)
                    .sort((a, b) => new Date(b.created_date || 0).getTime() - new Date(a.created_date || 0).getTime());
                  const engineInvoices = invoices.filter(inv =>
                    engineBuilds.some(b => b.id === inv.build_id) ||
                    inv.customer_engine_id === engine.id
                  );
                  return (
                    <Card key={engine.id} className="border-0 shadow-sm bg-white">
                      <CardContent className="p-5">
                        <div className="flex items-start justify-between mb-4">
                          <div>
                            <div className="flex items-center gap-2 mb-1">
                              <span className="font-mono font-bold text-[#e20404] text-lg">{engine.eed_id}</span>
                              <span className="text-slate-600">{engine.engine_serial_number}</span>
                            </div>
                            <p className="text-sm text-slate-500">
                              {platform ? `${platform.manufacturer} ${platform.name}` : ""}
                              {platform?.year_range_start ? ` (${platform.year_range_start}${platform.year_range_end ? `–${platform.year_range_end}` : "+"})` : ""}
                            </p>
                          </div>
                        </div>

                        {/* Builds for this engine - show build sheet only */}
                        {engineBuilds.length > 0 && (
                          <div className="border-t border-slate-100 pt-4 mb-4">
                            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">Build History</p>
                            <div className="space-y-2">
                              {engineBuilds.map(b => {
                                const progress = BUILD_PROGRESS[b.status] || 0;
                                const isActive = !["complete", "shipped"].includes(b.status);
                                return (
                                  <div key={b.id} className="bg-slate-50 rounded-lg p-3">
                                    <div className="flex items-center justify-between mb-2">
                                      <div>
                                        <span className="text-sm font-medium">{b.build_number || b.engine_serial_number}</span>
                                        <span className={`ml-2 text-xs px-2 py-0.5 rounded-full ${STATUS_COLORS[b.status] || "bg-slate-100 text-slate-600"}`}>
                                          {b.status?.replace("_", " ")}
                                        </span>
                                        {b.completion_date && <span className="ml-2 text-xs text-slate-400">{b.completion_date}</span>}
                                      </div>
                                      <Button
                                        size="sm"
                                        variant="outline"
                                        className="h-7 text-xs"
                                        onClick={() => handlePrintBuildSheet(b)}
                                      >
                                        <Download className="w-3 h-3 mr-1" /> Build Sheet
                                      </Button>
                                    </div>
                                    {isActive && (
                                      <div>
                                        <div className="h-1.5 bg-slate-200 rounded-full overflow-hidden">
                                          <div className="h-full bg-[#e20404] rounded-full" style={{ width: `${progress}%` }} />
                                        </div>
                                      </div>
                                    )}
                                    {(b.max_rpm || b.oil_recommendation || b.refresh_interval) && (
                                      <div className="mt-2 grid grid-cols-3 gap-2">
                                        {b.max_rpm && <div><p className="text-xs text-slate-400">Max RPM</p><p className="text-xs font-semibold">{b.max_rpm.toLocaleString()}</p></div>}
                                        {b.oil_recommendation && <div><p className="text-xs text-slate-400">Oil</p><p className="text-xs font-semibold">{b.oil_recommendation}</p></div>}
                                        {b.refresh_interval && <div><p className="text-xs text-slate-400">Refresh At</p><p className="text-xs font-semibold">{b.refresh_interval}</p></div>}
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}

                        {/* Legal Documents */}
                        {engineLegalDocs.length > 0 && (
                          <div className="border-t border-slate-100 pt-4 mb-4 space-y-2">
                            {engineLegalDocs.map(d => <PortalLegalDocument key={d.id} doc={d} onSigned={() => qc.invalidateQueries({ queryKey: ["portal-data"] })} />)}
                          </div>
                        )}

                        {/* Linked invoices */}
                        {engineInvoices.length > 0 && (
                          <div className="border-t border-slate-100 pt-4">
                            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">Invoices for this Engine</p>
                            <div className="space-y-1">
                              {engineInvoices.map(inv => {
                                const invLegalDocs = legalDocs.filter(d => d.invoice_id === inv.id && d.status !== "void");
                                return (
                                  <div key={inv.id}>
                                    <div className="flex flex-wrap gap-2 items-center justify-between bg-slate-50 rounded-lg px-3 py-2">
                                      <div>
                                        <span className="text-sm font-medium">{inv.invoice_number}</span>
                                        <span className="ml-2 text-xs text-slate-500">{inv.issue_date} · ${Number(inv.total || 0).toFixed(2)}</span>
                                      </div>
                                      <div className="flex flex-wrap items-center gap-2"><Badge className={`text-xs border-0 capitalize ${STATUS_COLORS[inv.status] || "bg-slate-100 text-slate-600"}`}>{inv.status}</Badge><Button variant="outline" size="sm" className="min-h-11" onClick={() => openDocument('invoice', inv.id)}>View / Pay</Button></div>
                                    </div>
                                    {invLegalDocs.length > 0 && <div className="mt-1 space-y-2">{invLegalDocs.map(d => <PortalLegalDocument key={d.id} doc={d} onSigned={() => qc.invalidateQueries({ queryKey: ["portal-data"] })} />)}</div>}
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            )}
          </TabsContent>

          {/* ─── Builds ─── */}
          <TabsContent value="builds">
            {builds.length === 0 ? (
              <div className="text-center py-16 text-slate-400">
                <Wrench className="w-10 h-10 mx-auto mb-3 opacity-40" />
                <p>No engine builds on record</p>
              </div>
            ) : (
              <div className="space-y-4">
                {builds.map(b => {
                  const platform = platforms.find(p => p.id === b.platform_id);
                  const progress = BUILD_PROGRESS[b.status] || 0;
                  const isActive = !["complete", "shipped"].includes(b.status);
                  const existingRequest = refreshRequests.find(r => r.build_id === b.id && r.status === "pending");
                  return (
                    <Card key={b.id} className="border-0 shadow-sm bg-white">
                      <CardContent className="p-5">
                        <div className="flex items-start justify-between mb-3">
                          <div>
                            <div className="flex items-center gap-2 mb-1">
                              <p className="font-bold text-slate-900">{b.engine_serial_number}</p>
                              <Badge className={`text-xs border-0 capitalize ${STATUS_COLORS[b.status] || "bg-slate-100 text-slate-600"}`}>
                                {b.status?.replace("_", " ")}
                              </Badge>
                            </div>
                            <p className="text-sm text-slate-500">
                              {platform ? `${platform.manufacturer} ${platform.name}` : ""}
                              {b.application ? ` · ${b.application}` : ""}
                              {b.build_number ? ` · Jobcard: ${b.build_number}` : ""}
                            </p>
                          </div>
                          <div className="flex gap-2 flex-wrap">
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => setProgressBuild(b)}
                            >
                              <ClipboardList className="w-3.5 h-3.5 mr-1" /> View Progress
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => handlePrintBuildSheet(b)}
                            >
                              <Download className="w-3.5 h-3.5 mr-1" /> Build Sheet
                            </Button>
                            {(b.status === "complete" || b.status === "shipped") && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => handlePrintBuildBook(b)}
                              >
                                <BookOpen className="w-3.5 h-3.5 mr-1" /> Build Book
                              </Button>
                            )}
                            {(b.status === "complete" || b.status === "shipped") && (
                              existingRequest ? (
                                <Button size="sm" variant="outline" disabled className="text-amber-600 border-amber-200">
                                  <Clock className="w-3.5 h-3.5 mr-1" /> Request Pending
                                </Button>
                              ) : (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="border-[#e20404] text-[#e20404] hover:bg-red-50"
                                  onClick={() => handleRequestRefresh(b)}
                                >
                                  <RefreshCw className="w-3.5 h-3.5 mr-1" /> Request Refresh
                                </Button>
                              )
                            )}
                          </div>
                        </div>

                        {/* Progress bar for active builds */}
                        {isActive && (
                          <div className="mt-3">
                            <div className="flex justify-between text-xs text-slate-400 mb-1">
                              <span>Build Progress</span>
                              <span>{progress}%</span>
                            </div>
                            <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                              <div
                                className="h-full bg-[#e20404] rounded-full transition-all"
                                style={{ width: `${progress}%` }}
                              />
                            </div>
                            <div className="flex justify-between text-xs text-slate-300 mt-1">
                              {["Queued", "In Progress", "Assembly", "Testing", "Complete"].map(s => (
                                <span key={s}>{s}</span>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Key specs */}
                        {(b.max_rpm || b.oil_recommendation || b.refresh_interval) && (
                          <div className="mt-3 pt-3 border-t border-slate-100 grid grid-cols-3 gap-3">
                            {b.max_rpm && (
                              <div>
                                <p className="text-xs text-slate-400">Max RPM</p>
                                <p className="text-sm font-semibold">{b.max_rpm?.toLocaleString()}</p>
                              </div>
                            )}
                            {b.oil_recommendation && (
                              <div>
                                <p className="text-xs text-slate-400">Recommended Oil</p>
                                <p className="text-sm font-semibold">{b.oil_recommendation}</p>
                              </div>
                            )}
                            {b.refresh_interval && (
                              <div>
                                <p className="text-xs text-slate-400">Refresh Interval</p>
                                <p className="text-sm font-semibold">{b.refresh_interval}</p>
                              </div>
                            )}
                          </div>
                        )}

                        <PortalDynoSheet
                          buildId={b.id}
                          currentSheet={currentDynoSheets.find((s) => s.build_id === b.id)}
                          onUploaded={() => qc.invalidateQueries({ queryKey: ["portal-data"] })}
                        />
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            )}
          </TabsContent>

          {/* ─── Invoices ─── */}
          <TabsContent value="invoices">
            {invoices.length === 0 ? (
              <div className="text-center py-16 text-slate-400">
                <Receipt className="w-10 h-10 mx-auto mb-3 opacity-40" />
                <p>No invoices on record</p>
              </div>
            ) : (
              <div className="space-y-3">
                {invoices.map(inv => {
                  const invLegalDocs = legalDocs.filter(d => d.invoice_id === inv.id && d.status !== "void");
                  return (
                    <div key={inv.id} className="bg-white rounded-xl border border-slate-100 p-4 shadow-sm">
                      <div className="flex flex-wrap gap-3 items-start justify-between">
                        <div className="min-w-0 flex-1 break-words">
                          <div className="flex items-center gap-2">
                            <p className="font-semibold text-slate-900">{inv.invoice_number}</p>
                            {inv.is_legacy && <Badge className="bg-slate-100 text-slate-500 border-0 text-xs">Legacy</Badge>}
                          </div>
                          <p className="text-sm text-slate-500">
                            {inv.issue_date} · Total: <strong>${Number(inv.total || 0).toFixed(2)}</strong>
                            {inv.amount_paid > 0 && <span className="text-emerald-600 ml-2">· Paid: ${Number(inv.amount_paid).toFixed(2)}</span>}
                            {Number(inv.balance_due) > 0 && <span className="text-[#e20404] ml-2">· Due: ${Number(inv.balance_due).toFixed(2)}</span>}
                          </p>
                          {/* Payment history */}
                          {(inv.payments || []).length > 0 && (
                            <div className="mt-2 space-y-1">
                              {inv.payments.map((p, i) => (
                                <span key={i} className="text-xs bg-emerald-50 text-emerald-700 rounded px-2 py-0.5 mr-1">
                                  ${Number(p.amount).toFixed(2)} {p.method} {p.date}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          <Button size="sm" variant="outline" className="min-h-11" onClick={() => openDocument('invoice', inv.id)}>
                            <FileText className="w-3.5 h-3.5 mr-1" /> View / Pay
                          </Button>
                          {inv.legacy_pdf_url && (
                            <a href={inv.legacy_pdf_url} target="_blank" rel="noopener noreferrer">
                              <Button size="sm" variant="outline"><Download className="w-3.5 h-3.5 mr-1" /> PDF</Button>
                            </a>
                          )}
                          <Badge className={`text-xs border-0 capitalize ${STATUS_COLORS[inv.status] || "bg-slate-100 text-slate-600"}`}>
                            {inv.status}
                          </Badge>
                        </div>
                      </div>
                      {invLegalDocs.length > 0 && <div className="mt-3 space-y-2">{invLegalDocs.map(d => <PortalLegalDocument key={d.id} doc={d} onSigned={() => qc.invalidateQueries({ queryKey: ["portal-data"] })} />)}</div>}
                    </div>
                  );
                })}
              </div>
            )}
          </TabsContent>

          {/* ─── Estimates ─── */}
          <TabsContent value="estimates">
            {estimates.length === 0 ? (
              <div className="text-center py-16 text-slate-400">
                <ClipboardList className="w-10 h-10 mx-auto mb-3 opacity-40" />
                <p>No estimates on record</p>
              </div>
            ) : (
              <div className="space-y-3">
                {estimates.map(est => (
                  <div key={est.id} className="bg-white rounded-xl border border-slate-100 p-4 flex flex-wrap gap-3 items-start justify-between shadow-sm">
                    <div className="min-w-0 flex-1 break-words">
                      <p className="font-semibold text-slate-900">{est.estimate_number}</p>
                      <p className="text-sm text-slate-500">
                        {est.issue_date} · ${Number(est.total || 0).toFixed(2)}
                        {est.is_engine_build && <span className="ml-2 text-purple-600">· Engine Build</span>}
                        {est.expiry_date && <span className="ml-2">· Expires: {est.expiry_date}</span>}
                      </p>
                      {/* Line items summary */}
                      {(est.line_items || []).filter(l => l.item_name).slice(0, 3).map((l, i) => (
                        <p key={i} className="text-xs text-slate-400 mt-1">
                          {l.item_name} × {l.quantity} — ${Number(l.total || 0).toFixed(2)}
                        </p>
                      ))}
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-2">
                      <Badge className={`text-xs border-0 capitalize ${STATUS_COLORS[est.status] || "bg-slate-100 text-slate-600"}`}>{est.status}</Badge>
                      <Button className="min-h-11" onClick={() => openDocument('estimate', est.id)}>{est.status === 'sent' ? 'Review & Approve' : 'View Estimate'}</Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </TabsContent>

          {/* ─── Findings (inspection photos & approvals) ─── */}
          <TabsContent value="findings">
            <PortalFindingsSection customer={customer} />
          </TabsContent>

          {/* ─── Credits ─── */}
          <TabsContent value="credits">
            {(() => {
              const today = new Date().toISOString().split("T")[0];
              const sorted = [...credits].sort((a, b) => new Date(b.date || b.created_date || 0).getTime() - new Date(a.date || a.created_date || 0).getTime());
              const activeCredits = sorted.filter(c => c.status === "active" && (!c.expires_on || c.expires_on >= today));
              const expiredCredits = sorted.filter(c => c.expires_on && c.expires_on < today);
              const available = activeCredits.reduce((s, c) => s + (c.amount || 0), 0);
              const totalEarned = sorted.filter(c => c.amount > 0 && c.status !== "pending").reduce((s, c) => s + c.amount, 0);
              const pendingCredits = sorted.filter(c => c.amount > 0 && c.status === "pending").reduce((s, c) => s + c.amount, 0);
              const totalRedeemed = sorted.filter(c => c.amount < 0).reduce((s, c) => s + Math.abs(c.amount), 0);
              const expiredValue = expiredCredits.filter(c => c.amount > 0).reduce((s, c) => s + c.amount, 0);
              const TYPE_STYLES = { performance: "bg-amber-100 text-amber-700", referral: "bg-violet-100 text-violet-700", manual: "bg-slate-100 text-slate-600", redemption: "bg-red-100 text-red-700", other: "bg-slate-100 text-slate-600" };
              const TYPE_LABELS = { performance: "Performance", referral: "Referral", manual: "Manual", redemption: "Redemption", other: "Other" };
              return (
                <div className="space-y-4">
                  <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 flex items-start gap-3">
                    <AlertTriangle className="w-5 h-5 text-amber-500 mt-0.5 flex-shrink-0" />
                    <div>
                      <p className="text-sm font-semibold text-amber-800">Credits expire December 31</p>
                      <p className="text-xs text-amber-700 mt-0.5">Performance and referral credits expire at the end of each calendar year (Dec 31). Redeem them toward engine builds before they expire!</p>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                    <Card className="border-0 shadow-sm bg-white">
                      <CardContent className="p-5">
                        <div className="flex items-center gap-3 mb-2">
                          <div className="bg-violet-100 p-2 rounded-lg"><Award className="w-4 h-4 text-violet-600" /></div>
                          <span className="text-sm text-slate-500">Available Balance</span>
                        </div>
                        <p className="text-2xl font-bold text-violet-700">${available.toFixed(2)}</p>
                      </CardContent>
                    </Card>
                    <Card className="border-0 shadow-sm bg-white">
                      <CardContent className="p-5">
                        <div className="flex items-center gap-3 mb-2">
                          <div className="bg-emerald-100 p-2 rounded-lg"><TrendingUp className="w-4 h-4 text-emerald-600" /></div>
                          <span className="text-sm text-slate-500">Total Earned</span>
                        </div>
                        <p className="text-2xl font-bold text-slate-900">${totalEarned.toFixed(2)}</p>
                      </CardContent>
                    </Card>
                    <Card className="border-0 shadow-sm bg-white">
                      <CardContent className="p-5">
                        <div className="flex items-center gap-3 mb-2">
                          <div className="bg-red-100 p-2 rounded-lg"><TrendingDown className="w-4 h-4 text-red-600" /></div>
                          <span className="text-sm text-slate-500">Redeemed</span>
                        </div>
                        <p className="text-2xl font-bold text-slate-900">${totalRedeemed.toFixed(2)}</p>
                      </CardContent>
                    </Card>
                    <Card className="border-0 shadow-sm bg-white">
                      <CardContent className="p-5">
                        <div className="flex items-center gap-3 mb-2">
                          <div className="bg-amber-100 p-2 rounded-lg"><Clock className="w-4 h-4 text-amber-700" /></div>
                          <span className="text-sm text-slate-500">Pending Referral</span>
                        </div>
                        <p className="text-2xl font-bold text-amber-700">${pendingCredits.toFixed(2)}</p>
                      </CardContent>
                    </Card>
                  </div>

                  {expiredValue > 0 && (
                    <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-sm text-slate-500">
                      ${expiredValue.toFixed(2)} in credits expired on Dec 31.
                    </div>
                  )}

                  {sorted.length === 0 ? (
                    <div className="text-center py-16 text-slate-400">
                      <Award className="w-10 h-10 mx-auto mb-3 opacity-40" />
                      <p>No credits yet</p>
                    </div>
                  ) : (
                    <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                      <table className="w-full text-sm">
                        <thead className="bg-slate-50 border-b border-slate-200">
                          <tr>
                            <th className="text-left px-4 py-3 font-medium text-slate-600">Date</th>
                            <th className="text-left px-4 py-3 font-medium text-slate-600">Type</th>
                            <th className="text-left px-4 py-3 font-medium text-slate-600">Description / Reason</th>
                            <th className="text-right px-4 py-3 font-medium text-slate-600">Amount</th>
                            <th className="text-left px-4 py-3 font-medium text-slate-600">Expires</th>
                          </tr>
                        </thead>
                        <tbody>
                          {sorted.map(c => {
                            const isExpired = c.expires_on && c.expires_on < today;
                            return (
                              <tr key={c.id} className="border-b border-slate-100">
                                <td className="px-4 py-3 text-slate-500 text-xs">{c.date ? new Date(c.date).toLocaleDateString() : "—"}</td>
                                <td className="px-4 py-3"><Badge className={`${TYPE_STYLES[c.type] || TYPE_STYLES.other} border-0`}>{TYPE_LABELS[c.type] || c.type}</Badge></td>
                                <td className="px-4 py-3 text-slate-600">
                                  {c.subtype && <span className="font-medium text-slate-700">{c.subtype}</span>}
                                  {c.description && <span className="text-slate-500 text-xs block">{c.description}</span>}
                                  {c.status === "pending" && <span className="text-amber-700 text-xs block font-medium">Pending until the referred customer's first engine-build payment</span>}
                                </td>
                                <td className={`px-4 py-3 text-right font-bold ${c.amount >= 0 ? "text-emerald-600" : "text-red-600"}`}>{c.amount >= 0 ? "+" : "−"}${Math.abs(c.amount).toFixed(2)}</td>
                                <td className="px-4 py-3 text-xs">
                                  {c.expires_on ? (
                                    <span className={isExpired ? "text-red-500" : "text-slate-500"}>
                                      {new Date(c.expires_on).toLocaleDateString()}{isExpired && " (Expired)"}
                                    </span>
                                  ) : <span className="text-slate-300">—</span>}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              );
            })()}
          </TabsContent>

          {/* ─── Tax Statement ─── */}
          <TabsContent value="tax">
            <Card className="border-0 shadow-sm bg-white">
              <CardHeader>
                <div className="flex items-center justify-between">
                  <CardTitle className="text-base flex items-center gap-2">
                    <FileText className="w-4 h-4" /> {currentYear} Tax Statement
                  </CardTitle>
                  <Button size="sm" variant="outline" onClick={() => window.print()}>
                    <Download className="w-3.5 h-3.5 mr-1" /> Download / Print
                  </Button>
                </div>
              </CardHeader>
              <CardContent>
                <div className="border border-slate-200 rounded-lg p-6">
                  <div className="flex justify-between items-start mb-6">
                    <div>
                      <img
                        src={portalLogo}
                        alt="Elite Engine Development"
                        className="h-10 mb-2"
                      />
                      <p className="text-xs text-slate-500">Elite Engine Development</p>
                    </div>
                    <div className="text-right">
                      <p className="text-xs text-slate-500">Statement Period</p>
                      <p className="font-semibold">Jan 1 – Dec 31, {currentYear}</p>
                    </div>
                  </div>
                  <div className="mb-4">
                    <p className="text-sm font-semibold text-slate-700">Customer</p>
                    <p className="text-slate-900">{customer.first_name} {customer.last_name}</p>
                    {customer.company_name && <p className="text-slate-500 text-sm">{customer.company_name}</p>}
                    {customer.email && <p className="text-slate-500 text-sm">{customer.email}</p>}
                  </div>
                  <table className="w-full text-sm mb-4">
                    <thead>
                      <tr className="border-b border-slate-200">
                        <th className="text-left py-2 font-medium text-slate-600">Invoice #</th>
                        <th className="text-left py-2 font-medium text-slate-600">Date</th>
                        <th className="text-right py-2 font-medium text-slate-600">Amount</th>
                        <th className="text-right py-2 font-medium text-slate-600">Paid</th>
                      </tr>
                    </thead>
                    <tbody>
                      {yearlyInvoices.map(inv => (
                        <tr key={inv.id} className="border-b border-slate-100">
                          <td className="py-2">{inv.invoice_number}</td>
                          <td className="py-2 text-slate-500">{inv.issue_date}</td>
                          <td className="py-2 text-right">${Number(inv.total || 0).toFixed(2)}</td>
                          <td className="py-2 text-right text-emerald-600">${Number(inv.amount_paid || 0).toFixed(2)}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="border-t-2 border-slate-300 font-bold">
                        <td className="py-2" colSpan={2}>Total</td>
                        <td className="py-2 text-right">${yearTotal.toFixed(2)}</td>
                        <td className="py-2 text-right text-emerald-600">${yearPaid.toFixed(2)}</td>
                      </tr>
                    </tfoot>
                  </table>
                  <p className="text-xs text-slate-400">This statement is for informational purposes only. Please consult your tax professional.</p>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="account" className="mt-0">
            <div className="space-y-4">
              <section className="rounded-xl border border-slate-200 bg-white p-4" data-tour="account-profile">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3"><div><h2 className="font-bold text-slate-900">Account details</h2><p className="text-sm text-slate-600">Contact information, notification preferences and account security.</p></div><Button onClick={()=>{setAccountSetupSection('contact');setAccountSetupOpen(v=>!v);setGarageOpen(false);}}>{accountSetupOpen?'Hide details':'Edit account'}</Button></div>
                {accountSetupOpen && <div className="mt-4"><AccountSetup customer={customer} engines={customerEngines} initialSection={accountSetupSection} onSaved={async()=>{await qc.invalidateQueries({queryKey:['portal-data']});}} onStartTour={()=>{setTourFromOnboarding(false);setTourOpen(true);}} onClose={()=>setAccountSetupOpen(false)}/></div>}
              </section>
              <section className="rounded-xl border border-slate-200 bg-white p-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3"><div><h2 className="font-bold text-slate-900">Cars & drivers</h2><p className="text-sm text-slate-600">Manage chassis, drivers and which engine is associated with each car.</p></div><Button variant="outline" onClick={()=>{setGarageOpen(v=>!v);setAccountSetupOpen(false);}}>{garageOpen?'Hide garage':'Manage garage'}</Button></div>
                {garageOpen && <div className="mt-4"><RacingGarage customerId={customer.id} engines={customerEngines} onChange={()=>qc.invalidateQueries({queryKey:['portal-data']})}/></div>}
              </section>
              {user?.role !== 'admin' && <section className="rounded-xl border border-slate-200 bg-white p-4"><h2 className="font-bold text-slate-900 mb-3">Payment settings</h2><CardOnFileSettings/></section>}
            </div>
          </TabsContent>
        </Tabs>
      </div>

      {portalDocument && <PortalDocumentDialog key={`${portalDocument.type}:${portalDocument.id}`} selection={portalDocument} customerId={customer?.id} onClose={closeDocument} onOpen={openDocument} onPrintable={doc => { closeDocument(); setDetailInvoice(doc); setPrintInvoice(false); }} />}

      {/* Edit Profile Dialog */}
      <Dialog open={profileOpen} onOpenChange={setProfileOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Edit Profile</DialogTitle>
          </DialogHeader>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 py-2">
            <div><Label>First Name</Label><Input value={profileForm.first_name || ""} onChange={e => setProfileForm({ ...profileForm, first_name: e.target.value })} /></div>
            <div><Label>Last Name</Label><Input value={profileForm.last_name || ""} onChange={e => setProfileForm({ ...profileForm, last_name: e.target.value })} /></div>
            <div className="sm:col-span-2"><Label>Email Address (verified account)</Label><Input type="email" value={profileForm.email || ""} readOnly aria-describedby="portal-email-help" /><p id="portal-email-help" className="text-xs text-slate-500 mt-1">For your security, email changes require verified account assistance from the shop.</p></div>
            <div><Label>Phone</Label><Input value={profileForm.phone || ""} onChange={e => setProfileForm({ ...profileForm, phone: e.target.value })} /></div>
            <div><Label>Company</Label><Input value={profileForm.company_name || ""} onChange={e => setProfileForm({ ...profileForm, company_name: e.target.value })} /></div>
            <div className="sm:col-span-2"><Label>Address</Label><Input value={profileForm.address_line1 || ""} onChange={e => setProfileForm({ ...profileForm, address_line1: e.target.value })} /></div>
            <div><Label>City</Label><Input value={profileForm.city || ""} onChange={e => setProfileForm({ ...profileForm, city: e.target.value })} /></div>
            <div className="grid grid-cols-2 gap-2">
              <div><Label>State</Label><Input value={profileForm.state || ""} onChange={e => setProfileForm({ ...profileForm, state: e.target.value })} /></div>
              <div><Label>ZIP</Label><Input value={profileForm.zip || ""} onChange={e => setProfileForm({ ...profileForm, zip: e.target.value })} /></div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setProfileOpen(false)}>Cancel</Button>
            <Button className="bg-[#e20404] hover:bg-[#c00303] text-white" onClick={() => { const { email, ...fields } = profileForm; profileMutation.mutate(fields); }} disabled={profileMutation.isPending}>
              {profileMutation.isPending ? "Saving..." : "Save Changes"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Invoice Detail Dialog */}
      <Dialog open={!!detailInvoice && !printInvoice} onOpenChange={(o) => !o && setDetailInvoice(null)}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center justify-between">
              <span>Invoice {detailInvoice?.invoice_number}</span>
              <Button size="sm" variant="outline" onClick={handlePrintInvoice}>
                <Download className="w-3.5 h-3.5 mr-1" /> Print
              </Button>
            </DialogTitle>
          </DialogHeader>
          {detailInvoice && (
            <div className="py-2">
              {detailInvoice.is_legacy ? (
                detailInvoice.legacy_pdf_url ? (
                  <iframe
                    ref={invoicePdfRef}
                    src={detailInvoice.legacy_pdf_url}
                    title={`Invoice ${detailInvoice.invoice_number}`}
                    className="w-full h-[70vh] border border-slate-200 rounded-lg"
                  />
                ) : (
                  <div className="py-16 text-center text-slate-400">
                    <FileText className="w-10 h-10 mx-auto mb-3 opacity-40" />
                    <p>No PDF attached to this legacy invoice.</p>
                  </div>
                )
              ) : (
                <PrintableInvoice
                  invoice={detailInvoice}
                  customer={customer}
                  settings={settingsData?.[0]}
                  customerEngine={customerEngines.find(e => e.id === detailInvoice.customer_engine_id)}
                  platform={platforms.find(p => p.id === customerEngines.find(e => e.id === detailInvoice.customer_engine_id)?.platform_id)}
                />
              )}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setDetailInvoice(null)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Refresh Request Dialog */}
      <Dialog open={refreshOpen} onOpenChange={setRefreshOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <RefreshCw className="w-5 h-5 text-[#e20404]" /> Request Engine Refresh
            </DialogTitle>
          </DialogHeader>
          <div className="py-2 space-y-4">
            {refreshBuild && (
              <div className="bg-slate-50 rounded-lg p-3">
                <p className="text-sm font-semibold text-slate-700">{refreshBuild.engine_serial_number}</p>
                <p className="text-xs text-slate-500">{refreshBuild.application || ""}</p>
              </div>
            )}
            <div>
              <Label>Tell us about your engine's current condition (optional)</Label>
              <Textarea
                value={refreshMessage}
                onChange={e => setRefreshMessage(e.target.value)}
                rows={4}
                placeholder="e.g. Completed 20 race hours, noticed slight oil consumption, looking to refresh for next season..."
                className="mt-1"
              />
            </div>
            <p className="text-xs text-slate-400">We'll review your request and reach out with an estimate for the refresh service.</p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRefreshOpen(false)}>Cancel</Button>
            <Button className="bg-[#e20404] hover:bg-[#c00303] text-white" onClick={submitRefresh} disabled={refreshMutation.isPending}>
              {refreshMutation.isPending ? "Submitting..." : "Submit Request"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Build Progress Modal */}
      {progressBuild && (
        <BuildProgressModal
          build={progressBuild}
          platform={platforms.find(p => p.id === progressBuild.platform_id)}
          onClose={() => setProgressBuild(null)}
        />
      )}
    </div>
  );
}
