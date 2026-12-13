import { useEffect, useMemo, useState } from 'react';
import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { User } from 'firebase/auth';
import {
  Bell,
  Bot,
  Clapperboard,
  Crown,
  Film,
  Home,
  LayoutDashboard,
  Lock,
  LogOut,
  MessageCircle,
  Pencil,
  Play,
  Search,
  Share2,
  Store,
  Tv,
  Upload,
  Wallet,
} from 'lucide-react';
import {
  db,
  handleFirestoreError,
  OperationType,
  OWNER_ADMIN_EMAIL,
  signInWithGoogle,
  signOutGoogle,
  subscribeAuth,
} from './firebase';
import {
  CATEGORY_FILTER_OPTIONS,
  DEFAULT_APP_SETTINGS,
  DEFAULT_HERO_BANNER,
  formatDateTime,
  formatViews,
  getHeroOverlayClass,
  getHeroTextColorClass,
  getHeroTitleSizeClass,
  getKhmerFontClass,
  getVipCountdownParts,
  isUserVipActive,
  matchesVideoCategory,
  normalizeVideoCategory,
  toMillis,
} from './lib/utils';
import type {
  AppNotification,
  AppSettings,
  PaymentRequest,
  Playlist,
  ShopOrder,
  ShopProduct,
  SupportChatThread,
  UserProfile,
  VideoItem,
} from './types/app';
import { AdSlotRenderer } from './components/AdSlotRenderer';
import { AdminManager } from './components/AdminManager';
import { ErrorBoundary } from './components/ErrorBoundary';
import { GoogleLoginGate } from './components/GoogleLoginGate';
import { HeroEditorModal } from './components/HeroEditorModal';
import { InviteModal } from './components/InviteModal';
import { NotificationDrawer } from './components/NotificationDrawer';
import { ShopView } from './components/ShopView';
import { ShortsFeedView } from './components/ShortsFeedView';
import { SupportChatModal } from './components/SupportChatModal';
import { UploaderStudio } from './components/UploaderStudio';
import { VipCountdownClock } from './components/VipCountdownClock';
import { VipSubscribeModal } from './components/VipSubscribeModal';
import { WatchView } from './components/WatchView';
import { WalletTopUpModal } from './components/WalletTopUpModal';
import { AiAssistantModal } from './components/AiAssistantModal';
import { isShortVideoItem } from './lib/reactions';

