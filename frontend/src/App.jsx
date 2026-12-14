import React, { useState, useCallback, useEffect, lazy, Suspense, startTransition } from 'react';
import { LazyMotion, MotionConfig, AnimatePresence, domAnimation, m } from 'motion/react';
import { api, getToken, setToken } from './api/client.js';
import PractoLogo from './components/PractoLogo.jsx';
import NotificationBell from './components/NotificationBell.jsx';
import ErrorBoundary from './components/ErrorBoundary.jsx';
import LoginPage from './pages/LoginPage.jsx';
import GlobalAiAssistant from './components/GlobalAiAssistant.jsx';
import EnterpriseIcon from './components/EnterpriseIcon.jsx';
import { PageTransition, ModuleSkeleton, SPRINGS } from './components/MotionPrimitives.jsx';

const DashboardPage = lazy(() => import('./pages/DashboardPage.jsx'));
const LeadScraperPage = lazy(() => import('./pages/LeadScraperPage.jsx'));
const LeadsPage = lazy(() => import('./pages/LeadsPage.jsx'));
const AutopilotPage = lazy(() => import('./pages/AutopilotPage.jsx'));
const ProposalSuitePage = lazy(() => import('./pages/ProposalSuitePage.jsx'));
const CustomProposalStudioPage = lazy(() => import('./pages/CustomProposalStudioPage.jsx'));
const ReachInventoryPage = lazy(() => import('./pages/ReachInventoryPage.jsx'));
const ReachAlertsPage = lazy(() => import('./pages/ReachAlertsPage.jsx'));
const OrderWiseStatusPage = lazy(() => import('./pages/OrderWiseStatusPage.jsx'));
const RoiOverallPage = lazy(() => import('./pages/RoiOverallPage.jsx'));
const SlotHistoryCheckPage = lazy(() => import('./pages/SlotHistoryCheckPage.jsx'));
const VoiceCallsPage = lazy(() => import('./pages/VoiceCallsPage.jsx'));
const WhatsAppPage = lazy(() => import('./pages/WhatsAppPage.jsx'));
const EmailAIPage = lazy(() => import('./pages/EmailAIPage.jsx'));
const ServerStatusPage = lazy(() => import('./pages/ServerStatusPage.jsx'));
const UsersManagementPage = lazy(() => import('./pages/UsersManagementPage.jsx'));
const IntegrationsPage = lazy(() => import('./pages/IntegrationsPage.jsx'));
const AuditPage = lazy(() => import('./pages/AuditPage.jsx'));
const NemotronBrowserPage = lazy(() => import('./pages/NemotronBrowserPage.jsx'));
const SheetsRemindersPage = lazy(() => import('./pages/SheetsRemindersPage.jsx'));
const SuperAdminDevPage = lazy(() => import('./pages/SuperAdminDevPage.jsx'));

const NAV = [
  { id: 'dashboard', iconName: 'bar-chart', label: 'Dashboard' },
  { id: null, label: 'DISCOVERY & CRM', section: true },
  { id: 'scraper', iconName: 'search', label: 'Lead Scraper' },
  { id: 'leads', iconName: 'users', label: 'CRM Leads' },
  { id: 'sheets-reminders', iconName: 'layers', label: 'Sheets & Reminders Hub' },
  { id: 'nemotron-browser', iconName: 'globe', label: 'Nemotron Search & Browser' },
  { id: null, label: 'AUTOMATION & OUTREACH', section: true },
  { id: 'autopilot', iconName: 'zap', label: 'Autopilot AI' },
  { id: 'voice', iconName: 'phone', label: 'Call AI Studio' },
  { id: 'whatsapp', iconName: 'message', label: 'WhatsApp AI Studio' },
  { id: 'email', iconName: 'mail', label: 'Email AI Studio' },
  { id: null, label: 'COMMERCIAL & INVENTORY', section: true },
  { id: 'proposals', iconName: 'file-text', label: 'Proposal Suite' },
  { id: 'custom-proposals', iconName: 'tag', label: 'Custom Proposal Studio' },
  { id: 'inventory', iconName: 'layers', label: 'Reach Inventory' },
  { id: 'reach-alerts', iconName: 'alert-triangle', label: 'Reach Slot Alerts' },
  { id: 'order-status', iconName: 'check-circle', label: 'Order Wise Status' },
  { id: 'roi-overall', iconName: 'analytics', label: 'ROI Overall' },
  { id: 'slot-history', iconName: 'map-pin', label: 'Slot History Check' },
  { id: null, label: 'SYSTEM & SETTINGS', section: true },
  { id: 'status', iconName: 'activity', label: 'Server Status' },
  { id: 'users', iconName: 'award', label: 'Users & Permissions' },
  { id: 'integrations', iconName: 'sliders', label: 'API & Storage' },
  { id: 'audit', iconName: 'shield', label: 'Audit & Compliance' },
  { id: 'superadmin-dev', iconName: 'zap', label: 'AI Fixer & Dev Studio', superAdminOnly: true },
];

