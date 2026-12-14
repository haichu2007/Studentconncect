import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bell,
  Compass,
  Heart,
  Lock,
  LogOut,
  MessageCircle,
  Shield,
  ShieldAlert,
  Sparkles,
  User,
} from 'lucide-react';
import { MotionConfig, motion } from 'motion/react';
import { AdminDashboardView } from './components/AdminDashboardView.tsx';
import { AdminLoginView } from './components/AdminLoginView.tsx';
import { AiRecommendationsView } from './components/AiRecommendationsView.tsx';
import { AuthModal } from './components/AuthModal.tsx';
import { ChatView } from './components/ChatView.tsx';
import { DiscoveryView } from './components/DiscoveryView.tsx';
import { LandingPage } from './components/LandingPage.tsx';
import { MatchesView } from './components/MatchesView.tsx';
import { MOTION_EASE, PageTransition } from './components/MotionPrimitives.tsx';
import { NotificationsView } from './components/NotificationsView.tsx';
import { OnboardingWizard } from './components/OnboardingWizard.tsx';
import { PrivacyAndSafetyView } from './components/PrivacyAndSafetyView.tsx';
import { ProfileView } from './components/ProfileView.tsx';
import { apiRequest, getActiveAuthToken, setMemorySessionToken } from './lib/api.ts';
import { auth, logOutFirebase } from './lib/firebase.ts';
import type { AppView, InterestItem, UserBundle } from './types/app.ts';