type AppView = 'home' | 'series' | 'shorts' | 'shop' | 'watch' | 'uploader' | 'admin';

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  const [view, setView] = useState<AppView>('home');
  const [selectedVideoId, setSelectedVideoId] = useState<string | null>(null);
  const [selectedShortId, setSelectedShortId] = useState<string | null>(null);
  const [selectedPlaylistFilter, setSelectedPlaylistFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>(CATEGORY_FILTER_OPTIONS[0]);
  const [searchQuery, setSearchQuery] = useState('');

  const [videos, setVideos] = useState<VideoItem[]>([]);
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [shopProducts, setShopProducts] = useState<ShopProduct[]>([]);
  const [shopOrders, setShopOrders] = useState<ShopOrder[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_APP_SETTINGS);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [userPayments, setUserPayments] = useState<PaymentRequest[]>([]);
  const [userSupportThread, setUserSupportThread] = useState<SupportChatThread | null>(null);

  // Admin-only collections
  const [allUsers, setAllUsers] = useState<UserProfile[]>([]);
  const [allPayments, setAllPayments] = useState<PaymentRequest[]>([]);
  const [adminSupportChats, setAdminSupportChats] = useState<SupportChatThread[]>([]);

  const [showNotifications, setShowNotifications] = useState(false);
  const [showVipModal, setShowVipModal] = useState(false);
  const [showSupportChat, setShowSupportChat] = useState(false);
  const [adminTabRequest, setAdminTabRequest] = useState<{
    tab:
      | 'upload'
      | 'hero_fonts'
      | 'sponsors'
      | 'ads'
      | 'vip_payments'
      | 'members'
      | 'shop_manager'
      | 'support_chats'
      | 'ai_copilot';
    nonce: number;
  } | null>(null);
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [inviteShareVideo, setInviteShareVideo] = useState<VideoItem | null>(null);
  const [showHeroEditor, setShowHeroEditor] = useState(false);
  const [showTopUpModal, setShowTopUpModal] = useState(false);
  const [showAiAssistant, setShowAiAssistant] = useState(false);
  const [exchangeRate, setExchangeRate] = useState<number>(4100);
  const [unlockedVideoIds, setUnlockedVideoIds] = useState<Set<string>>(new Set());
  const [vipNowMs, setVipNowMs] = useState(() => Date.now());

  useEffect(() => {
    fetch('/api/exchange-rate')
      .then((res) => res.json())
      .then((data) => {
        if (data && typeof data.rate === 'number') {
          setExchangeRate(data.rate);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!authReady || !firebaseUser) return;
    const unsub = onSnapshot(
      collection(db, 'users', firebaseUser.uid, 'unlockedVideos'),
      (snap) => {
        const ids = new Set<string>();
        snap.docs.forEach((d) => ids.add(d.id));
        setUnlockedVideoIds(ids);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'unlockedVideos')
    );
    return unsub;
  }, [authReady, firebaseUser?.uid]);

  // Parse URL invite & deep-link params (?v=videoId, ?p=playlistId, ?invite=code) and remember across login
  const [urlParams] = useState(() => {
    const p = new URLSearchParams(window.location.search);
    const fromUrl = {
      videoId: p.get('v') || '',
      playlistId: p.get('p') || '',
      inviteCode: p.get('invite') || '',
    };
    if (fromUrl.videoId || fromUrl.playlistId || fromUrl.inviteCode) {
      try {
        sessionStorage.setItem('khemara_pending_deeplink', JSON.stringify(fromUrl));
      } catch {
        // ignore storage restrictions
      }
      return fromUrl;
    }
    try {
      const saved = sessionStorage.getItem('khemara_pending_deeplink');
      if (saved) return JSON.parse(saved) as { videoId: string; playlistId: string; inviteCode: string };
    } catch {
      // ignore
    }
    return fromUrl;
  });
  const [deepLinkHandled, setDeepLinkHandled] = useState(false);

  // 1. Auth Readiness & Automatic Session Remember + AI Unique ID/Name Onboarding
  useEffect(() => {
    const unsub = subscribeAuth(async (user) => {
      setFirebaseUser(user);
      if (!user) {
        setUserProfile(null);
        setAuthReady(true);
        return;
      }

      try {
        const userRef = doc(db, 'users', user.uid);
        const snap = await getDoc(userRef);

        if (!snap.exists()) {
          // Generate collision-free Unique ID and Name via Server AI
          const idToken = await user.getIdToken();
          let uniqueUserId = `KHM-${user.uid.slice(0, 6).toUpperCase()}`;
          let displayName = (user.displayName || 'Viewer').replace(/\s+/g, '_').slice(0, 20);

          try {
            const res = await fetch('/api/ai/generate-identity', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${idToken}`,
              },
              body: JSON.stringify({ nameHint: user.displayName || user.email }),
            });
            if (res.ok) {
              const aiData = (await res.json()) as {
                uniqueUserId?: string;
                displayName?: string;
              };
              if (aiData.uniqueUserId) uniqueUserId = aiData.uniqueUserId;
              if (aiData.displayName) displayName = aiData.displayName;
            }
          } catch (aiErr) {
            console.warn('AI identity service fallback used:', aiErr);
          }

          const isOwner = user.email === OWNER_ADMIN_EMAIL;
          await setDoc(userRef, {
            uid: user.uid,
            uniqueUserId,
            displayName,
            email: user.email || '',
            photoURL: user.photoURL || '',
            role: isOwner ? 'admin' : 'user',
            isVip: false,
            vipExpiresAt: '',
            isBanned: false,
            lastSeenNotifMs: 0,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (err) {
        console.error('Profile onboarding error:', err);
      } finally {
        setAuthReady(true);
      }
    });
    return unsub;
  }, []);

  // 2. Live Subscribe to Own User Profile
  useEffect(() => {
    if (!authReady || !firebaseUser) return;
    const unsub = onSnapshot(
      doc(db, 'users', firebaseUser.uid),
      (snap) => {
        if (snap.exists()) {
          setUserProfile(snap.data() as UserProfile);
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, `users/${firebaseUser.uid}`)
    );
    return unsub;
  }, [authReady, firebaseUser?.uid]);

  // Live 1-second timer while user has an expiring VIP or Shop Seller plan
  useEffect(() => {
    const hasExpiringVip = Boolean(userProfile?.isVip && userProfile?.vipExpiresAt);
    const hasExpiringSeller = Boolean(
      view === 'shop' && userProfile?.shopSellerActive && userProfile?.shopSellerExpiresAt
    );
    if (!hasExpiringVip && !hasExpiringSeller) return;
    setVipNowMs(Date.now());
    const id = window.setInterval(() => setVipNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [
    view,
    userProfile?.isVip,
    userProfile?.vipExpiresAt,
    userProfile?.shopSellerActive,
    userProfile?.shopSellerExpiresAt,
  ]);

  const isAdmin =
    userProfile?.role === 'admin' || firebaseUser?.email === OWNER_ADMIN_EMAIL;
  const canUploadOnly =
    !isAdmin && Boolean(userProfile?.canUpload) && !Boolean(userProfile?.isBanned);
  const isUserVip = isUserVipActive(
    Boolean(userProfile?.isVip),
    userProfile?.vipExpiresAt || '',
    vipNowMs
  );
  const vipCountdown = getVipCountdownParts(
    Boolean(userProfile?.isVip),
    userProfile?.vipExpiresAt || '',
    vipNowMs
  );

  // Redirect away if permission was revoked
  useEffect(() => {
    if (view === 'admin' && !isAdmin) setView('home');
    if (view === 'uploader' && !canUploadOnly) setView('home');
  }, [view, isAdmin, canUploadOnly]);

  // 3. Subscribe to Shared Public Catalog (Playlists, Videos, Settings, User Notifications, User Payments)
  useEffect(() => {
    if (!authReady || !firebaseUser || !userProfile) return;

    const unsubPlaylists = onSnapshot(
      query(collection(db, 'playlists'), orderBy('createdAt', 'desc'), limit(40)),
      (snap) => setPlaylists(snap.docs.map((d) => d.data() as Playlist)),
      (err) => handleFirestoreError(err, OperationType.LIST, 'playlists')
    );

    const unsubVideos = onSnapshot(
      query(collection(db, 'videos'), orderBy('createdAt', 'desc'), limit(80)),
      (snap) => setVideos(snap.docs.map((d) => d.data() as VideoItem)),
      (err) => handleFirestoreError(err, OperationType.LIST, 'videos')
    );

    const unsubSettings = onSnapshot(
      doc(db, 'appSettings', 'config'),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as AppSettings;
          setSettings({
            ...DEFAULT_APP_SETTINGS,
            ...data,
            sponsors: Array.isArray(data.sponsors) ? data.sponsors : [],
            heroBanner: {
              ...DEFAULT_HERO_BANNER,
              ...(data.heroBanner || {}),
            },
          });
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, 'appSettings/config')
    );

    const unsubMyPayments = onSnapshot(
      query(
        collection(db, 'paymentRequests'),
        where('userUid', '==', firebaseUser.uid),
        limit(20)
      ),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as PaymentRequest);
        list.sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
        setUserPayments(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'paymentRequests')
    );

    // Notifications: broadcast 'all' + targeted 'user'
    const unsubAllNotifs = onSnapshot(
      query(collection(db, 'notifications'), where('targetScope', '==', 'all'), limit(30)),
      (snap) => {
        const allItems = snap.docs.map((d) => d.data() as AppNotification);
        setNotifications((prev) => {
          const nonAll = prev.filter((n) => n.targetScope !== 'all');
          const merged = [...allItems, ...nonAll];
          merged.sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
          return merged.slice(0, 40);
        });
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'notifications(all)')
    );

    const unsubUserNotifs = onSnapshot(
      query(
        collection(db, 'notifications'),
        where('targetScope', '==', 'user'),
        where('targetUid', '==', firebaseUser.uid),
        limit(20)
      ),
      (snap) => {
        const userItems = snap.docs.map((d) => d.data() as AppNotification);
        setNotifications((prev) => {
          const nonUser = prev.filter((n) => n.targetScope !== 'user');
          const merged = [...userItems, ...nonUser];
          merged.sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
          return merged.slice(0, 40);
        });
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'notifications(user)')
    );

    const unsubMyChat = onSnapshot(
      doc(db, 'supportChats', firebaseUser.uid),
      (snap) => {
        setUserSupportThread(snap.exists() ? (snap.data() as SupportChatThread) : null);
      },
      (err) =>
        handleFirestoreError(err, OperationType.GET, `supportChats/${firebaseUser.uid}`)
    );

    const unsubShopProducts = onSnapshot(
      query(collection(db, 'shopProducts'), orderBy('createdAt', 'desc'), limit(80)),
      (snap) => setShopProducts(snap.docs.map((d) => d.data() as ShopProduct)),
      (err) => handleFirestoreError(err, OperationType.LIST, 'shopProducts')
    );

    return () => {
      unsubPlaylists();
      unsubVideos();
      unsubSettings();
      unsubMyPayments();
      unsubAllNotifs();
      unsubUserNotifs();
      unsubMyChat();
      unsubShopProducts();
    };
  }, [authReady, firebaseUser?.uid, Boolean(userProfile)]);

  // 3b. Non-admin Scoped Shop Orders (only own purchases & own seller sales)
  useEffect(() => {
    if (!authReady || !firebaseUser || !userProfile || isAdmin) return;

    let buyerList: ShopOrder[] = [];
    let sellerList: ShopOrder[] = [];

    const syncOrders = () => {
      const map = new Map<string, ShopOrder>();
      for (const o of buyerList) map.set(o.id, o);
      for (const o of sellerList) map.set(o.id, o);
      const merged = Array.from(map.values());
      merged.sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
      setShopOrders(merged);
    };

    const unsubBuyerOrders = onSnapshot(
      query(
        collection(db, 'shopOrders'),
        where('buyerUid', '==', firebaseUser.uid),
        limit(50)
      ),
      (snap) => {
        buyerList = snap.docs.map((d) => d.data() as ShopOrder);
        syncOrders();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'shopOrders(buyer)')
    );

    const unsubSellerOrders = onSnapshot(
      query(
        collection(db, 'shopOrders'),
        where('sellerUid', '==', firebaseUser.uid),
        limit(50)
      ),
      (snap) => {
        sellerList = snap.docs.map((d) => d.data() as ShopOrder);
        syncOrders();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'shopOrders(seller)')
    );

    return () => {
      unsubBuyerOrders();
      unsubSellerOrders();
    };
  }, [authReady, firebaseUser?.uid, Boolean(userProfile), isAdmin]);

  // 4. Admin-only Listeners (All Users, All Payment Requests, Admin Payment Notifications, Support Chats, All Shop Orders)
  useEffect(() => {
    if (!authReady || !firebaseUser || !isAdmin) return;

    const unsubUsers = onSnapshot(
      query(collection(db, 'users'), limit(100)),
      (snap) => setAllUsers(snap.docs.map((d) => d.data() as UserProfile)),
      (err) => handleFirestoreError(err, OperationType.LIST, 'users')
    );

    const unsubPayments = onSnapshot(
      query(collection(db, 'paymentRequests'), orderBy('createdAt', 'desc'), limit(60)),
      (snap) => setAllPayments(snap.docs.map((d) => d.data() as PaymentRequest)),
      (err) => handleFirestoreError(err, OperationType.LIST, 'paymentRequests(admin)')
    );

    const unsubAdminNotifs = onSnapshot(
      query(collection(db, 'notifications'), where('targetScope', '==', 'admin'), limit(25)),
      (snap) => {
        const adminItems = snap.docs.map((d) => d.data() as AppNotification);
        setNotifications((prev) => {
          const nonAdmin = prev.filter((n) => n.targetScope !== 'admin');
          const merged = [...adminItems, ...nonAdmin];
          merged.sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
          return merged.slice(0, 50);
        });
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'notifications(admin)')
    );

    const unsubSupportChats = onSnapshot(
      query(collection(db, 'supportChats'), orderBy('updatedAt', 'desc'), limit(50)),
      (snap) => setAdminSupportChats(snap.docs.map((d) => d.data() as SupportChatThread)),
      (err) => handleFirestoreError(err, OperationType.LIST, 'supportChats(admin)')
    );

    const unsubAdminShopOrders = onSnapshot(
      query(collection(db, 'shopOrders'), orderBy('createdAt', 'desc'), limit(80)),
      (snap) => setShopOrders(snap.docs.map((d) => d.data() as ShopOrder)),
      (err) => handleFirestoreError(err, OperationType.LIST, 'shopOrders(admin)')
    );

    return () => {
      unsubUsers();
      unsubPayments();
      unsubAdminNotifs();
      unsubSupportChats();
      unsubAdminShopOrders();
    };
  }, [authReady, firebaseUser?.uid, isAdmin]);

  const handleGoogleLogin = async () => {
    setLoginLoading(true);
    setLoginError(null);
    try {
      await signInWithGoogle(false);
    } catch (err) {
      setLoginError(
        err instanceof Error ? err.message : 'មិនអាចចូលប្រើគណនី Google បានទេ។ សូមព្យាយាមម្តងទៀត។'
      );
    } finally {
      setLoginLoading(false);
    }
  };

  const handleOpenNotifications = async () => {
    setShowNotifications(true);
    if (userProfile) {
      try {
        await updateDoc(doc(db, 'users', userProfile.uid), {
          lastSeenNotifMs: Date.now(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        console.warn('Could not update lastSeenNotifMs:', err);
      }
    }
  };

  const handleQuickToggleShopOpen = async (open: boolean) => {
    if (!isAdmin) return;
    try {
      await setDoc(doc(db, 'appSettings', 'config'), {
        ...DEFAULT_APP_SETTINGS,
        ...settings,
        heroBanner: settings.heroBanner || DEFAULT_HERO_BANNER,
        publicAppUrl: settings.publicAppUrl || '',
        shopEnabled: open,
        shopSellerFeeUsd:
          typeof settings.shopSellerFeeUsd === 'number' ? settings.shopSellerFeeUsd : 0.5,
        shopSellerFeeKhr:
          typeof settings.shopSellerFeeKhr === 'number' ? settings.shopSellerFeeKhr : 2000,
        shopTitle: settings.shopTitle || DEFAULT_APP_SETTINGS.shopTitle,
        shopHeroImageUrl: settings.shopHeroImageUrl || '',
        shopCustomCategories: settings.shopCustomCategories || [],
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'appSettings/config');
    }
  };

  // Deep-link to invited video or playlist once catalog finishes loading
  useEffect(() => {
    if (deepLinkHandled || !userProfile) return;
    if (urlParams.videoId && videos.length > 0) {
      const target = videos.find((v) => v.id === urlParams.videoId);
      if (target) {
        if (isShortVideoItem(target)) {
          setSelectedShortId(target.id);
          setView('shorts');
        } else {
          setSelectedVideoId(target.id);
          setView('watch');
        }
        setDeepLinkHandled(true);
      }
    } else if (urlParams.playlistId && playlists.length > 0 && videos.length > 0) {
      const pl = playlists.find((p) => p.id === urlParams.playlistId);
      if (pl) {
        const eps = videos
          .filter((v) => v.playlistId === pl.id)
          .sort((a, b) => a.episodeNumber - b.episodeNumber);
        if (eps.length > 0) {
          setSelectedVideoId(eps[0].id);
          setView('watch');
        } else {
          setSelectedPlaylistFilter(pl.id);
        }
        setDeepLinkHandled(true);
      }
    }
  }, [deepLinkHandled, userProfile, urlParams.videoId, urlParams.playlistId, videos, playlists]);

  const unreadNotifications = useMemo(() => {
    const seenMs = userProfile?.lastSeenNotifMs || 0;
    return notifications.filter((n) => toMillis(n.createdAt) > seenMs).length;
  }, [notifications, userProfile?.lastSeenNotifMs]);

  const unreadSupportBadge = useMemo(() => {
    if (isAdmin) {
      return adminSupportChats.reduce((acc, c) => acc + (c.unreadForAdmin || 0), 0);
    }
    return userSupportThread?.unreadForUser || 0;
  }, [isAdmin, adminSupportChats, userSupportThread?.unreadForUser]);

  const dramaVideos = useMemo(
    () => videos.filter((v) => !isShortVideoItem(v)),
    [videos]
  );

  const shortVideos = useMemo(
    () => videos.filter((v) => isShortVideoItem(v)),
    [videos]
  );

  const filteredVideos = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return dramaVideos.filter((v) => {
      if (selectedPlaylistFilter !== 'all' && v.playlistId !== selectedPlaylistFilter) {
        return false;
      }
      if (!matchesVideoCategory(v.category, categoryFilter)) {
        return false;
      }
      if (q) {
        const hay = `${v.title} ${v.description} ${v.tags.join(' ')} ${v.category}`.toLowerCase();
        return hay.includes(q);
      }
      return true;
    });
  }, [dramaVideos, selectedPlaylistFilter, categoryFilter, searchQuery]);

  const activeVideo = useMemo(
    () => videos.find((v) => v.id === selectedVideoId) || null,
    [videos, selectedVideoId]
  );

  const activePlaylist = useMemo(() => {
    if (!activeVideo?.playlistId) return null;
    return playlists.find((p) => p.id === activeVideo.playlistId) || null;
  }, [activeVideo, playlists]);

  const activePlaylistEpisodes = useMemo(() => {
    if (!activePlaylist) return [];
    return dramaVideos
      .filter((v) => v.playlistId === activePlaylist.id)
      .sort((a, b) => a.episodeNumber - b.episodeNumber);
  }, [activePlaylist, dramaVideos]);

  const openVideo = (v: VideoItem) => {
    if (isShortVideoItem(v)) {
      setSelectedShortId(v.id);
      setView('shorts');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    setSelectedVideoId(v.id);
    setView('watch');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openPlaylist = (pl: Playlist) => {
    const eps = videos
      .filter((v) => v.playlistId === pl.id)
      .sort((a, b) => a.episodeNumber - b.episodeNumber);
    if (eps.length > 0) {
      openVideo(eps[0]);
    } else {
      setSelectedPlaylistFilter(pl.id);
      setView('home');
    }
  };

  // Loading Gate
  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#0A0B0F] flex items-center justify-center">
        <div className="text-center space-y-3">
          <div className="w-10 h-10 rounded-xl bg-rose-600 flex items-center justify-center mx-auto animate-pulse">
            <Film className="w-5 h-5 text-white" />
          </div>
          <p className="text-sm text-slate-400">កំពុងផ្ទុក Movie Play Drama HD...</p>
        </div>
      </div>
    );
  }

  // Mandatory Google Login Gate
  if (!firebaseUser || !userProfile) {
    return (
      <ErrorBoundary>
        <GoogleLoginGate
          isLoading={loginLoading}
          errorMessage={loginError}
          inviteCode={urlParams.inviteCode || null}
          onLogin={handleGoogleLogin}
        />
      </ErrorBoundary>
    );
  }

  const featuredVideo = dramaVideos[0] || null;
  const heroCfg = { ...DEFAULT_HERO_BANNER, ...(settings.heroBanner || {}) };
  const heroFontClass = getKhmerFontClass(heroCfg.khmerFont);
  const globalFontClass = heroCfg.applyFontGlobally ? heroFontClass : '';
  const showCustomHeroContent = heroCfg.useCustomHero || !featuredVideo;
  const heroImageSrc = showCustomHeroContent
    ? heroCfg.imageUrl || DEFAULT_HERO_BANNER.imageUrl
    : featuredVideo?.thumbnailUrl || heroCfg.imageUrl || DEFAULT_HERO_BANNER.imageUrl;
  const heroEyebrow = showCustomHeroContent
    ? heroCfg.eyebrow
    : `${normalizeVideoCategory(featuredVideo?.category)} · ពេញនិយម`;
  const heroTitle = showCustomHeroContent
    ? heroCfg.title
    : featuredVideo?.title || heroCfg.title;
  const heroDesc = showCustomHeroContent
    ? heroCfg.description
    : featuredVideo?.description || heroCfg.description;
  const heroEyebrowColorClass = getHeroTextColorClass(heroCfg.eyebrowColor, 'text-rose-400');
  const heroTitleColorClass = getHeroTextColorClass(heroCfg.titleColor, 'text-white');
  const heroTitleSizeClass = getHeroTitleSizeClass(heroCfg.titleSize);
  const heroOverlayClass = getHeroOverlayClass(heroCfg.overlayOpacity);

  return (
    <ErrorBoundary>
      <div className={`min-h-screen bg-[#0A0B0F] text-slate-100 pb-20 md:pb-10 ${globalFontClass}`}>
        {/* Top Bar Contract: 3 clean zones separated by gap-8 */}
        <header className="sticky top-0 z-40 bg-[#0A0B0F]/90 backdrop-blur-md border-b border-white/10">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4 sm:gap-6">
            {/* Zone 1: Brand Wordmark */}
            <button
              type="button"
              onClick={() => {
                setSelectedPlaylistFilter('all');
                setView('home');
              }}
              className="flex items-center gap-2 text-base sm:text-lg font-display font-bold tracking-tight text-white whitespace-nowrap shrink-0"
            >
              <span className="w-8 h-8 rounded-lg bg-rose-600 flex items-center justify-center shrink-0">
                <Film className="w-4 h-4 text-white" />
              </span>
              <span className="truncate max-w-[165px] sm:max-w-none">Movie Play Drama HD</span>
            </button>

            {/* Zone 2: Single-line Navigation Links */}
            <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
              <button
                type="button"
                onClick={() => {
                  setSelectedPlaylistFilter('all');
                  setView('home');
                }}
                className={`whitespace-nowrap shrink-0 transition-colors ${
                  view === 'home' ? 'text-white underline underline-offset-8 decoration-rose-500' : 'text-slate-400 hover:text-white'
                }`}
              >
                ទំព័រដើម
              </button>
              <button
                type="button"
                onClick={() => setView('series')}
                className={`whitespace-nowrap shrink-0 transition-colors ${
                  view === 'series' ? 'text-white underline underline-offset-8 decoration-rose-500' : 'text-slate-400 hover:text-white'
                }`}
              >
                ស៊េរីរឿង (Playlists)
              </button>
              <button
                type="button"
                onClick={() => setView('shorts')}
                className={`whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 transition-colors ${
                  view === 'shorts'
                    ? 'text-rose-400 underline underline-offset-8 decoration-rose-500'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Clapperboard className="w-4 h-4 text-rose-400" />
                <span>Shorts</span>
              </button>
              <button
                type="button"
                onClick={() => setView('shop')}
                className={`whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 transition-colors ${
                  view === 'shop'
                    ? 'text-emerald-400 underline underline-offset-8 decoration-emerald-500'
                    : settings.shopEnabled
                    ? 'text-emerald-300 hover:text-emerald-200'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Store className="w-4 h-4" />
                <span>ហាងលក់អីវ៉ាន់</span>
                {!settings.shopEnabled && <Lock className="w-3 h-3 text-amber-400" />}
              </button>
              <button
                type="button"
                onClick={() => setShowVipModal(true)}
                className="whitespace-nowrap shrink-0 text-amber-400 hover:text-amber-300 transition-colors tabular-nums"
              >
                {vipCountdown.status === 'active'
                  ? `VIP · ${vipCountdown.compactText}`
                  : vipCountdown.status === 'expired'
                  ? 'VIP (ផុតកំណត់)'
                  : vipCountdown.status === 'lifetime'
                  ? 'សមាជិក VIP'
                  : 'ចូលរួម VIP'}
              </button>
              {canUploadOnly && (
                <button
                  type="button"
                  onClick={() => setView('uploader')}
                  className={`whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 transition-colors ${
                    view === 'uploader'
                      ? 'text-emerald-400 underline underline-offset-8 decoration-emerald-500'
                      : 'text-emerald-300 hover:text-emerald-200'
                  }`}
                >
                  <Upload className="w-4 h-4" />
                  <span>Upload វីដេអូ</span>
                </button>
              )}
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => setView('admin')}
                  className={`whitespace-nowrap shrink-0 transition-colors ${
                    view === 'admin' ? 'text-rose-400 underline underline-offset-8 decoration-rose-500' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Admin Manager
                </button>
              )}
            </nav>

            {/* Zone 3: Search + Notification Bell + Account Action */}
            <div className="flex items-center gap-2.5 shrink-0">
              <div className="hidden sm:flex items-center bg-[#12141C] border border-white/10 rounded-xl px-3 py-1.5 w-48 lg:w-64">
                <Search className="w-4 h-4 text-slate-400 mr-2 shrink-0" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    if (view === 'watch') setView('home');
                  }}
                  placeholder="ស្វែងរករឿង ឬវីដេអូ..."
                  className="w-full bg-transparent text-xs text-white placeholder:text-slate-500 focus:outline-none"
                />
              </div>

              <button
                type="button"
                onClick={() => {
                  setInviteShareVideo(null);
                  setShowInviteModal(true);
                }}
                className="min-h-[40px] px-3 flex items-center gap-1.5 rounded-xl bg-[#12141C] border border-white/10 text-slate-200 hover:text-white hover:border-white/25 text-xs font-medium transition-colors whitespace-nowrap"
                title="អញ្ជើញមិត្តភក្តិ / Share Link"
              >
                <Share2 className="w-4 h-4 text-rose-400" />
                <span className="hidden lg:inline">អញ្ជើញ</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  if (isAdmin) {
                    setAdminTabRequest({ tab: 'support_chats', nonce: Date.now() });
                    setView('admin');
                  } else {
                    setShowSupportChat(true);
                  }
                }}
                className="relative min-h-[40px] px-3 flex items-center gap-1.5 rounded-xl bg-[#12141C] border border-white/10 text-slate-200 hover:text-white hover:border-white/25 text-xs font-medium transition-colors whitespace-nowrap"
                title="ជជែកជាមួយ Admin"
              >
                <MessageCircle className="w-4 h-4 text-sky-400" />
                <span className="hidden lg:inline">ជជែក Admin</span>
                {unreadSupportBadge > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-sky-500 text-[10px] font-bold text-white flex items-center justify-center tabular-nums">
                    {unreadSupportBadge > 9 ? '9+' : unreadSupportBadge}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={handleOpenNotifications}
                className="relative min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl bg-[#12141C] border border-white/10 text-slate-200 hover:text-white transition-colors"
                aria-label="Notifications"
              >
                <Bell className="w-4 h-4" />
                {unreadNotifications > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-[10px] font-bold text-white flex items-center justify-center tabular-nums">
                    {unreadNotifications > 9 ? '9+' : unreadNotifications}
                  </span>
                )}
              </button>

              {canUploadOnly && (
                <button
                  type="button"
                  onClick={signOutGoogle}
                  title="ចាកចេញ"
                  className="sm:hidden min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl bg-[#12141C] border border-white/10 text-slate-300 hover:text-rose-400 transition-colors"
                  aria-label="Logout"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              )}

              <div className="hidden sm:flex items-center gap-2 pl-2 pr-1 py-1 rounded-xl bg-[#12141C] border border-white/10">
                <div className="text-right leading-tight max-w-[130px]">
                  <p className="text-xs font-semibold text-white truncate">
                    {userProfile.displayName}
                  </p>
                  <p className="text-[10px] font-mono text-amber-400 truncate">
                    {userProfile.uniqueUserId}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={signOutGoogle}
                  title="ចាកចេញ"
                  className="p-2 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-white/5 transition-colors"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </header>

        {/* Live VIP Countdown Bar across Home / Series / Watch */}
        {view !== 'admin' && view !== 'uploader' && userProfile.isVip && (
          <VipCountdownClock
            variant="banner"
            isVip={userProfile.isVip}
            vipExpiresAt={userProfile.vipExpiresAt}
            nowMs={vipNowMs}
            userName={userProfile.displayName}
            uniqueUserId={userProfile.uniqueUserId}
            onActionClick={() => setShowVipModal(true)}
          />
        )}

        {/* Main Content Views */}
        {view === 'admin' && isAdmin && (
          <AdminManager
            currentUser={userProfile}
            videos={videos}
            playlists={playlists}
            users={allUsers}
            payments={allPayments}
            supportChats={adminSupportChats}
            shopProducts={shopProducts}
            shopOrders={shopOrders}
            settings={settings}
            onWatchVideo={openVideo}
            requestedTab={adminTabRequest}
          />
        )}

        {view === 'uploader' && canUploadOnly && (
          <UploaderStudio
            currentUser={userProfile}
            playlists={playlists}
            videos={videos}
            onWatchVideo={openVideo}
          />
        )}

        {view === 'shop' && (
          <ShopView
            userProfile={userProfile}
            isAdmin={isAdmin}
            settings={settings}
            products={shopProducts}
            orders={shopOrders}
            userPayments={userPayments}
            nowMs={vipNowMs}
            onOpenVipModal={() => setShowVipModal(true)}
            onOpenSupportChat={() => {
              if (isAdmin) {
                setAdminTabRequest({ tab: 'shop_manager', nonce: Date.now() });
                setView('admin');
              } else {
                setShowSupportChat(true);
              }
            }}
            onGoHome={() => setView('home')}
            onQuickToggleShopOpen={isAdmin ? handleQuickToggleShopOpen : undefined}
          />
        )}

        {view === 'shorts' && (
          <ShortsFeedView
            shorts={shortVideos}
            initialShortId={selectedShortId}
            userProfile={userProfile}
            isUserVip={isUserVip}
            isAdmin={isAdmin}
            canUploadOnly={canUploadOnly}
            settings={settings}
            unlockedVideoIds={unlockedVideoIds}
            exchangeRate={exchangeRate}
            userPayments={userPayments}
            onOpenVipModal={() => setShowVipModal(true)}
            onOpenTopUp={() => setShowTopUpModal(true)}
            onShareVideo={(v) => {
              setInviteShareVideo(v);
              setShowInviteModal(true);
            }}
            onGoUpload={() => {
              if (isAdmin) {
                setAdminTabRequest({ tab: 'upload', nonce: Date.now() });
                setView('admin');
              } else if (canUploadOnly) {
                setView('uploader');
              }
            }}
          />
        )}

        {view === 'watch' && activeVideo && (
          <WatchView
            video={activeVideo}
            playlist={activePlaylist}
            playlistEpisodes={activePlaylistEpisodes}
            relatedVideos={dramaVideos.filter((v) => v.id !== activeVideo.id)}
            userProfile={userProfile}
            isUserVip={isUserVip}
            isAdmin={isAdmin}
            settings={settings}
            unlockedVideoIds={unlockedVideoIds}
            exchangeRate={exchangeRate}
            userPayments={userPayments}
            onBack={() => setView('home')}
            onSelectVideo={openVideo}
            onOpenVipModal={() => setShowVipModal(true)}
            onOpenTopUp={() => setShowTopUpModal(true)}
            onShareVideo={(v) => {
              setInviteShareVideo(v);
              setShowInviteModal(true);
            }}
          />
        )}

        {(view === 'home' || view === 'series') && (
          <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-8">
            {/* Mobile Search */}
            <div className="sm:hidden flex items-center bg-[#12141C] border border-white/10 rounded-xl px-3.5 py-2.5">
              <Search className="w-4 h-4 text-slate-400 mr-2 shrink-0" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="ស្វែងរករឿង ឬវីដេអូ..."
                className="w-full bg-transparent text-sm text-white placeholder:text-slate-500 focus:outline-none"
              />
            </div>

            {/* Hero Banner on Home */}
            {view === 'home' && (
              <section
                className={`relative rounded-2xl overflow-hidden border border-white/10 min-h-[260px] sm:min-h-[340px] flex items-end ${heroFontClass}`}
              >
                <img
                  src={heroImageSrc}
                  alt={heroTitle || 'Movie Play Drama HD'}
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 w-full h-full object-cover"
                />
                <div className={`absolute inset-0 bg-gradient-to-t ${heroOverlayClass}`} />

                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => setShowHeroEditor(true)}
                    className="absolute top-4 right-4 z-20 inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-black/65 hover:bg-black/85 backdrop-blur-md border border-white/20 text-xs font-semibold text-white transition-colors"
                  >
                    <Pencil className="w-3.5 h-3.5 text-rose-400" />
                    <span>កែសម្រួល Hero &amp; Font</span>
                  </button>
                )}

                <div className="relative z-10 p-6 sm:p-10 max-w-2xl space-y-3">
                  <p className={`text-xs font-medium ${heroEyebrowColorClass}`}>
                    {heroEyebrow}
                  </p>
                  <h1 className={`${heroTitleSizeClass} font-bold leading-snug [text-wrap:balance] ${heroTitleColorClass}`}>
                    {heroTitle}
                  </h1>
                  <p className="text-xs sm:text-sm text-slate-300 line-clamp-2 leading-relaxed">
                    {heroDesc}
                  </p>
                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    {featuredVideo ? (
                      <button
                        type="button"
                        onClick={() => openVideo(featuredVideo)}
                        className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-sm font-semibold transition-colors"
                      >
                        <Play className="w-4 h-4 fill-current" />
                        <span>ទស្សនាឥឡូវនេះ</span>
                      </button>
                    ) : isAdmin ? (
                      <button
                        type="button"
                        onClick={() => setView('admin')}
                        className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-sm font-semibold transition-colors"
                      >
                        <LayoutDashboard className="w-4 h-4" />
                        <span>ទៅកាន់ Admin Manager ដើម្បី Upload វីដេអូ</span>
                      </button>
                    ) : canUploadOnly ? (
                      <button
                        type="button"
                        onClick={() => setView('uploader')}
                        className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold transition-colors"
                      >
                        <Upload className="w-4 h-4" />
                        <span>Upload វីដេអូថ្មី</span>
                      </button>
                    ) : null}

                    {!isUserVip && (
                      <button
                        type="button"
                        onClick={() => setShowVipModal(true)}
                        className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-amber-300 text-sm font-semibold transition-colors"
                      >
                        <Crown className="w-4 h-4" />
                        <span>ចូលរួម VIP</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setView('shop')}
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600/90 hover:bg-emerald-500 text-white text-sm font-semibold transition-colors"
                    >
                      <Store className="w-4 h-4" />
                      <span>ហាងលក់អីវ៉ាន់</span>
                      {!settings.shopEnabled && <Lock className="w-3.5 h-3.5 text-amber-200" />}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setInviteShareVideo(null);
                        setShowInviteModal(true);
                      }}
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-white text-sm font-medium transition-colors"
                    >
                      <Share2 className="w-4 h-4 text-rose-400" />
                      <span>តំណភ្ជាប់អញ្ជើញអ្នកទស្សនា</span>
                    </button>
                  </div>
                </div>
              </section>
            )}

            {/* User Account & VIP Expiration Status Card (Easy to see on Home screen) */}
            {view === 'home' && userProfile.isVip && (
              <VipCountdownClock
                variant="card"
                isVip={userProfile.isVip}
                vipExpiresAt={userProfile.vipExpiresAt}
                nowMs={vipNowMs}
                userName={userProfile.displayName}
                uniqueUserId={userProfile.uniqueUserId}
                onActionClick={() => setShowVipModal(true)}
              />
            )}

            {/* Top Home Ad Slot */}
            {view === 'home' && (
              <AdSlotRenderer slot="home_top_banner" settings={settings} isUserVip={isUserVip} />
            )}

            {/* DramaBox Playlists / Series Section */}
            {playlists.length > 0 && (
              <section className="space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-lg sm:text-xl font-bold text-white">
                    រឿងភាគ &amp; Playlists (DramaBox Series)
                  </h2>
                  {selectedPlaylistFilter !== 'all' && (
                    <button
                      type="button"
                      onClick={() => setSelectedPlaylistFilter('all')}
                      className="text-xs text-rose-400 hover:text-rose-300"
                    >
                      បង្ហាញទាំងអស់
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
                  {playlists.map((pl) => (
                    <button
                      key={pl.id}
                      type="button"
                      onClick={() => openPlaylist(pl)}
                      className="group text-left bg-[#12141C] border border-white/10 rounded-2xl overflow-hidden hover:border-rose-500/40 transition-colors"
                    >
                      <div className="relative aspect-[3/4] bg-slate-900 overflow-hidden">
                        {pl.coverUrl ? (
                          <img
                            src={pl.coverUrl}
                            alt={pl.title}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-slate-800 to-slate-950">
                            <Tv className="w-8 h-8 text-slate-600" />
                          </div>
                        )}
                        <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/15 to-transparent" />
                        {pl.isVip && (
                          <span className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded-md bg-amber-500 text-slate-950 text-[10px] font-bold">
                            VIP
                          </span>
                        )}
                        <div className="absolute bottom-3 left-3 right-3">
                          <p className="text-sm font-bold text-white line-clamp-2">{pl.title}</p>
                          <p className="text-[11px] text-slate-300 mt-1">
                            {normalizeVideoCategory(pl.category)} · {pl.episodeCount} ភាគ
                          </p>
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              </section>
            )}

            {/* Ad Slot Between Feed Rows */}
            {view === 'home' && (
              <AdSlotRenderer slot="feed_between_rows" settings={settings} isUserVip={isUserVip} />
            )}

            {/* Video Feed (YouTube Grid) */}
            {view === 'home' && (
              <section className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3 flex-wrap">
                    <h2 className="text-lg sm:text-xl font-bold text-white">វីដេអូថ្មីៗ</h2>
                    <button
                      type="button"
                      onClick={() => setView('shop')}
                      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold border transition-colors ${
                        settings.shopEnabled
                          ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300 hover:bg-emerald-500/25'
                          : 'bg-[#12141C] border-white/10 text-slate-300 hover:text-white'
                      }`}
                    >
                      <Store className="w-3.5 h-3.5" />
                      <span>ហាងលក់អីវ៉ាន់</span>
                      {!settings.shopEnabled && <Lock className="w-3 h-3 text-amber-400" />}
                    </button>
                  </div>
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                    {CATEGORY_FILTER_OPTIONS.map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setCategoryFilter(cat)}
                        className={`px-3.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                          categoryFilter === cat
                            ? 'bg-rose-600 text-white'
                            : 'bg-[#12141C] border border-white/10 text-slate-300 hover:text-white'
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>
                </div>

                {filteredVideos.length === 0 ? (
                  <div className="bg-[#12141C] border border-white/10 rounded-2xl p-10 text-center space-y-3">
                    <Film className="w-10 h-10 text-slate-600 mx-auto" />
                    <p className="text-sm text-slate-300">
                      មិនទាន់មានវីដេអូត្រូវនឹងការស្វែងរករបស់អ្នកនៅឡើយទេ
                    </p>
                    {isAdmin && videos.length === 0 && (
                      <div className="flex justify-center gap-3 pt-2">
                        <button
                          type="button"
                          onClick={() => setView('admin')}
                          className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-semibold text-white"
                        >
                          ទៅកាន់ Admin Manager ដើម្បី Upload វីដេអូ
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
                    {filteredVideos.map((v) => (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => openVideo(v)}
                        className="group text-left bg-[#12141C] border border-white/10 rounded-2xl overflow-hidden hover:border-white/25 transition-colors flex flex-col"
                      >
                        <div className="relative aspect-video w-full bg-slate-900 overflow-hidden">
                          {v.thumbnailUrl ? (
                            <img
                              src={v.thumbnailUrl}
                              alt={v.title}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-slate-800 to-slate-950">
                              <Play className="w-8 h-8 text-slate-500" />
                            </div>
                          )}
                          <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent" />
                          {v.isVip && (
                            <span className="absolute top-2.5 left-2.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500 text-slate-950 text-[10px] font-bold">
                              <Lock className="w-3 h-3" />
                              <span>VIP</span>
                            </span>
                          )}
                          {v.durationLabel && (
                            <span className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded bg-black/80 text-[11px] font-mono text-white">
                              {v.durationLabel}
                            </span>
                          )}
                        </div>

                        <div className="p-3.5 space-y-1.5 flex-1">
                          <h3 className="text-sm font-semibold text-white line-clamp-2 group-hover:text-rose-400 transition-colors">
                            {v.title}
                          </h3>
                          <p className="text-xs text-slate-400 truncate">
                            {normalizeVideoCategory(v.category)} · {formatViews(v.views)} ទស្សនា · {formatDateTime(v.createdAt)}
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </section>
            )}

            <AdSlotRenderer slot="footer_banner" settings={settings} isUserVip={isUserVip} />
          </main>
        )}

        {/* Mobile Bottom Thumb Navigation (<= 15% mobile height) */}
        <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#0A0B0F]/95 backdrop-blur-md border-t border-white/10 h-16 px-0.5 grid grid-cols-8 items-center">
          <button
            type="button"
            onClick={() => setView('home')}
            className={`flex flex-col items-center justify-center min-h-[44px] ${
              view === 'home' ? 'text-rose-400' : 'text-slate-400'
            }`}
          >
            <Home className="w-4 h-4 sm:w-5 sm:h-5" />
            <span className="text-[9px] font-medium mt-0.5 whitespace-nowrap">ទំព័រដើម</span>
          </button>
          <button
            type="button"
            onClick={() => setView('shorts')}
            className={`flex flex-col items-center justify-center min-h-[44px] ${
              view === 'shorts' ? 'text-rose-400' : 'text-slate-300'
            }`}
          >
            <Clapperboard className="w-4 h-4 sm:w-5 sm:h-5" />
            <span className="text-[9px] font-medium mt-0.5 whitespace-nowrap">Shorts</span>
          </button>
          <button
            type="button"
            onClick={() => setView('series')}
            className={`flex flex-col items-center justify-center min-h-[44px] ${
              view === 'series' ? 'text-rose-400' : 'text-slate-400'
            }`}
          >
            <Tv className="w-4 h-4 sm:w-5 sm:h-5" />
            <span className="text-[9px] font-medium mt-0.5 whitespace-nowrap">ស៊េរីរឿង</span>
          </button>
          <button
            type="button"
            onClick={() => setView('shop')}
            className={`relative flex flex-col items-center justify-center min-h-[44px] ${
              view === 'shop'
                ? 'text-emerald-400'
                : settings.shopEnabled
                ? 'text-emerald-300'
                : 'text-slate-400'
            }`}
          >
            <Store className="w-4 h-4 sm:w-5 sm:h-5" />
            <span className="text-[9px] font-medium mt-0.5 whitespace-nowrap">ហាងទំនិញ</span>
            {!settings.shopEnabled && (
              <Lock className="w-2.5 h-2.5 text-amber-400 absolute top-1.5 right-1" />
            )}
          </button>
          <button
            type="button"
            onClick={() => setShowTopUpModal(true)}
            className="flex flex-col items-center justify-center min-h-[44px] text-emerald-400"
          >
            <Wallet className="w-4 h-4 sm:w-5 sm:h-5" />
            <span className="text-[9px] font-medium mt-0.5 whitespace-nowrap tabular-nums">
              ${Number(userProfile.walletBalanceUsd || 0).toFixed(0)}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setShowVipModal(true)}
            className="flex flex-col items-center justify-center min-h-[44px] text-amber-400"
          >
            <Crown className="w-4 h-4 sm:w-5 sm:h-5" />
            <span className="text-[9px] font-medium mt-0.5 tabular-nums truncate max-w-[44px] whitespace-nowrap">
              {vipCountdown.status === 'active'
                ? vipCountdown.days > 0
                  ? `${vipCountdown.days}ថ្ងៃ`
                  : vipCountdown.compactText
                : 'VIP'}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setShowAiAssistant(true)}
            className="flex flex-col items-center justify-center min-h-[44px] text-rose-400"
          >
            <Bot className="w-4 h-4 sm:w-5 sm:h-5" />
            <span className="text-[9px] font-medium mt-0.5 whitespace-nowrap">AI ជំនួយ</span>
          </button>
          <button
            type="button"
            onClick={() => {
              if (isAdmin) {
                setAdminTabRequest({ tab: 'support_chats', nonce: Date.now() });
                setView('admin');
              } else {
                setShowSupportChat(true);
              }
            }}
            className="relative flex flex-col items-center justify-center min-h-[44px] text-sky-400"
          >
            <MessageCircle className="w-4 h-4 sm:w-5 sm:h-5" />
            <span className="text-[9px] font-medium mt-0.5 whitespace-nowrap">ជជែក</span>
            {unreadSupportBadge > 0 && (
              <span className="absolute top-1 right-1 min-w-[14px] h-3.5 px-0.5 rounded-full bg-rose-600 text-[8px] font-bold text-white flex items-center justify-center tabular-nums">
                {unreadSupportBadge > 9 ? '9+' : unreadSupportBadge}
              </span>
            )}
          </button>
        </nav>

        {/* Modals & Drawers */}
        <NotificationDrawer
          open={showNotifications}
          onClose={() => setShowNotifications(false)}
          notifications={notifications}
          lastSeenMs={userProfile.lastSeenNotifMs || 0}
          onSelectNotification={(notif) => {
            setShowNotifications(false);
            if (notif.type === 'payment_submitted' && isAdmin) {
              setAdminTabRequest({ tab: 'vip_payments', nonce: Date.now() });
              setView('admin');
              return;
            }
            if (
              notif.type === 'shop_seller_approved' ||
              notif.type === 'shop_seller_rejected' ||
              notif.type === 'shop_order_placed'
            ) {
              setView('shop');
              return;
            }
            if (notif.videoId) {
              const found = videos.find((v) => v.id === notif.videoId);
              if (found) openVideo(found);
            }
          }}
        />

        <VipSubscribeModal
          open={showVipModal}
          onClose={() => setShowVipModal(false)}
          userProfile={userProfile}
          settings={settings}
          userPayments={userPayments}
          nowMs={vipNowMs}
          onOpenSupportChat={() => setShowSupportChat(true)}
        />

        <SupportChatModal
          open={showSupportChat}
          onClose={() => setShowSupportChat(false)}
          userProfile={userProfile}
          settings={settings}
          thread={userSupportThread}
        />

        <InviteModal
          open={showInviteModal}
          onClose={() => setShowInviteModal(false)}
          userProfile={userProfile}
          videos={videos}
          playlists={playlists}
          settings={settings}
          isAdmin={isAdmin}
          initialVideo={inviteShareVideo}
        />

        <HeroEditorModal
          open={showHeroEditor}
          onClose={() => setShowHeroEditor(false)}
          settings={settings}
        />

        <WalletTopUpModal
          open={showTopUpModal}
          onClose={() => setShowTopUpModal(false)}
          userProfile={userProfile}
          settings={settings}
          exchangeRate={exchangeRate}
          userPayments={userPayments}
          onOpenSupportChat={() => setShowSupportChat(true)}
        />

        <AiAssistantModal
          open={showAiAssistant}
          onClose={() => setShowAiAssistant(false)}
          userProfile={userProfile}
          settings={settings}
          onOpenTopUp={() => setShowTopUpModal(true)}
          onOpenVipModal={() => setShowVipModal(true)}
        />
      </div>
    </ErrorBoundary>
  );
}