function SidebarContent({ user, activePage, setActivePage, onLogout, onShowLogin, pillLayoutId }) {
  return (
    <>
      {/* Official Practo Brand Logo Header */}
      <div className="sidebar-logo" style={{ padding: '20px 18px', borderBottom: '1px solid var(--border)' }}>
        <PractoLogo size="md" showTagline={true} tagline="Sales Intelligence AI" />
      </div>

      {/* Navigation */}
      <nav className="sidebar-nav">
        {NAV.filter((item) => !item.superAdminOnly || user?.role === 'superadmin').map((item, i) => {
          if (item.section) {
            return (
              <div key={`section-${i}`} className="nav-section-label">
                {item.label}
              </div>
            );
          }
          const isActive = activePage === item.id;
          return (
            <m.button
              key={item.id}
              type="button"
              className={`nav-item ${isActive ? 'active' : ''}`}
              onClick={() => setActivePage(item.id)}
              whileHover={{ x: isActive ? 0 : 2 }}
              whileTap={{ scale: 0.985 }}
              transition={{ duration: 0.14 }}
            >
              {isActive && pillLayoutId && (
                <m.span
                  layoutId={pillLayoutId}
                  className="nav-active-pill"
                  transition={SPRINGS.snappy}
                />
              )}
              <span className="nav-icon" style={{ display: 'inline-flex', alignItems: 'center' }}>
                <EnterpriseIcon name={item.iconName} size={17} />
              </span>
              <span>{item.label}</span>
            </m.button>
          );
        })}
      </nav>

      {/* User Profile & Sign Out */}
      <div style={{ padding: '16px 18px', borderTop: '1px solid var(--border)', background: '#FAFAFC' }}>
        <div className="flex items-center gap-3" style={{ marginBottom: 12 }}>
          <div
            style={{
              width: 36,
              height: 36,
              borderRadius: '50%',
              background: 'linear-gradient(135deg, #1456FD, #0D9488)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 14,
              fontWeight: 800,
              color: '#FFFFFF',
              flexShrink: 0,
            }}
          >
            {(user?.name || '?')[0].toUpperCase()}
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 700, fontSize: 13, color: '#0F172A' }} className="truncate">
              {user?.name || 'User'}
            </div>
            <div style={{ fontSize: 11, color: '#64748B', textTransform: 'capitalize' }}>
              {user?.role?.replace('_', ' ') || 'agent'}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <button
            className="btn btn-secondary btn-sm w-full"
            style={{ justifyContent: 'center', fontSize: 12, gap: 6 }}
            onClick={onShowLogin}
            title="Switch user or review login"
          >
            <EnterpriseIcon name="users" size={14} /> Switch User
          </button>
          <button
            className="btn btn-ghost btn-sm w-full"
            style={{ justifyContent: 'center', fontSize: 12, color: '#64748B', gap: 6 }}
            onClick={onLogout}
          >
            <EnterpriseIcon name="shield" size={14} /> Sign Out
          </button>
        </div>
      </div>
    </>
  );
}

function Sidebar(props) {
  return (
    <aside className="sidebar sidebar-desktop">
      <SidebarContent {...props} pillLayoutId="sidebar-active-pill" />
    </aside>
  );
}