export default function App() {
  const [currentUser, setCurrentUser] = useState<UserBundle | null>(null);
  const [interestsCatalog, setInterestsCatalog] = useState<InterestItem[]>([]);
  const [booting, setBooting] = useState(true);
  const [isAdminRoute, setIsAdminRoute] = useState(
    () => window.location.pathname === '/admin' || window.location.pathname.startsWith('/admin/'),
  );
  const [resetToken, setResetToken] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('resetToken');
  });
  const [authModalOpen, setAuthModalOpen] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    return Boolean(params.get('resetToken'));
  });
  const [authInitialTab, setAuthInitialTab] = useState<'login' | 'register' | 'forgot' | 'reset_token'>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('resetToken') ? 'reset_token' : 'login';
  });
  const [activeView, setActiveView] = useState<AppView>('discovery');
  const [activeChatConvId, setActiveChatConvId] = useState<number | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);

  // Real-time WebSocket state
  const wsRef = useRef<WebSocket | null>(null);
  const [wsInstance, setWsInstance] = useState<WebSocket | null>(null);
  const [lastWsEvent, setLastWsEvent] = useState<{
    event: string;
    payload: unknown;
    timestamp: number;
  } | null>(null);

  const navigateRoute = useCallback((path: string) => {
    if (window.location.pathname !== path) {
      window.history.pushState({}, '', path);
    }
    setIsAdminRoute(path === '/admin' || path.startsWith('/admin/'));
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setIsAdminRoute(
        window.location.pathname === '/admin' || window.location.pathname.startsWith('/admin/'),
      );
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const loadInterests = useCallback(async () => {
    try {
      const res = await apiRequest<{ interests: InterestItem[] }>(
        '/api/catalog/interests',
        {},
        false,
      );
      setInterestsCatalog(res.interests);
    } catch {
      // Non-fatal on boot
    }
  }, []);

  // Boot: load interests & check active Firebase session (no autostart demo bypass)
  useEffect(() => {
    loadInterests();
    const unsub = auth.onAuthStateChanged(async (fbUser) => {
      if (fbUser && !currentUser) {
        try {
          const bundle = await apiRequest<UserBundle>('/api/auth/me');
          setCurrentUser(bundle);
          setUnreadCount(bundle.unreadNotifications ?? 0);
        } catch {
          // Ignore unlinked session
        }
      }
      setBooting(false);
    });
    return () => unsub();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Connect real-time WebSocket when logged in
  useEffect(() => {
    if (!currentUser) {
      wsRef.current?.close();
      wsRef.current = null;
      setWsInstance(null);
      return;
    }

    let cancelled = false;
    (async () => {
      const token = await getActiveAuthToken();
      if (!token || cancelled) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${protocol}//${window.location.host}/ws?token=${encodeURIComponent(token)}`);
      wsRef.current = ws;
      ws.onopen = () => {
        if (!cancelled) setWsInstance(ws);
      };
      ws.onmessage = (ev) => {
        try {
          const parsed = JSON.parse(String(ev.data)) as {
            event: string;
            payload: unknown;
            timestamp: number;
          };
          setLastWsEvent(parsed);
          if (parsed.event === 'notification:new') {
            setUnreadCount((c) => c + 1);
          }
        } catch {
          // Ignore invalid frames
        }
      };
      ws.onclose = () => {
        if (!cancelled) setWsInstance(null);
      };
    })();

    return () => {
      cancelled = true;
      wsRef.current?.close();
    };
  }, [currentUser?.user.id]);

  async function handleLogout() {
    setMemorySessionToken(null);
    await logOutFirebase().catch(() => {});
    setCurrentUser(null);
    setActiveView('discovery');
    setActiveChatConvId(null);
  }

  function openChatConversation(convId: number) {
    setActiveChatConvId(convId);
    setActiveView('chat');
  }

  if (booting) {
    return (
      <MotionConfig reducedMotion="user">
        <div className="min-h-screen bg-slate-50 flex items-center justify-center">
          <div className="text-center space-y-2">
            <p className="font-display text-xl font-bold text-slate-900">StudentConnect</p>
            <p className="text-sm text-slate-500">Đang tải không gian kết nối sinh viên...</p>
          </div>
        </div>
      </MotionConfig>
    );
  }

  // Dedicated Admin Portal Route (/admin)
  if (isAdminRoute && !currentUser) {
    return (
      <MotionConfig reducedMotion="user">
        <AdminLoginView
          onAuthenticated={(bundle) => {
            setCurrentUser(bundle);
            setUnreadCount(bundle.unreadNotifications ?? 0);
            setActiveView('admin');
          }}
          onBackHome={() => navigateRoute('/')}
        />
      </MotionConfig>
    );
  }

  if (!currentUser) {
    return (
      <MotionConfig reducedMotion="user">
        <LandingPage
          onOpenAuth={(tab = 'login') => {
            setAuthInitialTab(tab);
            setAuthModalOpen(true);
          }}
          onOpenAdminPortal={() => navigateRoute('/admin')}
        />
        <AuthModal
          open={authModalOpen}
          initialTab={authInitialTab}
          resetToken={resetToken}
          onClose={() => setAuthModalOpen(false)}
          onAuthenticated={(bundle) => {
            setCurrentUser(bundle);
            setUnreadCount(bundle.unreadNotifications ?? 0);
            setAuthModalOpen(false);
            if (bundle.user.role === 'admin' || bundle.user.role === 'moderator') {
              setActiveView('admin');
              navigateRoute('/admin');
            }
          }}
          onNavigateAdmin={() => navigateRoute('/admin')}
          onClearResetToken={() => {
            setResetToken(null);
            window.history.replaceState({}, '', '/');
          }}
        />
      </MotionConfig>
    );
  }

  const isAdmin = currentUser.user.role === 'admin' || currentUser.user.role === 'moderator';

  // Block standard non-admin user from /admin portal route
  if (isAdminRoute && !isAdmin) {
    return (
      <MotionConfig reducedMotion="user">
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-white rounded-3xl border border-slate-200 p-8 text-center space-y-4 shadow-sm">
            <ShieldAlert className="w-10 h-10 text-rose-600 mx-auto" />
            <h1 className="font-display text-xl font-bold text-slate-900">
              Không có quyền truy cập Cổng Quản trị
            </h1>
            <p className="text-sm text-slate-600">
              Tài khoản hiện tại không phải Quản trị viên hoặc Kiểm duyệt viên.
            </p>
            <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => navigateRoute('/')}
                className="flex-1 min-h-[42px] px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold cursor-pointer"
              >
                Về ứng dụng sinh viên
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="flex-1 min-h-[42px] px-4 py-2 rounded-xl border border-slate-300 text-slate-700 text-xs font-semibold cursor-pointer"
              >
                Đăng xuất
              </button>
            </div>
          </div>
        </div>
      </MotionConfig>
    );
  }

  if (!isAdmin && (!currentUser.user.onboardingCompleted || !currentUser.profile)) {
    return (
      <MotionConfig reducedMotion="user">
        <OnboardingWizard
          currentUser={currentUser}
          interestsCatalog={interestsCatalog}
          onCompleted={(bundle) => {
            setCurrentUser(bundle);
            setActiveView('discovery');
          }}
        />
      </MotionConfig>
    );
  }

  const navItems: Array<{
    id: AppView;
    label: string;
    icon: typeof Compass;
    badge?: number;
  }> = isAdmin
    ? [
        { id: 'admin', label: 'Quản trị', icon: Shield },
        { id: 'notifications', label: 'Thông báo', icon: Bell, badge: unreadCount },
        { id: 'privacy', label: 'Riêng tư', icon: Lock },
      ]
    : [
        { id: 'discovery', label: 'Khám phá', icon: Compass },
        { id: 'ai', label: 'Gợi ý phù hợp', icon: Sparkles },
        { id: 'matches', label: 'Đã Match', icon: Heart },
        { id: 'chat', label: 'Trò chuyện', icon: MessageCircle },
        { id: 'notifications', label: 'Thông báo', icon: Bell, badge: unreadCount },
        { id: 'profile', label: 'Hồ sơ', icon: User },
        { id: 'privacy', label: 'Riêng tư', icon: Lock },
      ];

  const mobileTabs = navItems.slice(0, 5);
  const effectiveView: AppView = isAdmin && activeView === 'discovery' ? 'admin' : activeView;

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col lg:flex-row overflow-x-hidden">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-white border-r border-slate-200 p-5 justify-between z-20">
          <div className="space-y-6">
            <div className="px-2">
              <span className="font-display text-xl font-extrabold tracking-tight text-slate-900">
                StudentConnect
              </span>
            </div>

            <nav aria-label="Điều hướng chính" className="space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = effectiveView === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveView(item.id)}
                    className={`relative w-full min-h-[42px] px-3.5 py-2 rounded-xl text-sm font-semibold flex items-center justify-between transition-colors cursor-pointer whitespace-nowrap ${
                      active ? 'text-rose-700' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="sidebar-active-bg"
                        transition={{ duration: 0.22, ease: MOTION_EASE }}
                        className="absolute inset-0 rounded-xl bg-rose-50 border border-rose-200/70"
                        aria-hidden="true"
                      />
                    )}
                    <span className="relative z-10 inline-flex items-center gap-2.5">
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{item.label}</span>
                    </span>
                    {item.badge != null && item.badge > 0 && (
                      <span className="relative z-10 font-mono-tabular text-xs font-bold text-rose-600">
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="pt-4 border-t border-slate-200 space-y-3">
            <div className="px-2">
              <p className="text-sm font-bold text-slate-900 truncate">
                {currentUser.profile?.displayName ?? currentUser.user.fullName ?? currentUser.user.email}
              </p>
              <p className="text-xs text-slate-500 truncate">
                {isAdmin
                  ? `Vai trò: ${currentUser.user.adminRole ?? currentUser.user.role}`
                  : currentUser.profile?.university}
              </p>
            </div>
            <motion.button
              whileTap={{ scale: 0.98 }}
              type="button"
              onClick={handleLogout}
              className="w-full min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 hover:bg-slate-100 text-xs font-semibold text-slate-700 inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>Đăng xuất</span>
            </motion.button>
          </div>
        </aside>

        {/* Mobile Top Bar */}
        <header className="lg:hidden sticky top-0 z-30 h-[52px] bg-white/95 backdrop-blur-md border-b border-slate-200 px-4 flex items-center justify-between">
          <span className="font-display text-lg font-extrabold text-slate-900 whitespace-nowrap shrink-0">
            StudentConnect
          </span>
          <div className="flex items-center gap-1.5 shrink-0">
            {!isAdmin && (
              <button
                type="button"
                onClick={() => setActiveView('profile')}
                className={`min-h-[40px] px-2.5 rounded-xl text-xs font-semibold cursor-pointer whitespace-nowrap ${
                  effectiveView === 'profile' ? 'bg-rose-50 text-rose-700' : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                Hồ sơ
              </button>
            )}
            <button
              type="button"
              onClick={() => setActiveView('privacy')}
              className={`min-h-[40px] px-2.5 rounded-xl text-xs font-semibold cursor-pointer whitespace-nowrap ${
                effectiveView === 'privacy' ? 'bg-rose-50 text-rose-700' : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              Riêng tư
            </button>
            {isAdmin && (
              <button
                type="button"
                onClick={() => setActiveView('admin')}
                className="min-h-[40px] px-2.5 rounded-xl text-xs font-semibold text-rose-700 hover:bg-rose-50 cursor-pointer whitespace-nowrap"
              >
                Quản trị
              </button>
            )}
            <button
              type="button"
              onClick={handleLogout}
              aria-label="Đăng xuất"
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Main Content */}
        <main className="flex-1 lg:pl-64 pb-20 lg:pb-10">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
            <PageTransition viewKey={effectiveView}>
              {effectiveView === 'discovery' && (
                <DiscoveryView
                  currentUser={currentUser}
                  interestsCatalog={interestsCatalog}
                  onOpenChat={openChatConversation}
                />
              )}
              {effectiveView === 'ai' && (
                <AiRecommendationsView onOpenChat={openChatConversation} />
              )}
              {effectiveView === 'matches' && <MatchesView onOpenChat={openChatConversation} />}
              {effectiveView === 'chat' && (
                <ChatView
                  currentUser={currentUser}
                  initialConversationId={activeChatConvId}
                  wsSocket={wsInstance}
                  lastWsEvent={lastWsEvent}
                />
              )}
              {effectiveView === 'notifications' && (
                <NotificationsView
                  onOpenChat={openChatConversation}
                  onClearedUnread={() => setUnreadCount(0)}
                />
              )}
              {effectiveView === 'profile' && (
                <ProfileView
                  currentUser={currentUser}
                  interestsCatalog={interestsCatalog}
                  onUpdated={setCurrentUser}
                />
              )}
              {effectiveView === 'privacy' && (
                <PrivacyAndSafetyView
                  currentUser={currentUser}
                  onUpdated={setCurrentUser}
                  onLoggedOut={handleLogout}
                />
              )}
              {effectiveView === 'admin' && isAdmin && (
                <AdminDashboardView
                  currentUserId={currentUser.user.id}
                  currentAdminRole={currentUser.user.adminRole ?? null}
                />
              )}
            </PageTransition>
          </div>
        </main>

        {/* Mobile Bottom Tab Bar */}
        <nav
          aria-label="Điều hướng di động"
          className={`lg:hidden fixed bottom-0 left-0 right-0 z-30 h-16 bg-white/95 backdrop-blur-md border-t border-slate-200 grid items-center ${
            mobileTabs.length <= 3 ? 'grid-cols-3' : 'grid-cols-5'
          }`}
        >
          {mobileTabs.map((item) => {
            const Icon = item.icon;
            const active = effectiveView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveView(item.id)}
                className={`relative min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold cursor-pointer ${
                  active ? 'text-rose-600' : 'text-slate-600'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="truncate max-w-[64px]">{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>
    </MotionConfig>
  );
}