export default function App() {
  const [user, setUser] = useState(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [activePage, setActivePageState] = useState(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const queryPage = params.get('page');
      if (queryPage) return queryPage;
      if (window.location.hash) {
        const hashPage = window.location.hash.replace('#', '').trim();
        if (hashPage) return hashPage;
      }
      return localStorage.getItem('elite_active_page') || 'dashboard';
    } catch {
      return 'dashboard';
    }
  });

  const setActivePage = useCallback((page) => {
    setMobileNavOpen(false);
    startTransition(() => {
      setActivePageState(page);
    });
    try {
      localStorage.setItem('elite_active_page', page);
      window.location.hash = page;
    } catch {}
  }, []);

  const [showLoginScreen, setShowLoginScreen] = useState(() => {
    return window.location.search.includes('login=true') || window.location.pathname === '/login';
  });

  // Check stored token on load
  useEffect(() => {
    if (window.location.search.includes('login=true') || window.location.pathname === '/login') {
      setAuthChecked(true);
      setShowLoginScreen(true);
      return;
    }

    if (!getToken()) {
      setAuthChecked(true);
      setShowLoginScreen(true);
      return;
    }

    api.getMe()
      .then((me) => {
        setUser(me);
        setAuthChecked(true);
      })
      .catch(() => {
        setToken(null);
        setAuthChecked(true);
        setShowLoginScreen(true);
      });
  }, []);

  const handleLogin = useCallback((u) => {
    setUser(u);
    setShowLoginScreen(false);
    if (window.location.pathname === '/login') {
      window.history.replaceState({}, '', '/');
    }
    if (window.location.search.includes('login=true')) {
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, []);

  const handleLogout = useCallback(() => {
    api.logout().catch(() => {});
    setToken(null);
    setUser(null);
    setShowLoginScreen(true);
  }, []);

  const handleShowLogin = useCallback(() => {
    setShowLoginScreen(true);
  }, []);

  const openAssistant = useCallback(() => setAssistantOpen(true), []);
  const [pendingProposalSlot, setPendingProposalSlot] = useState(null);
  const consumeProposalSlot = useCallback(() => setPendingProposalSlot(null), []);
  const openCustomProposalWithSlot = useCallback((slot) => {
    setPendingProposalSlot(slot || null);
    setActivePage('custom-proposals');
  }, [setActivePage]);
  const openProposalSuiteWithSlot = useCallback((slot) => {
    setPendingProposalSlot(slot || null);
    setActivePage('proposals');
  }, [setActivePage]);

  if (!authChecked) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '100vh', flexDirection: 'column', gap: 16 }}>
        <div className="spinner" style={{ width: 44, height: 44, borderWidth: 3.5 }} />
        <p className="text-secondary" style={{ fontSize: 13, fontWeight: 500 }}>Starting Practo Sales Engine...</p>
      </div>
    );
  }

  // Show Login Page if requested or not logged in
  if (!user || showLoginScreen) {
    return (
      <MotionConfig reducedMotion="user">
        <LazyMotion features={domAnimation}>
          <LoginPage onLogin={handleLogin} />
        </LazyMotion>
      </MotionConfig>
    );
  }

  const PAGE_MAP = {
    dashboard: <DashboardPage onOpenAssistant={openAssistant} />,
    scraper: <LeadScraperPage />,
    leads: <LeadsPage />,
    'sheets-reminders': <SheetsRemindersPage onNavigate={setActivePage} />,
    'nemotron-browser': <NemotronBrowserPage />,
    autopilot: <AutopilotPage />,
    proposals: <ProposalSuitePage incomingSlot={pendingProposalSlot} onConsumeSlot={consumeProposalSlot} />,
    'custom-proposals': (
      <CustomProposalStudioPage
        onOpenAssistant={openAssistant}
        incomingSlot={pendingProposalSlot}
        onConsumeSlot={consumeProposalSlot}
      />
    ),
    inventory: (
      <ReachInventoryPage
        onSelectSlotForProposal={openProposalSuiteWithSlot}
        onOpenCustomProposal={openCustomProposalWithSlot}
      />
    ),
    'reach-alerts': (
      <ReachAlertsPage
        onOpenAssistant={openAssistant}
        onNavigate={setActivePage}
        onOpenCustomProposal={openCustomProposalWithSlot}
      />
    ),
    'order-status': <OrderWiseStatusPage onOpenAssistant={openAssistant} />,
    'roi-overall': <RoiOverallPage onOpenAssistant={openAssistant} />,
    'slot-history': <SlotHistoryCheckPage onOpenAssistant={openAssistant} />,
    voice: <VoiceCallsPage />,
    whatsapp: <WhatsAppPage />,
    email: <EmailAIPage />,
    status: <ServerStatusPage />,
    users: <UsersManagementPage />,
    integrations: <IntegrationsPage />,
    audit: <AuditPage />,
    ...(user?.role === 'superadmin' ? { 'superadmin-dev': <SuperAdminDevPage /> } : {}),
  };

  const currentNav = NAV.find((n) => n.id === activePage) || { label: 'Practo Sales Engine', iconName: 'zap' };

  return (
    <MotionConfig reducedMotion="user">
      <LazyMotion features={domAnimation}>
        <div className="app-layout">
          <Sidebar
            user={user}
            activePage={activePage}
            setActivePage={setActivePage}
            onLogout={handleLogout}
            onShowLogin={handleShowLogin}
          />

          {/* Mobile Slide-Over Navigation Drawer */}
          <AnimatePresence>
            {mobileNavOpen && (
              <>
                <m.div
                  className="mobile-drawer-backdrop"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.18 }}
                  onClick={() => setMobileNavOpen(false)}
                />
                <m.aside
                  className="mobile-drawer-panel sidebar"
                  initial={{ x: '-100%' }}
                  animate={{ x: 0 }}
                  exit={{ x: '-100%' }}
                  transition={SPRINGS.snappy}
                >
                  <SidebarContent
                    user={user}
                    activePage={activePage}
                    setActivePage={setActivePage}
                    onLogout={handleLogout}
                    onShowLogin={handleShowLogin}
                    pillLayoutId="mobile-sidebar-active-pill"
                  />
                </m.aside>
              </>
            )}
          </AnimatePresence>

          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
            {/* Top Header Bar across all views */}
            <header
              className="no-print top-header-bar"
              style={{
                height: 62,
                background: 'rgba(255, 255, 255, 0.92)',
                backdropFilter: 'blur(12px)',
                WebkitBackdropFilter: 'blur(12px)',
                borderBottom: '1px solid #E2E8F0',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '0 28px',
                position: 'sticky',
                top: 0,
                zIndex: 100,
              }}
            >
              {/* Left: Mobile Menu + Active Breadcrumb */}
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  className="mobile-menu-btn"
                  onClick={() => setMobileNavOpen(true)}
                  aria-label="Open navigation menu"
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
                    <line x1="3" y1="6" x2="21" y2="6" />
                    <line x1="3" y1="12" x2="21" y2="12" />
                    <line x1="3" y1="18" x2="21" y2="18" />
                  </svg>
                </button>
                <span
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: 9,
                    background: '#EEF4FF',
                    color: '#1456FD',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <EnterpriseIcon name={currentNav.iconName || 'zap'} size={16} />
                </span>
                <span style={{ fontWeight: 700, fontSize: 15, color: '#0F172A', letterSpacing: '-0.01em' }}>
                  {currentNav.label}
                </span>
              </div>

              {/* Right: AI Assistant, Quick actions, notifications, status, user */}
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  style={{ borderRadius: 9999, padding: '6px 13px', fontSize: 12 }}
                  onClick={() => setAssistantOpen(true)}
                  title="Open NVIDIA Nemotron 3 Ultra AI Copilot"
                >
                  <EnterpriseIcon name="zap" size={13} />
                  <span>Ask Nemotron AI</span>
                </button>

                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  style={{ borderRadius: 9999, padding: '6px 12px', fontSize: 12 }}
                  onClick={() => setActivePage('nemotron-browser')}
                  title="Open Nemotron Search & Web Browser"
                >
                  <EnterpriseIcon name="globe" size={13} />
                  <span>AI Browser</span>
                </button>

                {/* Live Server Status Quick Link */}
                <button
                  type="button"
                  onClick={() => setActivePage('status')}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '4px 10px',
                    borderRadius: 20,
                    background: '#F0FDF4',
                    border: '1px solid #BBF7D0',
                    fontSize: 11,
                    fontWeight: 700,
                    color: '#166534',
                    cursor: 'pointer',
                  }}
                  title="View Google AI Studio Style Server Health"
                >
                  <span className="status-dot-pulse" style={{ width: 7, height: 7, borderRadius: '50%', background: '#10B981' }} />
                  <span>All Systems Operational</span>
                </button>

                {/* Interactive Notification Bell */}
                <NotificationBell onNavigate={setActivePage} />

                {/* User Avatar & Login Screen Switcher */}
                <button
                  type="button"
                  onClick={handleShowLogin}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    background: '#F8FAFC',
                    border: '1px solid #E2E8F0',
                    padding: '4px 10px',
                    borderRadius: 20,
                    cursor: 'pointer',
                    fontSize: 12,
                    fontWeight: 600,
                    color: '#334155',
                  }}
                  title="Click to Switch Account or view Login Screen"
                >
                  <div
                    style={{
                      width: 24,
                      height: 24,
                      borderRadius: '50%',
                      background: 'linear-gradient(135deg, #1456FD, #0D9488)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: 11,
                      fontWeight: 800,
                      color: '#FFFFFF',
                    }}
                  >
                    {(user?.name || 'U')[0].toUpperCase()}
                  </div>
                  <span>{user?.name?.split(' ')[0] || 'User'}</span>
                  <span style={{ fontSize: 10, color: '#94A3B8' }}>🔒 Switch</span>
                </button>
              </div>
            </header>

            {/* Main Content Area */}
            <main className="main-content" style={{ flex: 1, padding: 28, overflowY: 'auto' }}>
              <ErrorBoundary key={activePage}>
                <Suspense fallback={<ModuleSkeleton />}>
                  <PageTransition pageKey={activePage}>
                    {PAGE_MAP[activePage] || <DashboardPage onOpenAssistant={openAssistant} />}
                  </PageTransition>
                </Suspense>
              </ErrorBoundary>
            </main>
          </div>

          {/* Global NVIDIA Nemotron 3 Ultra Copilot across ALL pages */}
          <GlobalAiAssistant
            isOpen={assistantOpen}
            onClose={() => setAssistantOpen(false)}
            activePage={activePage}
            pageLabel={currentNav.label}
            onOpenBrowser={() => setActivePage('nemotron-browser')}
          />
        </div>
      </LazyMotion>
    </MotionConfig>
  );
}
