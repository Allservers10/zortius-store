import React, { useState, useEffect } from 'react';
import {
  ShoppingCart, Shield, Zap, Star, CheckCircle,
  Package, User, Search, Menu, X, ArrowRight, Lock, Trash2,
  Plus, Minus, RefreshCw, AlertCircle, LogIn, LogOut, UserCheck, Eye, EyeOff, CreditCard,
  Tag, PlusCircle, Edit3, PackageCheck, Send, Bot, Sparkles, Headphones, MapPin, Calendar, FileText, Layers, ClipboardCheck, Users, Wand2, ThumbsUp, ThumbsDown, Heart
} from 'lucide-react';
import { initializeApp } from 'firebase/app';
import {
  getAuth,
  onAuthStateChanged,
  signOut,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithCustomToken,
  signInWithRedirect,
  getRedirectResult,
  setPersistence,
  browserLocalPersistence,
  browserSessionPersistence
} from 'firebase/auth';
import {
  getFirestore, doc, setDoc, collection, addDoc, updateDoc, getDoc, getDocs,
  deleteDoc, onSnapshot, query, where, limit
} from 'firebase/firestore';

class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error) {
    return { error };
  }
  componentDidCatch(error, info) {
    console.error('Zortius UI error:', error, info);
  }
  render() {
    if (this.state.error) {
      return (
        <div className="min-h-[50vh] flex flex-col items-center justify-center gap-4 p-8 bg-zinc-950 text-zinc-100">
          <p className="text-lg font-bold text-white">Something went wrong</p>
          <p className="text-sm text-zinc-400 max-w-md text-center">{String(this.state.error?.message || this.state.error)}</p>
          <button
            type="button"
            className="px-4 py-2 rounded-full bg-white text-zinc-950 text-sm font-bold"
            onClick={() => { this.setState({ error: null }); window.location.href = '/'; }}
          >
            Go home
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

// =========================================================================
// CONFIG
// =========================================================================
// Email via Resend (/api/send-email)
const EMAIL_CONTACT = 'contact';
const EMAIL_ORDER = 'order';

const ADMIN_EMAIL = 'zortiusofficial@gmail.com';
const LIMITED_ADMIN_EMAIL = 'gto.zortius@outlook.com';
const isAdminEmail = (email) => {
  const e = (email || '').toLowerCase().trim();
  return e === ADMIN_EMAIL.toLowerCase() || e === LIMITED_ADMIN_EMAIL.toLowerCase();
};
const SUPPORT_EMAIL = 'help@zortius.com';
const ADMISSIONS_EMAIL = 'admissions@zortius.com';
const HELLO_EMAIL = 'hello@zortius.com';
// Same-origin on www + studios (avoids CSP/CORS Failed to fetch). Never use bare zortius.com (308 drops POST body).
const getApiBase = () => {
  try {
    const h = window.location.hostname || '';
    if (h === 'studios.zortius.com') return 'https://studios.zortius.com';
    if (h === 'www.zortius.com' || h === 'localhost' || h === '127.0.0.1') return window.location.origin;
  } catch (_) {}
  return 'https://www.zortius.com';
};
const API_BASE = typeof window !== 'undefined' ? getApiBase() : 'https://www.zortius.com';

// Shown in cart/checkout — keep in sync with Vercel UK_SHIPPING_GBP (default 5.99)
const UK_SHIPPING_DISPLAY = 5.99; // fallback if product has no package
const PACKAGE_PRESETS = [
  { id: 'small_envelope', label: 'Small envelope', price: 1.95 },
  { id: 'large_envelope', label: 'Large envelope', price: 2.95 },
  { id: 'small_box', label: 'Small box', price: 3.95 },
  { id: 'medium_box', label: 'Medium box', price: 5.99 },
  { id: 'large_box', label: 'Large box', price: 8.99 },
  { id: 'heavy_box', label: 'Heavy / oversized', price: 12.99 },
  { id: 'free', label: 'Free shipping', price: 0 },
  { id: 'custom', label: 'Custom price…', price: null }
];
// CAN-SPAM / marketing footer — set your real registered address
const COMPANY_POSTAL = 'Zortius, United Kingdom'; // replace with full postal address when you have one
const COMPANY_LEGAL_NAME = 'Zortius';
// Edit these to your real profiles
const SOCIALS = [
  { id: 'instagram', label: 'Instagram', handle: '@zortius', url: 'https://www.instagram.com/zortius' },
  { id: 'youtube', label: 'YouTube', handle: 'Zortius', url: 'https://www.youtube.com/@zortius' },
  { id: 'x', label: 'X', handle: '@zortius', url: 'https://x.com/zortius' },
  { id: 'tiktok', label: 'TikTok', handle: '@zortius', url: 'https://www.tiktok.com/@zortius' },
  { id: 'linkedin', label: 'LinkedIn', handle: 'Zortius', url: 'https://www.linkedin.com/company/zortius' },
  { id: 'discord', label: 'Discord', handle: 'Community', url: 'https://discord.gg/zortius' }
];
const INSTAGRAM_URL = SOCIALS.find((s) => s.id === 'instagram')?.url || 'https://www.instagram.com/zortius';
const INSTAGRAM_HANDLE = SOCIALS.find((s) => s.id === 'instagram')?.handle || '@zortius';
const YOUTUBE_URL = SOCIALS.find((s) => s.id === 'youtube')?.url || 'https://www.youtube.com/@zortius';

const renderSafe = (val, fallback = '') => {
  if (val === null || val === undefined) return fallback;
  if (typeof val === 'string' || typeof val === 'number') return String(val);
  if (typeof val === 'boolean') return val ? 'true' : 'false';
  // Never pass {label, soldOut} (or any object) as a React child
  if (typeof val === 'object') {
    if (val.label != null) return String(val.label);
    if (val.name != null) return String(val.name);
    return fallback;
  }
  return fallback;
};

/** Keep product option shapes safe for UI (colours may be string or {label,soldOut}) */
const normalizeProduct = (p) => {
  if (!p || typeof p !== 'object') return p;
  const rawColors = p.options?.colors;
  const colorSoldOut = [];
  const colors = Array.isArray(rawColors)
    ? rawColors.map((c) => {
        if (typeof c === 'string') {
          const sold = /!$/.test(c) || /\(sold\s*out\)$/i.test(c);
          const label = c.replace(/!$/, '').replace(/\s*\(sold\s*out\)$/i, '').trim() || c;
          if (sold) colorSoldOut.push(label);
          return label;
        }
        if (c && typeof c === 'object') {
          const label = String(c.label != null ? c.label : '');
          if (c.soldOut) colorSoldOut.push(label);
          return label;
        }
        return String(c || '');
      }).filter(Boolean)
    : [];
  const types = Array.isArray(p.options?.types)
    ? p.options.types.map((g) => ({
        name: g?.name || 'Option',
        required: !!g?.required,
        values: Array.isArray(g?.values)
          ? g.values.map((v) => ({
              label: String(v?.label != null ? v.label : v || ''),
              kind: v?.kind === 'text' || v?.kind === 'image' ? v.kind : 'select',
              priceAdd: Number(v?.priceAdd) || 0,
              mediaIndex: Number.isFinite(Number(v?.mediaIndex)) ? Number(v.mediaIndex) : 0,
              soldOut: !!v?.soldOut,
              textValue: v?.textValue || '',
              imageUrl: v?.imageUrl || ''
            }))
          : []
      }))
    : [];
  return {
    ...p,
    options: {
      ...(p.options || {}),
      colors,
      colorSoldOut: Array.from(new Set([...(p.options?.colorSoldOut || []), ...colorSoldOut])),
      types
    }
  };
};

const appId = typeof __app_id !== 'undefined' ? __app_id : 'zortius-v2';
const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || 'AIzaSyBhsCLWDETaqh1zytvnNt33O8Lls63mna0',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'auth.zortius.com',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'zortiusweb1',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || 'zortiusweb1.firebasestorage.app',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '345352784478',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '1:345352784478:web:e2968f2e0d28f5b27182cf',
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || 'G-DTVERCPFXL'
};

let app, db, auth;
try {
  app = initializeApp(firebaseConfig);
  db = getFirestore(app);
  auth = getAuth(app);
} catch (e) {
  console.error('Firebase init error:', e);
}

const INITIAL_PRODUCTS = [];


export default function App() {
  const [user, setUser] = useState(null);
  const [userId, setUserId] = useState(null);
  const [userName, setUserName] = useState('');
  const [isAdmin, setIsAdmin] = useState(false);
  const [isFullAdmin, setIsFullAdmin] = useState(false);
  const [authLoading, setAuthLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('home');
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [cart, setCart] = useState([]);
  const [orders, setOrders] = useState([]);
  const [reviews, setReviews] = useState({});

  // Applications
  const [applicationSections, setApplicationSections] = useState([]);
  const [jobApplications, setJobApplications] = useState([]);
  const [applicationSubmissions, setApplicationSubmissions] = useState([]);
  const [newSectionName, setNewSectionName] = useState('');
  const [appTitle, setAppTitle] = useState('');
  const [appSection, setAppSection] = useState('');
  const [appDescription, setAppDescription] = useState('');
  const [appQuestions, setAppQuestions] = useState([]);
  const [questionDraft, setQuestionDraft] = useState('');
  const [questionType, setQuestionType] = useState('long');
  const [questionMarks, setQuestionMarks] = useState('5');
  const [questionRequired, setQuestionRequired] = useState(true);
  const [editingApplicationId, setEditingApplicationId] = useState(null);
  const [selectedApplication, setSelectedApplication] = useState(null);
  const [applicationAnswers, setApplicationAnswers] = useState({});
  const [applicationSubmitting, setApplicationSubmitting] = useState(false);
  const [applicationFilter, setApplicationFilter] = useState('Pending');
  const [aiGeneratingQuestions, setAiGeneratingQuestions] = useState(false);
  const [applicationSearch, setApplicationSearch] = useState('');

  const [notification, setNotification] = useState(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [shopSort, setShopSort] = useState('featured'); // featured | price-asc | price-desc | name
  const [recentlyViewed, setRecentlyViewed] = useState(() => {
    try { return JSON.parse(localStorage.getItem('zortius_recent') || '[]'); } catch { return []; }
  });
  const [showBackTop, setShowBackTop] = useState(false);
  const [waitlistEmail, setWaitlistEmail] = useState('');
  const [waitlistSubmitting, setWaitlistSubmitting] = useState(false);

  // Contact
  const [contactModalOpen, setContactModalOpen] = useState(false);
  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactInquiry, setContactInquiry] = useState('');
  const [isSendingContact, setIsSendingContact] = useState(false);

  // AI
  const [aiDrawerOpen, setAiDrawerOpen] = useState(false);
  const [aiQuery, setAiQuery] = useState('');
  const [aiResponse, setAiResponse] = useState(null);
  const [isAiThinking, setIsAiThinking] = useState(false);

  // Products & Discounts
  const [products, setProducts] = useState(INITIAL_PRODUCTS);
  const [studioGames, setStudioGames] = useState([]);
  const [studioPatches, setStudioPatches] = useState([]);
  const [studioBetas, setStudioBetas] = useState([]);
  const [studioHero, setStudioHero] = useState({ title: 'Zortius Studios', tagline: 'Games built for focus.', trailerUrl: '', bannerUrl: '' });
  const [studioTab, setStudioTab] = useState('games'); // games | upcoming | downloads | trailers | patches | beta
  const [sgTitle, setSgTitle] = useState('');
  const [sgDesc, setSgDesc] = useState('');
  const [sgCover, setSgCover] = useState('');
  const [sgTrailer, setSgTrailer] = useState('');
  const [sgDownload, setSgDownload] = useState('');
  const [sgStatus, setSgStatus] = useState('released'); // released | upcoming | beta
  const [sgPlatforms, setSgPlatforms] = useState('Windows, Mac');
  const [sgPrice, setSgPrice] = useState('0');
  const [studioPurchases, setStudioPurchases] = useState([]);
  const [sgEditingId, setSgEditingId] = useState(null);
  const [spGameId, setSpGameId] = useState('');
  const [spTitle, setSpTitle] = useState('');
  const [spBody, setSpBody] = useState('');
  const [spVersion, setSpVersion] = useState('');
  const [betaGameId, setBetaGameId] = useState('');
  const [betaEmail, setBetaEmail] = useState('');
  const [betaNote, setBetaNote] = useState('');
  const [isStudiosHost, setIsStudiosHost] = useState(false);
  const [discounts, setDiscounts] = useState([
    { id: 'ZORTIUS20', code: 'ZORTIUS20', percent: 20, active: true },
    { id: 'CYBER100', code: 'CYBER100', fixed: 100, active: true }
  ]);
  const [appliedCode, setAppliedCode] = useState('');
  const [appliedDiscount, setAppliedDiscount] = useState(null);
  const [discountError, setDiscountError] = useState('');
  const [selectedColor, setSelectedColor] = useState('Dark Anodized');

  // Admin product form
  const [editingProductId, setEditingProductId] = useState(null);
  const [prodName, setProdName] = useState('');
  const [prodPrice, setProdPrice] = useState('');
  const [prodSalePrice, setProdSalePrice] = useState('');
  const [prodCategory, setProdCategory] = useState('Handhelds');
  const [productCategories, setProductCategories] = useState(['Handhelds', 'Hardware', 'Accessories', 'Other']);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [prodImage, setProdImage] = useState('');
  const [prodDesc, setProdDesc] = useState('');
  const [prodColorOption, setProdColorOption] = useState('Dark Anodized, Titanium Silver');
  const [prodTypeName, setProdTypeName] = useState('');
  const [prodTypeRows, setProdTypeRows] = useState(''); // lines: label | extra£ | image#
  const [selectedTypeValue, setSelectedTypeValue] = useState(null);
  const [selectedTypeMap, setSelectedTypeMap] = useState({});
  const [prodImages, setProdImages] = useState('');
  const [prodVideo, setProdVideo] = useState('');
  const [preorders, setPreorders] = useState([]);
  const [preorderFilter, setPreorderFilter] = useState('all'); // all | general | productId
  const [productGalleryIndex, setProductGalleryIndex] = useState(0);
  const [prodIsPreorder, setProdIsPreorder] = useState(true);
  const [prodPreorderStatus, setProdPreorderStatus] = useState('open');
  const [prodPreorderOpensAt, setProdPreorderOpensAt] = useState('');
  const [prodAllowPurchase, setProdAllowPurchase] = useState(false);
  const [prodStock, setProdStock] = useState('');
  const [prodSoldOut, setProdSoldOut] = useState(false);
  const [prodPackageId, setProdPackageId] = useState('small_box');
  const [prodShipPrice, setProdShipPrice] = useState('3.95');
  const [newDiscountCode, setNewDiscountCode] = useState('');
  const [newDiscountPercent, setNewDiscountPercent] = useState('10');
  const [newDiscountFixed, setNewDiscountFixed] = useState('');
  const [scheduleTick, setScheduleTick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setScheduleTick((n) => n + 1), 30000);
    return () => clearInterval(t);
  }, []);

  // Blog / Media
  const [blogPosts, setBlogPosts] = useState([]);
  const [selectedBlog, setSelectedBlog] = useState(null);
  const [blogTitle, setBlogTitle] = useState('');
  const [blogBody, setBlogBody] = useState('');
  const [blogAllowComments, setBlogAllowComments] = useState(true);
  const [blogAllowLikes, setBlogAllowLikes] = useState(true);
  const [blogComment, setBlogComment] = useState('');

  // Forum
  const [forumThreads, setForumThreads] = useState([]);
  const [selectedThread, setSelectedThread] = useState(null);
  const [forumTitle, setForumTitle] = useState('');
  const [forumBody, setForumBody] = useState('');
  const [forumReply, setForumReply] = useState('');

  // Support tickets (chatbot escalations)
  const [supportTickets, setSupportTickets] = useState([]);
  const [chatMessages, setChatMessages] = useState([
    { role: 'bot', text: 'Hi — I\'m Zortius Support. Ask about products, pre-orders, careers, or accounts. Say "human" to reach the team.' }
  ]);
  const [chatInput, setChatInput] = useState('');
  const [chatSending, setChatSending] = useState(false);
  const [escalateEmail, setEscalateEmail] = useState('');
  const [escalateName, setEscalateName] = useState('');

  // BLE devices (profiles from admin / Firestore — one UI for all products)
  const [deviceProfiles, setDeviceProfiles] = useState([
    {
      id: 'deskbuddy',
      name: 'Desk Buddy',
      productHint: 'ESP32 desk companion',
      serviceUUID: '0000fff0-0000-1000-8000-00805f9b34fb',
      writeUUID: '0000fff1-0000-1000-8000-00805f9b34fb',
      pairPrefix: 'ZORT',
      controls: [
        { id: 'led_on', label: 'LED on', cmd: 'LED:1' },
        { id: 'led_off', label: 'LED off', cmd: 'LED:0' },
        { id: 'ping', label: 'Ping', cmd: 'PING' }
      ]
    }
  ]);
  const [selectedDeviceProfileId, setSelectedDeviceProfileId] = useState('deskbuddy');
  const [devicePairCode, setDevicePairCode] = useState('');
  const [bleDevice, setBleDevice] = useState(null);
  const [bleChar, setBleChar] = useState(null);
  const [bleStatus, setBleStatus] = useState('disconnected');
  const [bleLog, setBleLog] = useState([]);
  const [newDevName, setNewDevName] = useState('');
  const [newDevService, setNewDevService] = useState('0000fff0-0000-1000-8000-00805f9b34fb');
  const [newDevWrite, setNewDevWrite] = useState('0000fff1-0000-1000-8000-00805f9b34fb');


  // Admin discount form
  const [discCode, setDiscCode] = useState('');
  const [discVal, setDiscVal] = useState('');
  const [discType, setDiscType] = useState('percent');
  const [discMaxUses, setDiscMaxUses] = useState(''); // '' = unlimited, 1 = one-time, N = limit
  const [discEmailOnly, setDiscEmailOnly] = useState('');

  // Checkout / Shipping (proper address)
  const [checkoutModalOpen, setCheckoutModalOpen] = useState(false);
  const [orderSuccess, setOrderSuccess] = useState(null); // last paid order for success screen
  const [isProcessingPayment, setIsProcessingPayment] = useState(false);
  const [shipFullName, setShipFullName] = useState('');
  const [shipLine1, setShipLine1] = useState('');
  const [shipLine2, setShipLine2] = useState('');
  const [shipCity, setShipCity] = useState('');
  const [shipPostcode, setShipPostcode] = useState('');
  const [shipCountry, setShipCountry] = useState('United Kingdom');
  const [shipPhone, setShipPhone] = useState('');

  // Auth
  const [authMode, setAuthMode] = useState('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [signupAgeOk, setSignupAgeOk] = useState(false);
  const [cookieConsent, setCookieConsent] = useState(() => {
    try { return localStorage.getItem('zortius_cookie_consent') || ''; } catch { return ''; }
  });
  const [authError, setAuthError] = useState('');
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [forgotMode, setForgotMode] = useState(false);
  const [forgotSent, setForgotSent] = useState(false);
  const [verifyMode, setVerifyMode] = useState(false);
  const [verifyCode, setVerifyCode] = useState('');
  const [pendingVerifyEmail, setPendingVerifyEmail] = useState('');
  const [emailVerifiedMap, setEmailVerifiedMap] = useState({});
  const [otpGateActive, setOtpGateActive] = useState(false);
  const [otpSending, setOtpSending] = useState(false);

  // Store control (admin)
  const [storeSettings, setStoreSettings] = useState({
    takingOrders: true,
    hiringOpen: false,
    blogOpen: true,
    forumOpen: true,
    commentsOpen: true,
    likesOpen: true,
    announcement: 'Welcome to Zortius.',
    statusLabel: 'Shop live',
    globalSaleEnabled: false,
    globalSalePercent: 0,
    globalSaleLabel: 'New Year sale'
  });
  const [announcementDraft, setAnnouncementDraft] = useState('');
  const [ticketReply, setTicketReply] = useState({});
  const [cmdOpen, setCmdOpen] = useState(false);
  const [cmdQuery, setCmdQuery] = useState('');
  const [newsletterEmail, setNewsletterEmail] = useState('');
  const [newsletterBusy, setNewsletterBusy] = useState(false);
  const [newsletters, setNewsletters] = useState([]);
  const [newsletterSubscribed, setNewsletterSubscribed] = useState(false);
  const [newsletterSubscribers, setNewsletterSubscribers] = useState([]);
  const [newsletterEditions, setNewsletterEditions] = useState([]);
  const [nlComment, setNlComment] = useState('');
  const [nlEditionTitle, setNlEditionTitle] = useState('');
  const [nlEditionBody, setNlEditionBody] = useState('');
  const [nlSending, setNlSending] = useState(false);
  const [unsubEmail, setUnsubEmail] = useState('');
  const [unsubBusy, setUnsubBusy] = useState(false);
  const [unsubDone, setUnsubDone] = useState(false);
  const [wishlist, setWishlist] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('zortius_wishlist') || '[]');
    } catch {
      return [];
    }
  });

  const [newReviewRating, setNewReviewRating] = useState(5);
  const [newReviewComment, setNewReviewComment] = useState('');
  const [newReviewImages, setNewReviewImages] = useState(''); // comma-separated image URLs
  const [staffReplyDraft, setStaffReplyDraft] = useState({}); // reviewId -> text
  const [profilePhone, setProfilePhone] = useState('');
  const [profileCompany, setProfileCompany] = useState('');
  const [profileBio, setProfileBio] = useState('');
  const [profileLocation, setProfileLocation] = useState('');

  // -------------------- AUTH --------------------
  useEffect(() => {
    if (!auth) {
      setAuthLoading(false);
      return;
    }

    let unsub = () => {};

    const applyUser = (currentUser) => {
      setUser(currentUser);
      if (currentUser) {
        setUserId(currentUser.uid);
        setUserName(currentUser.displayName || currentUser.email?.split('@')[0] || 'Engineer');
        const em = (currentUser.email || '').toLowerCase().trim();
        setContactEmail(currentUser.email || '');
        setContactName(currentUser.displayName || currentUser.email?.split('@')[0] || '');
        setShipFullName(currentUser.displayName || currentUser.email?.split('@')[0] || '');
        // Always derive admin from email (OTP no longer strips admin — that caused blank /admin)
        setIsAdmin(isAdminEmail(em));
        setIsFullAdmin(em === ADMIN_EMAIL.toLowerCase());
        if (isOtpUnlocked(currentUser.uid)) {
          setOtpGateActive(false);
          setVerifyMode(false);
        } else {
          // New login only — code once, then remembered until sign-out
          setOtpGateActive(true);
          setVerifyMode(true);
          setPendingVerifyEmail(em);
          setProfileModalOpen(true);
          startLoginOtpGate(currentUser);
        }
      } else {
        setUserId(null);
        setUserName('');
        setIsAdmin(false);
        setIsFullAdmin(false);
        setOtpGateActive(false);
        setVerifyMode(false);
        // Do NOT clear OTP unlock here — auth briefly nulls on load and was wiping localStorage every night
      }
      setAuthLoading(false);
    };

    (async () => {
      try {
        await setPersistence(auth, browserLocalPersistence);
      } catch (e) {
        console.warn('persistence', e);
      }

      // Finish Google redirect FIRST (critical on phones)
      try {
        const result = await getRedirectResult(auth);
        if (result?.user) {
          applyUser(result.user);
          setProfileModalOpen(false);
          setNotification({ message: 'Signed in with Google successfully.', type: 'success' });
          setTimeout(() => setNotification(null), 4000);
        }
      } catch (err) {
        console.error('getRedirectResult error:', err);
        const code = err?.code || '';
        if (code === 'auth/unauthorized-domain') {
          setNotification({
            message: 'Add zortius.vercel.app in Firebase → Authentication → Settings → Authorized domains.',
            type: 'error'
          });
          setTimeout(() => setNotification(null), 7000);
        } else if (code) {
          setNotification({ message: `Google sign-in error: ${code}`, type: 'error' });
          setTimeout(() => setNotification(null), 5000);
        }
      }

      unsub = onAuthStateChanged(auth, (currentUser) => {
        applyUser(currentUser);
      });

      // Phones sometimes restore session a moment later
      if (auth.currentUser) applyUser(auth.currentUser);
      setTimeout(() => {
        if (auth.currentUser) applyUser(auth.currentUser);
      }, 800);
      setTimeout(() => {
        if (auth.currentUser) applyUser(auth.currentUser);
      }, 2000);
    })();

    return () => unsub();
  }, []);

  // Shared login between www.zortius.com and studios.zortius.com
  useEffect(() => {
    if (!auth) return;
    const API = 'https://www.zortius.com';
    const COOKIE = 'zortius_id_token';

    const setCookie = (name, value, days = 7) => {
      try {
        const max = days * 86400;
        document.cookie = `${name}=${encodeURIComponent(value)}; domain=.zortius.com; path=/; max-age=${max}; secure; samesite=lax`;
      } catch (_) {}
    };
    const getCookie = (name) => {
      try {
        const m = document.cookie.match(new RegExp('(?:^|; )' + name + '=([^;]*)'));
        return m ? decodeURIComponent(m[1]) : '';
      } catch (_) {
        return '';
      }
    };

    const unsub = onAuthStateChanged(auth, async (u) => {
      if (u) {
        try {
          const t = await u.getIdToken();
          setCookie(COOKIE, t, 7);
          setCookie('zortius_uid', u.uid, 7);
        } catch (_) {}
      }
    });

    // If this origin has no user, try cookie → custom token (needs FIREBASE_SERVICE_ACCOUNT_JSON on Vercel)
    (async () => {
      try {
        if (auth.currentUser) return;
        const idToken = getCookie(COOKIE);
        if (!idToken || idToken.length < 20) return;
        const res = await fetch(`${API}/api/create-custom-token`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ idToken }),
        });
        if (!res.ok) return;
        const data = await res.json();
        if (data?.token) {
          await signInWithCustomToken(auth, data.token);
        }
      } catch (_) {}
    })();

    return () => unsub();
  }, []);




  useEffect(() => {
    if (!db || !userId) return;
    const unsub = onSnapshot(doc(db, 'artifacts', appId, 'users', userId), (snap) => {
      if (!snap.exists()) return;
      const d = snap.data() || {};
      if (d.displayName) setUserName(d.displayName);
      if (d.phone) setProfilePhone(d.phone);
      if (d.company) setProfileCompany(d.company);
      if (d.bio) setProfileBio(d.bio);
      if (d.location) setProfileLocation(d.location);
    });
    return () => unsub();
  }, [userId]);

  // Persist cart across refresh (guest + logged-in)
  useEffect(() => {
    try {
      const raw = localStorage.getItem('zortius_cart');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length) {
          setCart(parsed.map((item) => ({
            ...item,
            selectedColor: typeof item.selectedColor === 'object' && item.selectedColor?.label
              ? String(item.selectedColor.label)
              : (item.selectedColor || 'Standard')
          })));
        }
      }
    } catch (_) {}
  }, []);
  useEffect(() => {
    try {
      localStorage.setItem('zortius_cart', JSON.stringify(cart));
    } catch (_) {}
  }, [cart]);


  useEffect(() => {
    try {
      const host = (window.location.hostname || '').toLowerCase();
      // Only the studios subdomain is the Studios site (not zortius.com/studios)
      const studios = host === 'studios.zortius.com' || host === 'studios.localhost';
      setIsStudiosHost(studios);
      if (studios) {
        setActiveTab('studios');
        // Studios site has no /shop, /cart, etc. — always stay on /
        if (window.location.pathname !== '/' && window.location.pathname !== '') {
          window.history.replaceState({}, '', '/');
        }
      }
    } catch (_) {}
  }, []);

  // Keep Studios subdomain locked on studios experience (no shop routes)
  useEffect(() => {
    if (!isStudiosHost) return;
    if (activeTab !== 'studios' && activeTab !== 'admin') {
      setActiveTab('studios');
    }
    const path = window.location.pathname || '/';
    if (path !== '/' && path !== '/admin' && !path.startsWith('/admin')) {
      window.history.replaceState({}, '', '/');
    }
  }, [isStudiosHost, activeTab]);

  // -------------------- FIRESTORE SYNC --------------------
  useEffect(() => {
    if (!db) return;
    const unsub = onSnapshot(collection(db, 'artifacts', appId, 'products'), (snapshot) => {
      if (!snapshot.empty) setProducts(snapshot.docs.map((d) => normalizeProduct({ id: d.id, ...d.data() })));
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!db) return;
    const unsub = onSnapshot(collection(db, 'artifacts', appId, 'studioGames'), (snap) => {
      setStudioGames(snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (b.sort || 0) - (a.sort || 0) || String(a.title||'').localeCompare(String(b.title||''))));
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!db) return;
    const unsub = onSnapshot(collection(db, 'artifacts', appId, 'studioPatches'), (snap) => {
      setStudioPatches(snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => String(b.createdAt||'').localeCompare(String(a.createdAt||''))));
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!db) return;
    const unsub = onSnapshot(collection(db, 'artifacts', appId, 'studioBetas'), (snap) => {
      setStudioBetas(snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => String(b.createdAt||'').localeCompare(String(a.createdAt||''))));
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!db || !user?.uid) {
      setStudioPurchases([]);
      return;
    }
    const q = query(collection(db, 'artifacts', appId, 'studioPurchases'), where('userId', '==', user.uid));
    const unsub = onSnapshot(q, (snap) => {
      setStudioPurchases(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    }, () => {});
    return () => unsub();
  }, [user?.uid]);


  useEffect(() => {
    if (!db) return;
    const unsub = onSnapshot(doc(db, 'artifacts', appId, 'public_data', 'studio'), (snap) => {
      if (snap.exists()) {
        const d = snap.data() || {};
        setStudioHero({
          title: d.title || 'Zortius Studios',
          tagline: d.tagline || 'Games built for focus.',
          trailerUrl: d.trailerUrl || '',
          bannerUrl: d.bannerUrl || ''
        });
      }
    });
    return () => unsub();
  }, []);


  useEffect(() => {
    if (!db) return;
    const unsub = onSnapshot(collection(db, 'artifacts', appId, 'discounts'), (snapshot) => {
      const rows = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
      if (rows.length > 0) setDiscounts(rows);
    });
    return () => unsub();
  }, []);


  useEffect(() => {
    if (!db) return;
    const unsub = onSnapshot(collection(db, 'artifacts', appId, 'deviceProfiles'), (snap) => {
      const rows = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      if (rows.length) setDeviceProfiles(rows);
    });
    return () => unsub();
  }, [db]);

  // Orders: admin sees all; customers query by userId + email (rules-friendly)
  useEffect(() => {
    if (!db || !user) {
      if (!user) setOrders([]);
      return;
    }
    const sortOrders = (list) =>
      list.sort((a, b) => new Date(b.createdAt || b.date || 0) - new Date(a.createdAt || a.date || 0));

    if (isAdmin) {
      const unsub = onSnapshot(collection(db, 'artifacts', appId, 'orders'), (snapshot) => {
        setOrders(sortOrders(snapshot.docs.map((d) => ({ docId: d.id, ...d.data() }))));
      });
      return () => unsub();
    }

    const email = (user.email || '').toLowerCase();
    const map = new Map();
    const publish = () => setOrders(sortOrders([...map.values()]));

    const unsubs = [];
    if (user.uid) {
      unsubs.push(
        onSnapshot(query(collection(db, 'artifacts', appId, 'orders'), where('userId', '==', user.uid)), (snap) => {
          snap.docs.forEach((d) => map.set(d.id, { docId: d.id, ...d.data() }));
          publish();
        })
      );
    }
    if (email) {
      unsubs.push(
        onSnapshot(query(collection(db, 'artifacts', appId, 'orders'), where('customerEmail', '==', email)), (snap) => {
          snap.docs.forEach((d) => map.set(d.id, { docId: d.id, ...d.data() }));
          publish();
        })
      );
    }
    return () => unsubs.forEach((u) => u());
  }, [db, user, isAdmin]);

  useEffect(() => {
    if (!db) return;
    const unsubs = [
      onSnapshot(collection(db, 'artifacts', appId, 'applicationSections'), (snap) =>
        setApplicationSections(
          snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (a.name || '').localeCompare(b.name || ''))
        )
      ),
      onSnapshot(collection(db, 'artifacts', appId, 'jobApplications'), (snap) =>
        setJobApplications(
          snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (a.title || '').localeCompare(b.title || ''))
        )
      ),
      onSnapshot(collection(db, 'artifacts', appId, 'applicationSubmissions'), (snap) =>
        setApplicationSubmissions(
          snap.docs
            .map((d) => ({ id: d.id, ...d.data() }))
            .sort((a, b) => new Date(b.submittedAt || 0) - new Date(a.submittedAt || 0))
        )
      )
    ];
    return () => unsubs.forEach((u) => u());
  }, []);

  // Reviews map
  useEffect(() => {
    if (!db) return;
    const unsub = onSnapshot(collection(db, 'artifacts', appId, 'productReviews'), (snap) => {
      const map = {};
      snap.docs.forEach((d) => {
        const r = { id: d.id, ...d.data() };
        const pid = r.productId || 'unknown';
        if (!map[pid]) map[pid] = [];
        map[pid].push(r);
      });
      Object.keys(map).forEach((k) => {
        map[k].sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
      });
      setReviews(map);
    });
    return () => unsub();
  }, []);

  // Public store settings
  useEffect(() => {
    if (!db) return;
    const unsub = onSnapshot(doc(db, 'artifacts', appId, 'public_data', 'settings'), (snap) => {
      if (snap.exists()) {
        const d = snap.data();
        setStoreSettings({
          takingOrders: d.takingOrders !== false,
          hiringOpen: !!d.hiringOpen,
          blogOpen: d.blogOpen !== false,
          forumOpen: d.forumOpen !== false,
          commentsOpen: d.commentsOpen !== false,
          likesOpen: d.likesOpen !== false,
          announcement: d.announcement || 'Welcome to Zortius.',
          statusLabel: d.statusLabel || (d.takingOrders === false ? 'Browse only' : 'Shop live'),
          globalSaleEnabled: !!d.globalSaleEnabled,
          globalSalePercent: Number.isFinite(Number(d.globalSalePercent)) ? Number(d.globalSalePercent) : 0,
          globalSaleLabel: d.globalSaleLabel || 'Sale'
        });
        if (Array.isArray(d.productCategories) && d.productCategories.length) {
          setProductCategories(d.productCategories.filter(Boolean));
        }
        setAnnouncementDraft(d.announcement || '');
      }
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem('zortius_wishlist', JSON.stringify(wishlist));
    } catch (_) {}
  }, [wishlist]);

  const toggleWishlist = (product) => {
    if (!product?.id) return;
    setWishlist((prev) => {
      const exists = prev.some((x) => x.id === product.id);
      if (exists) {
        showNotification('Removed from saved');
        return prev.filter((x) => x.id !== product.id);
      }
      showNotification('Saved for later');
      return [...prev, { id: product.id, name: product.name, price: product.price, image: product.image }];
    });
  };

  // Cmd+K command palette
  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((v) => !v);
      }
      if (e.key === 'Escape') setCmdOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Newsletter signups
  useEffect(() => {
    if (!db) return;
    const unsub = onSnapshot(collection(db, 'artifacts', appId, 'newsletter'), (snap) => {
      setNewsletters(
        snap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0))
      );
    });
    return () => unsub();
  }, []);

  // Unlock updates hub if signed-in email is on newsletter list
  useEffect(() => {
    const em = (user?.email || '').toLowerCase().trim();
    if (!em) return;
    if (newsletters.some((n) => (n.email || '').toLowerCase() === em)) {
      setNewsletterSubscribed(true);
      try { localStorage.setItem('zortius_newsletter_' + em, '1'); } catch (_) {}
    }
  }, [user, newsletters]);

  // Pre-orders list (admin)
  useEffect(() => {
    if (!db) return;
    const unsub = onSnapshot(collection(db, 'artifacts', appId, 'preorders'), (snap) => {
      setPreorders(
        snap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0))
      );
    });
    return () => unsub();
  }, []);

  // Blog posts
  useEffect(() => {
    if (!db) return;
    const unsub = onSnapshot(collection(db, 'artifacts', appId, 'blogPosts'), (snap) => {
      setBlogPosts(
        snap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0))
      );
    });
    return () => unsub();
  }, []);

  // Forum threads
  useEffect(() => {
    if (!db) return;
    const unsub = onSnapshot(collection(db, 'artifacts', appId, 'forumThreads'), (snap) => {
      setForumThreads(
        snap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .sort((a, b) => new Date(b.updatedAt || b.createdAt || 0) - new Date(a.updatedAt || a.createdAt || 0))
      );
    });
    return () => unsub();
  }, []);

  // Support tickets (admin)
  useEffect(() => {
    if (!db || !isAdmin) {
      if (!isAdmin) setSupportTickets([]);
      return;
    }
    const unsub = onSnapshot(collection(db, 'artifacts', appId, 'supportTickets'), (snap) => {
      setSupportTickets(
        snap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0))
      );
    });
    return () => unsub();
  }, [isAdmin]);

  // -------------------- ROUTING --------------------
  const routeToTab = (path) => {
    const host = (typeof window !== 'undefined' ? window.location.hostname : '').toLowerCase();
    const onStudios = host === 'studios.zortius.com' || host === 'studios.localhost';
    const clean = (path || '/').replace(/\/$/, '') || '/';
    // studios.zortius.com is ONLY the studios site — never shop/home of main store
    if (onStudios) {
      if (clean === '/admin' || clean.startsWith('/admin')) return 'admin';
      return 'studios';
    }
    if (clean === '/' || clean === '/home') return 'home';
    if (clean === '/admin') return 'admin';
    // Main store: no /studios path — Studios lives on studios.zortius.com
    if (clean === '/studios' || clean.startsWith('/studios/')) return 'home';
    if (clean === '/shop' || clean.startsWith('/shop/')) return 'shop';
    if (clean === '/cart') return 'cart';
    if (clean === '/account/orders') return 'orders';
    if (clean === '/order-success') return 'order-success';
    if (clean === '/careers' || clean.startsWith('/careers/')) return 'applications';
    if (clean === '/about') return 'about';
    if (clean === '/contact') return 'contact';
    if (clean === '/faq') return 'faq';
    if (clean === '/privacy') return 'privacy';
    if (clean === '/terms') return 'terms';
    if (clean === '/cookies') return 'cookies';
    if (clean === '/refunds' || clean === '/refund') return 'refunds';
    if (clean === '/account') return 'account';
    if (clean === '/blog' || clean.startsWith('/blog/')) return 'blog';
    if (clean === '/forum' || clean.startsWith('/forum/')) return 'forum';
    if (clean === '/compare') return 'compare';
    if (clean === '/wishlist') return 'wishlist';
    if (clean === '/shipping' || clean === '/returns') return 'shipping';
    if (clean === '/unsubscribe' || clean.startsWith('/unsubscribe')) return 'unsubscribe';
    if (clean === '/newsletter' || clean === '/updates') return 'newsletter';
    if (clean === '/socials' || clean === '/community') return 'socials';
    if (clean === '/dmca') return 'dmca';
    return 'notfound';
  };

  const copyText = async (text, label = 'Copied') => {
    try {
      await navigator.clipboard.writeText(String(text || ''));
      showNotification(label);
    } catch {
      showNotification('Could not copy', 'error');
    }
  };

  const shareProduct = async (product) => {
    if (!product) return;
    const url = `${window.location.origin}/shop/${product.slug || product.id}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: product.name, text: product.name + ' — Zortius', url });
      } else {
        await copyText(url, 'Product link copied');
      }
    } catch (_) {}
  };

  const navigateTo = (tab, path) => {
    const host = (window.location.hostname || '').toLowerCase();
    const onStudios = host === 'studios.zortius.com' || host === 'studios.localhost';
    if (onStudios && tab !== 'studios' && tab !== 'admin') {
      // Leave studios site for main store
      if (tab === 'shop' || path === '/shop') {
        window.location.href = 'https://www.zortius.com/shop';
        return;
      }
      if (tab === 'home' || path === '/') {
        window.location.href = 'https://www.zortius.com/';
        return;
      }
      window.location.href = 'https://www.zortius.com' + (path || '/');
      return;
    }
    setActiveTab(tab);
    // Only clear product when leaving product detail (not when opening one)
    if (!path || !String(path).startsWith('/shop/')) {
      setSelectedProduct(null);
    }
    if (onStudios) {
      if (tab === 'admin') {
        if (window.location.pathname !== '/admin') window.history.pushState({}, '', '/admin');
      } else if (window.location.pathname !== '/') {
        window.history.pushState({}, '', '/');
      }
    } else if (path && window.location.pathname !== path) {
      window.history.pushState({}, '', path);
    }
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  useEffect(() => {
    const onScroll = () => setShowBackTop(window.scrollY > 480);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Escape closes overlays
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      setMobileMenuOpen(false);
      setAiDrawerOpen(false);
      setProfileModalOpen(false);
      setContactModalOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    const syncRoute = () => {
      const path = window.location.pathname;
      setActiveTab(routeToTab(path));
      if (path.startsWith('/careers/')) {
        const slug = path.split('/')[2];
        const found = jobApplications.find((a) => a.slug === slug || a.id === slug);
        if (found) setSelectedApplication(found);
      } else if (path.startsWith('/shop/')) {
        const productSlug = path.split('/')[2];
        const foundProduct = products.find((p) => p.id === productSlug || p.slug === productSlug);
        if (foundProduct) {
          setSelectedProduct(foundProduct);
          if (foundProduct.options?.colors?.length) {
          const cols = foundProduct.options.colors;
          const firstOk = cols.find((col) => !colorIsSoldOut(col, foundProduct)) || cols[0];
          setSelectedColor(typeof firstOk === 'string' ? firstOk : (firstOk?.label || String(firstOk || 'Standard')));
        }
        }
      } else if (path === '/shop' || path === '/') {
        setSelectedProduct(null);
      }
    };
    syncRoute();
    window.addEventListener('popstate', syncRoute);
    return () => window.removeEventListener('popstate', syncRoute);
  }, [jobApplications.length, products.length]);

  // -------------------- HELPERS --------------------
  const saveUserDataToFirestore = async (updatedCart = cart, updatedOrders = orders, customName = userName) => {
    if (!db || !userId) return;
    try {
      const userRef = doc(db, 'artifacts', appId, 'users', userId);
      await setDoc(
        userRef,
        {
          cart: updatedCart,
          orders: updatedOrders,
          displayName: customName,
          phone: profilePhone || '',
          company: profileCompany || '',
          bio: profileBio || '',
          location: profileLocation || '',
          updatedAt: new Date().toISOString()
        },
        { merge: true }
      );
    } catch (e) {
      console.error('Firestore save error:', e);
    }
  };

  const showNotification = (msg, type = 'success') => {
    setNotification({ message: msg, type });
    setTimeout(() => setNotification(null), 3500);
  };


  
  const saveStudioHero = async () => {
    if (!db || !isAdmin) return;
    await setDoc(doc(db, 'artifacts', appId, 'public_data', 'studio'), { ...studioHero, updatedAt: new Date().toISOString() }, { merge: true });
    showNotification('Studios homepage saved');
  };

  const saveStudioGame = async (e) => {
    e?.preventDefault?.();
    if (!db || !isAdmin) return;
    if (!sgTitle.trim()) {
      showNotification('Game title required', 'error');
      return;
    }
    const payload = {
      title: sgTitle.trim(),
      description: sgDesc.trim(),
      coverUrl: sgCover.trim(),
      trailerUrl: sgTrailer.trim(),
      downloadUrl: sgDownload.trim(),
      status: sgStatus || 'released',
      price: Math.max(0, Number(sgPrice) || 0),
      platforms: (sgPlatforms || '').split(',').map((x) => x.trim()).filter(Boolean),
      updatedAt: new Date().toISOString()
    };
    if (sgEditingId) {
      await updateDoc(doc(db, 'artifacts', appId, 'studioGames', sgEditingId), payload);
      showNotification('Game updated');
    } else {
      await addDoc(collection(db, 'artifacts', appId, 'studioGames'), { ...payload, createdAt: new Date().toISOString(), sort: Date.now() });
      showNotification('Game added');
    }
    setSgEditingId(null);
    setSgTitle('');
    setSgDesc('');
    setSgCover('');
    setSgTrailer('');
    setSgDownload('');
    setSgStatus('released');
    setSgPlatforms('Windows, Mac');
    setSgPrice('0');
  };

  const editStudioGame = (g) => {
    setSgEditingId(g.id);
    setSgTitle(g.title || '');
    setSgDesc(g.description || '');
    setSgCover(g.coverUrl || '');
    setSgTrailer(g.trailerUrl || '');
    setSgDownload(g.downloadUrl || '');
    setSgStatus(g.status || 'released');
    setSgPlatforms((g.platforms || []).join(', '));
    setSgPrice(String(g.price != null ? g.price : 0));
  };

  const deleteStudioGame = async (id) => {
    if (!db || !isAdmin || !id) return;
    if (!window.confirm('Delete this game?')) return;
    await deleteDoc(doc(db, 'artifacts', appId, 'studioGames', id));
    showNotification('Game deleted');
  };

  const saveStudioPatch = async (e) => {
    e?.preventDefault?.();
    if (!db || !isAdmin) return;
    if (!spTitle.trim() || !spBody.trim()) {
      showNotification('Patch title and notes required', 'error');
      return;
    }
    await addDoc(collection(db, 'artifacts', appId, 'studioPatches'), {
      title: spTitle.trim(),
      body: spBody.trim(),
      version: spVersion.trim() || '',
      gameId: spGameId || null,
      gameTitle: (studioGames.find((g) => g.id === spGameId) || {}).title || '',
      createdAt: new Date().toISOString()
    });
    setSpTitle('');
    setSpBody('');
    setSpVersion('');
    showNotification('Patch notes published');
  };

  const deleteStudioPatch = async (id) => {
    if (!db || !isAdmin || !id) return;
    await deleteDoc(doc(db, 'artifacts', appId, 'studioPatches', id));
    showNotification('Patch deleted');
  };

  const submitStudioBeta = async (e) => {
    e?.preventDefault?.();
    const em = (betaEmail || user?.email || '').trim().toLowerCase();
    if (!em.includes('@')) {
      showNotification('Enter a valid email', 'error');
      return;
    }
    if (!db) return;
    await addDoc(collection(db, 'artifacts', appId, 'studioBetas'), {
      email: em,
      gameId: betaGameId || null,
      gameTitle: (studioGames.find((g) => g.id === betaGameId) || {}).title || 'General',
      note: (betaNote || '').trim(),
      createdAt: new Date().toISOString(),
      userId: user?.uid || null
    });
    showNotification('You are on the beta list');
    setBetaNote('');
    if (!user) setBetaEmail('');
  };

  const deleteStudioBeta = async (id) => {
    if (!db || !isAdmin || !id) return;
    await deleteDoc(doc(db, 'artifacts', appId, 'studioBetas', id));
    showNotification('Beta signup removed');
  };


  
  // After Stripe: unlock download (backup if webhook already wrote the same sessionId)
  useEffect(() => {
    const q = new URLSearchParams(window.location.search || '');
    if (q.get('purchase') !== 'success' || !q.get('game') || !user?.uid || !db) return;
    const gameId = q.get('game');
    const sessionId = q.get('session_id') || '';
    const game = studioGames.find((g) => g.id === gameId);
    (async () => {
      try {
        // Only query by userId (allowed by rules). sessionId-only queries are blocked by security rules.
        let already = false;
        try {
          const existing = await getDocs(
            query(
              collection(db, 'artifacts', appId, 'studioPurchases'),
              where('userId', '==', user.uid),
              limit(50)
            )
          );
          already = existing.docs.some((d) => {
            const data = d.data() || {};
            return data.gameId === gameId && (data.status === 'paid' || !data.status);
          });
        } catch (e) {
          console.warn('purchase check', e);
        }

        if (!already) {
          const payload = {
            userId: user.uid,
            email: (user.email || '').toLowerCase(),
            gameId,
            gameTitle: game?.title || '',
            sessionId: sessionId || null,
            status: 'paid',
            createdAt: new Date().toISOString(),
            source: 'client_return',
          };
          const ref = await addDoc(collection(db, 'artifacts', appId, 'studioPurchases'), payload);
          // Optimistic UI so button flips immediately
          setStudioPurchases((prev) => {
            if (prev.some((p) => p.gameId === gameId)) return prev;
            return [...prev, { id: ref.id, ...payload }];
          });
        }

        showNotification(
          game?.downloadUrl
            ? 'Purchased! Opening download…'
            : 'Purchased! Admin still needs to set a download URL.'
        );
        if (game?.downloadUrl) {
          try { window.open(game.downloadUrl, '_blank', 'noopener,noreferrer'); } catch (_) {}
        }
        window.history.replaceState({}, '', '/');
      } catch (e) {
        console.error(e);
        showNotification('Payment received but unlock failed — contact help@zortius.com', 'error');
      }
    })();
  }, [user?.uid, studioGames]);

const hasStudioPurchase = (gameId) => {
    if (!gameId) return false;
    return studioPurchases.some((p) => String(p.gameId) === String(gameId) && (p.status === 'paid' || !p.status));
  };

  const buyStudioGame = async (game) => {
    if (!game?.id) return;
    const price = Number(game.price) || 0;
    if (price <= 0) {
      if (game.downloadUrl) window.open(game.downloadUrl, '_blank', 'noopener,noreferrer');
      else showNotification('No download link yet.', 'error');
      return;
    }
    if (!user) {
      showNotification('Sign in to buy and unlock the download.', 'error');
      setProfileModalOpen(true);
      return;
    }
    if (hasStudioPurchase(game.id)) {
      if (game.downloadUrl) window.open(game.downloadUrl, '_blank', 'noopener,noreferrer');
      return;
    }
    try {
      if (price > 0 && price < 0.3) {
        showNotification('Paid games need price at least £0.30 (Stripe minimum), or 0 for free.', 'error');
        return;
      }
      const res = await fetch(`${getApiBase()}/api/create-checkout-session`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          modeType: 'studio_download',
          skipShipping: true,
          customerEmail: user.email,
          userId: user.uid,
          successUrl: 'https://studios.zortius.com/?purchase=success&game=' + encodeURIComponent(game.id) + '&session_id={CHECKOUT_SESSION_ID}',
          cancelUrl: 'https://studios.zortius.com/?purchase=cancel',
          metadata: { gameId: game.id, gameTitle: game.title || '' },
          items: [{
            name: (game.title || 'Studio download').slice(0, 100),
            price: Number(price),
            qty: 1,
            image: (game.coverUrl && String(game.coverUrl).startsWith('https://')) ? game.coverUrl : ''
          }],
        }),
      });
      let data = {};
      try { data = await res.json(); } catch (_) {}
      if (res.ok && data.url) {
        window.location.href = data.url;
        return;
      }
      const msg = data.error || data.message || ('Checkout failed (' + res.status + ')');
      console.error('Checkout error', res.status, data);
      showNotification(msg, 'error');
    } catch (e) {
      console.error(e);
      showNotification(e?.message || 'Checkout failed — network or Stripe key', 'error');
    }
  };

  const downloadStudioGame = (game) => {
    const price = Number(game.price) || 0;
    const owned = hasStudioPurchase(game.id) || isAdmin;
    if (price > 0 && !owned) {
      buyStudioGame(game);
      return;
    }
    if (game.downloadUrl) {
      window.open(game.downloadUrl, '_blank', 'noopener,noreferrer');
      showNotification('Download started — check your browser downloads / new tab.');
      return;
    }
    showNotification('Purchased, but no download link is set yet. Contact help@zortius.com', 'error');
  };

const handlePreorder = async (product = null, opts = {}) => {
    const source = opts.source || (product?.studioGame ? 'studio' : 'hardware');
    const em = (waitlistEmail || user?.email || '').trim().toLowerCase();
    if (!em || !em.includes('@')) {
      showNotification('Enter your email to pre-order / join the list.', 'error');
      return;
    }
    setWaitlistSubmitting(true);
    try {
      if (db) {
        const productId = product?.id || opts.gameId || null;
        const productName = product?.name || product?.title || opts.gameTitle || 'General interest';

        if (product && product.options?.types?.length) {
          const miss = missingRequiredOptions(product, selectedTypeMap);
          if (miss.length) {
            showNotification('Please fill required options: ' + miss.join(', '), 'error');
            setWaitlistSubmitting(false);
            return;
          }
        }

        // ONE active pre-order per email per item (Firestore is source of truth).
        // If admin deletes the row (or it is removed in Firebase), they can pre-order again.
        const localKey = 'zortius_preorders_' + em;
        const localId = productId || ('general_' + source);
        let firestoreHasDup = false;
        try {
          const q2 = query(collection(db, 'artifacts', appId, 'preorders'), where('email', '==', em), limit(80));
          const existing = await getDocs(q2);
          firestoreHasDup = existing.docs.some((d) => {
            const data = d.data() || {};
            if (productId) return data.productId === productId;
            return !data.productId && (data.source || 'hardware') === source;
          });
        } catch (_) {}
        if (firestoreHasDup) {
          showNotification('You already pre-ordered this item with this email.', 'error');
          setWaitlistSubmitting(false);
          return;
        }
        // Clear stale local flag if Firestore no longer has the entry (e.g. admin deleted)
        try {
          const localIds = JSON.parse(localStorage.getItem(localKey) || '[]');
          if (localIds.includes(localId)) {
            localStorage.setItem(localKey, JSON.stringify(localIds.filter((x) => x !== localId)));
          }
        } catch (_) {}

        const typeMap =
          product && selectedProduct && product.id === selectedProduct.id
            ? { ...selectedTypeMap }
            : {};
        if (product && selectedProduct && product.id === selectedProduct.id) {
          (product.options?.types || []).forEach((g) => {
            if (!typeMap[g.name] && g.values?.[0] && !g.values[0].soldOut) {
              typeMap[g.name] = { ...g.values[0], __type: g.name };
            }
          });
        }
        const optionsLabel = formatOptionsLabel(typeMap, selectedColor);
        await addDoc(collection(db, 'artifacts', appId, 'preorders'), {
          email: em,
          productId,
          productName,
          color: colorLabel(selectedColor) || null,
          selectedTypes: typeMap,
          optionsLabel: optionsLabel || null,
          source, // hardware | studio
          createdAt: new Date().toISOString(),
          userId: user?.uid || null
        });
      }
      try {
        const key = 'zortius_preorders_' + em;
        const prev = JSON.parse(localStorage.getItem(key) || '[]');
        const id = product?.id || opts.gameId || ('general_' + source);
        if (!prev.includes(id)) {
          prev.push(id);
          localStorage.setItem(key, JSON.stringify(prev));
        }
      } catch (_) {}
      await sendActualEmail(
        EMAIL_CONTACT,
        em,
        em.split('@')[0],
        'PREORDER',
        'REGISTERED',
        `Hi,

Thanks for your interest in ${product?.name || product?.title || opts.gameTitle || 'Zortius'}. You are on the pre-order list. We will contact you when ordering opens.

— Zortius`
      );
      showNotification('You are on the pre-order list. We will email you at launch.');
      if (!user) setWaitlistEmail('');
    } catch (err) {
      console.error(err);
      showNotification('Could not register pre-order. Try again.', 'error');
    } finally {
      setWaitlistSubmitting(false);
    }
  };



  const handleJoinWaitlist = async (e) => {
    e.preventDefault();
    const em = (waitlistEmail || '').trim();
    if (!em || !em.includes('@')) {
      showNotification('Enter a valid email to join the waitlist.', 'error');
      return;
    }
    setWaitlistSubmitting(true);
    try {
      if (db) {
        await addDoc(collection(db, 'artifacts', appId, 'waitlist'), {
          email: em.toLowerCase(),
          createdAt: new Date().toISOString(),
          source: 'shop-banner'
        });
      }
      await sendActualEmail(
        EMAIL_CONTACT,
        em,
        em.split('@')[0],
        'WAITLIST',
        'JOINED',
        `Hi,\n\nYou have joined the Zortius launch waitlist. We will email you when orders open.\n\n— Zortius Team`
      );
      setWaitlistEmail('');
      showNotification('You are on the waitlist. We will notify you at launch.');
    } catch (err) {
      console.error(err);
      showNotification('Could not join waitlist. Try again.', 'error');
    } finally {
      setWaitlistSubmitting(false);
    }
  };


  // -------------------- EMAIL (Resend /api/send-email) --------------------
    const sendActualEmail = async (templateId, toEmail, customerName, orderId, statusVal, messageDetails) => {
    // Rate limit
    try {
      const key = 'zortius_email_rl';
      const now = Date.now();
      const arr = JSON.parse(sessionStorage.getItem(key) || '[]').filter((t) => now - t < 60000);
      if (arr.length >= 8) throw new Error('Too many emails from this browser. Wait a minute.');
      arr.push(now);
      sessionStorage.setItem(key, JSON.stringify(arr));
    } catch (e) {
      if (e.message && e.message.startsWith('Too many')) throw e;
    }

    const oid = orderId != null ? String(orderId) : '';
    const st = statusVal != null ? String(statusVal) : '';
    const name = customerName || (toEmail || '').split('@')[0] || 'there';
    const bodyText = String(messageDetails || '').trim() || 'Message from Zortius.';
    const time = new Date().toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });

    let subject = 'Zortius — message';
    if (oid === 'VERIFY' || oid.startsWith('VERIFY')) {
      const codeMatch = bodyText.match(/\b(\d{6})\b/);
      const code = codeMatch ? codeMatch[1] : st;
      subject = `Zortius code ${code} — check inbox & junk`;
    } else if (oid === 'SUPPORT-TICKET' || oid.startsWith('SUPPORT')) {
      subject = `Zortius support [${oid}] ${st}`.trim();
    } else if (oid === 'SUPPORT-REPLY') {
      subject = 'Re: your Zortius support request';
    } else if (oid === 'NEWSLETTER') {
      subject = 'Welcome to Zortius updates';
    } else if (oid === 'PREORDER-UPDATE') {
      subject = 'Zortius pre-order update';
    } else if (oid.startsWith('APPLICATION-')) {
      subject = `Zortius application – ${st || 'Received'}`;
    } else if (st === 'PAID' || (oid && oid !== 'N/A' && /paid|order/i.test(st + oid))) {
      subject = `Order confirmed — ${oid || 'Zortius'}`;
    } else if (oid && oid !== 'N/A') {
      subject = `Order #${oid} – Zortius`;
    }

    const safeHtml = bodyText
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/\n/g, '<br/>');

    const html = `
      <div style="font-family:system-ui,-apple-system,sans-serif;max-width:560px;margin:0 auto;color:#111">
        <p style="font-size:16px">Hi ${name.replace(/</g, '')},</p>
        <div style="font-size:15px;line-height:1.5;margin:16px 0">${safeHtml}</div>
        <p style="font-size:12px;color:#666">Order/ref: ${oid || '—'} · Status: ${st || '—'} · ${time}</p>
        <p style="font-size:12px;color:#666">— Zortius · <a href="https://www.zortius.com">www.zortius.com</a> · help@zortius.com</p>
        <p style="font-size:11px;color:#999">If this is a marketing email, unsubscribe: https://www.zortius.com/unsubscribe</p>
      </div>`;

    // Prefer www (apex redirects and can drop POST)
    const endpoints = [
      `${API_BASE}/api/send-email`,
      `${window.location.origin}/api/send-email`
    ];
    // unique
    const urls = [...new Set(endpoints)];

    let lastErr = null;
    for (const url of urls) {
      try {
        const response = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            to: toEmail,
            subject,
            html,
            text: bodyText + `\n\n— Zortius\nhttps://www.zortius.com`
          })
        });
        if (response.ok) {
          const data = await response.json().catch(() => ({}));
          console.log('[Resend] sent →', toEmail, data.id || '');
          return data;
        }
        lastErr = await response.text();
      } catch (err) {
        lastErr = err;
      }
    }
    console.error('Resend send failed:', lastErr);
    throw lastErr instanceof Error ? lastErr : new Error(String(lastErr || 'Email send failed'));
  };

  // -------------------- CONTACT --------------------
  const rateLimitAction = (key, maxPerHour = 3) => {
    try {
      const storageKey = 'zortius_rl_' + key;
      const now = Date.now();
      const arr = JSON.parse(localStorage.getItem(storageKey) || '[]').filter((t) => now - t < 60 * 60 * 1000);
      if (arr.length >= maxPerHour) return { ok: false };
      arr.push(now);
      localStorage.setItem(storageKey, JSON.stringify(arr));
      return { ok: true };
    } catch {
      return { ok: true };
    }
  };

  const handleSendContactInquiry = async (e) => {
    e.preventDefault();
    if (!contactName || !contactEmail || !contactInquiry) {
      showNotification('Please complete all contact fields.', 'error');
      return;
    }
    if (!rateLimitAction('contact', 3).ok) {
      showNotification('Limit: 3 contact messages per hour. Email ' + SUPPORT_EMAIL + ' if urgent.', 'error');
      return;
    }
    setIsSendingContact(true);
    const inquiryMessage = `Client Name: ${contactName}\nClient Email: ${contactEmail}\n\nMessage:\n${contactInquiry}`;
    await sendActualEmail(EMAIL_CONTACT, contactEmail, contactName, 'SUPPORT-INQUIRY', 'RECEIVED', inquiryMessage);
    setIsSendingContact(false);
    setContactModalOpen(false);
    setContactInquiry('');
    showNotification('Inquiry sent! We will reply from ' + HELLO_EMAIL + ' or ' + SUPPORT_EMAIL + '.', 'success');
  };

  // -------------------- AUTH HANDLERS --------------------

  const generateVerifyCode = () => String(Math.floor(100000 + Math.random() * 900000));

  const otpSessionKey = (uid) => `zortius_otp_ok_${uid || 'x'}`;
  // Persist across refreshes until sign-out (or 30 days)
  const isOtpUnlocked = (uid) => {
    if (!uid) return false;
    try {
      const raw = localStorage.getItem(otpSessionKey(uid));
      if (!raw) return false;
      if (raw === '1') return true;
      const ts = Number(raw);
      if (!Number.isFinite(ts)) return false;
      return Date.now() - ts < 90 * 24 * 60 * 60 * 1000;
    } catch {
      return false;
    }
  };
  const setOtpUnlocked = (uid) => {
    try {
      localStorage.setItem(otpSessionKey(uid), String(Date.now()));
    } catch (_) {}
  };
  const clearOtpUnlocked = (uid) => {
    try {
      if (uid) {
        localStorage.removeItem(otpSessionKey(uid));
        sessionStorage.removeItem(otpSessionKey(uid));
        sessionStorage.removeItem(`zortius_otp_sent_${uid}`);
      } else {
        Object.keys(localStorage).forEach((k) => {
          if (k.startsWith('zortius_otp_ok_')) localStorage.removeItem(k);
        });
      }
    } catch (_) {}
  };

  const sendVerifyCodeEmail = async (toEmail, code, name) => {
    await sendActualEmail(
      EMAIL_CONTACT,
      toEmail,
      name || toEmail.split('@')[0],
      'VERIFY',
      'CODE',
      `Zortius sign-in verification\n\nYour one-time code: ${code}\n\nEnter this code on https://zortius.com to finish signing in.\n\nExpires in 30 minutes.\n\nTip: If you do not see this email within a minute, check Junk / Spam / Promotions.\n\nIf you did not request this, ignore this message.\n\n— Zortius\nhttps://zortius.com`
    );
  };

  const saveVerifyCode = async (em, code, uid) => {
    if (!db) return;
    await setDoc(doc(db, 'artifacts', appId, 'emailCodes', em.toLowerCase()), {
      code,
      uid: uid || null,
      createdAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 30 * 60 * 1000).toISOString()
    });
  };

  const markEmailVerified = async (em, uid) => {
    if (!db || !uid) return;
    await setDoc(doc(db, 'artifacts', appId, 'users', uid), { emailVerified: true, email: em.toLowerCase() }, { merge: true });
    setEmailVerifiedMap((m) => ({ ...m, [em.toLowerCase()]: true }));
  };

  const isEmailVerifiedUser = async (uid, em) => {
    if (!db || !uid) return false;
    // Google accounts are trusted
    return new Promise((resolve) => {
      const unsub = onSnapshot(doc(db, 'artifacts', appId, 'users', uid), (snap) => {
        unsub();
        const data = snap.data() || {};
        resolve(!!data.emailVerified);
      }, () => resolve(false));
    });
  };


  const startLoginOtpGate = async (currentUser) => {
    if (!currentUser?.email) return;
    const em = currentUser.email.toLowerCase().trim();
    if (isOtpUnlocked(currentUser.uid)) {
      setOtpGateActive(false);
      setVerifyMode(false);
      return;
    }
    setPendingVerifyEmail(em);
    setVerifyMode(true);
    setOtpGateActive(true);
    setVerifyCode('');
    setProfileModalOpen(true);
    setAuthError('');
    // One code per window — survive tab close (localStorage) + block parallel double-calls
    const sendKey = `zortius_otp_sent_${currentUser.uid}`;
    const lockKey = `zortius_otp_lock_${currentUser.uid}`;
    try {
      const last = localStorage.getItem(sendKey);
      if (last && Date.now() - Number(last) < 90 * 1000) {
        showNotification('Use the code already emailed (or wait a minute to resend).');
        return;
      }
      if (localStorage.getItem(lockKey) === '1') return;
      localStorage.setItem(lockKey, '1');
      localStorage.setItem(sendKey, String(Date.now()));
    } catch (_) {}
    if (otpSending) return;
    setOtpSending(true);
    try {
      const code = generateVerifyCode();
      await saveVerifyCode(em, code, currentUser.uid);
      await sendVerifyCodeEmail(em, code, currentUser.displayName || em.split('@')[0]);
      showNotification('Enter the 6-digit code we emailed you (check junk).');
    } catch (err) {
      console.error(err);
      try {
        localStorage.removeItem(sendKey);
        localStorage.removeItem(lockKey);
      } catch (_) {}
      setAuthError('Could not send code. Tap Resend or use Contact support.');
    } finally {
      setOtpSending(false);
      try {
        localStorage.removeItem(lockKey);
      } catch (_) {}
    }
  };


  const toggleJobRoleOpen = async (application) => {
    if (!db || !isAdmin || !application?.id) return;
    const next = application.roleOpen === false;
    try {
      await setDoc(
        doc(db, 'artifacts', appId, 'jobApplications', application.id),
        { roleOpen: next, updatedAt: new Date().toISOString() },
        { merge: true }
      );
      showNotification(next ? `"${application.title}" is OPEN` : `"${application.title}" is CLOSED`);
    } catch (err) {
      console.error(err);
      showNotification('Could not update role', 'error');
    }
  };

  const saveStoreSettings = async (patch) => {
    if (!db || !isAdmin) return;
    const next = { ...storeSettings, ...patch, updatedAt: new Date().toISOString() };
    await setDoc(doc(db, 'artifacts', appId, 'public_data', 'settings'), next, { merge: true });
    setStoreSettings(next);
    if (Array.isArray(patch.productCategories)) {
      setProductCategories(patch.productCategories.filter(Boolean));
    }
    showNotification('Store settings saved.');
  };

  const sendOrderStatusEmail = async (order, statusLabel) => {
    const em = (order?.email || order?.customerEmail || '').trim();
    if (!em || !em.includes('@')) return;
    const unsubUrl = `https://zortius.com/unsubscribe?email=${encodeURIComponent(em.toLowerCase())}`;
    await sendActualEmail(
      EMAIL_CONTACT,
      em,
      order?.name || em.split('@')[0],
      'ORDER',
      (statusLabel || order?.status || 'UPDATE').toUpperCase(),
      `Order update from Zortius\n\nStatus: ${statusLabel || order?.status}\nRef: ${order?.id || '—'}\n\nTrack or manage from your account when signed in.\n\n— Zortius\nhttps://zortius.com\n\nMarketing unsub (not order mail): ${unsubUrl}`
    );
  };

  const updateOrderStatus = async (order, nextStatus, trackingNumber = '') => {
    if (!isAdmin || !db || !order?.docId) {
      showNotification('Cannot update order', 'error');
      return;
    }
    try {
      const tracking = (trackingNumber || order.tracking || '').trim();
      await updateDoc(doc(db, 'artifacts', appId, 'orders', order.docId), {
        status: nextStatus,
        ...(tracking ? { tracking } : {}),
        updatedAt: new Date().toISOString()
      });
      const em = (order.customerEmail || '').trim();
      if (em) {
        try {
          const trackLine = tracking ? `\nTracking: ${tracking}` : '';
          await sendActualEmail(
            EMAIL_ORDER,
            em,
            order.customerName || em.split('@')[0],
            order.id || order.docId,
            String(nextStatus).toUpperCase(),
            (() => {
              const st = String(nextStatus || '').toLowerCase();
              if (st === 'processing') {
                return `We're preparing your order.

Order: ${order.id || order.docId}
Status: Processing${trackLine}

We'll email again when it ships.

https://www.zortius.com/account/orders

— Zortius
${SUPPORT_EMAIL}`;
              }
              if (st === 'shipped') {
                return `Your order is on its way.

Order: ${order.id || order.docId}
Status: Shipped${trackLine}

Track: https://www.zortius.com/account/orders

— Zortius
${SUPPORT_EMAIL}`;
              }
              if (st === 'delivered') {
                return `Your order was marked delivered.

Order: ${order.id || order.docId}
Status: Delivered${trackLine}

Thank you for buying from Zortius.
https://www.zortius.com/account/orders

— Zortius
${SUPPORT_EMAIL}`;
              }
              if (st === 'refunded' || st === 'cancelled') {
                return `Order ${order.id || order.docId} is now ${nextStatus}.${trackLine}

Questions: ${SUPPORT_EMAIL}
https://www.zortius.com/account/orders

— Zortius`;
              }
              return `Order update

Order: ${order.id || order.docId}
Status: ${nextStatus}${trackLine}

Order History: https://www.zortius.com/account/orders

— Zortius
${SUPPORT_EMAIL}`;
            })()
          );
        } catch (_) {}
      }
      showNotification('Order updated · customer emailed');
    } catch (err) {
      console.error(err);
      showNotification('Update failed', 'error');
    }
  };

  const downloadSiteBackup = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      products,
      preorders,
      newsletters,
      newsletterEditions,
      storeSettings
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `zortius-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showNotification('Backup JSON downloaded');
  };

  const handleNewsletterSignup = async (e) => {
    e?.preventDefault?.();
    const em = (newsletterEmail || user?.email || '').trim().toLowerCase();
    if (!em || !em.includes('@')) {
      showNotification('Enter a valid email.', 'error');
      return;
    }
    setNewsletterBusy(true);
    try {
      if (db) {
        const ref = doc(db, 'artifacts', appId, 'newsletter', em.replace(/\//g, '_'));
        await setDoc(
          ref,
          {
            email: em,
            status: 'subscribed',
            source: 'website',
            userId: user?.uid || null,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString()
          },
          { merge: true }
        );
      }
      const unsubUrl = `https://zortius.com/unsubscribe?email=${encodeURIComponent(em)}`;
      await sendActualEmail(
        EMAIL_CONTACT,
        em,
        em.split('@')[0],
        'NEWSLETTER',
        'WELCOME',
        `Welcome to the Zortius list.\n\nProduct launches, pre-order windows, and engineering notes.\n\nFollow us:\nInstagram ${INSTAGRAM_HANDLE}: ${INSTAGRAM_URL}\nYouTube: ${YOUTUBE_URL}\n\nRead Updates: https://zortius.com/newsletter\n\nUnsubscribe: ${unsubUrl}\n\n${COMPANY_LEGAL_NAME}\n${COMPANY_POSTAL}\n${SUPPORT_EMAIL}`
      );
      try {
        localStorage.setItem('zortius_newsletter_' + em, '1');
      } catch (_) {}
      setNewsletterSubscribed(true);
      setNewsletterEmail('');
      showNotification('You are on the list — opening Updates.');
      setTimeout(() => navigateTo('newsletter', '/newsletter'), 400);
    } catch (err) {
      console.error(err);
      showNotification('Could not join list. Try again.', 'error');
    } finally {
      setNewsletterBusy(false);
    }
  };

  const publishNewsletterEdition = async (e) => {
    e?.preventDefault?.();
    if (!isAdmin || !db) return;
    const title = (nlEditionTitle || '').trim();
    const body = (nlEditionBody || '').trim();
    if (!title || !body) {
      showNotification('Add a title and body.', 'error');
      return;
    }
    setNlSending(true);
    try {
      await addDoc(collection(db, 'artifacts', appId, 'newsletter_editions'), {
        title,
        body,
        createdAt: new Date().toISOString(),
        authorEmail: user?.email || '',
        authorName: userName || 'Zortius'
      });
      let emailed = 0;
      try {
        // Prefer in-memory list if admin already loaded subscribers
        const list = (newsletterSubscribers && newsletterSubscribers.length)
          ? newsletterSubscribers
          : (newsletters || []);
        for (const row of list) {
          const em = (row.email || row.id || '').toLowerCase();
          if (!em || !em.includes('@')) continue;
          if (row.status === 'unsubscribed') continue;
          const unsubUrl = `https://zortius.com/unsubscribe?email=${encodeURIComponent(em)}`;
          try {
            await sendActualEmail(
              EMAIL_CONTACT,
              em,
              em.split('@')[0],
              'NEWSLETTER',
              'UPDATE',
              `${title}\n\n${body}\n\n— Zortius\nUpdates: https://zortius.com/newsletter\n\nUnsubscribe: ${unsubUrl}\n\n${COMPANY_LEGAL_NAME}\n${COMPANY_POSTAL}\n${SUPPORT_EMAIL}`
            );
            emailed += 1;
            await new Promise((r) => setTimeout(r, 350));
          } catch (_) {}
        }
      } catch (_) {}
      setNlEditionTitle('');
      setNlEditionBody('');
      showNotification(emailed ? `Published + emailed ${emailed} subscribers.` : 'Update published on Updates page.');
    } catch (err) {
      console.error(err);
      showNotification('Could not publish.', 'error');
    } finally {
      setNlSending(false);
    }
  };

  const postNewsletterComment = async (editionId) => {
    const text = (nlComment || '').trim();
    const em = (user?.email || '').toLowerCase();
    if (!text) return;
    if (!em) {
      showNotification('Sign in to comment.', 'error');
      return;
    }
    if (!db) return;
    try {
      await addDoc(collection(db, 'artifacts', appId, 'newsletter_editions', editionId, 'comments'), {
        text,
        email: em,
        name: userName || em.split('@')[0],
        createdAt: new Date().toISOString()
      });
      setNlComment('');
      showNotification('Comment posted.');
    } catch (err) {
      console.error(err);
      showNotification('Could not post comment.', 'error');
    }
  };

  const handleUnsubscribe = async (e) => {
    e?.preventDefault?.();
    const em = (unsubEmail || '').trim().toLowerCase();
    if (!em || !em.includes('@')) {
      showNotification('Enter the email to unsubscribe.', 'error');
      return;
    }
    setUnsubBusy(true);
    try {
      if (db) {
        const ref = doc(db, 'artifacts', appId, 'newsletter', em.replace(/\//g, '_'));
        await setDoc(
          ref,
          {
            email: em,
            status: 'unsubscribed',
            unsubscribedAt: new Date().toISOString(),
            updatedAt: new Date().toISOString()
          },
          { merge: true }
        );
      }
      try {
        localStorage.removeItem('zortius_newsletter_' + em);
      } catch (_) {}
      setNewsletterSubscribed(false);
      setUnsubDone(true);
      showNotification('You are unsubscribed. You will not get marketing emails from this list.');
    } catch (err) {
      console.error(err);
      showNotification('Could not unsubscribe. Email help@zortius.com', 'error');
    } finally {
      setUnsubBusy(false);
    }
  };



  const exportNewsletterCsv = () => {
    const rows = [['Email', 'Status', 'Source', 'Date']];
    (newsletters || []).forEach((r) => {
      rows.push([
        r.email || r.id || '',
        r.status || 'subscribed',
        r.source || '',
        r.createdAt ? new Date(r.createdAt).toISOString() : ''
      ]);
    });
    const csv = rows.map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `zortius-newsletter-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showNotification(`Exported ${newsletters.length} subscribers.`);
  };

  const emailAllPreorders = async () => {
    if (!isFullAdmin) return;
    const list = getFilteredPreorders();
    if (list.length === 0) return;
    if (!window.confirm(`Email ${list.length} contacts in this filter?`)) return;
    let ok = 0;
    for (const row of list) {
      if (!row.email) continue;
      try {
        await sendActualEmail(
          EMAIL_CONTACT,
          row.email,
          row.email.split('@')[0],
          'PREORDER-UPDATE',
          'UPDATE',
          `Hi,\n\nThanks for your interest in ${row.productName || 'Zortius'}.\n\n${storeSettings.takingOrders ? 'Orders are now open at https://zortius.com/shop' : 'We will notify you when checkout opens at https://zortius.com'}\n\n— Zortius`
        );
        ok += 1;
        await new Promise((r) => setTimeout(r, 400));
      } catch (_) {}
    }
    showNotification(`Sent ${ok} pre-order update emails.`);
  };



  const toDatetimeLocalValue = (iso) => {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };

  const userPreorderedProduct = (productId) => {
    if (!productId) return false;
    const em = (user?.email || waitlistEmail || '').toLowerCase().trim();
    if (!em) return false;
    const fromFs = (preorders || []).some(
      (r) =>
        (r.email || '').toLowerCase() === em &&
        (r.productId === productId || r.productId == null)
    );
    if (fromFs) return true;
    try {
      const prev = JSON.parse(localStorage.getItem('zortius_preorders_' + em) || '[]');
      return Array.isArray(prev) && (prev.includes(productId) || prev.includes('general'));
    } catch {
      return false;
    }
  };

  const getProductAvailability = (p) => {
    void scheduleTick;
    if (!p) return { mode: 'unknown', label: '', canBuy: false, canPreorder: false, badge: null, showInShop: false };
    const stockNum = p.stock === '' || p.stock == null ? null : parseInt(p.stock, 10);
    const outOfStock = p.soldOut || (stockNum !== null && Number.isFinite(stockNum) && stockNum <= 0);
    if (outOfStock) {
      return {
        mode: 'sold_out',
        label: 'Sold out',
        canBuy: false,
        canPreorder: false,
        badge: 'Sold out',
        showInShop: true
      };
    }
    if (!p.isPreorder) {
      const open = !!(storeSettings && storeSettings.takingOrders);
      return {
        mode: open ? 'retail_open' : 'retail_wait',
        label: open ? 'Available' : 'Not for sale yet',
        canBuy: open,
        canPreorder: false,
        badge: open ? 'Available' : 'Soon',
        showInShop: true
      };
    }

    let status = p.preorderStatus || 'open';
    const opensAt = p.preorderOpensAt ? new Date(p.preorderOpensAt) : null;
    const opensAtValid = opensAt && !Number.isNaN(opensAt.getTime());
    const allowBuy = !!p.preorderAllowPurchase;
    const onList = userPreorderedProduct(p.id);

    if (status === 'scheduled') {
      if (opensAtValid && opensAt.getTime() <= Date.now()) {
        status = 'open';
      } else if (opensAtValid) {
        const now = new Date();
        const sameDay =
          opensAt.getFullYear() === now.getFullYear() &&
          opensAt.getMonth() === now.getMonth() &&
          opensAt.getDate() === now.getDate();
        const dateStr = opensAt.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
        const timeStr = opensAt.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
        return {
          mode: 'preorder_scheduled',
          label: sameDay ? `Pre-orders open today at ${timeStr}` : `Pre-orders open ${dateStr}`,
          canBuy: false,
          canPreorder: false,
          badge: sameDay ? `Opens ${timeStr}` : `Opens ${dateStr}`,
          opensAt,
          showInShop: true,
          showAsComingSoon: true
        };
      } else {
        return {
          mode: 'preorder_scheduled',
          label: 'Pre-order scheduled',
          canBuy: false,
          canPreorder: false,
          badge: 'Scheduled',
          showInShop: false
        };
      }
    }

    // Closed = hidden EVERYWHERE (shop, home, deep links). Allow purchase only works when Open.
    if (status === 'closed') {
      return {
        mode: 'preorder_closed',
        label: 'Pre-order closed',
        canBuy: false,
        canPreorder: false,
        badge: 'Closed',
        showInShop: false
      };
    }

    // Open: visible. Register interest. Purchase if admin ticked allow + user is on preorder list
    if (allowBuy && onList) {
      return {
        mode: 'preorder_buy',
        label: 'Pre-order checkout open for your account',
        canBuy: true,
        canPreorder: false,
        badge: 'Buy now',
        showInShop: true
      };
    }
    if (allowBuy && !onList) {
      return {
        mode: 'preorder_open',
        label: 'Pre-order open — register to unlock purchase when invited',
        canBuy: false,
        canPreorder: true,
        badge: 'Pre-order open',
        showInShop: true
      };
    }
    return {
      mode: 'preorder_open',
      label: 'Pre-order open — register your interest',
      canBuy: false,
      canPreorder: true,
      badge: 'Pre-order open',
      showInShop: true
    };
  };

  const removeDiscount = async (id) => {
    const row = discounts.find((x) => x.id === id);
    if (!window.confirm(`Delete discount code ${row?.code || id}?`)) return;
    try {
      if (db) {
        await deleteDoc(doc(db, 'artifacts', appId, 'discounts', id));
      }
      setDiscounts((d) => d.filter((x) => x.id !== id));
      if (appliedDiscount?.id === id || appliedCode === (row?.code || id)) {
        setAppliedDiscount(null);
        setAppliedCode('');
      }
      showNotification('Discount code deleted');
    } catch (err) {
      console.error(err);
      showNotification('Could not delete code', 'error');
    }
  };

  const addDiscountCode = async (e) => {
    e?.preventDefault?.();
    const code = (newDiscountCode || '').trim().toUpperCase();
    if (!code) {
      showNotification('Enter a code', 'error');
      return;
    }
    const percent = parseFloat(newDiscountPercent);
    const fixed = parseFloat(newDiscountFixed);
    const entry = {
      id: code,
      code,
      active: true,
      type: Number.isFinite(percent) && percent > 0 ? 'percent' : 'fixed',
      ...(Number.isFinite(percent) && percent > 0 ? { percent, value: percent } : {}),
      ...(Number.isFinite(fixed) && fixed > 0 ? { fixed, value: fixed } : {})
    };
    if (!entry.percent && !entry.fixed) {
      showNotification('Set percent or fixed £ amount', 'error');
      return;
    }
    try {
      if (db) await setDoc(doc(db, 'artifacts', appId, 'discounts', code), entry);
      setDiscounts((d) => {
        const rest = (d || []).filter((x) => (x.code || x.id) !== code);
        return [...rest, entry];
      });
      setNewDiscountCode('');
      setNewDiscountPercent('10');
      setNewDiscountFixed('');
      showNotification(`Promo ${code} saved`);
    } catch (err) {
      console.error(err);
      showNotification('Could not save promo', 'error');
    }
  };

  const visibleProducts = () =>
    (products || []).filter((p) => {
      const av = getProductAvailability(p);
      return av.showInShop !== false;
    });

  const getFilteredPreorders = () => {
    if (preorderFilter === 'all') return preorders;
    if (preorderFilter === 'general') {
      return preorders.filter((r) => !r.productId || r.productId === 'general');
    }
    return preorders.filter((r) => r.productId === preorderFilter);
  };

  const exportPreordersCsv = () => {
    const list = getFilteredPreorders();
    const rows = [['Email', 'Product', 'ProductId', 'Source', 'Options', 'Date']];
    list.forEach((r) => {
      rows.push([
        r.email || '',
        r.productName || 'General',
        r.productId || '',
        r.source || 'hardware',
        r.optionsLabel || formatOptionsLabel(r.selectedTypes, r.color) || r.color || '',
        r.createdAt ? new Date(r.createdAt).toISOString() : ''
      ]);
    });
    const csv = rows.map((row) => row.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `zortius-preorders-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showNotification(`Exported ${preorders.length} pre-order rows.`);
  };

  const sendTicketReply = async (ticket) => {
    const body = (ticketReply[ticket.id] || '').trim();
    if (!body) {
      showNotification('Write a reply first.', 'error');
      return;
    }
    try {
      await sendActualEmail(
        EMAIL_CONTACT,
        ticket.email,
        ticket.name || 'Customer',
        'SUPPORT-REPLY',
        ticket.id?.slice(0, 8) || 'TICKET',
        `Hi ${ticket.name || 'there'},\n\n${body}\n\n— Zortius Support\nhttps://zortius.com`
      );
      if (db) {
        await updateDoc(doc(db, 'artifacts', appId, 'supportTickets', ticket.id), {
          status: 'Replied',
          lastReply: body,
          repliedAt: new Date().toISOString()
        });
      }
      setTicketReply((m) => ({ ...m, [ticket.id]: '' }));
      showNotification('Reply emailed to customer.');
    } catch (err) {
      console.error(err);
      showNotification('Failed to send reply.', 'error');
    }
  };

  const handleEmailSignUp = async (e) => {
    e.preventDefault();
    if (!email || !password) {
      setAuthError('Please enter both email and password.');
      return;
    }
    if (!signupAgeOk) {
      setAuthError('Confirm you are 16 or older to create an account.');
      return;
    }
    if (password.length < 6) {
      setAuthError('Password must be at least 6 characters.');
      return;
    }
    setAuthSubmitting(true);
    setAuthError('');
    try {
      if (auth) {
        await setPersistence(auth, rememberMe ? browserLocalPersistence : browserSessionPersistence);
        const cred = await createUserWithEmailAndPassword(auth, email, password);
        const name = email.split('@')[0];
        setUserName(name);
        await saveUserDataToFirestore(cart, orders, name);
        // OTP gate via onAuthStateChanged / applyUser — must enter code before access
        showNotification('Account created. Enter the code we email you to finish.');
      }
    } catch (err) {
      setAuthError(err.message.replace('Firebase: ', ''));
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleVerifyCodeSubmit = async (e) => {
    e.preventDefault();
    const em = (pendingVerifyEmail || email || user?.email || '').trim().toLowerCase();
    const entered = (verifyCode || '').trim();
    if (!em || entered.length < 6) {
      setAuthError('Enter the 6-digit code from your email.');
      return;
    }
    setAuthSubmitting(true);
    setAuthError('');
    try {
      if (!db) throw new Error('Database not ready');
      const snap = await new Promise((resolve, reject) => {
        const unsub = onSnapshot(doc(db, 'artifacts', appId, 'emailCodes', em), (s) => {
          unsub();
          resolve(s);
        }, reject);
      });
      if (!snap.exists()) {
        setAuthError('No code found. Use Resend code.');
        return;
      }
      const data = snap.data();
      if (data.expiresAt && new Date(data.expiresAt) < new Date()) {
        setAuthError('Code expired. Resend a new one.');
        return;
      }
      if (String(data.code) !== entered) {
        setAuthError('Incorrect code. Check the email and try again.');
        return;
      }
      const uid = user?.uid || data.uid;
      await markEmailVerified(em, uid);
      await deleteDoc(doc(db, 'artifacts', appId, 'emailCodes', em)).catch(() => {});
      setOtpUnlocked(uid);
      setOtpGateActive(false);
      setVerifyMode(false);
      setVerifyCode('');
      setPendingVerifyEmail('');
      setProfileModalOpen(false);
      setEmail('');
      setPassword('');
      // Unlock admin roles now
      if (user || uid) {
        const u = user;
        const emailAddr = (em || u?.email || '').toLowerCase().trim();
        setIsAdmin(isAdminEmail(emailAddr));
        setIsFullAdmin(emailAddr === ADMIN_EMAIL.toLowerCase());
      }
      showNotification('Verified. You are signed in.');
    } catch (err) {
      console.error(err);
      const msg = err?.code === 'permission-denied' || /insufficient permissions/i.test(err?.message || '')
        ? 'Database permission error. Publish Firestore rules for emailCodes + users (see firestore.rules).'
        : (err.message || 'Verification failed.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleResendVerifyCode = async () => {
    const em = (pendingVerifyEmail || email || user?.email || '').trim().toLowerCase();
    if (!em) {
      setAuthError('Enter your email first.');
      return;
    }
    const uid = user?.uid;
    if (uid) {
      try {
        localStorage.removeItem(`zortius_otp_sent_${uid}`);
        localStorage.removeItem(`zortius_otp_lock_${uid}`);
      } catch (_) {}
    }
    setAuthSubmitting(true);
    setAuthError('');
    try {
      const code = generateVerifyCode();
      await saveVerifyCode(em, code, uid);
      await sendVerifyCodeEmail(em, code, em.split('@')[0]);
      if (uid) {
        try {
          localStorage.setItem(`zortius_otp_sent_${uid}`, String(Date.now()));
        } catch (_) {}
      }
      showNotification('New code sent. Check inbox and junk.');
    } catch (err) {
      setAuthError(err.message || 'Could not resend code.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleEmailSignIn = async (e) => {
    e.preventDefault();
    if (!email || !password) {
      setAuthError('Please enter both email and password.');
      return;
    }
    setAuthSubmitting(true);
    setAuthError('');
    try {
      if (auth) {
        await setPersistence(auth, rememberMe ? browserLocalPersistence : browserSessionPersistence);
        await signInWithEmailAndPassword(auth, email, password);
        // applyUser forces email code before access
        showNotification('Check your email for the verification code.');
      }
    } catch (err) {
      setAuthError(err.message.replace('Firebase: ', ''));
    } finally {
      setAuthSubmitting(false);
    }
  };

  const isMobileDevice = () => {
    if (typeof navigator === 'undefined' || typeof window === 'undefined') return false;
    const ua = navigator.userAgent || '';
    const mobileUA = /Android|iPhone|iPad|iPod|Mobile|webOS|BlackBerry|IEMobile|Opera Mini/i.test(ua);
    const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    const narrow = window.innerWidth > 0 && window.innerWidth < 768;
    return mobileUA || coarse || narrow;
  };

    const handleGoogleSignIn = async () => {
    setAuthSubmitting(true);
    setAuthError('');
    try {
      if (!auth) {
        setAuthError('Auth not ready. Refresh the page.');
        setAuthSubmitting(false);
        return;
      }
      await setPersistence(auth, browserLocalPersistence);
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      provider.addScope('email');
      provider.addScope('profile');

      // Prefer popup everywhere (including phone browsers that support it); redirect fallback
      try {
        const result = await signInWithPopup(auth, provider);
        if (result?.user) {
          // onAuthStateChanged → applyUser → OTP required before full access
          showNotification('Google OK. Enter the email code to finish signing in.');
        }
      } catch (popupErr) {
        const code = popupErr?.code || '';
        if (
          code === 'auth/popup-blocked' ||
          code === 'auth/popup-closed-by-user' ||
          code === 'auth/cancelled-popup-request' ||
          code === 'auth/operation-not-supported-in-this-environment'
        ) {
          await signInWithRedirect(auth, provider);
          return;
        }
        throw popupErr;
      }
    } catch (err) {
      console.error('Google sign-in error:', err);
      const code = err?.code || '';
      const msg = (err?.message || '').replace('Firebase: ', '');
      if (code === 'auth/unauthorized-domain') {
        setAuthError('Add zortius.com and www.zortius.com in Firebase → Authentication → Settings → Authorized domains.');
      } else {
        setAuthError(msg || 'Google sign-in failed.');
      }
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleForgotPassword = async (e) => {
    e.preventDefault();
    const em = (email || '').trim();
    if (!em || !em.includes('@')) {
      setAuthError('Enter the email for your account.');
      return;
    }
    setAuthSubmitting(true);
    setAuthError('');
    try {
      if (!auth) throw new Error('Auth not ready');
      await sendPasswordResetEmail(auth, em);
      setForgotSent(true);
      showNotification('Password reset email sent. Check your inbox.');
    } catch (err) {
      const msg = (err?.message || '').replace('Firebase: ', '');
      setAuthError(msg || 'Could not send reset email.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleSignOut = async () => {
    try {
      if (auth) {
        clearOtpUnlocked(user?.uid); setOtpGateActive(false); setVerifyMode(false); await signOut(auth);
        setCart([]);
        setOrders([]);
        setActiveTab('shop');
        showNotification('Signed out successfully.');
      }
    } catch (e) {
      console.error('Sign out error:', e);
    }
  };

  // -------------------- CART --------------------

  const openProduct = (product) => {
    const av = getProductAvailability(product);
    if (product?.isPreorder && !av.showInShop && !isAdmin) {
      showNotification('This product is not available.', 'error');
      navigateTo('shop', '/shop');
      return;
    }
    if (product?.id) {
      setRecentlyViewed((prev) => {
        const next = [{ id: product.id, name: product.name, image: product.image }, ...prev.filter((x) => x.id !== product.id)].slice(0, 8);
        try { localStorage.setItem('zortius_recent', JSON.stringify(next)); } catch (_) {}
        return next;
      });
    }
    setSelectedProduct(product);
    setProductGalleryIndex(0);
    if (product?.options?.colors?.length) setSelectedColor((() => { const cols = product.options?.colors || []; const first = cols.find((col) => !colorIsSoldOut(col, product)) || cols[0]; return typeof first === 'string' ? first : (first?.label || 'Standard'); })());
    else setSelectedColor('Standard');
    const groups = product?.options?.types || [];
    if (groups.length && groups[0].values?.length) {
      const map = {};
      groups.forEach((g) => {
        const vals = g.values || [];
        const pick = vals.find((v) => !v.soldOut) || vals[0];
        if (pick) map[g.name] = { ...pick, __type: g.name };
      });
      setSelectedTypeMap(map);
      setSelectedTypeValue(map[groups[0].name] || null);
      const mi = Number((map[groups[0].name] || groups[0].values[0]).mediaIndex);
      if (Number.isFinite(mi) && mi >= 0) setProductGalleryIndex(mi);
    } else {
      setSelectedTypeMap({});
      setSelectedTypeValue(null);
    }
    setActiveTab('shop');
    const path = `/shop/${product.id}`;
    if (window.location.pathname !== path) window.history.pushState({}, '', path);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const applyStockReduction = async (lineItems) => {
    if (!db || !Array.isArray(lineItems)) return;
    const byId = {};
    for (const line of lineItems) {
      const pid = line.id || line.productId;
      if (!pid) continue;
      byId[pid] = (byId[pid] || 0) + Math.max(1, Number(line.qty) || 1);
    }
    for (const pid of Object.keys(byId)) {
      const qty = byId[pid];
      try {
        const pref = doc(db, 'artifacts', appId, 'products', pid);
        const snap = await getDoc(pref);
        if (!snap.exists()) {
          console.warn('Stock: product missing', pid);
          continue;
        }
        const data = snap.data() || {};
        if (data.stock === '' || data.stock == null) continue;
        const current = Number(data.stock);
        if (!Number.isFinite(current)) continue;
        const next = Math.max(0, Math.floor(current - qty));
        await updateDoc(pref, {
          stock: next,
          soldOut: next <= 0
        });
        console.log('Stock updated', pid, current, '->', next);
      } catch (err) {
        console.error('Stock update failed', pid, err);
      }
    }
  };

  const addToCart = (product) => {
    const av = getProductAvailability(product);
    if (product.soldOut || av.mode === 'sold_out' || !av.canBuy) {
      showNotification(product.soldOut || av.mode === 'sold_out' ? 'Sold out' : 'This item is not available to buy yet.', 'error');
      return;
    }
    if (selectedProduct && selectedProduct.id === product.id) {
      const miss = missingRequiredOptions(product, selectedTypeMap);
      if (miss.length) {
        showNotification('Please fill required options: ' + miss.join(', '), 'error');
        return;
      }
    }
    // Per-option sold out (colour / type variants)
    if (selectedProduct && selectedProduct.id === product.id) {
      const cols = selectedProduct.options?.colors || [];
      const colObj = cols.find((c) => colorLabel(c) === selectedColor);
      if (colObj && colorIsSoldOut(colObj)) {
        showNotification('That colour is sold out — pick another.', 'error');
        return;
      }
      const soldType = Object.values(selectedTypeMap || {}).find((v) => v && v.soldOut);
      if (soldType) {
        showNotification(`“${soldType.label}” is sold out — pick another option.`, 'error');
        return;
      }
    }
    const stock = getAvailableStock(product);
    const inCart = cartQtyForProduct(product.id);
    if (stock !== null) {
      if (stock <= 0) {
        showNotification('Sold out — no stock left.', 'error');
        return;
      }
      if (inCart >= stock) {
        showNotification(`Only ${stock} in stock. You already have ${inCart} in your basket.`, 'error');
        return;
      }
    }
    const color = colorLabel(selectedColor) || colorLabel(product.options?.colors?.[0]) || 'Standard';
    const typeMap = { ...selectedTypeMap };
    (product.options?.types || []).forEach((g) => {
      // Do not auto-pick required groups — user must choose / fill them
      if (g.required) return;
      if (!typeMap[g.name] && g.values?.[0] && g.values[0].kind !== 'text' && g.values[0].kind !== 'image') {
        typeMap[g.name] = { ...g.values[0], __type: g.name };
      }
    });
    const priceAdd = Object.values(typeMap).reduce((s, v) => s + (Number(v?.priceAdd) || 0), 0);
    const unitPrice = effectiveProductPrice(product) + priceAdd;
    const typeKey = Object.keys(typeMap).sort().map((k) => {
      const v = typeMap[k];
      if (v?.kind === 'text') return `${k}:text:${(v.textValue || '').slice(0, 40)}`;
      if (v?.kind === 'image') return `${k}:img`;
      return `${k}:${v?.label || ''}`;
    }).join('|');
    const optionsLabel = formatOptionsLabel(typeMap, color);
    const customItem = {
      ...product,
      selectedColor: color,
      selectedTypes: typeMap,
      selectedType: Object.values(typeMap)[0] || null,
      optionsLabel,
      typeKey,
      price: unitPrice,
      basePrice: product.price,
      stock: product.stock
    };
    const existing = cart.find(
      (item) => item.id === product.id && item.selectedColor === color && (item.typeKey || '') === typeKey
    );
    let updated;
    if (existing) {
      if (stock !== null && inCart + 1 > stock) {
        showNotification(`Only ${stock} in stock.`, 'error');
        return;
      }
      updated = cart.map((item) =>
        item.id === product.id && item.selectedColor === color && (item.typeKey || '') === typeKey
          ? { ...item, qty: item.qty + 1 }
          : item
      );
    } else {
      updated = [...cart, { ...customItem, qty: 1 }];
    }
    setCart(updated);
    saveUserDataToFirestore(updated);
    const left = stock !== null ? stock - (inCart + 1) : null;
    showNotification(
      left !== null
        ? `Added ${product.name} (${color}). ${left} left in stock.`
        : `Added ${product.name} (${color}) to your basket.`
    );
  };

  const updateCartQty = (productId, color, delta, typeKey = '') => {
    const product = products.find((p) => p.id === productId);
    const stock = getAvailableStock(product) ?? getAvailableStock(cart.find((i) => i.id === productId));
    const updated = cart
      .map((item) => {
        const same =
          item.id === productId &&
          item.selectedColor === color &&
          (typeKey ? (item.typeKey || '') === typeKey : true);
        if (!same) return item;
        const newQty = (Number(item.qty) || 0) + delta;
        if (newQty <= 0) return null;
        if (delta > 0 && stock !== null) {
          const others = cart
            .filter((i) => i.id === productId && !(i.selectedColor === color && (typeKey ? (i.typeKey || '') === typeKey : true)))
            .reduce((s, i) => s + (Number(i.qty) || 0), 0);
          if (others + newQty > stock) {
            showNotification(`Only ${stock} in stock for this product.`, 'error');
            return item;
          }
        }
        return { ...item, qty: newQty };
      })
      .filter(Boolean);
    setCart(updated);
    saveUserDataToFirestore(updated);
  };

  const removeFromCart = (productId, color) => {
    const updated = cart.filter((item) => !(item.id === productId && item.selectedColor === color));
    setCart(updated);
    saveUserDataToFirestore(updated);
    showNotification('Item removed from basket.', 'info');
  };

  const subtotal = cart.reduce((acc, item) => acc + Number(item.price) * Number(item.qty || 1), 0);

  const calculateDiscount = () => {
    if (!appliedDiscount || subtotal <= 0) return 0;
    const d = appliedDiscount;
    let pct = Number(d.percent);
    let fixed = Number(d.fixed);
    const val = Number(d.value ?? d.amount);
    const type = String(d.type || '').toLowerCase();
    if (!Number.isFinite(pct) || pct <= 0) {
      if (type === 'percent' || type === '%') pct = val;
    }
    if (!Number.isFinite(fixed) || fixed <= 0) {
      if (type === 'fixed' || type === 'flat' || type === '£' || type === 'gbp') fixed = val;
    }
    // If only one number and type missing: values <= 100 treated as percent when type empty and percent field was intended
    if (!(Number.isFinite(pct) && pct > 0) && !(Number.isFinite(fixed) && fixed > 0) && Number.isFinite(val) && val > 0) {
      if (val <= 100 && d.fixed == null) pct = val;
      else fixed = val;
    }
    if (Number.isFinite(pct) && pct > 0) return Math.min(subtotal, Math.round(((subtotal * pct) / 100) * 100) / 100);
    if (Number.isFinite(fixed) && fixed > 0) return Math.min(subtotal, fixed);
    return 0;
  };

  const grandTotal = Math.max(0, subtotal - calculateDiscount());

  const getAvailableStock = (product) => {
    if (!product) return null;
    if (product.soldOut) return 0;
    if (product.stock === '' || product.stock == null) return null; // unlimited
    const n = parseInt(product.stock, 10);
    return Number.isFinite(n) ? Math.max(0, n) : null;
  };

  const cartQtyForProduct = (productId) =>
    cart.filter((i) => i.id === productId).reduce((s, i) => s + (Number(i.qty) || 0), 0);


  // Careers: global hiringOpen + per-role roleOpen (default open if missing)
  const openJobApplications = () =>
    (jobApplications || []).filter((a) => a && a.roleOpen !== false && a.published !== false);


  const cartShippingGbp = () => {
    if (!cart || cart.length === 0) return UK_SHIPPING_DISPLAY;
    let max = 0;
    let any = false;
    cart.forEach((item) => {
      const n = Number(item.shippingGbp);
      if (Number.isFinite(n) && n >= 0) {
        any = true;
        if (n > max) max = n;
      }
    });
    return any ? max : UK_SHIPPING_DISPLAY;
  };

  const handleApplyDiscount = () => {
    setDiscountError('');
    const code = (appliedCode || '').trim().toUpperCase();
    if (!code) {
      setDiscountError('Enter a promo code.');
      return;
    }
    const list = Array.isArray(discounts) ? discounts : [];
    const match = list.find((d) => {
      const c0 = String(d.code || d.id || '').trim().toUpperCase();
      const active = d.active !== false && d.enabled !== false;
      return c0 === code && active;
    });
    if (!match) {
      setDiscountError('Invalid or inactive promo code.');
      setAppliedDiscount(null);
      return;
    }
    const emailOnly = (match.emailOnly || '').toLowerCase().trim();
    if (emailOnly) {
      const mine = (user?.email || '').toLowerCase().trim();
      if (!mine) {
        setDiscountError('Sign in with the allowed email to use this code.');
        setAppliedDiscount(null);
        return;
      }
      if (mine !== emailOnly) {
        setDiscountError('This code is not valid for your account.');
        setAppliedDiscount(null);
        return;
      }
    }
    const maxUses = match.maxUses == null || match.maxUses === '' ? null : Number(match.maxUses);
    const used = Number(match.usedCount || 0);
    if (maxUses != null && Number.isFinite(maxUses) && used >= maxUses) {
      setDiscountError('This code has reached its use limit.');
      setAppliedDiscount(null);
      return;
    }
    setAppliedDiscount({ ...match, code: String(match.code || match.id).toUpperCase() });
    const msg = match.percent || match.type === 'percent'
      ? `${match.percent || match.value}% off`
      : `£${match.fixed || match.value || match.amount} off`;
    showNotification(`Promo ${match.code || code} applied (${msg})`);
  };

  const handleRemoveDiscount = () => {
    setAppliedDiscount(null);
    setAppliedCode('');
    setDiscountError('');
    showNotification('Promo removed');
  };

  // -------------------- CHECKOUT / STRIPE --------------------
  const formatShippingAddress = () => {
    return [
      shipFullName,
      shipLine1,
      shipLine2,
      `${shipCity} ${shipPostcode}`.trim(),
      shipCountry,
      shipPhone ? `Tel: ${shipPhone}` : ''
    ]
      .filter(Boolean)
      .join(', ');
  };

  const paymentsOpen = () => {
    if (storeSettings?.takingOrders) return true;
    return (cart || []).some((item) => getProductAvailability(item).canBuy);
  };

  const handleInitiateCheckout = () => {
    if (cart.length === 0) return;
    if (!user) {
      showNotification('Please log in or create an account to complete your purchase.', 'error');
      setAuthMode('login');
      setProfileModalOpen(true);
      return;
    }
    if (!paymentsOpen()) {
      showNotification('Payments are not open for these items yet. Use pre-order interest or wait for launch.', 'error');
      return;
    }
    setCheckoutModalOpen(true);
  };

  // Real Stripe Checkout Session
  const handleProcessPayment = async (e) => {
    e.preventDefault();
    if (!user?.email) {
      showNotification('Sign in to pay.', 'error');
      return;
    }
    setIsProcessingPayment(true);

    const shippingAddress = shipFullName
      ? `${shipFullName} (full address collected on payment page)`
      : 'Address collected on payment page (UK)';
    const shippingObj = {
      fullName: shipFullName || userName || '',
      note: 'Address collected via Stripe Checkout',
      country: 'GB'
    };

    // Stock check before payment
    for (const item of cart) {
      const p = products.find((x) => x.id === item.id) || item;
      const stock = getAvailableStock(p);
      const need = cartQtyForProduct(item.id);
      if (stock !== null && need > stock) {
        showNotification(`Not enough stock for ${p.name || 'item'}: only ${stock} left, you have ${need} in basket.`, 'error');
        setIsProcessingPayment(false);
        return;
      }
      if (p.soldOut || stock === 0) {
        showNotification(`${p.name || 'Item'} is sold out.`, 'error');
        setIsProcessingPayment(false);
        return;
      }
    }

    try {
      // Try real Stripe Checkout first
      const response = await fetch(`${getApiBase()}/api/create-checkout-session`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: (() => {
            const disc = calculateDiscount();
            const factor = subtotal > 0 ? Math.max(0, (subtotal - disc) / subtotal) : 1;
            return cart.map((item) => ({
              ...item,
              price: Math.round(Number(item.price) * factor * 100) / 100,
              originalPrice: item.price
            }));
          })(),
          customerEmail: user.email,
          shippingAddress: shippingAddress || 'Collected on payment page',
          shipping: shippingObj,
          discountCode: appliedDiscount?.code || null,
          discountAmount: calculateDiscount(),
          userId: user.uid,
          shippingGbp: cartShippingGbp(),
          successUrl: `${API_BASE}/account/orders?paid=1&session_id={CHECKOUT_SESSION_ID}`,
          cancelUrl: `${API_BASE}/cart`
        })
      });

      if (response.ok) {
        const data = await response.json();
        if (data.url) {
          try {
            const pending = {
              id: data.id || ('ZRT-' + Date.now()),
              sessionId: data.id || null,
              customerEmail: user.email,
              customerName: userName,
              userId: user.uid,
              shippingAddress,
              shipping: shippingObj,
              items: cart.map((i) => ({
                id: i.id,
                name: i.name,
                price: i.price,
                qty: i.qty,
                selectedColor: i.selectedColor,
                selectedType: i.selectedType || null,
                selectedTypes: i.selectedTypes || null,
                optionsLabel: i.optionsLabel || formatOptionsLabel(i.selectedTypes, i.selectedColor),
                stockAtAdd: i.stock
              })),
              subtotal,
              discountAmount: calculateDiscount(),
              discountCode: appliedDiscount?.code || null,
              total: grandTotal,
              status: 'paid',
              paymentMethod: 'Card',
              createdAt: new Date().toISOString(),
              date: new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
            };
            localStorage.setItem('zortius_pending_order', JSON.stringify(pending));
            sessionStorage.setItem('zortius_pending_order', JSON.stringify(pending));
          } catch (_) {}
          window.location.href = data.url;
          return;
        }
        showNotification(data.error || 'No checkout URL returned', 'error');
      } else {
        let msg = 'Checkout failed';
        try {
          const errBody = await response.json();
          msg = errBody.error || msg;
        } catch (_) {}
        showNotification(msg + ' (is STRIPE_SECRET_KEY set on Vercel?)', 'error');
        setIsProcessingPayment(false);
        return;
      }

      // Fallback only if response ok but no url (should not happen)
      const orderId = 'ZRT-PAY-' + Math.floor(100000 + Math.random() * 900000);
      const newOrder = {
        id: orderId,
        customerEmail: user.email,
        customerName: userName,
        shippingAddress,
        shipping: shippingObj,
        date: new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }),
        items: [...cart],
        subtotal,
        discountAmount: calculateDiscount(),
        total: grandTotal,
        status: 'Processing',
        paymentMethod: 'Stripe Card Payment (demo fallback)'
      };

      const updatedOrders = [newOrder, ...orders];
      setOrders(updatedOrders);
      setCart([]);
      setAppliedDiscount(null);
      setAppliedCode('');
      saveUserDataToFirestore([], updatedOrders);

      if (db) {
        try {
          const orderRef = doc(db, 'artifacts', appId, 'orders', orderId);
          await setDoc(orderRef, newOrder, { merge: true });
        } catch (err) {
          console.error('Error saving order:', err);
        }
      }

      const receiptMessage = `Order Reference ID: ${orderId}\nCustomer Name: ${userName}\nShipping Address: ${shippingAddress}\nTotal Paid: £${grandTotal.toFixed(2)}\nStatus: Processing\n\nPurchased Items:\n${cart
        .map((i) => `- ${i.name} (Qty: ${i.qty}) [Color: ${colorLabel(i.selectedColor) || 'Standard'}] - £${(i.price * i.qty).toFixed(2)}`)
        .join('\n')}`;

      await sendActualEmail(EMAIL_ORDER, user.email, userName, orderId, 'Processing', receiptMessage);

      setCheckoutModalOpen(false);
      showNotification(`Order ${orderId} created. (Demo mode – connect Stripe API for live payments)`, 'info');
      setActiveTab('orders');
    } catch (err) {
      console.error(err);
      showNotification('Payment could not be started. Please try again.', 'error');
    } finally {
      setIsProcessingPayment(false);
    }
  };

  // -------------------- AI --------------------
  const handleAskAi = (e) => {
    e.preventDefault();
    if (!aiQuery.trim()) return;
    setIsAiThinking(true);
    setTimeout(() => {
      const matched =
        products.find(
          (p) =>
            p.name.toLowerCase().includes(aiQuery.toLowerCase()) ||
            p.category.toLowerCase().includes(aiQuery.toLowerCase()) ||
            (p.description || '').toLowerCase().includes(aiQuery.toLowerCase())
        ) || products[0];
      setAiResponse({
        recommendation: matched,
        explanation: `Based on your requirements ("${aiQuery}"), the ${matched.name} delivers maximum throughput and zero-throttle reliability for your specific workflow.`
      });
      setIsAiThinking(false);
    }, 900);
  };

  // Support assistant (AI when configured) (no paid API)
  const describeProductForBot = (p) => {
    if (!p) return '';
    const av = getProductAvailability(p);
    const stock = getAvailableStock(p);
    const stockTxt =
      stock === null ? 'stock not limited on site' :
      stock <= 0 ? '0 left (sold out)' :
      `${stock} left in stock`;
    const bits = [
      p.name,
      `£${Number(p.price || 0).toLocaleString('en-GB')}`,
      p.category || '',
      `status: ${av.label || av.mode || 'unknown'}`,
      av.canBuy ? 'can buy now' : 'cannot buy yet',
      av.canPreorder ? 'can join pre-order list' : '',
      av.showInShop === false ? 'hidden from shop (closed)' : 'listed in shop',
      stockTxt,
      p.soldOut ? 'marked sold out' : ''
    ].filter(Boolean);
    return bits.join(' · ');
  };

  const getBotReply = (raw) => {
    const q = (raw || '').toLowerCase().trim();
    if (!q) return { text: 'Type a question about products, stock, pre-orders, careers, or accounts.', escalate: false };

    const wantsHuman = /\b(human|agent|staff|person|manager|real person|talk to|speak to|support ticket|complaint)\b/.test(q);
    if (wantsHuman) {
      return {
        text: 'I can create a support ticket for the team. Confirm your email below (or we use your signed-in email) and I will notify admin by email.',
        escalate: true
      };
    }

    // Match product by name tokens
    const matched = products.find((p) => {
      const name = (p.name || '').toLowerCase();
      if (!name) return false;
      if (q.includes(name) || name.includes(q)) return true;
      return name.split(/\s+/).filter((w) => w.length > 2).some((w) => q.includes(w));
    });

    if (matched) {
      const av = getProductAvailability(matched);
      const stock = getAvailableStock(matched);
      let statusLine = av.label || av.mode;
      if (av.mode === 'sold_out' || matched.soldOut || stock === 0) {
        statusLine = 'Sold out / closed for purchase';
      } else if (av.mode === 'preorder_closed' || av.showInShop === false) {
        statusLine = 'Closed — not shown in the shop and not available to buy or pre-order';
      } else if (av.mode === 'preorder_scheduled') {
        statusLine = av.label || 'Pre-orders scheduled (not open yet)';
      } else if (av.mode === 'preorder_open' || av.mode === 'preorder_buy') {
        statusLine = av.label || 'Pre-order related';
      } else if (av.mode === 'retail_open') {
        statusLine = 'Available to buy';
      } else if (av.mode === 'retail_wait') {
        statusLine = 'Listed but checkout is not open for this item yet';
      }
      const stockLine =
        stock === null ? 'Stock is not limited on the site.' :
        stock <= 0 ? 'No units left in stock.' :
        stock <= 3 ? `Only ${stock} left in stock.` :
        `${stock} currently in stock.`;
      return {
        text: `${matched.name} — £${Number(matched.price || 0).toLocaleString('en-GB')}. ${statusLine}. ${stockLine} ${av.canBuy ? 'You can add it to the basket when signed in and checkout is on.' : av.canPreorder ? 'You can join the pre-order list on the product page.' : 'It is not available to buy right now.'} ${(matched.description || '').slice(0, 140)}`,
        escalate: false
      };
    }

    if (/closed|unavailable|not available|hidden|can't buy|cannot buy|sold out|out of stock|stock/.test(q)) {
      const closed = products.filter((p) => {
        const av = getProductAvailability(p);
        return av.mode === 'sold_out' || av.mode === 'preorder_closed' || av.showInShop === false || getAvailableStock(p) === 0;
      }).slice(0, 8);
      const openBuy = products.filter((p) => getProductAvailability(p).canBuy).slice(0, 6);
      if (/sold out|out of stock|stock/.test(q) && closed.length) {
        return {
          text: `Unavailable / closed examples: ${closed.map((p) => p.name).join(', ') || 'none listed'}. Buyable now: ${openBuy.map((p) => p.name).join(', ') || 'none'}. Ask me a product name for details.`,
          escalate: false
        };
      }
      return {
        text: closed.length
          ? `Some items are closed, hidden, or sold out (e.g. ${closed.map((p) => p.name).join(', ')}). Ask a product name to check that one.`
          : 'I do not see closed items in the current catalogue. Ask a product name and I will check its status.',
        escalate: false
      };
    }

    if (/pre-?order|waitlist|when.*order|taking orders|buy now|checkout|stripe|payment/.test(q)) {
      const checkoutOn = storeSettings.takingOrders !== false;
      const scheduled = products.filter((p) => getProductAvailability(p).mode === 'preorder_scheduled').slice(0, 5);
      const preOpen = products.filter((p) => {
        const m = getProductAvailability(p).mode;
        return m === 'preorder_open' || m === 'preorder_buy';
      }).slice(0, 5);
      const closedPre = products.filter((p) => getProductAvailability(p).mode === 'preorder_closed').slice(0, 5);
      return {
        text: `Checkout is ${checkoutOn ? 'ON (payments can run when an item is buyable)' : 'OFF (browse / waitlist only)'}. Pre-order open: ${preOpen.map((p) => p.name).join(', ') || 'none'}. Scheduled: ${scheduled.map((p) => p.name).join(', ') || 'none'}. Closed pre-orders: ${closedPre.map((p) => p.name).join(', ') || 'none'}. Ask a product name for exact status.`,
        escalate: false
      };
    }
    if (/shipping|delivery|ship|uk|international/.test(q)) {
      return {
        text: 'UK shipping is calculated in checkout (package type per product). We fulfil UK-first with tracking when an order ships. See Shipping / Refunds pages for policy.',
        escalate: false
      };
    }
    if (/career|job|apply|application|hire|intern/.test(q)) {
      return {
        text: storeSettings.hiringOpen
          ? 'We are hiring. Open roles are on Careers — apply on the website.'
          : 'Hiring is closed site-wide right now. Check Careers later or ask for a human ticket.',
        escalate: false
      };
    }
    if (/password|login|sign in|google|account|forgot/.test(q)) {
      return {
        text: 'Sign in from Account. Forgot password sends a reset email. Google works best in the same browser (not private mode) on www.zortius.com.',
        escalate: false
      };
    }
    if (/review|rating/.test(q)) {
      return { text: 'Only verified buyers with an order marked Delivered can leave a product review.', escalate: false };
    }
    if (/forum|community|discuss/.test(q)) {
      return {
        text: storeSettings.forumOpen === false
          ? 'Forum posting is turned off right now.'
          : 'Forum is open — anyone can read; sign in to post.',
        escalate: false
      };
    }
    if (/blog|media|news|article/.test(q)) {
      return {
        text: storeSettings.blogOpen === false
          ? 'Blog is offline right now.'
          : 'Official updates are on Blog.',
        escalate: false
      };
    }
    if (/contact|email|help@|support@/.test(q)) {
      return {
        text: `Support: ${SUPPORT_EMAIL}. Or say "human" here to open a ticket (limited per hour).`,
        escalate: false
      };
    }
    if (/\b(pc|pcs|computer|computers|workstation|workstations|custom build|gaming pc|desktop pc|laptop)\b/.test(q)) {
      return {
        text: 'We do not sell PCs, workstations, or custom computer builds. Zortius only sells the products listed in the Shop catalog (for example handheld systems and related hardware). Open Shop to see what is available.',
        escalate: false
      };
    }
    if (/spec|compare|what do you sell|catalog|catalogue/.test(q)) {
      const names = products.filter((p) => getProductAvailability(p).showInShop !== false).map((p) => p.name).filter(Boolean).slice(0, 12);
      return {
        text: names.length
          ? `We only sell what is in the catalog right now: ${names.join(', ')}. Ask a product name for price, stock, or pre-order status.`
          : 'Open Shop for the live catalog. I only answer from products loaded on the site — I will not invent items.',
        escalate: false
      };
    }
    if (/who are you|what is zortius|about zortius/.test(q)) {
      return {
        text: 'Zortius is a UK hardware shop (zortius.com). We sell the products listed in Shop only — not PCs or custom workstations. Support: ' + SUPPORT_EMAIL + '.',
        escalate: false
      };
    }
    return {
      text: "Ask a product name from the Shop, or about stock, pre-orders, shipping, careers, or accounts. Say 'human' for the team. I only use the live catalog — I will not invent products.",
      escalate: false
    };
  };

  const handleChatSend = async (e) => {
    e?.preventDefault?.();
    const text = (chatInput || '').trim();
    if (!text || chatSending) return;
    setChatSending(true);
    setChatMessages((m) => [...m, { role: 'user', text }]);
    setChatInput('');
    let botText = '';
    let escalate = false;
    try {
      const productCtx = products
        .map((p) => describeProductForBot(p))
        .filter(Boolean)
        .join('\n');
      const context =
        'You are Zortius support on zortius.com. STRICT: Only discuss products in LIVE CATALOG below. Never invent PCs, workstations, custom builds, servers, or products not listed. If asked about something not listed, say we only sell items in the catalog. UK shop. Support: ' +
        SUPPORT_EMAIL +
        '. Admissions: ' +
        ADMISSIONS_EMAIL +
        '. General: ' +
        HELLO_EMAIL +
        '.\nStore: ' +
        (storeSettings.statusLabel || '') +
        '. Announcement: ' +
        (storeSettings.announcement || 'none') +
        '. Checkout open: ' +
        String(storeSettings.takingOrders !== false) +
        '. Hiring: ' +
        String(!!storeSettings.hiringOpen) +
        '.\nLIVE CATALOG:\n' +
        (productCtx || '(no products loaded)');
      const res = await fetch('/api/ai-support', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: text, context })
      });
      const data = await res.json().catch(() => ({}));
      if (data.text && !data.fallback) {
        botText = data.text;
      } else {
        const reply = getBotReply(text);
        botText = reply.text;
        escalate = reply.escalate;
      }
    } catch (_) {
      const reply = getBotReply(text);
      botText = reply.text;
      escalate = reply.escalate;
    }
    if (/\b(human|agent|ticket|complaint|manager)\b/i.test(text)) escalate = true;
    if (escalate && user?.email && !escalateEmail) setEscalateEmail(user.email);
    setChatMessages((m) => [...m, { role: 'bot', text: botText, escalate }]);
    setChatSending(false);
  };

  
  const appendBleLog = (line) => setBleLog((L) => [`${new Date().toLocaleTimeString()} · ${line}`, ...L].slice(0, 40));

  const connectBleDevice = async () => {
    const profile = deviceProfiles.find((p) => p.id === selectedDeviceProfileId) || deviceProfiles[0];
    if (!profile) {
      showNotification('No device profile selected', 'error');
      return;
    }
    if (!navigator.bluetooth) {
      showNotification('Web Bluetooth needs Chrome/Edge on HTTPS (not all phones).', 'error');
      return;
    }
    const code = (devicePairCode || '').trim().toUpperCase();
    if (profile.requirePairCode !== false && code.length < 4) {
      showNotification('Enter the pair code from your device / packaging.', 'error');
      return;
    }
    try {
      setBleStatus('connecting');
      appendBleLog(`Requesting ${profile.name}…`);
      const optionalServices = [profile.serviceUUID].filter(Boolean);
      const device = await navigator.bluetooth.requestDevice({
        acceptAllDevices: true,
        optionalServices
      });
      device.addEventListener('gattserverdisconnected', () => {
        setBleStatus('disconnected');
        setBleChar(null);
        appendBleLog('Disconnected');
      });
      const server = await device.gatt.connect();
      const service = await server.getPrimaryService(profile.serviceUUID);
      const characteristic = await service.getCharacteristic(profile.writeUUID);
      setBleDevice(device);
      setBleChar(characteristic);
      setBleStatus('connected');
      appendBleLog(`Connected · ${device.name || profile.name}`);
      // Optional pair handshake
      if (code) {
        const pairCmd = `PAIR:${code}`;
        const enc = new TextEncoder().encode(pairCmd);
        await characteristic.writeValue(enc);
        appendBleLog(`Sent ${pairCmd}`);
      }
      showNotification('Device connected');
    } catch (err) {
      console.error(err);
      setBleStatus('disconnected');
      appendBleLog(err?.message || 'Connect failed');
      showNotification(err?.message || 'Bluetooth connect failed', 'error');
    }
  };

  const sendBleCommand = async (cmd) => {
    if (!bleChar) {
      showNotification('Connect a device first', 'error');
      return;
    }
    try {
      const enc = new TextEncoder().encode(String(cmd));
      await bleChar.writeValue(enc);
      appendBleLog(`→ ${cmd}`);
    } catch (err) {
      console.error(err);
      showNotification('Command failed', 'error');
      appendBleLog(err?.message || 'Write failed');
    }
  };

  const disconnectBle = () => {
    try {
      if (bleDevice?.gatt?.connected) bleDevice.gatt.disconnect();
    } catch (_) {}
    setBleDevice(null);
    setBleChar(null);
    setBleStatus('disconnected');
    appendBleLog('Disconnected by user');
  };

  const saveDeviceProfile = async () => {
    if (!isAdmin || !newDevName.trim()) {
      showNotification('Name required', 'error');
      return;
    }
    const id = newDevName.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40);
    const entry = {
      id,
      name: newDevName.trim(),
      serviceUUID: (newDevService || '').trim(),
      writeUUID: (newDevWrite || '').trim(),
      requirePairCode: true,
      controls: [
        { id: 'led_on', label: 'LED on', cmd: 'LED:1' },
        { id: 'led_off', label: 'LED off', cmd: 'LED:0' },
        { id: 'ping', label: 'Ping', cmd: 'PING' }
      ],
      updatedAt: new Date().toISOString()
    };
    try {
      if (db) await setDoc(doc(db, 'artifacts', appId, 'deviceProfiles', id), entry, { merge: true });
      setDeviceProfiles((list) => {
        const rest = list.filter((x) => x.id !== id);
        return [...rest, entry];
      });
      setNewDevName('');
      showNotification('Device profile saved');
    } catch (err) {
      console.error(err);
      showNotification('Could not save profile', 'error');
    }
  };


  const handleEscalateTicket = async () => {
    const em = (escalateEmail || user?.email || '').trim().toLowerCase();
    const nm = (escalateName || userName || (em ? em.split('@')[0] : '') || 'Guest').trim();
    if (!em || !em.includes('@')) {
      showNotification('Enter a valid email so we can reach you.', 'error');
      return;
    }
    if (!rateLimitAction('support_ticket', 3).ok) {
      showNotification('Limit: 3 support tickets per hour. Email ' + SUPPORT_EMAIL + ' if urgent.', 'error');
      return;
    }
    const lastUser = [...chatMessages].reverse().find((m) => m.role === 'user');
    const summary = lastUser?.text || chatMessages.filter((m) => m.role === 'user').slice(-1)[0]?.text || 'Support request from chatbot';
    const transcript = chatMessages.slice(-12).map((m) => `${m.role}: ${m.text}`).join('\n');
    const adminBody =
      `New support ticket from chatbot\n\nFrom: ${nm} <${em}>\nPage: ${typeof window !== 'undefined' ? window.location.href : ''}\n\nLatest message:\n${summary}\n\nTranscript:\n${transcript}`;
    const userBody =
      `Hi ${nm},\n\nWe received your support request. The Zortius team will reply by email to ${em}.\n\nYour message:\n${summary}\n\n— Zortius Support\n${SUPPORT_EMAIL}`;

    let emailed = false;
    try {
      await sendActualEmail(EMAIL_CONTACT, SUPPORT_EMAIL, nm, 'SUPPORT-TICKET', 'OPEN', adminBody);
      emailed = true;
      try {
        await sendActualEmail(EMAIL_CONTACT, em, nm, 'SUPPORT-TICKET', 'RECEIVED', userBody);
      } catch (_) {}
      if (ADMIN_EMAIL && ADMIN_EMAIL.toLowerCase() !== SUPPORT_EMAIL.toLowerCase()) {
        try {
          await sendActualEmail(EMAIL_CONTACT, ADMIN_EMAIL, nm, 'SUPPORT-TICKET', 'OPEN', adminBody);
        } catch (_) {}
      }
    } catch (mailErr) {
      console.error('ticket email', mailErr);
      showNotification('Could not email admin. Check Resend / try Contact page.', 'error');
    }

    try {
      if (db) {
        await addDoc(collection(db, 'artifacts', appId, 'supportTickets'), {
          email: em,
          name: nm,
          message: summary,
          transcript: chatMessages.slice(-12),
          status: 'Open',
          source: 'chatbot',
          page: typeof window !== 'undefined' ? window.location.pathname : '',
          createdAt: new Date().toISOString(),
          userId: user?.uid || null
        });
      }
    } catch (dbErr) {
      console.error('ticket firestore', dbErr);
      // Email may still have worked
    }

    if (emailed) {
      setChatMessages((m) => [
        ...m,
        { role: 'bot', text: 'Support ticket emailed to the team. You may get a confirmation email. Check your inbox (and junk) for a confirmation from us.' }
      ]);
      showNotification('Support ticket emailed to admin.');
    }
  };

  const handleSaveBlog = async (e) => {
    e.preventDefault();
    if (!db || !isAdmin || !blogTitle.trim()) return;
    await addDoc(collection(db, 'artifacts', appId, 'blogPosts'), {
      title: blogTitle.trim(),
      body: blogBody.trim(),
      allowComments: blogAllowComments,
      allowLikes: blogAllowLikes,
      likes: [],
      comments: [],
      authorEmail: user?.email || ADMIN_EMAIL,
      authorName: userName || 'Zortius',
      createdAt: new Date().toISOString()
    });
    setBlogTitle('');
    setBlogBody('');
    showNotification('Blog post published.');
  };

  const userLikedPost = (post) => {
    if (!user || !post) return false;
    const likes = Array.isArray(post.likes) ? post.likes : [];
    const uid = user.uid;
    const em = (user.email || '').toLowerCase();
    return likes.some((x) => {
      if (x == null) return false;
      if (typeof x === 'string') return x === uid || x.toLowerCase() === em;
      return x.userId === uid || (x.email || '').toLowerCase() === em;
    });
  };

  const handleLikeBlog = async (post) => {
    if (!user) {
      showNotification('Sign in to like posts.', 'error');
      setProfileModalOpen(true);
      return;
    }
    if (!db || post.allowLikes === false) return;
    if (storeSettings.likesOpen === false) {
      showNotification('Likes are turned off right now.', 'error');
      return;
    }
    const uid = user.uid;
    const em = (user.email || '').toLowerCase();
    const raw = Array.isArray(post.likes) ? post.likes : [];
    // Normalize to uid strings only
    let likes = raw
      .map((x) => {
        if (x == null) return null;
        if (typeof x === 'string') return x;
        return x.userId || x.uid || null;
      })
      .filter(Boolean);

    const already = likes.includes(uid) || raw.some((x) => {
      if (typeof x === 'string') return x === uid || x.toLowerCase() === em;
      return x && (x.userId === uid || (x.email || '').toLowerCase() === em);
    });

    if (already) {
      likes = likes.filter((id) => id !== uid);
      // also drop email-string leftovers
      likes = likes.filter((id) => id.toLowerCase() !== em);
      showNotification('Like removed');
    } else {
      if (!likes.includes(uid)) likes.push(uid);
      showNotification('Liked');
    }

    try {
      await updateDoc(doc(db, 'artifacts', appId, 'blogPosts', post.id), { likes });
    } catch (err) {
      console.error(err);
      showNotification('Could not update like (permissions). Publish new Firestore rules.', 'error');
    }
  };

  const handleBlogComment = async (post) => {
    if (!user) {
      showNotification('Sign in to comment.', 'error');
      setProfileModalOpen(true);
      return;
    }
    if (!db || !blogComment.trim()) return;
    if (post.allowComments === false || storeSettings.commentsOpen === false) {
      showNotification('Comments are turned off for this post.', 'error');
      return;
    }
    const comments = Array.isArray(post.comments) ? [...post.comments] : [];
    comments.push({
      id: Date.now().toString(36),
      userId: user.uid,
      userName: userName || user.email,
      text: blogComment.trim(),
      createdAt: new Date().toISOString()
    });
    try {
      await updateDoc(doc(db, 'artifacts', appId, 'blogPosts', post.id), { comments });
      setBlogComment('');
      showNotification('Comment added.');
    } catch (err) {
      console.error(err);
      showNotification('Could not post comment (permissions). Publish new Firestore rules.', 'error');
    }
  };

  const deleteBlogComment = async (post, comment) => {
    if (!user || !db || !post?.id || !comment) return;
    const can = isAdmin || comment.userId === user.uid;
    if (!can) {
      showNotification('You can only delete your own comment.', 'error');
      return;
    }
    if (!window.confirm('Delete this comment?')) return;
    const comments = (Array.isArray(post.comments) ? post.comments : []).filter((x) => x.id !== comment.id);
    try {
      await updateDoc(doc(db, 'artifacts', appId, 'blogPosts', post.id), { comments });
      showNotification('Comment deleted.');
    } catch (err) {
      console.error(err);
      showNotification('Could not delete comment.', 'error');
    }
  };

  const handleDeleteBlog = async (id) => {
    if (!db || !isAdmin) return;
    if (!window.confirm('Delete this media post?')) return;
    await deleteDoc(doc(db, 'artifacts', appId, 'blogPosts', id));
    setSelectedBlog(null);
    showNotification('Post deleted.');
  };

  const handleCreateThread = async (e) => {
    e.preventDefault();
    if (!user) {
      showNotification('Sign in to post on the forum.', 'error');
      setProfileModalOpen(true);
      return;
    }
    if (!db || !forumTitle.trim() || !forumBody.trim()) return;
    if (storeSettings.forumOpen === false) {
      showNotification('Forum is closed for new posts right now.', 'error');
      return;
    }
    try {
      await addDoc(collection(db, 'artifacts', appId, 'forumThreads'), {
        title: forumTitle.trim(),
        body: forumBody.trim(),
        authorId: user.uid,
        authorName: userName || user.email,
        authorEmail: user.email,
        replies: [],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      });
      setForumTitle('');
      setForumBody('');
      showNotification('Thread posted — others can read it now.');
    } catch (err) {
      console.error(err);
      showNotification('Could not post (permissions or network). Try again or contact support.', 'error');
    }
  };

  const handleForumReply = async (thread) => {
    if (!user) {
      showNotification('Sign in to reply on the forum.', 'error');
      setProfileModalOpen(true);
      return;
    }
    if (!db || !forumReply.trim()) return;
    if (storeSettings.forumOpen === false) {
      showNotification('Forum replies are turned off right now.', 'error');
      return;
    }
    const replies = Array.isArray(thread.replies) ? [...thread.replies] : [];
    replies.push({
      id: Date.now().toString(36),
      userId: user.uid,
      userName: userName || user.email,
      text: forumReply.trim(),
      createdAt: new Date().toISOString()
    });
    try {
      await updateDoc(doc(db, 'artifacts', appId, 'forumThreads', thread.id), {
        replies,
        updatedAt: new Date().toISOString()
      });
      setForumReply('');
      showNotification('Reply posted.');
    } catch (err) {
      console.error(err);
      showNotification('Could not reply. Check you are signed in.', 'error');
    }
  };

  const handleDeleteThread = async (thread) => {
    if (!db || !user) return;
    const id = typeof thread === 'string' ? thread : thread?.id;
    const authorId = typeof thread === 'object' ? thread?.authorId : null;
    const can = isAdmin || (authorId && authorId === user.uid);
    if (!can) {
      showNotification('You can only delete your own threads.', 'error');
      return;
    }
    if (!window.confirm('Delete this thread permanently?')) return;
    try {
      await deleteDoc(doc(db, 'artifacts', appId, 'forumThreads', id));
      setSelectedThread(null);
      showNotification('Thread deleted.');
    } catch (err) {
      console.error(err);
      showNotification('Could not delete thread. Publish updated Firestore rules.', 'error');
    }
  };

  const handleDeleteOwnReply = async (thread, reply) => {
    if (!db || !user || !thread || !reply) return;
    const isOwn = reply.userId === user.uid;
    if (!isAdmin && !isOwn) {
      showNotification('You can only delete your own replies.', 'error');
      return;
    }
    if (!window.confirm('Delete this reply?')) return;
    const replies = (Array.isArray(thread.replies) ? thread.replies : []).filter((r) => r.id !== reply.id);
    try {
      await updateDoc(doc(db, 'artifacts', appId, 'forumThreads', thread.id), {
        replies,
        updatedAt: new Date().toISOString()
      });
      showNotification('Reply deleted.');
    } catch (err) {
      console.error(err);
      showNotification('Could not delete reply.', 'error');
    }
  };

  const handleTicketStatus = async (id, status) => {
    if (!db || !isAdmin) return;
    await updateDoc(doc(db, 'artifacts', appId, 'supportTickets', id), { status });
    showNotification(`Ticket marked ${status}.`);
  };

  // -------------------- REVIEWS (only after Delivered) --------------------
  const hasUserReceivedProduct = (productId) => {
    if (!user || !Array.isArray(orders) || !productId) return false;
    return orders.some((order) => {
      const st = String(order.status || '').toLowerCase();
      if (st !== 'delivered') return false;
      return Array.isArray(order.items) && order.items.some((item) => item.id === productId);
    });
  };

  const submitReview = async (e) => {
    e.preventDefault();
    if (!selectedProduct) return;
    if (!user) {
      showNotification('Please sign in to leave a review.', 'error');
      setProfileModalOpen(true);
      return;
    }
    if (!hasUserReceivedProduct(selectedProduct.id)) {
      showNotification('Reviews only after your order is marked delivered.', 'error');
      return;
    }
    if (!newReviewComment.trim()) {
      showNotification('Please write a short review.', 'error');
      return;
    }
    const imgs = String(newReviewImages || '')
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s.startsWith('http'));
    const reviewObj = {
      productId: selectedProduct.id,
      productName: selectedProduct.name || '',
      userId: user.uid,
      userEmail: (user.email || '').toLowerCase(),
      userName: userName || user.email?.split('@')[0] || 'Buyer',
      rating: Math.min(5, Math.max(1, Number(newReviewRating) || 5)),
      comment: newReviewComment.trim(),
      images: imgs.slice(0, 5),
      verified: true,
      createdAt: new Date().toISOString(),
      date: new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }),
      staffReply: null,
      staffReplyAt: null
    };
    try {
      const existingList = Array.isArray(reviews[selectedProduct.id]) ? reviews[selectedProduct.id] : [];
      const existing = existingList.find((r) => r.userId === user.uid);
      if (db) {
        if (existing?.id) {
          await updateDoc(doc(db, 'artifacts', appId, 'productReviews', existing.id), {
            rating: reviewObj.rating,
            comment: reviewObj.comment,
            images: reviewObj.images,
            verified: true,
            updatedAt: new Date().toISOString(),
            date: reviewObj.date
          });
          reviewObj.id = existing.id;
          showNotification('Your review was updated.');
        } else {
          const ref = await addDoc(collection(db, 'artifacts', appId, 'productReviews'), reviewObj);
          reviewObj.id = ref.id;
          showNotification('Verified review submitted.');
        }
      } else {
        reviewObj.id = existing?.id || Math.random().toString(36).slice(2, 9);
        showNotification(existing ? 'Your review was updated.' : 'Verified review submitted.');
      }
      setReviews((prev) => {
        const list = Array.isArray(prev[selectedProduct.id]) ? prev[selectedProduct.id] : [];
        const without = list.filter((r) => r.userId !== user.uid);
        return { ...prev, [selectedProduct.id]: [reviewObj, ...without] };
      });
      setNewReviewComment('');
      setNewReviewImages('');
    } catch (err) {
      console.error(err);
      showNotification('Could not save review. Check Firestore rules.', 'error');
    }
  };

  const deleteReview = async (rev) => {
    if (!user || !rev) return;
    const can = isAdmin || rev.userId === user.uid;
    if (!can) {
      showNotification('You can only delete your own review.', 'error');
      return;
    }
    if (!window.confirm('Delete this review?')) return;
    try {
      if (db && rev.id) {
        await deleteDoc(doc(db, 'artifacts', appId, 'productReviews', rev.id));
      }
      setReviews((prev) => {
        const pid = rev.productId || selectedProduct?.id;
        const list = (prev[pid] || []).filter((r) => r.id !== rev.id);
        return { ...prev, [pid]: list };
      });
      showNotification('Review deleted.');
    } catch (err) {
      console.error(err);
      showNotification('Could not delete review.', 'error');
    }
  };

  const submitStaffReply = async (rev) => {
    if (!isAdmin || !rev?.id) return;
    const text = (staffReplyDraft[rev.id] || '').trim();
    if (!text) {
      showNotification('Write a reply first.', 'error');
      return;
    }
    try {
      await updateDoc(doc(db, 'artifacts', appId, 'productReviews', rev.id), {
        staffReply: text,
        staffReplyAt: new Date().toISOString(),
        staffReplyBy: user?.email || 'staff'
      });
      setStaffReplyDraft((p) => ({ ...p, [rev.id]: '' }));
      showNotification('Staff reply posted.');
    } catch (err) {
      console.error(err);
      showNotification('Could not post reply.', 'error');
    }
  };



  // -------------------- APPLICATIONS --------------------
  const slugify = (value) =>
    (value || '')
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');

  const handleCreateSection = async (e) => {
    e.preventDefault();
    if (!db || !isAdmin || !newSectionName.trim()) return;
    const name = newSectionName.trim();
    if (applicationSections.some((s) => s.name.toLowerCase() === name.toLowerCase())) {
      showNotification('That application section already exists.', 'error');
      return;
    }
    await addDoc(collection(db, 'artifacts', appId, 'applicationSections'), {
      name,
      createdAt: new Date().toISOString(),
      createdBy: user?.uid || null
    });
    setNewSectionName('');
    showNotification('Application section created.');
  };

  const handleDeleteSection = async (sectionId, sectionName) => {
    if (!db || !isAdmin) return;
    if (!window.confirm(`Delete section "${sectionName}"? Applications in this section will remain but the section label may be empty.`)) return;
    try {
      await deleteDoc(doc(db, 'artifacts', appId, 'applicationSections', sectionId));
      showNotification('Section deleted.');
    } catch (err) {
      console.error(err);
      showNotification('Could not delete section.', 'error');
    }
  };

  const handleDeleteApplication = async (applicationId, title) => {
    if (!db || !isAdmin) return;
    if (!window.confirm(`Delete application form "${title}"? This cannot be undone.`)) return;
    try {
      await deleteDoc(doc(db, 'artifacts', appId, 'jobApplications', applicationId));
      if (editingApplicationId === applicationId) {
        setEditingApplicationId(null);
        setAppTitle('');
        setAppSection('');
        setAppDescription('');
        setAppQuestions([]);
      }
      showNotification('Application form deleted.');
    } catch (err) {
      console.error(err);
      showNotification('Could not delete application.', 'error');
    }
  };



  const addApplicationQuestion = () => {
    if (!questionDraft.trim()) {
      showNotification('Enter a question first.', 'error');
      return;
    }
    setAppQuestions((prev) => [
      ...prev,
      {
        id: `q-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        question: questionDraft.trim(),
        type: questionType,
        marks: Math.max(0, Math.min(100, Number(questionMarks) || 0)),
        required: questionRequired
      }
    ]);
    setQuestionDraft('');
    showNotification('Question added to your form.');
  };

  const generateApplicationQuestions = async () => {
    if (!appTitle.trim()) {
      showNotification('Add an application title first so the AI knows the role.', 'error');
      return;
    }
    setAiGeneratingQuestions(true);
    try {
      const endpoint = import.meta.env?.VITE_AI_QUESTIONS_ENDPOINT;
      if (!endpoint) {
        setQuestionDraft(`Why are you interested in the ${appTitle} role at Zortius, and what would you contribute?`);
        setQuestionType('long');
        setQuestionMarks('10');
        showNotification('Draft question prepared. Connect a secure AI endpoint for generated question sets.', 'info');
      } else {
        const response = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ role: appTitle, section: appSection, description: appDescription })
        });
        if (!response.ok) throw new Error('AI question service returned an error.');
        const data = await response.json();
        const questions = Array.isArray(data.questions) ? data.questions : [];
        if (!questions.length) throw new Error('The AI service returned no questions.');
        setAppQuestions((prev) => [
          ...prev,
          ...questions
            .map((q, i) => ({
              id: `ai-${Date.now()}-${i}`,
              question: String(q.question || q.text || ''),
              type: ['short', 'long', 'email', 'number'].includes(q.type) ? q.type : 'long',
              marks: Math.max(0, Number(q.marks) || 5),
              required: q.required !== false,
              markingCriteria: q.markingCriteria || ''
            }))
            .filter((q) => q.question)
        ]);
        showNotification(`${questions.length} AI questions added to the form.`);
      }
    } catch (err) {
      showNotification(err.message || 'Could not generate questions.', 'error');
    } finally {
      setAiGeneratingQuestions(false);
    }
  };

  const handleSaveApplication = async (e) => {
    e.preventDefault();
    if (!db || !isAdmin) return;
    if (!appTitle.trim() || !appSection || !appQuestions.length) {
      showNotification('Add a title, section and at least one question.', 'error');
      return;
    }
    const slug = slugify(appTitle);
    const payload = {
      title: appTitle.trim(),
      slug,
      section: appSection,
      description: appDescription.trim(),
      questions: appQuestions,
      published: true,
      roleOpen: true,
      updatedAt: new Date().toISOString(),
      createdBy: user?.uid || null
    };
    if (editingApplicationId) {
      await setDoc(doc(db, 'artifacts', appId, 'jobApplications', editingApplicationId), payload, { merge: true });
      showNotification('Application form updated and published.');
    } else {
      await addDoc(collection(db, 'artifacts', appId, 'jobApplications'), { ...payload, createdAt: new Date().toISOString() });
      showNotification('Application published on the website.');
    }
    setEditingApplicationId(null);
    setAppTitle('');
    setAppSection('');
    setAppDescription('');
    setAppQuestions([]);
  };

  const markSubmission = (submission) => {
    const questions = submission.questions || [];
    const answers = submission.answers || {};
    let earned = 0;
    let possible = 0;
    const breakdown = questions.map((q) => {
      const max = Number(q.marks) || 0;
      const answer = String(answers[q.id] || '').trim();
      possible += max;
      let score = 0;
      if (answer) {
        const words = answer.toLowerCase().split(/\W+/).filter((w) => w.length > 3);
        const unique = new Set(words);
        score = max ? Math.min(max, Math.round(max * Math.min(1, unique.size / 12) * Math.min(1, answer.length / 80))) : 0;
      }
      earned += score;
      return {
        questionId: q.id,
        score,
        max,
        note: answer ? 'Preliminary completeness/length indicator; staff should assess relevance and quality.' : 'No answer supplied.'
      };
    });
    return { score: earned, maxScore: possible, breakdown, markedAt: new Date().toISOString(), markingType: 'preliminary-rule-based' };
  };

  const getApplicationMark = async (submission) => {
    const endpoint = import.meta.env?.VITE_AI_MARKING_ENDPOINT;
    if (!endpoint) return markSubmission(submission);
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        applicationTitle: submission.applicationTitle,
        section: submission.section,
        questions: submission.questions,
        answers: submission.answers
      })
    });
    if (!response.ok) throw new Error('AI marking service returned an error.');
    const data = await response.json();
    if (!Array.isArray(data.breakdown) || typeof data.score !== 'number' || typeof data.maxScore !== 'number') {
      throw new Error('AI marking service returned an invalid marking result.');
    }
    return { ...data, markedAt: new Date().toISOString(), markingType: 'ai-assisted', needsHumanReview: true };
  };

  const handleSubmitApplication = async (e) => {
    if (!storeSettings.hiringOpen) {
      showNotification('Hiring is closed right now.', 'error');
      return;
    }
    if (selectedApplication && selectedApplication.roleOpen === false) {
      showNotification('This role is closed.', 'error');
      return;
    }

    e.preventDefault();
    if (!user) {
      showNotification('Please sign in before submitting an application.', 'error');
      setAuthMode('login');
      setProfileModalOpen(true);
      return;
    }
    if (!selectedApplication || !db) {
      showNotification('This application is temporarily unavailable.', 'error');
      return;
    }
    const missing = (selectedApplication.questions || []).find((q) => q.required && !String(applicationAnswers[q.id] || '').trim());
    if (missing) {
      showNotification(`Please answer: ${missing.question}`, 'error');
      return;
    }
    setApplicationSubmitting(true);
    try {
      const submission = {
        applicationId: selectedApplication.id,
        applicationTitle: selectedApplication.title,
        section: selectedApplication.section,
        applicantUid: user.uid,
        applicantName: userName || user.displayName || user.email?.split('@')[0] || 'Applicant',
        applicantEmail: user.email,
        answers: applicationAnswers,
        questions: selectedApplication.questions || [],
        status: 'Pending',
        submittedAt: new Date().toISOString()
      };
      const preliminaryMark = await getApplicationMark(submission);
      const ref = await addDoc(collection(db, 'artifacts', appId, 'applicationSubmissions'), { ...submission, preliminaryMark });
      await sendActualEmail(
        EMAIL_CONTACT,
        user.email,
        submission.applicantName,
        `APPLICATION-${ref.id}`,
        'RECEIVED',
        `Hi ${submission.applicantName},\n\nWe have received your application for ${submission.applicationTitle} at Zortius. Our team will review it and contact you when a decision has been made.\n\nReference: ${ref.id}\n\nPlease do not reply to this automated confirmation.`
      );
      setApplicationAnswers({});
      setSelectedApplication(null);
      navigateTo('applications', '/careers');
      showNotification('Application submitted. A confirmation email has been requested.');
    } catch (err) {
      console.error(err);
      showNotification('Your application could not be submitted. Please try again.', 'error');
    } finally {
      setApplicationSubmitting(false);
    }
  };

  const handleApplicationDecision = async (submission, decision) => {
    if (!db || !isAdmin || !['Accepted', 'Denied'].includes(decision)) return;
    const toEmail = submission.applicantEmail || submission.email;
    if (!toEmail) {
      showNotification('No applicant email found on this submission.', 'error');
      return;
    }
    try {
      await updateDoc(doc(db, 'artifacts', appId, 'applicationSubmissions', submission.id), {
        status: decision,
        reviewedAt: new Date().toISOString(),
        reviewedBy: user?.uid || null
      });
      const message =
        decision === 'Accepted'
          ? `Hi ${submission.applicantName || 'there'},

Thank you for applying for ${submission.applicationTitle} at Zortius. Your application has been accepted. We will contact you with next steps.

Admissions: ${ADMISSIONS_EMAIL}

Kind regards,
Zortius Team`
          : `Hi ${submission.applicantName || 'there'},

Thank you for applying for ${submission.applicationTitle} at Zortius. Unfortunately we will not progress your application at this time.

Admissions: ${ADMISSIONS_EMAIL}

Kind regards,
Zortius Team`;
      await sendActualEmail(
        EMAIL_CONTACT,
        toEmail,
        submission.applicantName || 'Applicant',
        `APPLICATION-${submission.id}`,
        decision.toUpperCase(),
        message
      );
      showNotification(`${decision} decision saved and email sent to ${toEmail}.`);
    } catch (err) {
      console.error(err);
      showNotification('Could not save the decision or send email. Check console.', 'error');
    }
  };

  // -------------------- ADMIN PRODUCT / DISCOUNT --------------------
  const parseTypeGroups = (text) => {
    // Type | options | extra£ | image# | sold | required
    // __text__ = customer text; __image__ = image URL; required 1 = must fill
    const soldFlag = (raw) => {
      const s = String(raw ?? '').trim().toLowerCase();
      return s === '1' || s === 'yes' || s === 'y' || s === 'sold' || s === 'soldout' || s === 'sold out' || s === 'true';
    };
    const reqFlag = (raw) => {
      const s = String(raw ?? '').trim().toLowerCase();
      return s === '1' || s === 'yes' || s === 'y' || s === 'required' || s === 'true';
    };
    return (text || '')
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const cols = line.split('|').map((x) => x.trim());
        if (cols.length < 2) return null;
        const name = cols[0] || 'Option';
        const labels = (cols[1] || '').split(',').map((x) => x.trim()).filter(Boolean);
        const prices = (cols[2] || '').split(',').map((x) => parseFloat(String(x).trim()) || 0);
        const images = (cols[3] || '').split(',').map((x) => parseInt(String(x).trim(), 10) || 1);
        const solds = (cols[4] || '').split(',').map((x) => x.trim());
        const required = reqFlag(cols[5] || '0');
        if (!labels.length) return null;
        return {
          name,
          required,
          values: labels.map((label, i) => {
            const raw = label;
            const kind =
              raw === '__text__' || raw.toLowerCase() === 'text'
                ? 'text'
                : raw === '__image__' || raw.toLowerCase() === 'image'
                  ? 'image'
                  : 'select';
            const display =
              kind === 'text' ? 'Custom text' : kind === 'image' ? 'Image URL' : raw;
            return {
              label: display,
              kind,
              priceAdd: prices[i] != null && Number.isFinite(prices[i]) ? prices[i] : (prices[0] || 0),
              mediaIndex: Math.max(0, ((images[i] != null && Number.isFinite(images[i]) ? images[i] : (images[0] || 1)) - 1)),
              soldOut: solds.length ? soldFlag(solds[i] != null && solds[i] !== '' ? solds[i] : '0') : false
            };
          })
        };
      })
      .filter(Boolean);
  };

  /** Colours: "Red, Black!, Green" — suffix ! means sold out */
  const parseColorOptions = (text) => {
    return (text || 'Default')
      .split(',')
      .map((x) => x.trim())
      .filter(Boolean)
      .map((raw) => {
        const soldOut = /!$/.test(raw) || /\(sold\s*out\)$/i.test(raw);
        const label = raw.replace(/!$/, '').replace(/\s*\(sold\s*out\)$/i, '').trim() || raw;
        return { label, soldOut };
      });
  };

  const colorLabel = (c) => {
    if (c == null || c === '') return '';
    if (typeof c === 'string') return c;
    if (typeof c === 'object' && c.label != null) return String(c.label);
    return '';
  };
  
  /** Human-readable option line from type map + optional colour string */
  const formatOptionsLabel = (typeMap, color = '') => {
    const parts = [];
    const col = colorLabel(color);
    if (col && col !== 'Standard' && col !== 'Default') parts.push(col);
    const map = typeMap && typeof typeMap === 'object' ? typeMap : {};
    Object.keys(map).forEach((name) => {
      const v = map[name];
      if (!v) return;
      if (typeof v !== 'object') {
        parts.push(`${name}: ${v}`);
        return;
      }
      if (v.kind === 'text' && (v.textValue || '').trim()) {
        parts.push(`${name}: ${(v.textValue || '').trim()}`);
      } else if (v.kind === 'image' && (v.imageUrl || '').trim()) {
        parts.push(`${name}: image`);
      } else if (v.label) {
        parts.push(`${name}: ${v.label}`);
      }
    });
    return parts.join(' · ');
  };

  const effectiveProductPrice = (p) => {
    const base = Number(p?.price) || 0;
    // Per-product sale price wins if set lower than base
    const sale = p?.salePrice != null && p.salePrice !== '' ? Number(p.salePrice) : null;
    let price = base;
    if (sale != null && Number.isFinite(sale) && sale > 0 && sale < base) price = sale;
    // Then global % sale (applies to current price, including product sale)
    if (storeSettings?.globalSaleEnabled) {
      const pct = Math.min(90, Math.max(0, Number(storeSettings.globalSalePercent) || 0));
      if (pct > 0) {
        price = Math.round(price * (1 - pct / 100) * 100) / 100;
      }
    }
    return price;
  };

  const missingRequiredOptions = (product, typeMap) => {
    const groups = product?.options?.types || [];
    const missing = [];
    groups.forEach((g) => {
      if (!g.required) return;
      const sel = typeMap && typeMap[g.name];
      if (!sel) {
        missing.push(g.name);
        return;
      }
      if (sel.kind === 'text' && !(sel.textValue || '').trim()) missing.push(g.name);
      else if (sel.kind === 'image' && !(sel.imageUrl || '').trim()) missing.push(g.name);
    });
    return missing;
  };

const colorIsSoldOut = (c, product = null) => {
    if (c && typeof c === 'object') return !!c.soldOut;
    const label = typeof c === 'string' ? c : colorLabel(c);
    if (!label) return false;
    const prod = product || selectedProduct;
    const soldList = prod?.options?.colorSoldOut || [];
    return soldList.includes(label);
  };

  useEffect(() => {
    if (selectedColor != null && typeof selectedColor === 'object') {
      setSelectedColor(colorLabel(selectedColor) || 'Standard');
    }
  }, [selectedColor]);

  useEffect(() => {
    if (!Array.isArray(cart) || !cart.length) return;
    if (!cart.some((i) => i && typeof i.selectedColor === 'object')) return;
    setCart((prev) =>
      prev.map((i) =>
        typeof i.selectedColor === 'object'
          ? { ...i, selectedColor: colorLabel(i.selectedColor) || 'Standard' }
          : i
      )
    );
  }, [cart]);

  const handleSaveProduct = async (e) => {
    e.preventDefault();
    if (!db || !isAdmin) return;
    if (prodIsPreorder && prodPreorderStatus === 'scheduled') {
      if (!prodPreorderOpensAt) {
        showNotification('Pick a date & time for scheduled pre-order', 'error');
        return;
      }
      const when = new Date(prodPreorderOpensAt);
      if (Number.isNaN(when.getTime())) {
        showNotification('Invalid pre-order open date', 'error');
        return;
      }
      if (when.getTime() <= Date.now()) {
        showNotification('Scheduled time must be in the future (or choose status Open)', 'error');
        return;
      }
    }
    const colorList = parseColorOptions(prodColorOption || 'Default');
    const imageList = (prodImages || '')
      .split(/[\n,]+/)
      .map((x) => x.trim())
      .filter(Boolean);
    if (prodImage && !imageList.includes(prodImage)) imageList.unshift(prodImage);
    const status = prodIsPreorder ? (prodPreorderStatus || 'open') : 'open';
    let opensAtIso = null;
    if (prodIsPreorder && status === 'scheduled' && prodPreorderOpensAt) {
      const when = new Date(prodPreorderOpensAt);
      opensAtIso = when.toISOString();
    }
    const payload = {
      name: prodName,
      price: parseFloat(prodPrice),
      salePrice: prodSalePrice !== '' && Number.isFinite(parseFloat(prodSalePrice)) ? parseFloat(prodSalePrice) : null,
      category: prodCategory,
      image: imageList[0] || prodImage || 'https://images.unsplash.com/photo-1587831990711-23ca6441447b?auto=format&fit=crop&w=800&q=80',
      images: imageList.length ? imageList : [prodImage || 'https://images.unsplash.com/photo-1587831990711-23ca6441447b?auto=format&fit=crop&w=800&q=80'],
      videoUrl: (prodVideo || '').trim() || null,
      description: prodDesc || 'High-performance computing component.',
      rating: 5.0,
      reviewsCount: 1,
      specs: ['ZORTIUS Certified', 'High Throughput'],
      options: {
        colors: (colorList.length ? colorList : [{ label: 'Default', soldOut: false }]).map((c) =>
          typeof c === 'string' ? c : { label: c.label, soldOut: !!c.soldOut }
        ),
        colorSoldOut: (colorList.length ? colorList : []).filter((c) => typeof c === 'object' && c.soldOut).map((c) => c.label),
        types: parseTypeGroups(prodTypeRows)
      },
      isPreorder: !!prodIsPreorder,
      preorderStatus: status,
      preorderOpensAt: opensAtIso,
      preorderAllowPurchase: !!prodIsPreorder && !!prodAllowPurchase,
      stock: prodStock === '' || prodStock == null ? null : parseInt(prodStock, 10),
      soldOut: !!prodSoldOut,
      packageId: prodPackageId || 'small_box',
      packageLabel: (PACKAGE_PRESETS.find((x) => x.id === prodPackageId) || {}).label || prodPackageId,
      shippingGbp: (() => {
        const n = parseFloat(prodShipPrice);
        return Number.isFinite(n) && n >= 0 ? n : UK_SHIPPING_DISPLAY;
      })()
    };
    try {
      if (editingProductId) {
        await setDoc(doc(db, 'artifacts', appId, 'products', editingProductId), payload, { merge: true });
        showNotification(`Product saved · pre-order: ${status}${opensAtIso ? ' @ ' + new Date(opensAtIso).toLocaleString('en-GB') : ''}`);
      } else {
        await addDoc(collection(db, 'artifacts', appId, 'products'), payload);
        showNotification(`Product added · pre-order: ${status}`);
      }
    } catch (err) {
      console.error(err);
      showNotification('Save failed — check console / Firestore rules', 'error');
      return;
    }
    setEditingProductId(null);
    setProdName('');
    setProdPrice('');
    setProdSalePrice('');
    setProdImage('');
    setProdImages('');
    setProdVideo('');
    setProdDesc('');
    setProdColorOption('Dark Anodized, Titanium Silver');
    setProdTypeName('');
    setProdTypeRows('');
    setProdIsPreorder(false);
    setProdPreorderStatus('open');
    setProdPreorderOpensAt('');
    setProdAllowPurchase(false);
    setProdStock('');
    setProdSoldOut(false);
    setProdPackageId('small_box');
    setProdShipPrice('3.95');
  };

  const togglePreorderStatus = async (p, nextStatus) => {
    if (!db || !isAdmin || !p?.id) return;
    try {
      await setDoc(
        doc(db, 'artifacts', appId, 'products', p.id),
        { preorderStatus: nextStatus, isPreorder: true, updatedAt: new Date().toISOString() },
        { merge: true }
      );
      showNotification(`${p.name}: ${nextStatus}`);
    } catch (err) {
      console.error(err);
      showNotification('Could not update status', 'error');
    }
  };

  const handleDeleteProduct = async (id) => {
    if (!db || !isAdmin) return;
    if (window.confirm('Are you sure you want to delete this product globally?')) {
      await deleteDoc(doc(db, 'artifacts', appId, 'products', id));
      showNotification('Product removed from catalog.');
    }
  };

  const handleAddDiscount = async (e) => {
    e.preventDefault();
    if (!isAdmin) return;
    const codeClean = (discCode || '').trim().toUpperCase();
    const raw = parseFloat(discVal);
    if (!codeClean) {
      showNotification('Enter a code', 'error');
      return;
    }
    if (!Number.isFinite(raw) || raw <= 0) {
      showNotification('Enter a valid amount', 'error');
      return;
    }
    if (discType === 'percent' && raw > 100) {
      showNotification('Percent max is 100', 'error');
      return;
    }
    let maxUses = null;
    const mu = (discMaxUses || '').trim().toLowerCase();
    if (mu === '' || mu === 'inf' || mu === 'unlimited') maxUses = null;
    else {
      const n = parseInt(mu, 10);
      if (!Number.isFinite(n) || n < 1) {
        showNotification('Max uses: blank = unlimited, or 1, 2, 3…', 'error');
        return;
      }
      maxUses = n;
    }
    const emailOnly = (discEmailOnly || '').trim().toLowerCase() || null;
    const payload = {
      code: codeClean,
      active: true,
      type: discType === 'percent' ? 'percent' : 'fixed',
      maxUses,
      emailOnly,
      usedCount: 0,
      ...(discType === 'percent' ? { percent: raw, value: raw } : { fixed: raw, value: raw })
    };
    try {
      if (db) await setDoc(doc(db, 'artifacts', appId, 'discounts', codeClean), payload, { merge: true });
      setDiscounts((list) => {
        const rest = (list || []).filter((d) => String(d.code || d.id).toUpperCase() !== codeClean);
        return [...rest, { id: codeClean, ...payload }];
      });
      setDiscCode('');
      setDiscVal('');
      setDiscMaxUses('');
      setDiscEmailOnly('');
      showNotification('Promo ' + codeClean + ' saved');
    } catch (err) {
      console.error(err);
      showNotification('Could not save promo', 'error');
    }
  };

  const handleUpdateOrderStatus = async (targetOrder, newStatus) => {
    if (!isFullAdmin) return;
    const targetDocId = targetOrder.docId || targetOrder.id;
    const orderCode = targetOrder.id;
    const customerEmail = targetOrder.customerEmail;
    const customerName = targetOrder.customerName;
    const orderItems = targetOrder.items;
    const shippingAddr = targetOrder.shippingAddress;

    setOrders((prev) => prev.map((o) => (o.id === orderCode || o.docId === targetDocId ? { ...o, status: newStatus } : o)));

    if (db && targetDocId) {
      try {
        const orderRef = doc(db, 'artifacts', appId, 'orders', targetDocId);
        await setDoc(orderRef, { status: newStatus }, { merge: true });
      } catch (err) {
        console.warn('Firestore update note:', err);
      }
    }

    const formattedItems = Array.isArray(orderItems)
      ? orderItems
          .map(
            (item) =>
              `- ${item.name} (Qty: ${item.qty || 1}) [Color: ${colorLabel(item.selectedColor) || 'Standard'}] - £${((item.price || 0) * (item.qty || 1)).toFixed(2)}`
          )
          .join('\n')
      : 'Order item details logged in portal.';

    const statusMsg = `NOTICE OF FULFILLMENT UPDATE:\nYour ZORTIUS Order #${orderCode} status has been updated to: ${newStatus.toUpperCase()}.\n\nSHIPPING ADDRESS:\n${shippingAddr || 'On file'}\n\nORDER CONTENTS:\n${formattedItems}\n\nTrack your order history and live updates anytime in your ZORTIUS profile dashboard.`;
    await sendActualEmail(EMAIL_ORDER, customerEmail, customerName || 'Valued Customer', orderCode, newStatus, statusMsg);
    showNotification(`Order #${orderCode} status updated to '${newStatus}' & email dispatched.`);
  };

  const filteredProducts = products
    .filter((product) => {
      const av = getProductAvailability(product);
      // Scheduled / closed pre-orders stay off the shop grid until open time
      if (product.isPreorder && av.showInShop === false) return false;
      const matchesCategory = selectedCategory === 'All' || product.category === selectedCategory;
      const searchLower = searchQuery.toLowerCase();
      const matchesSearch =
        product.name.toLowerCase().includes(searchLower) ||
        (product.description || '').toLowerCase().includes(searchLower) ||
        (product.category || '').toLowerCase().includes(searchLower) ||
        (product.specs && product.specs.some((s) => s.toLowerCase().includes(searchLower)));
      return matchesCategory && matchesSearch;
    })
    .slice()
    .sort((a, b) => {
      if (shopSort === 'price-asc') return (Number(a.price) || 0) - (Number(b.price) || 0);
      if (shopSort === 'price-desc') return (Number(b.price) || 0) - (Number(a.price) || 0);
      if (shopSort === 'name') return (a.name || '').localeCompare(b.name || '');
      return 0;
    });

  const cartItemCount = cart.reduce((acc, item) => acc + (item.qty || 1), 0);

  // -------------------- RENDER --------------------
    const authReady = !!(user && !otpGateActive);
  useEffect(() => {
    try {
      const path = window.location.pathname || '';
      const q = new URLSearchParams(window.location.search);
      const em = (q.get('email') || '').trim().toLowerCase();
      if (path.includes('unsubscribe') || activeTab === 'unsubscribe') {
        setActiveTab('unsubscribe');
        if (em) setUnsubEmail(em);
      }
    } catch (_) {}
  }, []);


  useEffect(() => {
    const em = (user?.email || newsletterEmail || '').toLowerCase().trim();
    try {
      if (em && localStorage.getItem('zortius_newsletter_' + em) === '1') {
        setNewsletterSubscribed(true);
      }
    } catch (_) {}
  }, [user?.email]);

  useEffect(() => {
    if (!db) return;
    const unsub = onSnapshot(collection(db, 'artifacts', appId, 'newsletter'), (snap) => {
      setNewsletterSubscribers(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!db) return;
    const unsub = onSnapshot(collection(db, 'artifacts', appId, 'newsletter_editions'), (snap) => {
      setNewsletterEditions(
        snap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0))
      );
    });
    return () => unsub();
  }, []);


  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('paid') !== '1') return;
    if (!db) return;

    let cancelled = false;

    const readPending = () => {
      try {
        const a = localStorage.getItem('zortius_pending_order');
        const b = sessionStorage.getItem('zortius_pending_order');
        return JSON.parse(a || b || 'null');
      } catch {
        return null;
      }
    };

    const clearPending = () => {
      try {
        localStorage.removeItem('zortius_pending_order');
        sessionStorage.removeItem('zortius_pending_order');
      } catch (_) {}
    };

    (async () => {
      const sessionId = params.get('session_id') || '';
      let pending = readPending();

      try {
        if (sessionId && sessionStorage.getItem('zortius_paid_done_' + sessionId)) {
          window.history.replaceState({}, '', '/account/orders');
          setActiveTab('orders');
          return;
        }
      } catch (_) {}

      if (!pending || !pending.customerEmail) {
        if (!cancelled) {
          showNotification('Payment may have succeeded. Check Order History or contact support.', 'success');
          setActiveTab('orders');
          window.history.replaceState({}, '', '/account/orders');
        }
        return;
      }

      if (sessionId) pending.sessionId = sessionId;
      const rawId = sessionId || pending.sessionId || pending.id || ('ord_' + Date.now());
      const orderDocId = String(rawId).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) || ('ord_' + Date.now());

      // Instant confirmation UI (don't wait on email / stock)
      const successPayload = {
        ...pending,
        id: pending.id || orderDocId,
        docId: orderDocId,
        status: 'paid'
      };
      if (!cancelled) {
        setCart([]);
        setAppliedDiscount(null);
        setAppliedCode('');
        setOrderSuccess(successPayload);
        setActiveTab('order-success');
        window.history.replaceState({}, '', '/order-success');
        showNotification('Payment successful — order confirmed!');
      }

      // Background: save order, stock, email (must not block the green tick)
      try {
        await setDoc(
          doc(db, 'artifacts', appId, 'orders', orderDocId),
          {
            ...pending,
            id: pending.id || orderDocId,
            sessionId: sessionId || pending.sessionId || null,
            status: 'paid',
            userId: pending.userId || (user && user.uid) || null,
            customerEmail: String(pending.customerEmail || (user && user.email) || '').toLowerCase(),
            updatedAt: new Date().toISOString(),
            createdAt: pending.createdAt || new Date().toISOString()
          },
          { merge: true }
        );

        clearPending();
        try {
          if (sessionId) sessionStorage.setItem('zortius_paid_done_' + sessionId, '1');
        } catch (_) {}

        // Stock MUST run with getDoc (not local products cache)
        try {
          await applyStockReduction(pending.items || []);
        } catch (stockErr) {
          console.error('Stock reduction error', stockErr);
        }

        // Promo use (non-blocking)
        try {
          const codeUsed = (pending.discountCode || '').toUpperCase();
          if (codeUsed && db) {
            const dref = doc(db, 'artifacts', appId, 'discounts', codeUsed);
            const cur = (discounts || []).find((x) => String(x.code || x.id).toUpperCase() === codeUsed);
            const usedCount = Number(cur?.usedCount || 0) + 1;
            await setDoc(dref, { usedCount, lastUsedAt: new Date().toISOString(), lastUsedBy: pending.customerEmail || '' }, { merge: true });
          }
        } catch (_) {}

        // Email last — never blocks the confirmation screen
        try {
          await sendActualEmail(
            EMAIL_ORDER,
            pending.customerEmail,
            pending.customerName || String(pending.customerEmail).split('@')[0],
            pending.id || orderDocId,
            'PAID',
            'Thanks for your order.\n\nOrder: ' + (pending.id || orderDocId) + '\nTotal: £' + Number(pending.total || 0).toFixed(2) + '\nStatus: Paid\n\nShip to:\n' + (pending.shippingAddress || '') + '\n\nOrder History: https://www.zortius.com/account/orders\n\n— Zortius\n' + HELLO_EMAIL
          );
        } catch (mailErr) {
          console.warn('order email', mailErr);
        }
      } catch (err) {
        console.error('save order', err);
        if (!cancelled) {
          showNotification('Payment OK but order save failed. Contact support with your email.', 'error');
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [db, user?.uid, user?.email]);

  // Non-admins must not open /admin — show 404, no "admin" label in UI for them
  useEffect(() => {
    if (authLoading) return;
    if (activeTab !== 'admin') return;
    const email = (user?.email || '').toLowerCase().trim();
    const ok = isAdminEmail(email);
    if (!user || !ok) {
      setActiveTab('notfound');
      if (window.location.pathname === '/admin') {
        window.history.replaceState({}, '', '/404');
      }
    }
  }, [activeTab, authLoading, user, isAdmin]);

  useEffect(() => {
    const titles = {
      home: 'Zortius — UK handheld hardware',
      studios: 'Zortius Studios — Games',
      shop: 'Shop — Zortius',
      cart: 'Basket — Zortius',
      wishlist: 'Wishlist — Zortius',
      applications: 'Careers — Zortius',
      blog: 'Blog — Zortius',
      forum: 'Forum — Zortius',
      compare: 'Compare — Zortius',
      about: 'About — Zortius',
      contact: 'Contact — Zortius',
      faq: 'FAQ — Zortius',
      shipping: 'Shipping — Zortius',
      unsubscribe: 'Unsubscribe — Zortius',
      newsletter: 'Updates — Zortius',
      dmca: 'DMCA — Zortius',
      socials: 'Socials — Zortius',
      notfound: 'Page not found — Zortius',
      admin: 'Admin — Zortius',
      privacy: 'Privacy — Zortius',
      cookies: 'Cookies — Zortius',
      refunds: 'Refunds — Zortius',
      terms: 'Terms — Zortius'
    };
    document.title = titles[activeTab] || 'Zortius — UK handheld hardware';
  }, [activeTab]);
    const isAdminEffective = !!(isAdmin || isAdminEmail(user?.email));
  const isFullAdminEffective = !!(isFullAdmin || ((user?.email || '').toLowerCase().trim() === ADMIN_EMAIL.toLowerCase()));

const sessionUser = authReady ? user : null;

return (
    <ErrorBoundary>
    <div className="min-h-[100dvh] max-w-[100vw] overflow-x-clip bg-zinc-950 text-zinc-100 font-sans antialiased selection:bg-white/20 selection:text-white">
      <a href="#main-content" className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-[100] focus:bg-white focus:text-zinc-950 focus:px-3 focus:py-2 focus:rounded-lg text-sm font-bold">Skip to content</a>
      {/* Toast */}
      {notification && (
        <div
          className={`fixed top-4 right-4 z-50 flex items-center gap-3 px-5 py-3 rounded-xl shadow-2xl border backdrop-blur-md animate-bounce ${
            notification.type === 'error'
              ? 'bg-rose-950/90 border-rose-500/50 text-rose-200'
              : 'bg-zinc-900/90 border-emerald-500/50 text-emerald-200'
          }`}
        >
          {notification.type === 'error' ? <AlertCircle className="w-5 h-5 text-rose-400" /> : <CheckCircle className="w-5 h-5 text-zinc-100" />}
          <span className="text-sm font-medium">{renderSafe(notification.message)}</span>
        </div>
      )}

      {/* Header */}
      <header className="sticky top-0 z-40 max-w-[100vw] overflow-x-clip bg-zinc-950/95 backdrop-blur-xl border-b border-zinc-800/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          {/* 3-column grid keeps logo | nav | actions aligned and centred */}
          <div className="grid grid-cols-[auto_1fr_auto] items-center gap-3 sm:gap-4 h-[4.5rem] sm:h-[5rem]">
            {/* Brand */}
            <div className="flex items-center cursor-pointer shrink-0" onClick={() => navigateTo(isStudiosHost ? 'studios' : 'home', isStudiosHost ? '/' : '/')}>
              <img
                src="/logo.jpg?v=5"
                alt="Zortius"
                className="h-12 sm:h-14 w-auto max-h-14 max-w-[160px] sm:max-w-[180px] object-contain object-left"
                onError={(e) => { e.currentTarget.style.display = 'none'; }}
              />
            </div>

            {/* Centre nav */}
            <nav className="hidden lg:flex items-center justify-center gap-1 xl:gap-2 min-w-0">
              {(isStudiosHost
                ? [
                    { tab: 'studios', path: '/', label: 'Games' },
                    { tab: 'home', path: 'https://www.zortius.com/', label: 'Main site', external: true },
                    { tab: 'shop', path: 'https://www.zortius.com/shop', label: 'Hardware shop', external: true },
                  ]
                : [
                { tab: 'home', path: '/', label: 'Home' },
                { tab: 'shop', path: '/shop', label: 'Shop' },
                { tab: 'studios', path: 'https://studios.zortius.com', label: 'Studios', external: true },
                { tab: 'blog', path: '/blog', label: 'Blog' },
                { tab: 'applications', path: '/careers', label: 'Careers' },
                { tab: 'forum', path: '/forum', label: 'Forum' },
                ...(newsletterSubscribed || isAdmin ? [{ tab: 'newsletter', path: '/newsletter', label: 'Updates' }] : []),
              ]
              ).map((item) => (
                <button
                  key={item.label || item.tab}
                  type="button"
                  onClick={() => { if (item.external) { window.location.href = item.externalUrl || item.path; return; } navigateTo(item.tab, item.path); }}
                  className={`relative px-2.5 xl:px-3 py-2 text-sm font-semibold tracking-wide transition-colors rounded-lg shrink-0 ${
                    activeTab === item.tab ? 'text-white' : 'text-zinc-400 hover:text-white hover:bg-white/5'
                  }`}
                >
                  {item.label}
                  {activeTab === item.tab && (
                    <span className="absolute left-2.5 right-2.5 -bottom-0.5 h-0.5 rounded-full bg-orange-400" />
                  )}
                </button>
              ))}
              <div className="relative group flex items-center">
                <button
                  type="button"
                  className="px-2.5 xl:px-3 py-2 text-sm font-semibold text-zinc-400 hover:text-white hover:bg-white/5 rounded-lg inline-flex items-center gap-1"
                >
                  More
                  <span className="text-[10px] opacity-70">▾</span>
                </button>
                <div className="invisible opacity-0 group-hover:visible group-hover:opacity-100 transition duration-150 absolute top-full left-1/2 -translate-x-1/2 pt-2 z-50">
                  <div className="min-w-[12rem] rounded-2xl border border-zinc-700 bg-zinc-900/95 backdrop-blur-xl shadow-2xl py-2">
                    {[
                      { tab: 'socials', path: '/socials', label: 'Socials' },
                      { tab: 'compare', path: '/compare', label: 'Compare' },
                      { tab: 'about', path: '/about', label: 'About' },
                      { tab: 'faq', path: '/faq', label: 'FAQ' },
                      { tab: 'contact', path: '/contact', label: 'Contact' },
                      { tab: 'shipping', path: '/shipping', label: 'Shipping & returns' },
                    ].map((item) => (
                      <button
                        key={item.tab}
                        type="button"
                        onClick={() => {
                          if (item.tab === 'contact') { setContactModalOpen(true); return; }
                          (item.external ? (window.location.href = item.path) : navigateTo(item.tab, item.path));
                        }}
                        className="w-full text-left px-4 py-2.5 text-sm text-zinc-300 hover:bg-zinc-800 hover:text-white"
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </nav>

            {/* Right actions */}
            <div className="flex items-center justify-end gap-2 sm:gap-2.5 shrink-0">
              <form
                className="hidden md:flex items-center"
                onSubmit={(e) => {
                  e.preventDefault();
                  navigateTo('shop', '/shop');
                }}
              >
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search products…"
                  className="w-36 lg:w-44 xl:w-52 bg-zinc-900/90 border border-zinc-700/80 rounded-full px-4 py-2 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-emerald-500/50"
                  aria-label="Search products"
                />
              </form>
              {isAdminEffective && (
                <button
                  type="button"
                  onClick={() => navigateTo('admin', '/admin')}
                  className="hidden sm:inline-flex px-3 py-1.5 rounded-full bg-zinc-900 border border-orange-400/50 text-[11px] font-black uppercase tracking-wide text-emerald-300"
                >
                  Admin
                </button>
              )}
              <button
                type="button"
                onClick={() => setProfileModalOpen(true)}
                className="flex items-center gap-2 rounded-full border border-zinc-700 bg-zinc-900/90 pl-1.5 pr-3 py-1.5 hover:border-zinc-500 transition"
              >
                <span className="w-8 h-8 rounded-full bg-zinc-800 flex items-center justify-center text-zinc-300 shrink-0">
                  <User className="w-4 h-4" />
                </span>
                <span className="hidden sm:flex flex-col items-start min-w-0 leading-tight">
                  <span className="text-xs font-semibold text-white truncate max-w-[7rem]">{userName || (user ? 'Account' : 'Sign in')}</span>
                  {user && <span className="text-[10px] text-emerald-400 font-medium">Signed in</span>}
                </span>
              </button>
              <button type="button" onClick={() => navigateTo('wishlist', '/wishlist')} className="p-2.5 rounded-full border border-zinc-800 bg-zinc-900 text-zinc-300 hover:text-white" aria-label="Wishlist">
                <Heart className="w-4 h-4" />
              </button>
              <button type="button" onClick={() => navigateTo('cart', '/cart')} className="p-2.5 rounded-full border border-zinc-800 bg-zinc-900 text-zinc-300 hover:text-white relative" aria-label="Basket">
                <ShoppingCart className="w-4 h-4" />
                {cartItemCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[1.15rem] h-[1.15rem] px-0.5 rounded-full bg-emerald-400 text-zinc-950 text-[10px] font-black flex items-center justify-center">{cartItemCount > 9 ? '9+' : cartItemCount}</span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
                className="lg:hidden p-2.5 rounded-xl bg-zinc-900 border border-zinc-800 text-zinc-300"
                aria-label="Open menu"
              >
                {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
              </button>
            </div>
          </div>
        </div>

        {mobileMenuOpen && (
          <div className="lg:hidden border-t border-zinc-800 bg-zinc-950/98 backdrop-blur-xl">
            <nav className="px-4 py-3 flex flex-col gap-0.5 max-h-[70vh] overflow-y-auto">
              <form
                className="px-1 pb-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  setMobileMenuOpen(false);
                  navigateTo('shop', '/shop');
                }}
              >
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search products…"
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm text-white placeholder:text-zinc-500"
                />
              </form>
              {(isStudiosHost
                ? [
                    { tab: 'studios', path: '/', label: 'Games' },
                    { tab: 'home', path: 'https://www.zortius.com/', label: 'Main site', external: true },
                    { tab: 'shop', path: 'https://www.zortius.com/shop', label: 'Hardware shop', external: true },
                  ]
                : [
                { tab: 'home', path: '/', label: 'Home' },
                { tab: 'shop', path: '/shop', label: 'Shop' },
                { tab: 'studios', path: 'https://studios.zortius.com', label: 'Studios', external: true },
                { tab: 'blog', path: '/blog', label: 'Blog' },
                { tab: 'socials', path: '/socials', label: 'Socials' },
                ...(newsletterSubscribed || isAdmin ? [{ tab: 'newsletter', path: '/newsletter', label: 'Updates' }] : []),
                { tab: 'forum', path: '/forum', label: 'Forum' },
                { tab: 'applications', path: '/careers', label: 'Careers' },
                { tab: 'compare', path: '/compare', label: 'Compare' },
                { tab: 'orders', path: '/account/orders', label: `Orders (${orders.length})` },
                { tab: 'about', path: '/about', label: 'About' },
                { tab: 'faq', path: '/faq', label: 'FAQ' },
                { tab: 'shipping', path: '/shipping', label: 'Shipping & returns' },
              ]).map((item) => (
                <button key={item.label || item.tab} type="button" onClick={() => { if (item.external) { window.location.href = item.externalUrl || item.path; return; } navigateTo(item.tab, item.path); }} className={`text-left px-4 py-3 rounded-xl text-sm font-medium ${activeTab === item.tab ? 'bg-white/5 text-white' : 'text-zinc-300'}`}>{item.label}</button>
              ))}
              <button type="button" onClick={() => { setContactModalOpen(true); setMobileMenuOpen(false); }} className="text-left px-4 py-3 rounded-xl text-sm font-medium text-zinc-300">Contact</button>
              {isAdminEffective && (
                <button type="button" onClick={() => { setMobileMenuOpen(false); navigateTo('admin', '/admin'); }} className="text-left px-4 py-3 rounded-xl text-sm font-black text-emerald-300 border border-emerald-500/25 bg-zinc-900/80">Admin panel</button>
              )}
            </nav>
          </div>
        )}
      </header>
      {!isStudiosHost && (
        <div className="ny-top-banner relative overflow-hidden border-b border-emerald-500/20 bg-gradient-to-r from-emerald-950/80 via-zinc-950 to-orange-950/50 text-center py-2 px-3">
          <span className="text-[11px] sm:text-xs font-bold text-emerald-300 tracking-wide">
            {storeSettings.globalSaleEnabled && Number(storeSettings.globalSalePercent) > 0
              ? `2027 · ${storeSettings.globalSaleLabel || 'Sale'} · ${storeSettings.globalSalePercent}% off site-wide`
              : '2027 New Year · fireworks on the home page · limited sale prices in the shop'}
          </span>
          <button type="button" onClick={() => navigateTo('shop', '/shop')} className="ml-3 text-[11px] font-black text-orange-300 underline underline-offset-2">
            Shop deals
          </button>
        </div>
      )}

      {/* Live system status */}
      <div className="border-b border-zinc-900/80 bg-zinc-950">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2 flex items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 min-w-0 text-zinc-400">
            <span className={`h-1.5 w-1.5 rounded-full shrink-0 ${storeSettings.takingOrders ? 'bg-emerald-400' : 'bg-orange-400'}`} />
            <span className="font-semibold text-zinc-300 shrink-0">{storeSettings.takingOrders ? 'Checkout open' : 'Browse only'}</span>
            {storeSettings.hiringOpen && (
              <>
                <span className="text-zinc-600 shrink-0">·</span>
                <span className="text-emerald-400/90 font-medium shrink-0">Hiring</span>
              </>
            )}
            {storeSettings.announcement && storeSettings.announcement !== 'Welcome to Zortius.' && (
              <>
                <span className="text-zinc-600 shrink-0 hidden sm:inline">·</span>
                <span className="truncate text-zinc-500 hidden sm:inline max-w-[20rem] lg:max-w-md">{storeSettings.announcement}</span>
              </>
            )}
          </div>
          <div className="flex items-center gap-3 text-zinc-500 shrink-0">
            <button type="button" onClick={() => setCmdOpen(true)} className="hover:text-zinc-200 transition">⌘K</button>
            <button type="button" onClick={() => setAiDrawerOpen(true)} className="hover:text-zinc-200 transition">Support</button>
          </div>
        </div>
      </div>

      {/* CONTACT MODAL */}
      {contactModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-950/85 backdrop-blur-md">
          <div className="bg-zinc-900 border border-zinc-800 rounded-3xl p-6 sm:p-8 max-w-lg w-full shadow-2xl space-y-6 relative">
            <button onClick={() => setContactModalOpen(false)} className="absolute top-6 right-6 p-2 rounded-xl bg-zinc-950 text-zinc-400 hover:text-white">
              <X className="w-5 h-5" />
            </button>
            <div>
              <div className="flex items-center gap-2 text-zinc-100 mb-1">
                <Headphones className="w-5 h-5" />
                <h3 className="text-lg font-extrabold text-white">Contact ZORTIUS Support</h3>
              </div>
              <p className="text-xs text-zinc-400">
                Support Desk: <strong>{SUPPORT_EMAIL}</strong>
              </p>
            </div>
            <form onSubmit={handleSendContactInquiry} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-zinc-400 mb-1">Name</label>
                <input
                  type="text"
                  required
                  value={contactName}
                  onChange={(e) => setContactName(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-xs text-white focus:outline-none focus:border-emerald-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-zinc-400 mb-1">Email</label>
                <input
                  type="email"
                  required
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-xs text-white focus:outline-none focus:border-emerald-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-zinc-400 mb-1">Inquiry</label>
                <textarea
                  rows="4"
                  required
                  value={contactInquiry}
                  onChange={(e) => setContactInquiry(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl p-3 text-xs text-white focus:outline-none focus:border-emerald-500"
                />
              </div>
              <button
                type="submit"
                disabled={isSendingContact}
                className="w-full py-3.5 rounded-xl bg-white hover:bg-zinc-200 text-zinc-950 font-extrabold text-xs transition flex items-center justify-center gap-2 cursor-pointer"
              >
                {isSendingContact ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                {isSendingContact ? 'Sending Inquiry...' : 'Send Inquiry to Support'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* AI DRAWER */}
      {aiDrawerOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex justify-end">
          <div className="bg-zinc-900 border-l border-zinc-800 w-full max-w-md h-full max-h-[100dvh] p-4 sm:p-6 flex flex-col">
            <div className="flex items-center justify-between border-b border-zinc-800 pb-3 shrink-0">
              <div className="flex items-center gap-2 text-zinc-100">
                <Bot className="w-5 h-5" />
                <div>
                  <h3 className="text-sm font-bold text-white">Zortius Support</h3>
                  <p className="text-[10px] text-zinc-500">Free assistant · escalates to admin</p>
                </div>
              </div>
              <button type="button" onClick={() => setAiDrawerOpen(false)} className="text-zinc-400 hover:text-white p-2">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto space-y-3 py-4 min-h-0">
              {chatMessages.map((m, i) => (
                <div key={i} className={`text-xs leading-relaxed max-w-[90%] rounded-2xl px-3 py-2 ${m.role === 'user' ? 'ml-auto bg-white text-zinc-950' : 'bg-zinc-950 border border-zinc-800 text-zinc-200'}`}>
                  {m.text}
                  {m.escalate && (
                    <div className="mt-3 space-y-2 border-t border-zinc-800 pt-2">
                      <input type="text" placeholder="Your name" value={escalateName} onChange={(e) => setEscalateName(e.target.value)} className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-2 py-1.5 text-xs text-white" />
                      <input type="email" placeholder="Your email" value={escalateEmail || user?.email || ''} onChange={(e) => setEscalateEmail(e.target.value)} className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-2 py-1.5 text-xs text-white" />
                      <button type="button" onClick={handleEscalateTicket} className="w-full py-2 rounded-lg bg-white text-zinc-950 font-bold text-xs">Send support ticket to team (max 3/hour)</button>
                    </div>
                  )}
                </div>
              ))}
              {chatSending && <p className="text-[10px] text-zinc-500">Thinking…</p>}
            </div>
            <form onSubmit={handleChatSend} className="shrink-0 border-t border-zinc-800 pt-3 space-y-2">
              <div className="flex gap-2">
                <input value={chatInput} onChange={(e) => setChatInput(e.target.value)} placeholder="Ask about pre-orders, products, careers…" className="flex-1 bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-xs text-white outline-none focus:border-emerald-500" />
                <button type="submit" disabled={chatSending} className="px-4 py-2 rounded-xl bg-white text-zinc-950 font-bold text-xs disabled:opacity-50">Send</button>
              </div>
              <p className="text-[10px] text-zinc-500">Say “human” to open a ticket · admin is notified by email</p>
            </form>
          </div>
        </div>
      )}

      
      
      {/* Mobile quick actions */}
      {/* Floating AI support — bottom right */}
      {showBackTop && !aiDrawerOpen && (
        <button
          type="button"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          className="fixed bottom-24 right-5 z-40 w-11 h-11 rounded-full bg-zinc-900 border border-zinc-700 text-zinc-200 shadow-lg hover:border-emerald-500/40 text-xs font-bold"
          aria-label="Back to top"
        >
          ↑
        </button>
      )}
      {!aiDrawerOpen && (
      <button
        type="button"
        onClick={() => setAiDrawerOpen(true)}
        className="fixed bottom-5 right-5 z-50 w-14 h-14 rounded-full bg-gradient-to-br from-zinc-100 to-zinc-300 text-white shadow-lg shadow-emerald-500/30 flex items-center justify-center hover:scale-105 active:scale-95 transition border border-white/20"
        aria-label="Open support chat"
      >
        <Bot className="w-6 h-6" />
      </button>
      )}

      
      {!cookieConsent && (
        <div className="cookie-consent-banner fixed bottom-0 inset-x-0 z-[200] border-t border-zinc-700 bg-zinc-950/98 backdrop-blur-md p-4 sm:p-5 shadow-[0_-8px_30px_rgba(0,0,0,0.45)]">
          <div className="max-w-4xl mx-auto flex flex-col sm:flex-row gap-4 sm:items-center justify-between">
            <div className="space-y-1">
              <p className="text-sm font-semibold text-white">Cookies</p>
              <p className="text-xs text-zinc-400 leading-relaxed">
                We use <strong className="text-zinc-200">essential</strong> cookies and similar storage so sign-in, security, basket, and preferences work.
                We do not use advertising trackers or session replay.
                {' '}
                <button type="button" className="text-emerald-400 underline" onClick={() => navigateTo('cookies', '/cookies')}>Cookie policy</button>
                {' · '}
                <button type="button" className="text-emerald-400 underline" onClick={() => navigateTo('privacy', '/privacy')}>Privacy</button>
              </p>
            </div>
            <div className="flex flex-wrap gap-2 shrink-0">
              <button
                type="button"
                className="px-4 py-2.5 rounded-full border border-zinc-600 text-zinc-200 text-xs font-semibold hover:bg-zinc-900"
                onClick={() => navigateTo('cookies', '/cookies')}
              >
                Details
              </button>
              <button
                type="button"
                className="px-5 py-2.5 rounded-full bg-white text-zinc-950 text-xs font-bold hover:bg-zinc-200"
                onClick={() => {
                  try {
                    localStorage.setItem('zortius_cookie_consent', 'essential');
                    localStorage.setItem('zortius_cookie_consent_at', new Date().toISOString());
                  } catch (_) {}
                  setCookieConsent('essential');
                }}
              >
                Accept essential
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="mobile-quick-actions md:hidden fixed bottom-5 left-4 right-20 z-40 flex gap-2 justify-start pointer-events-none">
        <button type="button" onClick={() => setCmdOpen(true)} className="pointer-events-auto px-4 py-3 rounded-full bg-zinc-900/95 border border-zinc-700 text-xs font-bold text-white shadow-xl backdrop-blur">
          Menu
        </button>
        <button type="button" onClick={() => setProfileModalOpen(true)} className="pointer-events-auto px-4 py-3 rounded-full bg-zinc-900/95 border border-zinc-700 text-xs font-bold text-white shadow-xl backdrop-blur">
          Account
        </button>
      </div>

      {/* Command palette ⌘K */}
      {cmdOpen && (
        <div className="fixed inset-0 z-[60] bg-black/70 backdrop-blur-sm flex items-start justify-center pt-[12vh] px-4" onClick={() => setCmdOpen(false)}>
          <div className="w-full max-w-lg rounded-2xl border border-zinc-700 bg-zinc-900 shadow-2xl overflow-hidden" onClick={(e) => e.stopPropagation()}>
            <input
              autoFocus
              value={cmdQuery}
              onChange={(e) => setCmdQuery(e.target.value)}
              placeholder="Jump to… shop, careers, support, admin"
              className="w-full bg-transparent px-4 py-3.5 text-sm text-white outline-none border-b border-zinc-800"
            />
            <div className="max-h-72 overflow-y-auto py-2">
              {[
                { label: 'Shop', tab: 'shop', path: '/shop' },
                { label: 'Compare systems', tab: 'compare', path: '/compare' },
                { label: 'Careers', tab: 'applications', path: '/careers' },
                { label: 'Blog', tab: 'blog', path: '/blog' },
                { label: 'Forum', tab: 'forum', path: '/forum' },
                { label: 'Support chatbot', action: () => setAiDrawerOpen(true) },
                { label: 'Saved items', tab: 'wishlist', path: '/wishlist' },
                { label: 'Shipping & returns', tab: 'shipping', path: '/shipping' },
                { label: 'Volume / education enquiry', tab: 'contact', path: '/contact' },
                { label: 'Join newsletter', action: () => { navigateTo('home', '/'); setTimeout(() => window.scrollTo({ top: 0, behavior: 'smooth' }), 100); } },
                { label: 'Account', action: () => setProfileModalOpen(true) },
                              ]
                .filter((i) => !cmdQuery || i.label.toLowerCase().includes(cmdQuery.toLowerCase()))
                .map((i) => (
                  <button
                    key={i.label}
                    type="button"
                    className="w-full text-left px-4 py-2.5 text-sm text-zinc-200 hover:bg-zinc-800 hover:text-zinc-200"
                    onClick={() => {
                      if (i.action) i.action();
                      else navigateTo(i.tab, i.path);
                      setCmdOpen(false);
                      setCmdQuery('');
                    }}
                  >
                    {i.label}
                  </button>
                ))}
            </div>
            <p className="px-4 py-2 text-[10px] text-zinc-600 border-t border-zinc-800">Press Esc to close</p>
          </div>
        </div>
      )}

      {/* MAIN */}
      <main id="main-content" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10">
        {/* ADMIN */}
        {isAdmin && activeTab === 'admin' && (
          <ErrorBoundary>
          <div className="space-y-10 min-h-[40vh]">
            {authLoading && (
              <div className="rounded-3xl border border-zinc-700 bg-zinc-900 p-10 text-center space-y-3">
                <p className="text-sm font-bold text-white">Loading admin…</p>
                <p className="text-xs text-zinc-500">Checking your session.</p>
              </div>
            )}
            {!authLoading && !user && (
              <div className="rounded-3xl border border-zinc-700 bg-zinc-900 p-10 text-center space-y-4">
                <h2 className="text-xl font-bold text-white">Admin sign-in required</h2>
                <p className="text-sm text-zinc-400">Sign in with an admin account to open the control centre.</p>
                <button type="button" onClick={() => setProfileModalOpen(true)} className="px-5 py-2.5 rounded-full bg-white text-zinc-950 text-sm font-bold">Sign in</button>
              </div>
            )}
            {!authLoading && user && !isAdminEffective && (
              <div className="rounded-3xl border border-zinc-800 bg-zinc-900 p-10 text-center space-y-4">
                <p className="text-[11px] font-medium uppercase tracking-[0.2em] text-zinc-500">404</p>
                <h2 className="text-xl font-bold text-white">This page doesn&apos;t exist.</h2>
                <button type="button" onClick={() => navigateTo(isStudiosHost ? 'studios' : 'home', isStudiosHost ? '/' : '/')} className="px-5 py-2.5 rounded-full border border-zinc-700 text-sm text-white">Go home</button>
              </div>
            )}
            {!authLoading && user && isAdminEffective && otpGateActive && (
              <div className="rounded-3xl border border-orange-500/40 bg-zinc-900 p-10 text-center space-y-4">
                <h2 className="text-xl font-bold text-white">Verify email to use admin</h2>
                <p className="text-sm text-zinc-400">Enter the code sent to {(user.email || '').toLowerCase()}, then continue here.</p>
                <button type="button" onClick={() => { setVerifyMode(true); setProfileModalOpen(true); }} className="px-5 py-2.5 rounded-full bg-orange-400 text-zinc-950 text-sm font-bold">Enter code</button>
                <button type="button" onClick={() => { setOtpGateActive(false); setVerifyMode(false); }} className="block mx-auto text-xs text-zinc-500 hover:text-white">Skip for now (admin tools)</button>
              </div>
            )}
            {!authLoading && user && isAdminEffective && !otpGateActive && (
            <>
            <div className="bg-zinc-900 border border-zinc-700 rounded-3xl p-6 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <Lock className="w-6 h-6 text-emerald-400" />
                <div>
                  <h2 className="text-base font-bold text-white">Admin control centre</h2>
                  <p className="text-xs text-zinc-400 font-mono">
                    {isFullAdminEffective ? `Full admin · ${user?.email || ADMIN_EMAIL}` : `Limited admin · ${user?.email || LIMITED_ADMIN_EMAIL}`}
                  </p>
                </div>
              </div>
            </div>

            {/* GLOBAL HIRING TOGGLE — site-wide */}
            <section className="bg-zinc-900 border-2 border-emerald-500/40 rounded-3xl p-6 sm:p-8 space-y-4">
              <div>
                <h3 className="text-lg font-black text-white">Careers · We&apos;re hiring</h3>
                <p className="text-xs text-zinc-400 mt-1">
                  This controls the home page and /careers for <strong className="text-zinc-200">every visitor</strong> (not only admin).
                  Open = show &quot;We&apos;re hiring&quot; globally. Closed = hide it.
                </p>
              </div>
              <div className="flex flex-wrap gap-3 items-center">
                <button
                  type="button"
                  onClick={async () => {
                    const next = !storeSettings.hiringOpen;
                    await saveStoreSettings({ hiringOpen: next });
                    showNotification(next ? 'Hiring OPEN — visible on home for everyone' : 'Hiring CLOSED — hidden site-wide');
                  }}
                  className={`px-6 py-3 rounded-2xl text-sm font-black border-2 ${
                    storeSettings.hiringOpen
                      ? 'bg-emerald-500 text-zinc-950 border-emerald-400'
                      : 'bg-zinc-950 text-zinc-300 border-zinc-600'
                  }`}
                >
                  {storeSettings.hiringOpen ? 'HIRING: OPEN' : 'HIRING: CLOSED'}
                </button>
                <span className="text-xs text-zinc-500 font-mono">
                  Current: {storeSettings.hiringOpen ? 'OPEN (public sees banner)' : 'CLOSED'}
                </span>
              </div>
              <p className="text-xs font-bold text-zinc-300 uppercase tracking-wider pt-2">Site features (global)</p>
              <div className="flex flex-wrap gap-2">
                {[
                  { key: 'blogOpen', on: 'Blog ON', off: 'Blog OFF' },
                  { key: 'forumOpen', on: 'Forum ON', off: 'Forum OFF' },
                  { key: 'commentsOpen', on: 'Comments ON', off: 'Comments OFF' },
                  { key: 'likesOpen', on: 'Likes ON', off: 'Likes OFF' },
                  { key: 'takingOrders', on: 'Checkout ON', off: 'Checkout OFF' }
                ].map((f) => (
                  <button
                    key={f.key}
                    type="button"
                    onClick={() => saveStoreSettings({ [f.key]: !storeSettings[f.key] })}
                    className={`px-3 py-2 rounded-xl text-[11px] font-bold border ${
                      storeSettings[f.key]
                        ? 'bg-zinc-900 border-emerald-500/40 text-emerald-300'
                        : 'bg-zinc-950 border-zinc-600 text-zinc-400'
                    }`}
                  >
                    {storeSettings[f.key] ? f.on : f.off}
                  </button>
                ))}
              </div>
              <p className="text-[10px] text-zinc-500">OFF hides that area for everyone until you turn it back on.
              <div className="mt-4 rounded-xl border border-emerald-500/30 bg-zinc-900/50 p-4 space-y-2">
                <p className="text-xs font-black uppercase tracking-wider text-orange-300">Pre-live checklist</p>
                <ul className="text-[11px] text-zinc-400 space-y-1 list-disc list-inside">
                  <li>Firestore rules published (likes, stock, forum)</li>
                  <li>Test order: pay → confirmation → stock drops</li>
                  <li>Order + login emails reach inbox (not only spam)</li>
                  <li>Stripe live keys + live webhook when going live</li>
                  <li>Real product photos and honest shipping times</li>
                  <li>Stripe account must be 18+ (parent if needed)</li>
                </ul>
              </div></p>
            </section>

            {/* Applications Studio */}
            <section className="bg-zinc-900 border border-zinc-700 rounded-3xl p-6 sm:p-8 space-y-7">
              <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
                <div>
                  <h3 className="text-lg font-black text-white flex items-center gap-2">
                    <ClipboardCheck className="w-5 h-5 text-zinc-100" /> Applications Studio
                  </h3>
                  <p className="text-sm text-zinc-400 mt-1">Create role sections, build forms, review scores and make the final decision.</p>
                </div>
                <div className="grid grid-cols-3 gap-2 text-center">
                  {[
                    { label: 'Forms', value: jobApplications.length },
                    { label: 'Pending', value: applicationSubmissions.filter((x) => !['Accepted', 'Denied'].includes(x.status)).length },
                    { label: 'Reviewed', value: applicationSubmissions.filter((x) => ['Accepted', 'Denied'].includes(x.status)).length }
                  ].map((stat) => (
                    <div key={stat.label} className="rounded-xl bg-zinc-950 border border-zinc-800 px-4 py-3">
                      <div className="text-xl font-black text-zinc-200">{stat.value}</div>
                      <div className="text-[10px] text-zinc-500 uppercase tracking-wider">{stat.label}</div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="grid lg:grid-cols-2 gap-6">
                <div className="rounded-2xl border border-zinc-800 bg-zinc-950/70 p-5 space-y-4">
                  <div>
                    <h4 className="font-bold text-white flex items-center gap-2">
                      <Layers className="w-4 h-4 text-zinc-100" /> 1. Manage sections
                    </h4>
                    <p className="text-xs text-zinc-400 mt-1">Examples: Leadership, Marketing, Product Development, General Staff.</p>
                  </div>
                  <form onSubmit={handleCreateSection} className="flex gap-2">
                    <input
                      value={newSectionName}
                      onChange={(e) => setNewSectionName(e.target.value)}
                      required
                      placeholder="New section name"
                      className="min-w-0 flex-1 bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm text-white outline-none focus:border-emerald-500"
                    />
                    <button className="px-4 py-2.5 rounded-xl bg-white text-zinc-950 font-bold text-sm">Add</button>
                  </form>
                  <div className="flex flex-wrap gap-2">
                    {applicationSections.map((section) => (
                      <span key={section.id} className="inline-flex items-center gap-1.5 rounded-full border border-zinc-700 bg-zinc-900 pl-3 pr-1.5 py-1.5 text-xs text-zinc-200">
                        {section.name}
                        <button type="button" title="Delete section" onClick={() => handleDeleteSection(section.id, section.name)} className="p-1 rounded-full text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10">
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                    {!applicationSections.length && <p className="text-xs text-zinc-500">No sections yet — create your first one above.</p>}
                  </div>
                </div>

                <div className="rounded-2xl border border-zinc-800 bg-zinc-950/70 p-5 space-y-4">
                  <div>
                    <h4 className="font-bold text-white flex items-center gap-2">
                      <FileText className="w-4 h-4 text-zinc-100" /> 2. Build an application
                    </h4>
                    <p className="text-xs text-zinc-400 mt-1">Add questions, assign marks and publish the form.</p>
                  </div>
                  <form onSubmit={handleSaveApplication} className="space-y-3">
                    <input
                      value={appTitle}
                      onChange={(e) => setAppTitle(e.target.value)}
                      required
                      placeholder="Application title (e.g. Head of Marketing)"
                      className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm text-white outline-none focus:border-emerald-500"
                    />
                    <select
                      value={appSection}
                      onChange={(e) => setAppSection(e.target.value)}
                      required
                      className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm text-white outline-none focus:border-emerald-500"
                    >
                      <option value="">Choose a section…</option>
                      {applicationSections.map((section) => (
                        <option key={section.id} value={section.name}>
                          {section.name}
                        </option>
                      ))}
                    </select>
                    <textarea
                      value={appDescription}
                      onChange={(e) => setAppDescription(e.target.value)}
                      rows="2"
                      placeholder="Role description and what you are looking for…"
                      className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm text-white outline-none focus:border-emerald-500"
                    />
                    <div className="rounded-xl border border-zinc-800 p-3 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-zinc-300">Questions ({appQuestions.length})</span>
                        <span className="text-xs text-zinc-200">Total marks: {appQuestions.reduce((sum, q) => sum + (Number(q.marks) || 0), 0)}</span>
                      </div>
                      {appQuestions.map((q, i) => (
                        <div key={q.id} className="flex items-start gap-2 bg-zinc-900 rounded-lg p-3">
                          <div className="flex-1 min-w-0">
                            <p className="text-sm text-white">
                              {i + 1}. {q.question}
                            </p>
                            <p className="text-[11px] text-zinc-500 mt-1">
                              {q.type} · {q.marks} marks · {q.required ? 'Required' : 'Optional'}
                            </p>
                          </div>
                          <button type="button" onClick={() => setAppQuestions((prev) => prev.filter((item) => item.id !== q.id))} className="text-zinc-500 hover:text-rose-400">
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      ))}
                      <textarea
                        value={questionDraft}
                        onChange={(e) => setQuestionDraft(e.target.value)}
                        rows="2"
                        placeholder="Write a question…"
                        className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm text-white outline-none focus:border-emerald-500"
                      />
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        <select value={questionType} onChange={(e) => setQuestionType(e.target.value)} className="bg-zinc-900 border border-zinc-800 rounded-lg px-2 py-2 text-xs text-white">
                          <option value="short">Short answer</option>
                          <option value="long">Long answer</option>
                          <option value="email">Email</option>
                          <option value="number">Number</option>
                        </select>
                        <input type="number" min="0" max="100" value={questionMarks} onChange={(e) => setQuestionMarks(e.target.value)} className="bg-zinc-900 border border-zinc-800 rounded-lg px-2 py-2 text-xs text-white" />
                        <label className="flex items-center gap-2 text-xs text-zinc-400">
                          <input type="checkbox" checked={questionRequired} onChange={(e) => setQuestionRequired(e.target.checked)} /> Required
                        </label>
                        <button type="button" onClick={addApplicationQuestion} className="rounded-lg bg-slate-800 hover:bg-slate-700 px-2 py-2 text-xs font-bold text-white">
                          Add question
                        </button>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={aiGeneratingQuestions}
                      onClick={generateApplicationQuestions}
                      className="w-full rounded-xl border border-violet-500/40 bg-violet-500/10 hover:bg-violet-500/20 text-violet-200 font-bold text-sm py-3 flex items-center justify-center gap-2"
                    >
                      <Wand2 className="w-4 h-4" />
                      {aiGeneratingQuestions ? 'Generating…' : 'AI question assistant'}
                    </button>
                    <button type="submit" className="w-full rounded-xl bg-white hover:bg-zinc-200 text-zinc-950 font-black text-sm py-3">
                      {editingApplicationId ? 'Save changes' : 'Publish application'}
                    </button>
                  </form>
                </div>
              </div>

              <div className="space-y-3">
                <h4 className="font-bold text-white">Published applications</h4>
                {jobApplications.length === 0 ? (
                  <div id="open-roles">
                    <p className="text-sm text-zinc-500">We&apos;re not hiring right now. When roles open, they show here for anyone to apply.</p>
                  </div>
                ) : (
                  <div id="open-roles" className="space-y-3">
                  {jobApplications.map((application) => (
                    <div key={application.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl bg-zinc-950 border border-zinc-800 p-4">
                      <div>
                        <p className="font-bold text-white">
                          {application.title}{' '}
                          <span className={`text-[10px] font-bold uppercase ${application.roleOpen === false ? 'text-zinc-500' : 'text-emerald-400'}`}>
                            · {application.roleOpen === false ? 'closed' : 'open'}
                          </span>
                        </p>
                        <p className="text-xs text-zinc-500">
                          {application.section} · {(application.questions || []).length} questions · {(application.questions || []).reduce((sum, q) => sum + (Number(q.marks) || 0), 0)} marks
                        </p>
                      </div>
                      <div className="flex gap-2">
                        <button
                          onClick={() => {
                            setEditingApplicationId(application.id);
                            setAppTitle(application.title || '');
                            setAppSection(application.section || '');
                            setAppDescription(application.description || '');
                            setAppQuestions(application.questions || []);
                            window.scrollTo({ top: 0, behavior: 'smooth' });
                          }}
                          className="rounded-lg border border-zinc-700 px-3 py-2 text-xs text-zinc-200 hover:border-emerald-400"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleJobRoleOpen(application)}
                          className={`rounded-lg border px-3 py-2 text-xs font-bold ${
                            application.roleOpen === false
                              ? 'border-zinc-600 text-zinc-400'
                              : 'border-emerald-500/40 text-emerald-300 bg-zinc-900/80'
                          }`}
                        >
                          {application.roleOpen === false ? 'Role CLOSED' : 'Role OPEN'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteApplication(application.id, application.title)}
                          className="rounded-lg border border-rose-500/40 px-3 py-2 text-xs text-rose-300 hover:bg-rose-500/10"
                        >
                          Delete
                        </button>
                        <button
                          onClick={() => {
                            setSelectedApplication(application);
                            navigateTo('applications', `/careers/${application.slug || application.id}`);
                          }}
                          className="rounded-lg border border-zinc-600 px-3 py-2 text-xs text-zinc-200 hover:bg-zinc-800"
                        >
                          Preview
                        </button>
                      </div>
                    </div>
                  ))}
                  </div>
                )}
              </div>

              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <h4 className="font-bold text-white">Applicant review queue</h4>
                  <div className="flex gap-2">
                    <select value={applicationFilter} onChange={(e) => setApplicationFilter(e.target.value)} className="bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-white">
                      <option>Pending</option>
                      <option>Accepted</option>
                      <option>Denied</option>
                      <option>All</option>
                    </select>
                    <input
                      value={applicationSearch}
                      onChange={(e) => setApplicationSearch(e.target.value)}
                      placeholder="Search applicants…"
                      className="w-44 bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-white"
                    />
                  </div>
                </div>
                {applicationSubmissions
                  .filter(
                    (item) =>
                      (applicationFilter === 'All' ||
                        (applicationFilter === 'Pending' ? !['Accepted', 'Denied'].includes(item.status) : item.status === applicationFilter)) &&
                      `${item.applicantName} ${item.applicantEmail} ${item.applicationTitle}`.toLowerCase().includes(applicationSearch.toLowerCase())
                  )
                  .map((submission) => (
                    <div key={submission.id} className="rounded-2xl bg-zinc-950 border border-zinc-800 p-5 space-y-4">
                      <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
                        <div>
                          <p className="font-bold text-white">
                            {submission.applicantName} <span className="text-xs font-normal text-zinc-500">· {submission.applicantEmail}</span>
                          </p>
                          <p className="text-sm text-zinc-200 mt-1">
                            {submission.applicationTitle} · {submission.section}
                          </p>
                          <p className="text-xs text-zinc-400 mt-1">Submitted {new Date(submission.submittedAt).toLocaleString('en-GB')}</p>
                        </div>
                        <div className="flex gap-2 items-center">
                          <span className="rounded-full bg-zinc-900 border border-zinc-700 px-3 py-1 text-xs">{submission.status || 'Pending'}</span>
                          <span className="text-sm font-bold text-white">
                            {submission.preliminaryMark?.score ?? '—'} / {submission.preliminaryMark?.maxScore ?? '—'}{' '}
                            <span className="text-xs font-normal text-zinc-500">preliminary</span>
                          </span>
                        </div>
                      </div>
                      <div className="space-y-3">
                        {(submission.questions || []).map((q, i) => (
                          <div key={q.id} className="rounded-xl bg-zinc-900 p-3">
                            <p className="text-xs font-bold text-zinc-300">
                              {i + 1}. {q.question} <span className="text-zinc-200">({q.marks} marks)</span>
                            </p>
                            <p className="text-sm text-zinc-200 whitespace-pre-wrap mt-2">{submission.answers?.[q.id] || 'No answer'}</p>
                            <p className="text-[11px] text-orange-300 mt-2">
                              {submission.preliminaryMark?.breakdown?.find((b) => b.questionId === q.id)?.score ?? 0}/{q.marks} preliminary marks — staff review required
                            </p>
                          </div>
                        ))}
                      </div>
                      {!['Accepted', 'Denied'].includes(submission.status) && (
                        <div className="flex flex-wrap gap-2">
                          <button
                            onClick={() => handleApplicationDecision(submission, 'Accepted')}
                            className="rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 px-4 py-2.5 text-sm font-black flex items-center gap-2"
                          >
                            <ThumbsUp className="w-4 h-4" /> Accept & email
                          </button>
                          <button
                            onClick={() => handleApplicationDecision(submission, 'Denied')}
                            className="rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-rose-300 px-4 py-2.5 text-sm font-bold flex items-center gap-2"
                          >
                            <ThumbsDown className="w-4 h-4" /> Deny & email
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                <p className="text-[11px] text-zinc-500">
                  Scoring note: configure VITE_AI_MARKING_ENDPOINT on a secure server for genuine AI-assisted marking. Without it, scores are only basic answer-completeness estimates. All scores require human review.
                </p>
              </div>
            </section>

            {/* Product CRUD */}
            <section className="bg-zinc-900 border border-zinc-800 rounded-3xl p-6 sm:p-8 space-y-6">
              <h3 className="text-sm font-mono font-bold text-zinc-100 uppercase tracking-wider flex items-center gap-2">
                <PlusCircle className="w-4 h-4" /> Add / Edit Global Store Products
              </h3>
              <form onSubmit={handleSaveProduct} className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <input type="text" placeholder="Product Name" required value={prodName} onChange={(e) => setProdName(e.target.value)} className="bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-xs text-white focus:border-emerald-500 outline-none" />
                <input type="number" step="0.01" placeholder="Price (£)" required value={prodPrice} onChange={(e) => setProdPrice(e.target.value)} className="bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-xs text-white" />
                <input type="number" step="0.01" min="0" placeholder="Sale price £ (optional)" value={prodSalePrice} onChange={(e) => setProdSalePrice(e.target.value)} className="bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-xs text-white" />
                <input type="number" min="0" placeholder="Stock (optional)" value={prodStock} onChange={(e) => setProdStock(e.target.value)} className="bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-xs text-white" />
                <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer col-span-full">
                  <input type="checkbox" checked={prodSoldOut} onChange={(e) => setProdSoldOut(e.target.checked)} className="rounded border-zinc-600" />
                  <span><strong className="text-white">Sold out</strong> — customers see Sold out and cannot buy</span>
                </label>
                <div className="col-span-full space-y-2 rounded-xl border border-zinc-800 bg-zinc-950/50 p-3">
                  <p className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider">Shipping package</p>
                  <select
                    value={prodPackageId}
                    onChange={(e) => {
                      const id = e.target.value;
                      setProdPackageId(id);
                      const preset = PACKAGE_PRESETS.find((x) => x.id === id);
                      if (preset && preset.price != null) setProdShipPrice(String(preset.price));
                    }}
                    className="w-full bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2 text-xs text-white"
                  >
                    {PACKAGE_PRESETS.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label}
                        {p.price != null ? ` — £${Number(p.price).toFixed(2)}` : ''}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={prodShipPrice}
                    onChange={(e) => {
                      setProdShipPrice(e.target.value);
                      setProdPackageId('custom');
                    }}
                    placeholder="Shipping £"
                    className="w-full bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2 text-xs text-white"
                  />
                  <p className="text-[10px] text-zinc-500">Cart uses the highest package price among items (one shipping charge per order).</p>
                </div>
                
                <div className="space-y-2">
                  <label className="text-[10px] font-bold uppercase text-zinc-500">Category</label>
                  <select
                    value={prodCategory}
                    onChange={(e) => setProdCategory(e.target.value)}
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-xs text-white focus:border-emerald-500/50 outline-none"
                  >
                    {(Array.isArray(productCategories) ? productCategories : []).map((cat) => (
                      <option key={cat} value={cat}>{cat}</option>
                    ))}
                  </select>
                  <div className="flex flex-wrap gap-2 items-center">
                    <input
                      type="text"
                      value={newCategoryName}
                      onChange={(e) => setNewCategoryName(e.target.value)}
                      placeholder="New category name"
                      className="flex-1 min-w-[8rem] bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-white"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        const name = newCategoryName.trim();
                        if (!name) return;
                        const cats = Array.isArray(productCategories) ? productCategories : [];
                        if (cats.some((c) => c.toLowerCase() === name.toLowerCase())) {
                          showNotification('Category already exists', 'error');
                          return;
                        }
                        const next = [...cats, name];
                        setProductCategories(next);
                        setProdCategory(name);
                        setNewCategoryName('');
                        try {
                          await saveStoreSettings({ productCategories: next });
                          showNotification('Category added');
                        } catch (_) {
                          showNotification('Saved locally — check admin settings if it does not persist', 'error');
                        }
                      }}
                      className="px-3 py-2 rounded-lg bg-zinc-900 border border-emerald-500/40 text-emerald-200 text-xs font-bold"
                    >
                      Add category
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(Array.isArray(productCategories) ? productCategories : []).map((cat) => (
                      <span key={cat} className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-zinc-900 border border-zinc-700 text-[10px] text-zinc-300">
                        {cat}
                        <button
                          type="button"
                          title="Remove category"
                          onClick={async () => {
                            const cats = Array.isArray(productCategories) ? productCategories : [];
                            if (cats.length <= 1) {
                              showNotification('Keep at least one category', 'error');
                              return;
                            }
                            const next = cats.filter((x) => x !== cat);
                            setProductCategories(next);
                            if (prodCategory === cat) setProdCategory(next[0]);
                            await saveStoreSettings({ productCategories: next });
                          }}
                          className="text-rose-400 hover:text-rose-300"
                        >
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                </div>
                <input type="url" placeholder="Image URL" value={prodImage} onChange={(e) => setProdImage(e.target.value)} className="bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-xs text-white focus:border-emerald-500 outline-none md:col-span-2" />
                <textarea placeholder="Extra image URLs (one per line) — Amazon-style gallery" value={prodImages} onChange={(e) => setProdImages(e.target.value)} rows="3" className="bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm text-white outline-none focus:border-emerald-500 sm:col-span-2 font-mono text-xs" />
                <input type="url" placeholder="Product video URL (YouTube / MP4)" value={prodVideo} onChange={(e) => setProdVideo(e.target.value)} className="bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm text-white outline-none focus:border-emerald-500 sm:col-span-2" />
                <div className="sm:col-span-2 space-y-3 rounded-xl border border-zinc-800 bg-zinc-950 px-4 py-3">
                  <label className="flex items-center gap-3 text-xs text-zinc-300 cursor-pointer">
                    <input type="checkbox" checked={prodIsPreorder} onChange={(e) => {
                      const on = e.target.checked;
                      setProdIsPreorder(on);
                      if (on && !prodPreorderStatus) setProdPreorderStatus('open');
                    }} className="rounded border-zinc-600" />
                    <span><strong className="text-white">Pre-order product</strong> — interest list instead of normal buy</span>
                  </label>
                  {prodIsPreorder && (
                    <div className="space-y-3 pl-1">
                      <div className="flex flex-wrap gap-4 items-end">
                        <div>
                          <p className="text-[10px] text-zinc-500 mb-1">Pre-order status (saved to database)</p>
                          <select
                            value={prodPreorderStatus}
                            onChange={(e) => setProdPreorderStatus(e.target.value)}
                            className="bg-zinc-900 border border-zinc-600 rounded-lg px-3 py-2 text-xs text-white min-w-[12rem]"
                          >
                            <option value="open">Open — show in shop now</option>
                            <option value="closed">Closed — hide from shop</option>
                            <option value="scheduled">Scheduled — hide until date/time</option>
                          </select>
                        </div>
                        {prodPreorderStatus === 'scheduled' && (
                          <div>
                            <p className="text-[10px] text-zinc-500 mb-1">Opens at (required)</p>
                            <input
                              type="datetime-local"
                              required
                              value={prodPreorderOpensAt}
                              onChange={(e) => setProdPreorderOpensAt(e.target.value)}
                              className="bg-zinc-900 border border-emerald-500/50 rounded-lg px-3 py-2 text-xs text-white"
                            />
                          </div>
                        )}
                      </div>
                      <p className="text-[11px] text-orange-300/90">
                        Selected: <strong>{prodPreorderStatus}</strong>
                        {prodPreorderStatus === 'scheduled' && prodPreorderOpensAt
                          ? ` · ${new Date(prodPreorderOpensAt).toLocaleString('en-GB')}`
                          : ''}
                        {' '}— Closed = hidden everywhere. Open = visible. Allow purchase = pre-order list can buy while Open.
                      </p>
                      <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer mt-2">
                        <input
                          type="checkbox"
                          checked={prodAllowPurchase}
                          onChange={(e) => setProdAllowPurchase(e.target.checked)}
                          className="rounded border-zinc-600"
                        />
                        <span>
                          <strong className="text-white">Allow purchase</strong> for people who already pre-ordered this item (only while status is Open)
                        </span>
                      </label>
                    </div>
                  )}
                  {!prodIsPreorder && <p className="text-[11px] text-zinc-500">Retail item — buy when Launch control is Orders OPEN.</p>}
                </div>
                <input type="text" value={prodColorOption} onChange={(e) => setProdColorOption(e.target.value)} placeholder="Optional if using Options below. Red, Black! (! = sold out)" className="bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-xs text-white focus:border-emerald-500/50 outline-none" />
                <textarea
                  value={prodTypeRows}
                  onChange={(e) => setProdTypeRows(e.target.value)}
                  placeholder={"Type | opts | £extra | image# | sold | required\nColour | Red, Blue | 0, 0 | 1, 2 | 0, 0 | 1\nEngraving | __text__ | 0 | 1 | 0 | 0\nLogo | __image__ | 5 | 1 | 0 | 1"}
                  rows={5}
                  className="sm:col-span-2 bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-xs text-white outline-none font-mono"
                />
                <textarea placeholder="Description" value={prodDesc} onChange={(e) => setProdDesc(e.target.value)} rows="2" className="bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-xs text-white focus:border-emerald-500 outline-none md:col-span-3" />
                <button type="submit" className="bg-white hover:bg-zinc-200 text-zinc-950 font-bold py-2.5 rounded-xl text-xs md:col-span-3 cursor-pointer">
                  {editingProductId ? 'Update Product' : 'Add Product to Live Store'}
                </button>
              </form>
              <div className="divide-y divide-slate-800 pt-4">
                {products.map((p) => (
                  <div key={p.id} className="py-3 flex items-center justify-between text-xs">
                    <div>
                      <span className="font-bold text-white">{p.name}</span>
                      <span className="text-zinc-100 font-mono ml-3">£{p.price}</span>
                      {p.isPreorder ? (
                        <span className="text-orange-300/90 ml-2">
                          [{p.preorderStatus || 'open'}{p.preorderStatus === 'scheduled' && p.preorderOpensAt ? ` ${new Date(p.preorderOpensAt).toLocaleString('en-GB')}` : ''}]
                        </span>
                      ) : (
                        <span className="text-zinc-600 ml-2">[retail]</span>
                      )}
                      {p.options?.colors && <span className="text-zinc-500 ml-2">[{(p.options?.colors || []).map((col) => (typeof col === 'string' ? col : col?.label || '')).filter(Boolean).join(', ')}]</span>}
                    </div>
                    <div className="flex gap-2">
                      <button
                        onClick={() => {
                          setEditingProductId(p.id);
                          setProdName(p.name);
                          setProdPrice(p.price);
                          setProdSalePrice(p.salePrice != null && p.salePrice !== '' ? String(p.salePrice) : '');
                          setProdCategory(p.category);
                          setProdImage(p.image || '');
                          setProdImages((p.images || (p.image ? [p.image] : [])).join('\n'));
                          setProdVideo(p.videoUrl || '');
                          setProdDesc(p.description || '');
                          setProdColorOption(
                            (p.options?.colors || ['Default'])
                              .map((col) => {
                                const label = typeof col === 'string' ? col : (col?.label || '');
                                const sold =
                                  (typeof col === 'object' && col.soldOut) ||
                                  (p.options?.colorSoldOut || []).includes(label);
                                return sold ? `${label}!` : label;
                              })
                              .join(', ')
                          );
                          setProdTypeName('');
                          setProdTypeRows(
                            (p.options?.types || [])
                              .map((t) => {
                                const labels = (t.values || []).map((v) => v.label).join(', ');
                                const prices = (t.values || []).map((v) => v.priceAdd || 0).join(', ');
                                const imgs = (t.values || []).map((v) => (Number(v.mediaIndex) || 0) + 1).join(', ');
                                const solds = (t.values || []).map((v) => (v.soldOut ? '1' : '0')).join(', ');
                                return `${t.name} | ${labels} | ${prices} | ${imgs} | ${solds}`;
                              })
                              .join('\n')
                          );
                          setProdIsPreorder(!!p.isPreorder);
                          setProdPreorderStatus(
                            p.preorderStatus === 'closed' || p.preorderStatus === 'scheduled' || p.preorderStatus === 'open'
                              ? p.preorderStatus
                              : 'open'
                          );
                          setProdPreorderOpensAt(toDatetimeLocalValue(p.preorderOpensAt));
                          setProdAllowPurchase(!!p.preorderAllowPurchase);
                          setProdStock(p.stock != null && p.stock !== '' ? String(p.stock) : '');
                          setProdSoldOut(!!p.soldOut);
                          setProdPackageId(p.packageId || 'small_box');
                          setProdShipPrice(
                            p.shippingGbp != null && p.shippingGbp !== ''
                              ? String(p.shippingGbp)
                              : String(
                                  (PACKAGE_PRESETS.find((x) => x.id === (p.packageId || 'small_box')) || {}).price ??
                                    UK_SHIPPING_DISPLAY
                                )
                          );
                        }}
                        className="text-zinc-400 hover:text-zinc-100 cursor-pointer"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      {p.isPreorder && (
                        <>
                          <button type="button" title="Open pre-order" onClick={() => togglePreorderStatus(p, 'open')} className="text-[10px] font-bold text-emerald-400 hover:text-emerald-300 px-1">Open</button>
                          <button type="button" title="Close — hide everywhere" onClick={() => togglePreorderStatus(p, 'closed')} className="text-[10px] font-bold text-rose-400 hover:text-rose-300 px-1">Close</button>
                        </>
                      )}
                      <button onClick={() => handleDeleteProduct(p.id)} className="text-zinc-400 hover:text-rose-400 cursor-pointer">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* Discount Engine */}
            <section className="bg-zinc-900 border border-zinc-800 rounded-3xl p-6 sm:p-8 space-y-6">
              <h3 className="text-sm font-mono font-bold text-zinc-100 uppercase tracking-wider flex items-center gap-2">
                <Tag className="w-4 h-4" /> Global Promo & Discount Codes
              </h3>
              <form onSubmit={handleAddDiscount} className="space-y-2">
                <div className="flex flex-wrap gap-2">
                  <input type="text" placeholder="CODE (e.g. ZORT20)" required value={discCode} onChange={(e) => setDiscCode(e.target.value)} className="bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2 text-xs uppercase text-white flex-1 min-w-[8rem] outline-none" />
                  <input type="number" placeholder="Value" required value={discVal} onChange={(e) => setDiscVal(e.target.value)} className="bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2 text-xs text-white w-24 outline-none" />
                  <select value={discType} onChange={(e) => setDiscType(e.target.value)} className="bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-white outline-none">
                    <option value="percent">% Off</option>
                    <option value="fixed">£ Off</option>
                  </select>
                  <button type="submit" className="bg-white hover:bg-zinc-200 text-zinc-950 font-bold px-4 py-2 rounded-xl text-xs cursor-pointer">Create</button>
                </div>
                <div className="flex flex-wrap gap-2">
                  <input type="text" placeholder="Max uses (blank = unlimited, 1 = one-time)" value={discMaxUses} onChange={(e) => setDiscMaxUses(e.target.value)} className="bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2 text-xs text-white flex-1 min-w-[12rem] outline-none" />
                  <input type="email" placeholder="Only this email (optional)" value={discEmailOnly} onChange={(e) => setDiscEmailOnly(e.target.value)} className="bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2 text-xs text-white flex-1 min-w-[12rem] outline-none" />
                </div>
                <p className="text-[10px] text-zinc-500">Unlimited = leave max uses empty. One-time = 1. Email lock = only that account can apply the code.</p>
              </form>
              <div className="flex flex-wrap gap-2 pt-2">
                {discounts.map((d) => (
                  <div key={d.id} className="bg-zinc-950 border border-zinc-800 px-3 py-1.5 rounded-xl text-xs font-mono flex items-center gap-2">
                    <span className="font-bold text-zinc-100">{d.code}</span>
                    <span className="text-zinc-400">({d.percent ? `${d.percent}% OFF` : `£${d.fixed} OFF`})</span>
                    <button
                      type="button"
                      onClick={() => removeDiscount(d.id)}
                      className="ml-1 text-rose-400 hover:text-rose-300 font-bold text-[11px] px-1.5 py-0.5 rounded border border-rose-500/30 hover:bg-rose-500/10"
                      title="Delete code"
                    >
                      Delete
                    </button>
                  </div>
                ))}
              </div>
            </section>

            
            {isFullAdmin && (
              <section className="bg-gradient-to-br from-zinc-900 to-zinc-950 border border-zinc-700 rounded-2xl sm:rounded-3xl p-4 sm:p-8 space-y-4">
                <h3 className="text-sm font-mono font-bold text-zinc-100 uppercase tracking-wider">Launch control</h3>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                  <div className="rounded-xl bg-zinc-950/80 border border-zinc-800 p-2"><p className="text-lg font-bold text-white">{preorders.length}</p><p className="text-[10px] text-zinc-500">Pre-orders</p></div>
                  <div className="rounded-xl bg-zinc-950/80 border border-zinc-800 p-2"><p className="text-lg font-bold text-white">{supportTickets.filter((t) => t.status !== 'Resolved').length}</p><p className="text-[10px] text-zinc-500">Open tickets</p></div>
                  <div className="rounded-xl bg-zinc-950/80 border border-zinc-800 p-2"><p className="text-lg font-bold text-white">{orders.length}</p><p className="text-[10px] text-zinc-500">Orders</p></div>
                  <div className="rounded-xl bg-zinc-950/80 border border-zinc-800 p-2"><p className="text-lg font-bold text-white">{(applicationSubmissions || []).length}</p><p className="text-[10px] text-zinc-500">Applications</p></div>
                </div>
                <p className="text-xs text-zinc-400">Toggle checkout mode and the banner every visitor sees site-wide.</p>
                <button
                  type="button"
                  onClick={() => saveStoreSettings({
                    takingOrders: !storeSettings.takingOrders,
                    statusLabel: !storeSettings.takingOrders ? 'Shop live' : 'Browse only'
                  })}
                  className={`px-4 py-2.5 rounded-xl text-xs font-bold border ${storeSettings.takingOrders ? 'bg-zinc-900 border-emerald-500/40 text-emerald-300' : 'bg-orange-500/20 border-orange-500/40 text-orange-200'}`}
                >
                  {storeSettings.takingOrders ? 'Checkout ON — customers can pay' : 'Checkout OFF — browse / waitlist only'}
                </button>
                <button
                  type="button"
                  onClick={() => saveStoreSettings({ hiringOpen: !storeSettings.hiringOpen })}
                  className={`px-4 py-2.5 rounded-xl text-xs font-bold border ${storeSettings.hiringOpen ? 'bg-zinc-900 border-emerald-500/40 text-emerald-300' : 'bg-zinc-800 border-zinc-600 text-zinc-300'}`}
                >
                  {storeSettings.hiringOpen ? 'Hiring OPEN — click to close careers' : 'Hiring CLOSED — click to show we are hiring'}
                </button>
                <div className="sm:col-span-2 md:col-span-3 rounded-2xl border border-orange-500/25 bg-orange-500/5 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-bold text-orange-300">Global sale (all products)</p>
                    <button
                      type="button"
                      onClick={() => saveStoreSettings({ globalSaleEnabled: !storeSettings.globalSaleEnabled })}
                      className={`px-3 py-1.5 rounded-lg text-[11px] font-black border ${storeSettings.globalSaleEnabled ? 'bg-orange-400 text-zinc-950 border-orange-300' : 'bg-zinc-900 text-zinc-300 border-zinc-700'}`}
                    >
                      {storeSettings.globalSaleEnabled ? 'Sale ON' : 'Sale OFF'}
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-2 items-end">
                    <label className="text-[10px] text-zinc-400 flex flex-col gap-1">
                      % off everyone
                      <input
                        type="number"
                        min="0"
                        max="90"
                        step="1"
                        defaultValue={storeSettings.globalSalePercent || 0}
                        key={`gsp-${storeSettings.globalSalePercent}-${storeSettings.globalSaleEnabled}`}
                        id="global-sale-pct"
                        className="w-24 bg-zinc-950 border border-zinc-800 rounded-lg px-2 py-1.5 text-xs text-white"
                      />
                    </label>
                    <label className="text-[10px] text-zinc-400 flex flex-col gap-1 flex-1 min-w-[140px]">
                      Label
                      <input
                        type="text"
                        defaultValue={storeSettings.globalSaleLabel || 'Sale'}
                        key={`gsl-${storeSettings.globalSaleLabel}`}
                        id="global-sale-label"
                        className="bg-zinc-950 border border-zinc-800 rounded-lg px-2 py-1.5 text-xs text-white"
                      />
                    </label>
                    <button
                      type="button"
                      className="px-3 py-1.5 rounded-lg bg-white text-zinc-950 text-[11px] font-bold"
                      onClick={() => {
                        const pctEl = document.getElementById('global-sale-pct');
                        const labEl = document.getElementById('global-sale-label');
                        const pct = Math.min(90, Math.max(0, Number(pctEl?.value) || 0));
                        const label = (labEl?.value || 'Sale').trim() || 'Sale';
                        saveStoreSettings({
                          globalSaleEnabled: true,
                          globalSalePercent: pct,
                          globalSaleLabel: label
                        });
                      }}
                    >
                      Save sale
                    </button>
                  </div>
                  <p className="text-[10px] text-zinc-500">
                    Applies to every product price (after any per-product sale price). Cart and checkout use this total.
                  </p>
                </div>
                <textarea
                  rows={2}
                  value={announcementDraft}
                  onChange={(e) => setAnnouncementDraft(e.target.value)}
                  placeholder="Announcement under the header…"
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-white"
                />
                <button type="button" onClick={() => saveStoreSettings({ announcement: announcementDraft || storeSettings.announcement })} className="px-4 py-2 rounded-xl bg-white text-zinc-950 text-xs font-bold">
                  Save announcement
                </button>
              </section>
            )}

            
            
            {isAdminEffective && (
              <section className="bg-zinc-900 border border-emerald-500/20 rounded-2xl sm:rounded-3xl p-4 sm:p-8 space-y-4">
                <h3 className="text-sm font-mono font-bold text-zinc-100 uppercase tracking-wider">Site backup</h3>
                <p className="text-xs text-zinc-500">Download products, pre-orders, and newsletter data as JSON.</p>
                <button type="button" onClick={downloadSiteBackup} className="px-4 py-2 rounded-xl bg-zinc-800 border border-zinc-600 text-xs font-bold text-white">Download backup JSON</button>
              </section>
            )}
            
            
            
            {isAdminEffective && (
              <section className="bg-zinc-900 border border-orange-500/30 rounded-2xl sm:rounded-3xl p-4 sm:p-8 space-y-3">
                <h3 className="text-sm font-mono font-bold text-orange-200 uppercase tracking-wider">Go-live checklist</h3>
                <ul className="text-xs text-zinc-400 space-y-1.5 list-disc pl-4">
                  <li>Stripe <strong className="text-zinc-200">live</strong> keys on Vercel (sk_live_) + webhook on www</li>
                  <li>RESEND_API_KEY + hello@ domain verified — test code + order email</li>
                  <li>Orders OPEN only when ready to take money</li>
                  <li>Package shipping set on each product</li>
                  <li>Refunds / Privacy / Terms readable; help@ / admissions@ / hello@ zortius.com receive mail</li>
                  <li>One full test: cart → pay → order history → ship + tracking</li>
                </ul>
              </section>
            )}

            {isAdminEffective && (
              <section className="bg-zinc-900 border border-emerald-500/25 rounded-2xl sm:rounded-3xl p-4 sm:p-8 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-mono font-bold text-zinc-100 uppercase tracking-wider flex items-center gap-2">
                      <Package className="w-4 h-4 text-emerald-400" /> Orders management
                    </h3>
                    <p className="text-xs text-zinc-500 mt-1">
                      All paid orders · change status to email the customer · add tracking when shipping
                    </p>
                  </div>
                  <span className="text-[11px] font-mono text-zinc-500 px-3 py-1 rounded-full border border-zinc-800 bg-zinc-950">
                    {orders.length} order{orders.length === 1 ? '' : 's'}
                  </span>
                </div>

                {orders.length === 0 ? (
                  <p className="text-xs text-zinc-600 py-6 text-center border border-dashed border-zinc-800 rounded-xl">No orders yet. They appear here after Stripe checkout.</p>
                ) : (
                  <div className="space-y-4 max-h-[36rem] overflow-y-auto pr-1">
                    {orders.map((o) => {
                      const items = Array.isArray(o.items) ? o.items : [];
                      const status = (o.status || 'paid').toLowerCase();
                      const statuses = ['paid', 'processing', 'shipped', 'delivered', 'cancelled', 'refunded'];
                      return (
                        <div key={o.docId || o.id} className="rounded-2xl border border-zinc-800 bg-zinc-950/80 p-4 space-y-3 text-xs">
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="space-y-1 min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-black text-white font-mono text-sm">{o.id || o.docId}</span>
                                <button type="button" onClick={() => copyText(o.id || o.docId, 'Order ID copied')} className="text-[10px] text-orange-400 font-semibold">Copy</button>
                                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase border ${
                                  status === 'delivered' ? 'border-emerald-500/40 text-emerald-300 bg-zinc-900/80' :
                                  status === 'shipped' ? 'border-emerald-500/40 text-orange-300 bg-zinc-900/80' :
                                  status === 'processing' ? 'border-orange-500/40 text-orange-200 bg-orange-500/10' :
                                  status === 'refunded' || status === 'cancelled' ? 'border-rose-500/40 text-rose-300 bg-rose-500/10' :
                                  'border-zinc-600 text-zinc-300'
                                }`}>{status}</span>
                              </div>
                              <p className="text-zinc-300 break-all">{o.customerName || 'Customer'} · {o.customerEmail}</p>
                              <p className="text-zinc-500">{o.date || (o.createdAt ? new Date(o.createdAt).toLocaleString('en-GB') : '—')} · £{Number(o.total || 0).toFixed(2)}
                                {o.discountCode ? ` · code ${o.discountCode}` : ''}
                              </p>
                            </div>
                          </div>

                          <div className="grid sm:grid-cols-2 gap-2 text-[11px]">
                            <div className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-2.5">
                              <p className="text-[10px] font-bold uppercase text-zinc-500 mb-1">Ship to</p>
                              <p className="text-zinc-300 whitespace-pre-wrap break-words">{o.shippingAddress || o.shipping?.line1 || 'Address from Stripe checkout'}</p>
                            </div>
                            <div className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-2.5">
                              <p className="text-[10px] font-bold uppercase text-zinc-500 mb-1">Payment</p>
                              <p className="text-zinc-300">{o.paymentMethod || 'Card'} · {o.sessionId ? `Session ${String(o.sessionId).slice(0, 18)}…` : '—'}</p>
                              {o.userId && <p className="text-zinc-500 mt-1 font-mono text-[10px]">uid {o.userId}</p>}
                            </div>
                          </div>

                          {items.length > 0 && (
                            <div className="rounded-xl border border-zinc-800 overflow-hidden">
                              <p className="text-[10px] font-bold uppercase text-zinc-500 px-2.5 py-1.5 bg-zinc-900/80 border-b border-zinc-800">Items ({items.length})</p>
                              <ul className="divide-y divide-zinc-800/80">
                                {items.map((it, ii) => (
                                  <li key={ii} className="px-2.5 py-2 flex justify-between gap-2 text-zinc-300">
                                    <span className="min-w-0">
                                      <span className="text-white font-semibold">{it.name}</span>
                                      {(it.optionsLabel || it.selectedColor || it.selectedType?.label || it.selectedTypes) && (
                                        <span className="text-zinc-500"> · {it.optionsLabel || formatOptionsLabel(it.selectedTypes, it.selectedColor) || [colorLabel(it.selectedColor), it.selectedType?.label].filter(Boolean).join(' · ')}</span>
                                      )}
                                    </span>
                                    <span className="shrink-0 text-zinc-400">×{it.qty || 1} · £{Number(it.price || 0).toFixed(2)}</span>
                                  </li>
                                ))}
                              </ul>
                            </div>
                          )}

                          <div>
                            <label className="text-[10px] font-bold uppercase text-zinc-500">Tracking number</label>
                            <input
                              type="text"
                              placeholder="e.g. Royal Mail / courier ref"
                              defaultValue={o.tracking || ''}
                              id={`track-${o.docId || o.id}`}
                              className="mt-1 w-full bg-zinc-900 border border-zinc-700 rounded-lg px-2.5 py-2 text-[11px] text-white"
                            />
                          </div>

                          <div>
                            <p className="text-[10px] font-bold uppercase text-zinc-500 mb-1.5">Set status (emails customer)</p>
                            <div className="flex flex-wrap gap-1.5">
                              {statuses.map((st) => (
                                <button
                                  key={st}
                                  type="button"
                                  onClick={() => {
                                    const el = document.getElementById(`track-${o.docId || o.id}`);
                                    const tr = el ? el.value : '';
                                    updateOrderStatus(o, st, tr);
                                  }}
                                  className={`px-2.5 py-1.5 rounded-lg border text-[10px] font-bold capitalize ${
                                    status === st
                                      ? 'border-emerald-500/50 bg-zinc-900 text-emerald-200'
                                      : 'border-zinc-700 text-zinc-300 hover:bg-zinc-800'
                                  }`}
                                >
                                  {st}
                                </button>
                              ))}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            )}

            {isAdminEffective && (
              <section className="bg-zinc-900 border border-emerald-500/20 rounded-2xl sm:rounded-3xl p-4 sm:p-8 space-y-4">
                <h3 className="text-sm font-mono font-bold text-zinc-100 uppercase tracking-wider">Publish newsletter update</h3>
                <p className="text-xs text-zinc-500">Posts on the Updates page for subscribers. Mention Instagram in the body if you want.</p>
                <form onSubmit={publishNewsletterEdition} className="space-y-3">
                  <input value={nlEditionTitle} onChange={(e) => setNlEditionTitle(e.target.value)} placeholder="Title" className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm text-white" />
                  <textarea value={nlEditionBody} onChange={(e) => setNlEditionBody(e.target.value)} rows={5} placeholder="Body…" className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm text-white" />
                  <button type="submit" disabled={nlSending} className="px-5 py-2.5 rounded-full bg-emerald-400 text-zinc-950 text-xs font-bold disabled:opacity-50">
                    {nlSending ? 'Publishing…' : 'Publish to Updates page'}
                  </button>
                </form>
              </section>
            )}

            {isAdminEffective && (
              <section className="bg-zinc-900 border border-rose-500/20 rounded-2xl sm:rounded-3xl p-4 sm:p-8 space-y-4">
                <h3 className="text-sm font-mono font-bold text-zinc-100 uppercase tracking-wider">Promo / discount codes</h3>
                <p className="text-xs text-zinc-500">Delete codes you no longer want. Customers cannot use removed codes at checkout.</p>
                <div className="space-y-2">
                  {discounts.length === 0 && <p className="text-xs text-zinc-600">No active codes.</p>}
                  {discounts.map((d) => (
                    <div key={d.id} className="flex items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2.5 text-xs">
                      <div>
                        <span className="font-bold text-white tracking-wide">{d.code}</span>
                        <span className="text-zinc-500 ml-2">
                          {d.percent ? `${d.percent}% off` : ''}
                          {d.fixed ? `£${d.fixed} off` : ''}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeDiscount(d.id)}
                        className="px-3 py-1.5 rounded-lg bg-rose-500/15 border border-rose-500/30 text-rose-300 font-semibold hover:bg-rose-500/25"
                      >
                        Delete
                      </button>
                    </div>
                  ))}
                </div>
                <form onSubmit={addDiscountCode} className="flex flex-wrap gap-2 items-end pt-2 border-t border-zinc-800">
                  <div>
                    <p className="text-[10px] text-zinc-500 mb-1">New code</p>
                    <input value={newDiscountCode} onChange={(e) => setNewDiscountCode(e.target.value)} placeholder="SAVE10" className="bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-white w-28" />
                  </div>
                  <div>
                    <p className="text-[10px] text-zinc-500 mb-1">% off</p>
                    <input value={newDiscountPercent} onChange={(e) => setNewDiscountPercent(e.target.value)} placeholder="10" className="bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-white w-16" />
                  </div>
                  <div>
                    <p className="text-[10px] text-zinc-500 mb-1">or £ off</p>
                    <input value={newDiscountFixed} onChange={(e) => setNewDiscountFixed(e.target.value)} placeholder="50" className="bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-white w-16" />
                  </div>
                  <button type="submit" className="px-4 py-2 rounded-lg bg-white text-zinc-950 text-xs font-bold">Add code</button>
                </form>
              </section>
            )}

{isFullAdmin && (
              <section className="bg-zinc-900 border border-zinc-800 rounded-2xl sm:rounded-3xl p-4 sm:p-8 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h3 className="text-sm font-mono font-bold text-zinc-100 uppercase tracking-wider">Newsletter subscribers</h3>
                  <button type="button" onClick={exportNewsletterCsv} className="px-3 py-1.5 rounded-lg bg-zinc-800 border border-zinc-600 text-zinc-200 text-xs font-bold">Export CSV ({newsletters.length})</button>
                </div>
                <p className="text-xs text-zinc-400">People who joined the launch / updates list.</p>
                {newsletters.length === 0 ? (
                  <p className="text-xs text-zinc-500">No subscribers yet.</p>
                ) : (
                  <div className="max-h-40 overflow-y-auto text-xs space-y-1">
                    {newsletters.slice(0, 50).map((n) => (
                      <div key={n.id} className="flex justify-between gap-2 text-zinc-300 border-b border-zinc-800/50 py-1">
                        <span className="break-all">{n.email}</span>
                        <span className="text-zinc-600 whitespace-nowrap">{n.createdAt ? new Date(n.createdAt).toLocaleDateString('en-GB') : ''}</span>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}

            {isFullAdmin && (
              <section className="bg-zinc-900 border border-zinc-800 rounded-2xl sm:rounded-3xl p-4 sm:p-8 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h3 className="text-sm font-mono font-bold text-zinc-100 uppercase tracking-wider">Pre-order interest list</h3>
                  <div className="flex flex-wrap gap-2 items-center">
                    <select
                      value={preorderFilter}
                      onChange={(e) => setPreorderFilter(e.target.value)}
                      className="bg-zinc-950 border border-zinc-700 rounded-lg px-3 py-1.5 text-xs text-white max-w-[14rem]"
                    >
                      <option value="all">All ({preorders.length})</option>
                      <option value="general">General only</option>
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({preorders.filter((r) => r.productId === p.id).length})
                        </option>
                      ))}
                    </select>
                    <button type="button" onClick={() => {
                      const emails = [...new Set(getFilteredPreorders().map((p) => p.email).filter(Boolean))];
                      navigator.clipboard?.writeText(emails.join(', '));
                      showNotification(`${emails.length} emails copied`);
                    }} className="px-3 py-1.5 rounded-lg bg-slate-800 border border-zinc-700 text-zinc-200 text-xs font-bold">
                      Copy emails
                    </button>
                    <button type="button" onClick={emailAllPreorders} className="px-3 py-1.5 rounded-lg bg-zinc-800 border border-zinc-600 text-zinc-200 text-xs font-bold">Email filtered</button>
                    <button type="button" onClick={exportPreordersCsv} className="px-3 py-1.5 rounded-lg bg-zinc-800 border border-zinc-600 text-zinc-200 text-xs font-bold">
                      Export CSV ({getFilteredPreorders().length})
                    </button>
                  </div>
                </div>
                <p className="text-xs text-zinc-400">Filter by product or general interest, then copy / email / export only that group.</p>
                {getFilteredPreorders().length === 0 ? (
                  <p className="text-xs text-zinc-500">No signups in this filter.</p>
                ) : (
                  <div className="overflow-x-auto rounded-xl border border-zinc-800">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-zinc-950 text-zinc-400">
                        <tr>
                          <th className="px-3 py-2 font-semibold">Email</th>
                          <th className="px-3 py-2 font-semibold">Product</th>
                          <th className="px-3 py-2 font-semibold">Options</th>
                          <th className="px-3 py-2 font-semibold">Date</th>
                          <th className="px-3 py-2 font-semibold">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800">
                        {getFilteredPreorders().map((row) => (
                          <tr key={row.id} className="text-zinc-200">
                            <td className="px-3 py-2.5 break-all">{row.email}</td>
                            <td className="px-3 py-2.5">{row.productName || 'General'}{row.source === 'studio' ? ' · Studio' : ''}</td>
                            <td className="px-3 py-2.5 text-zinc-200">{row.optionsLabel || formatOptionsLabel(row.selectedTypes, row.color) || colorLabel(row.color) || '—'}</td>
                            <td className="px-3 py-2.5 text-zinc-500 whitespace-nowrap">{row.createdAt ? new Date(row.createdAt).toLocaleString('en-GB') : '—'}</td>
                            <td className="px-3 py-2.5">
                              <button
                                type="button"
                                className="text-[11px] font-bold text-red-400 hover:text-red-300"
                                onClick={async () => {
                                  if (!db || !row.id) return;
                                  if (!window.confirm('Delete this pre-order? They can sign up again with the same email.')) return;
                                  try {
                                    await deleteDoc(doc(db, 'artifacts', appId, 'preorders', row.id));
                                    try {
                                      const em2 = (row.email || '').toLowerCase();
                                      const key = 'zortius_preorders_' + em2;
                                      const prev = JSON.parse(localStorage.getItem(key) || '[]');
                                      const id2 = row.productId || ('general_' + (row.source || 'hardware'));
                                      localStorage.setItem(key, JSON.stringify(prev.filter((x) => x !== id2)));
                                    } catch (_) {}
                                    showNotification('Pre-order deleted — they can pre-order again.');
                                  } catch (e) {
                                    console.error(e);
                                    showNotification('Could not delete pre-order.', 'error');
                                  }
                                }}
                              >
                                Delete
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            )}

            {/* SUPPORT TICKETS */}
            <section className="bg-zinc-900/60 border border-zinc-800 rounded-3xl p-6 space-y-4">
              <h3 className="text-sm font-bold text-white flex items-center gap-2"><Headphones className="w-4 h-4 text-zinc-100" /> Support tickets ({supportTickets.length})</h3>
              <p className="text-xs text-zinc-400">From the free chatbot when users ask for a human.</p>
              {supportTickets.length === 0 ? (
                <p className="text-xs text-zinc-500">No tickets yet.</p>
              ) : (
                <div className="space-y-3 max-h-80 overflow-y-auto">
                  {supportTickets.map((t) => (
                    <div key={t.id} className="rounded-xl border border-zinc-800 bg-zinc-950 p-3 text-xs space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-white">{t.name} · {t.email}</span>
                        <span className={`px-2 py-0.5 rounded-full border ${t.status === 'Open' ? 'border-orange-500/40 text-orange-300' : 'border-emerald-500/40 text-emerald-300'}`}>{t.status || 'Open'}</span>
                      </div>
                      <p className="text-zinc-300">{t.message}</p>
                      <p className="text-zinc-500">{t.createdAt ? new Date(t.createdAt).toLocaleString('en-GB') : ''} · {t.page || ''}</p>
                      <textarea
                        rows={2}
                        value={ticketReply[t.id] || ''}
                        onChange={(e) => setTicketReply((m) => ({ ...m, [t.id]: e.target.value }))}
                        placeholder="Type a reply to email the customer…"
                        className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-2 py-1.5 text-xs text-white"
                      />
                      <div className="flex flex-wrap gap-2">
                        <button type="button" onClick={() => sendTicketReply(t)} className="px-2 py-1 rounded-lg bg-white text-zinc-950 font-bold">Email reply</button>
                        <button type="button" onClick={() => handleTicketStatus(t.id, 'Open')} className="px-2 py-1 rounded-lg bg-slate-800 text-zinc-200">Open</button>
                        <button type="button" onClick={() => handleTicketStatus(t.id, 'Resolved')} className="px-2 py-1 rounded-lg bg-zinc-900 text-emerald-300">Resolved</button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* MEDIA / BLOG ADMIN */}
            {isFullAdmin && (
              <section className="bg-zinc-900/60 border border-zinc-800 rounded-3xl p-6 space-y-4">
                <h3 className="text-sm font-bold text-white flex items-center gap-2"><FileText className="w-4 h-4 text-zinc-100" /> Publish media / blog</h3>
                <form onSubmit={handleSaveBlog} className="space-y-3">
                  <input required value={blogTitle} onChange={(e) => setBlogTitle(e.target.value)} placeholder="Headline" className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm text-white" />
                  <textarea required rows={5} value={blogBody} onChange={(e) => setBlogBody(e.target.value)} placeholder="Article body…" className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm text-white" />
                  <div className="flex flex-wrap gap-4 text-xs text-zinc-300">
                    <label className="flex items-center gap-2 cursor-pointer"><input type="checkbox" checked={blogAllowComments} onChange={(e) => setBlogAllowComments(e.target.checked)} /> Allow comments</label>
                    <label className="flex items-center gap-2 cursor-pointer"><input type="checkbox" checked={blogAllowLikes} onChange={(e) => setBlogAllowLikes(e.target.checked)} /> Allow likes</label>
                  </div>
                  <button type="submit" className="px-5 py-2.5 rounded-xl bg-white text-zinc-950 font-bold text-sm">Publish</button>
                </form>
                <div className="space-y-2 pt-2 border-t border-zinc-800">
                  {blogPosts.slice(0, 8).map((p) => (
                    <div key={p.id} className="flex items-center justify-between gap-2 text-xs">
                      <span className="text-zinc-200 truncate">{p.title}</span>
                      <button type="button" onClick={() => handleDeleteBlog(p.id)} className="text-rose-400 hover:text-rose-300">Delete</button>
                    </div>
                  ))}
                </div>
              </section>
            )}


            {/* ZORTIUS STUDIOS */}
            <section className="bg-zinc-900 border border-emerald-500/30 rounded-3xl p-6 sm:p-8 space-y-6">
              <div>
                <h3 className="text-lg font-black text-white">Zortius Studios</h3>
                <p className="text-xs text-zinc-400 mt-1">Controls <strong className="text-zinc-200">studios.zortius.com</strong> and /studios — games, downloads, trailers, patch notes, beta list.</p>
              </div>
              <div className="grid sm:grid-cols-2 gap-3">
                <input value={studioHero.title} onChange={(e) => setStudioHero((h) => ({ ...h, title: e.target.value }))} placeholder="Studios title" className="bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-white" />
                <input value={studioHero.tagline} onChange={(e) => setStudioHero((h) => ({ ...h, tagline: e.target.value }))} placeholder="Tagline" className="bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-white" />
                <input value={studioHero.bannerUrl} onChange={(e) => setStudioHero((h) => ({ ...h, bannerUrl: e.target.value }))} placeholder="Banner image URL" className="bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-white sm:col-span-2" />
                <input value={studioHero.trailerUrl} onChange={(e) => setStudioHero((h) => ({ ...h, trailerUrl: e.target.value }))} placeholder="Featured trailer URL (YouTube/mp4)" className="bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-white sm:col-span-2" />
                <button type="button" onClick={saveStudioHero} className="sm:col-span-2 py-2.5 rounded-xl bg-emerald-500 text-zinc-950 text-xs font-bold">Save studios homepage</button>
              </div>
              <form onSubmit={saveStudioGame} className="grid sm:grid-cols-2 gap-3 border-t border-zinc-800 pt-4">
                <p className="sm:col-span-2 text-[10px] uppercase tracking-widest text-zinc-500 font-bold">{sgEditingId ? 'Edit game' : 'Add game'}</p>
                <input required value={sgTitle} onChange={(e) => setSgTitle(e.target.value)} placeholder="Game title" className="bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-white" />
                <select value={sgStatus} onChange={(e) => setSgStatus(e.target.value)} className="bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-white">
                  <option value="released">Released (download)</option>
                  <option value="upcoming">Upcoming</option>
                  <option value="beta">Beta</option>
                  <option value="preorder">Pre-order</option>
                </select>
                <input type="number" min="0" step="0.01" value={sgPrice} onChange={(e) => setSgPrice(e.target.value)} placeholder="Price GBP (0 = free)" className="bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-white" />
                <input value={sgCover} onChange={(e) => setSgCover(e.target.value)} placeholder="Cover image URL" className="bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-white sm:col-span-2" />
                <input value={sgTrailer} onChange={(e) => setSgTrailer(e.target.value)} placeholder="Trailer URL" className="bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-white" />
                <input value={sgDownload} onChange={(e) => setSgDownload(e.target.value)} placeholder="Download file URL (Drive, R2, Dropbox… up to any size host allows)" className="bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-white" />
                <input value={sgPlatforms} onChange={(e) => setSgPlatforms(e.target.value)} placeholder="Platforms (comma)" className="bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-white sm:col-span-2" />
                <textarea value={sgDesc} onChange={(e) => setSgDesc(e.target.value)} placeholder="Description" rows={3} className="bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-white sm:col-span-2" />
                <button type="submit" className="py-2.5 rounded-xl bg-white text-zinc-950 text-xs font-bold">{sgEditingId ? 'Update game' : 'Publish game'}</button>
                {sgEditingId && <button type="button" onClick={() => { setSgEditingId(null); setSgTitle(''); setSgDesc(''); setSgCover(''); setSgTrailer(''); setSgDownload(''); }} className="py-2.5 rounded-xl border border-zinc-700 text-xs text-zinc-300">Cancel edit</button>}
              </form>
              <div className="space-y-2">
                {studioGames.map((g) => (
                  <div key={g.id} className="flex flex-wrap items-center justify-between gap-2 text-xs border border-zinc-800 rounded-xl px-3 py-2">
                    <div>
                      <span className="font-bold text-white">{g.title}</span>
                      <span className="text-zinc-500 ml-2">{g.status}</span>
                    </div>
                    <div className="flex gap-2">
                      <button type="button" onClick={() => editStudioGame(g)} className="text-emerald-400">Edit</button>
                      <button type="button" onClick={() => deleteStudioGame(g.id)} className="text-rose-400">Delete</button>
                    </div>
                  </div>
                ))}
              </div>
              <form onSubmit={saveStudioPatch} className="grid sm:grid-cols-2 gap-3 border-t border-zinc-800 pt-4">
                <p className="sm:col-span-2 text-[10px] uppercase tracking-widest text-zinc-500 font-bold">Patch notes</p>
                <select value={spGameId} onChange={(e) => setSpGameId(e.target.value)} className="bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-white">
                  <option value="">All games</option>
                  {studioGames.map((g) => <option key={g.id} value={g.id}>{g.title}</option>)}
                </select>
                <input value={spVersion} onChange={(e) => setSpVersion(e.target.value)} placeholder="Version e.g. 1.2.0" className="bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-white" />
                <input required value={spTitle} onChange={(e) => setSpTitle(e.target.value)} placeholder="Patch title" className="bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-white sm:col-span-2" />
                <textarea required value={spBody} onChange={(e) => setSpBody(e.target.value)} placeholder="Patch notes body" rows={3} className="bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-white sm:col-span-2" />
                <button type="submit" className="py-2.5 rounded-xl bg-orange-400 text-zinc-950 text-xs font-bold sm:col-span-2">Publish patch notes</button>
              </form>
              <div className="space-y-2">
                {studioPatches.slice(0, 12).map((p) => (
                  <div key={p.id} className="flex justify-between gap-2 text-xs border border-zinc-800 rounded-xl px-3 py-2">
                    <span className="text-zinc-200"><strong className="text-white">{p.title}</strong> {p.version && <span className="text-zinc-500">v{p.version}</span>} {p.gameTitle && <span className="text-zinc-500">· {p.gameTitle}</span>}</span>
                    <button type="button" onClick={() => deleteStudioPatch(p.id)} className="text-rose-400">Delete</button>
                  </div>
                ))}
              </div>
              <div className="border-t border-zinc-800 pt-4 space-y-2">
                <p className="text-[10px] uppercase tracking-widest text-zinc-500 font-bold">Beta signups ({studioBetas.length})</p>
                {studioBetas.slice(0, 30).map((b) => (
                  <div key={b.id} className="flex justify-between gap-2 text-xs border border-zinc-800 rounded-xl px-3 py-2">
                    <span className="text-zinc-300">{b.email} · {b.gameTitle || 'General'} {b.note && <span className="text-zinc-500">— {b.note}</span>}</span>
                    <button type="button" onClick={() => deleteStudioBeta(b.id)} className="text-rose-400">Remove</button>
                  </div>
                ))}
                {studioBetas.length === 0 && <p className="text-xs text-zinc-500">No beta signups yet.</p>}
              </div>
            </section>

            {/* ORDERS — FULL ADMIN ONLY */}
            
            </>
            )}
          </div>
          </ErrorBoundary>
        )}

        {/* APPLICATIONS PUBLIC */}
        {activeTab === 'applications' && (
          <div className="max-w-6xl mx-auto space-y-8">
            <section className="relative overflow-hidden rounded-3xl border border-zinc-700 bg-gradient-to-br from-slate-900 via-slate-900 to-zinc-950 p-8 sm:p-12">
              <div className="absolute -right-12 -top-12 w-64 h-64 rounded-full border border-emerald-400/10" />
              <div className="relative max-w-3xl">
                {storeSettings.hiringOpen ? (
                  <span className="inline-flex items-center gap-2 rounded-full border border-emerald-500/40 bg-zinc-900 px-3 py-1.5 text-xs font-bold text-emerald-300">
                    <Users className="w-4 h-4" /> WE&apos;RE HIRING
                    {openJobApplications().length > 0 ? ` · ${openJobApplications().length} open role${openJobApplications().length === 1 ? '' : 's'}` : ''}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-2 rounded-full border border-zinc-600 bg-zinc-800 px-3 py-1.5 text-xs font-bold text-zinc-300">
                    <Users className="w-4 h-4" /> CAREERS · NOT HIRING
                  </span>
                )}
                <h1 className="mt-5 text-4xl sm:text-5xl font-black tracking-tight text-white">
                  {storeSettings.hiringOpen ? (
                    <>We&apos;re hiring at <span className="text-emerald-300">Zortius.</span></>
                  ) : (
                    <>Careers at <span className="text-zinc-100">Zortius.</span></>
                  )}
                </h1>
                <p className="mt-4 max-w-2xl text-sm sm:text-base leading-relaxed text-zinc-300">
                  {storeSettings.hiringOpen
                    ? (openJobApplications().length > 0
                      ? 'Open roles are listed below. Apply straight on this site — no separate portal. Admissions: admissions@zortius.com.'
                      : 'We are hiring. Open individual roles in Admin, or check back soon.')
                    : 'We are not hiring right now. Questions: admissions@zortius.com.'}
                </p>
                {storeSettings.hiringOpen && openJobApplications().length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      const el = document.getElementById('open-roles-public') || document.getElementById('open-roles');
                      if (el) el.scrollIntoView({ behavior: 'smooth' });
                    }}
                    className="mt-6 px-5 py-2.5 rounded-full bg-white text-zinc-950 text-sm font-bold"
                  >
                    View open roles
                  </button>
                )}
              </div>
            </section>

            {!selectedApplication && (
              <section id="open-roles-public" className="space-y-4">
                <h2 className="text-lg font-bold text-white">
                  {storeSettings.hiringOpen ? 'Open roles' : 'Roles'}
                </h2>
                {!storeSettings.hiringOpen ? (
                  <p className="text-sm text-zinc-500 rounded-xl border border-zinc-800 bg-zinc-900/50 p-4">
                    Hiring is closed site-wide right now. Check back later.
                  </p>
                ) : openJobApplications().length === 0 ? (
                  <p className="text-sm text-zinc-500 rounded-xl border border-zinc-800 bg-zinc-900/50 p-4">
                    No roles are open at the moment. Global hiring is on — individual roles can be opened in Admin.
                  </p>
                ) : (
                  <div className="grid gap-3 sm:grid-cols-2">
                    {openJobApplications().map((application) => (
                      <button
                        key={application.id}
                        type="button"
                        onClick={() => {
                          setSelectedApplication(application);
                          navigateTo('applications', `/careers/${application.slug || application.id}`);
                        }}
                        className="text-left rounded-2xl border border-zinc-700 bg-zinc-900/70 p-5 hover:border-emerald-500/40 transition"
                      >
                        <p className="text-[10px] font-bold uppercase tracking-wider text-orange-400/90">{application.section || 'Role'}</p>
                        <p className="mt-1 font-bold text-white text-lg">{application.title}</p>
                        <p className="mt-2 text-xs text-zinc-400 line-clamp-2">{application.description || 'Click to apply'}</p>
                        <p className="mt-3 text-xs font-semibold text-emerald-400">Apply →</p>
                      </button>
                    ))}
                  </div>
                )}
              </section>
            )}

            {selectedApplication ? (
              <section className="max-w-3xl mx-auto rounded-3xl border border-zinc-800 bg-zinc-900/70 p-6 sm:p-9 space-y-6">
                <button
                  onClick={() => {
                    setSelectedApplication(null);
                    navigateTo('applications', '/careers');
                  }}
                  className="text-sm text-zinc-200 hover:text-emerald-200"
                >
                  ← All applications
                </button>
                <div>
                  <span className="text-xs font-bold uppercase tracking-widest text-zinc-100">{selectedApplication.section}</span>
                  <h2 className="mt-2 text-3xl font-black text-white">{selectedApplication.title}</h2>
                  <p className="mt-3 text-sm leading-relaxed text-zinc-300">
                    {selectedApplication.description || 'Complete the questions below to apply for this opportunity at Zortius.'}
                  </p>
                </div>
                <div className="flex gap-3 rounded-xl border border-zinc-700 bg-zinc-900/50 p-4 text-xs text-zinc-300">
                  <Shield className="w-5 h-5 shrink-0 text-zinc-200" />
                  <p>Your answers are shared with the Zortius team for application review. You will receive an email confirmation after submitting.</p>
                </div>
                <form onSubmit={handleSubmitApplication} className="space-y-5">
                  {(selectedApplication.questions || []).map((q, i) => (
                    <div key={q.id} className="rounded-2xl border border-zinc-800 bg-zinc-950/60 p-5 space-y-3">
                      <label className="block text-sm font-bold text-white">
                        {i + 1}. {q.question}
                        {q.required && <span className="text-rose-400"> *</span>}
                        <span className="block mt-1 text-xs font-normal text-zinc-500">
                          {q.marks} marks · {q.type === 'long' ? 'Long answer' : q.type === 'short' ? 'Short answer' : q.type}
                        </span>
                      </label>
                      {q.type === 'long' ? (
                        <textarea
                          rows="5"
                          required={q.required}
                          value={applicationAnswers[q.id] || ''}
                          onChange={(e) => setApplicationAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))}
                          placeholder="Write your answer…"
                          className="w-full resize-y rounded-xl border border-zinc-800 bg-zinc-900 px-4 py-3 text-sm text-white outline-none focus:border-emerald-500"
                        />
                      ) : (
                        <input
                          type={q.type === 'email' ? 'email' : q.type === 'number' ? 'number' : 'text'}
                          required={q.required}
                          value={applicationAnswers[q.id] || ''}
                          onChange={(e) => setApplicationAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))}
                          placeholder="Your answer…"
                          className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-4 py-3 text-sm text-white outline-none focus:border-emerald-500"
                        />
                      )}
                    </div>
                  ))}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <p className="text-xs text-zinc-500">Signed in as {user?.email || 'not signed in'}. You must sign in to submit.</p>
                    <button disabled={applicationSubmitting} className="rounded-xl bg-emerald-500 hover:bg-orange-400 disabled:opacity-60 px-6 py-3.5 text-sm font-black text-zinc-950">
                      {applicationSubmitting ? 'Submitting…' : 'Submit application →'}
                    </button>
                  </div>
                </form>
              </section>
            ) : (
              <div className="space-y-8">
                {applicationSections.map((section) => {
                  const sectionApps = jobApplications.filter((a) => a.section === section.name && a.published !== false);
                  return (
                    <section key={section.id} className="space-y-4">
                      <div className="flex items-end justify-between">
                        <div>
                          <h2 className="text-xl font-black text-white">{section.name}</h2>
                          <p className="text-sm text-zinc-400 mt-1">Opportunities in {section.name.toLowerCase()}.</p>
                        </div>
                        <span className="text-xs text-zinc-500">
                          {sectionApps.length} open {sectionApps.length === 1 ? 'role' : 'roles'}
                        </span>
                      </div>
                      {sectionApps.length ? (
                        <div className="grid md:grid-cols-2 gap-4">
                          {sectionApps.map((a) => (
                            <article key={a.id} className="group rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5 sm:p-6 hover:border-zinc-600 transition-colors">
                              <div className="flex items-start justify-between gap-3">
                                <div className="rounded-xl bg-zinc-800 border border-zinc-700 p-3 text-zinc-200">
                                  <FileText className="w-5 h-5" />
                                </div>
                                <span className="rounded-full bg-zinc-900/80 border border-emerald-500/20 px-2.5 py-1 text-[10px] font-bold uppercase text-emerald-300">Open</span>
                              </div>
                              <h3 className="mt-4 text-lg font-black text-white">{a.title}</h3>
                              <p className="mt-2 text-sm text-zinc-400 line-clamp-3">{a.description || 'Apply to join the Zortius team and help us build great things.'}</p>
                              <div className="mt-5 flex items-center justify-between gap-3">
                                <span className="text-xs text-zinc-400">
                                  {(a.questions || []).length} questions · ~{Math.max(5, Math.round((a.questions || []).length * 1.5))} mins
                                </span>
                                <button
                                  onClick={() => {
                                    setSelectedApplication(a);
                                    setApplicationAnswers({});
                                    navigateTo('applications', `/careers/${a.slug || a.id}`);
                                  }}
                                  className="flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-xs font-black text-zinc-950 group-hover:bg-orange-400"
                                >
                                  View & apply <ArrowRight className="w-4 h-4" />
                                </button>
                              </div>
                            </article>
                          ))}
                        </div>
                      ) : (
                        <p className="rounded-xl border border-dashed border-zinc-800 p-5 text-sm text-zinc-500">No open roles in this section yet.</p>
                      )}
                    </section>
                  );
                })}
                {!applicationSections.length && (
                  <div className="rounded-2xl border border-dashed border-zinc-800 p-10 text-center">
                    <Layers className="w-10 h-10 mx-auto text-zinc-600" />
                    <h2 className="mt-4 font-bold text-white">Applications are coming soon</h2>
                    <p className="mt-2 text-sm text-zinc-500">There are no published opportunities at the moment. Please check back later.</p>
                  </div>
                )}
                {user && (
                  <section className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-5">
                    <h3 className="font-bold text-white">Your application history</h3>
                    {applicationSubmissions.filter((x) => x.applicantUid === user.uid).length === 0 ? (
                      <p className="mt-2 text-sm text-zinc-500">You have not submitted an application yet.</p>
                    ) : (
                      <div className="mt-3 space-y-2">
                        {applicationSubmissions
                          .filter((x) => x.applicantUid === user.uid)
                          .map((x) => (
                            <div key={x.id} className="flex items-center justify-between gap-3 rounded-xl bg-zinc-950 p-3">
                              <div>
                                <p className="text-sm font-bold text-white">{x.applicationTitle}</p>
                                <p className="text-xs text-zinc-500">{new Date(x.submittedAt).toLocaleDateString('en-GB')}</p>
                              </div>
                              <span className="text-xs font-bold text-zinc-200">{x.status || 'Pending'}</span>
                            </div>
                          ))}
                      </div>
                    )}
                  </section>
                )}
              </div>
            )}
          </div>
        )}

        {/* STATIC PAGES */}
        {['about', 'faq', 'privacy', 'terms', 'account', 'contact'].includes(activeTab) && (
          <div className="max-w-4xl mx-auto py-8 space-y-6">
            <button onClick={() => navigateTo('shop', '/shop')} className="text-sm text-zinc-200 hover:text-emerald-200">
              ← Back to store
            </button>
            <section className="rounded-3xl border border-zinc-800 bg-zinc-900/60 p-8 sm:p-12">
              <span className="text-xs font-bold uppercase tracking-widest text-zinc-100">ZORTIUS · Built for focus</span>
              <h1 className="mt-3 text-3xl sm:text-4xl font-black text-white">
                {
                  {
                    about: 'About Zortius',
                    faq: 'Frequently asked questions',
                    privacy: 'Privacy policy',
                    terms: 'Terms of service',
                    account: 'Your account',
                    contact: 'Contact Zortius'
                  }[activeTab]
                }
              </h1>
              {activeTab === 'about' && (
                <div className="mt-4 space-y-4 text-zinc-300 leading-relaxed">
                  <p>
                    Zortius is a UK hardware brand. We sell the products listed in our shop — handheld systems and related hardware — with clear pricing, stock, and pre-order status. We do not sell custom PCs or workstations.
                  </p>
                  <p>
                    UK-first launch. Pre-order interest is open on selected products; full checkout arrives when manufacturing is ready. We publish schedules on the site and in Updates.
                  </p>
                  <p>
                    Follow builds and announcements on our <button type="button" onClick={() => navigateTo('socials', '/socials')} className="text-emerald-400 hover:underline">socials</button>,
                    or join <button type="button" onClick={() => navigateTo('newsletter', '/newsletter')} className="text-emerald-400 hover:underline">Updates</button>.
                    Support: {SUPPORT_EMAIL}
                  </p>
                </div>
              )}
              {activeTab === 'faq' && (
                <div className="mt-5 space-y-4 text-sm text-zinc-300">
                  <div>
                    <h3 className="font-bold text-white">How do I apply to join the team?</h3>
                    <p className="mt-1">Visit Applications, choose an open role, sign in and complete the form.</p>
                  </div>
                  <div>
                    <h3 className="font-bold text-white">Will I receive confirmation?</h3>
                    <p className="mt-1">Yes — you receive an email after submitting, and again when a decision is made.</p>
                  </div>
                  <div>
                    <h3 className="font-bold text-white">How can I contact support?</h3>
                    <p className="mt-1">Use Support in the header, or email {SUPPORT_EMAIL}.</p>
                  </div>
                  <div>
                    <h3 className="font-bold text-white">When can I buy?</h3>
                    <p className="mt-1">Join pre-order interest or the newsletter. Checkout opens when we switch Launch control to orders open.</p>
                  </div>
                  <div>
                    <h3 className="font-bold text-white">Shipping?</h3>
                    <p className="mt-1">See Shipping & returns in the footer. UK-first, tracked.</p>
                  </div>
                </div>
              )}
              {activeTab === 'privacy' && (
                <div className="mt-4 space-y-4 text-zinc-300 leading-relaxed text-sm max-w-2xl">
                  <p className="text-xs text-zinc-500">Last updated: November 2026 · Applies to zortius.com · UK-focused</p>
                  <p><strong className="text-white">1. Who we are</strong><br />
                  Zortius is a trading name operated from the United Kingdom. Contact: {SUPPORT_EMAIL}. Postal contact: {COMPANY_POSTAL}. If you form a company later, the registered details will replace this section.</p>
                  <p><strong className="text-white">2. What this policy covers</strong><br />
                  How we handle personal data when you use our website, create an account, join Updates, submit a pre-order interest, apply for roles, or contact us.</p>
                  <p><strong className="text-white">3. Data we collect</strong><br />
                  Only what we need: email address; name if you give it; account identifiers; pre-order and order details; messages you send us; newsletter preference; basic technical data needed for security and operation of the site (for example approximate device/browser information). We do not seek special category data.</p>
                  <p><strong className="text-white">4. Why we use it (lawful bases)</strong><br />
                  Contract / steps before a contract (account, orders, pre-order interest); legitimate interests (security, improving the site, answering support); consent where required (marketing emails — you can withdraw any time); legal obligation where applicable.</p>
                  <p><strong className="text-white">5. Marketing</strong><br />
                  We only send product/launch emails if you opt in. Every marketing message includes an unsubscribe link. You can also use https://zortius.com/unsubscribe</p>
                  <p><strong className="text-white">6. Age</strong><br />
                  Our services are aimed at people aged 16 or over. We do not knowingly collect personal data from children under 16. If you believe a child has registered, contact {SUPPORT_EMAIL} and we will delete the account data.</p>
                  <p><strong className="text-white">7. Sharing</strong><br />
                  We use carefully chosen infrastructure and service providers to host the site, run accounts, store data, and send email. They only process data on our instructions. We do not sell your personal data.</p>
                  <p><strong className="text-white">8. International transfers</strong><br />
                  Some providers may process data outside the UK. Where that happens, we rely on appropriate safeguards required by UK data protection law.</p>
                  <p><strong className="text-white">9. Retention</strong><br />
                  We keep account and order-related data as long as needed for the service, legal claims, and accounting. Newsletter data is kept until you unsubscribe or ask us to delete it, subject to minimal records of the opt-out.</p>
                  <p><strong className="text-white">10. Your rights (UK)</strong><br />
                  You may have rights to access, correct, delete, restrict, object, and data portability, and to withdraw consent. Contact {SUPPORT_EMAIL}. You may complain to the ICO (ico.org.uk).</p>
                  <p><strong className="text-white">11. Security</strong><br />
                  We use industry-standard measures (encrypted connections, access controls). No method is 100% secure.</p>
                  <p><strong className="text-white">12. Contact</strong><br />
                  Privacy requests: {SUPPORT_EMAIL}</p>
                </div>
              )}
              {activeTab === 'cookies' && (
                <div className="mt-4 space-y-4 text-zinc-300 leading-relaxed text-sm max-w-2xl">
                  <p className="text-xs text-zinc-500">Last updated: November 2026</p>
                  <p><strong className="text-white">Essential cookies / storage</strong><br />
                  Required for the site to work: sign-in session, security checks, basket, and your cookie consent choice.</p>
                  <p><strong className="text-white">What we do not use</strong><br />
                  No advertising cookies, no ad pixels, no session-replay or keystroke recording.</p>
                  <p><strong className="text-white">Your choice</strong><br />
                  Tap Accept essential on the banner, or clear site data in your browser anytime. Questions: {SUPPORT_EMAIL}</p>
                  <button
                    type="button"
                    className="text-emerald-400 text-xs font-semibold underline"
                    onClick={() => {
                      try {
                        localStorage.removeItem('zortius_cookie_consent');
                        localStorage.removeItem('zortius_cookie_consent_at');
                      } catch (_) {}
                      setCookieConsent('');
                      showNotification('Cookie preference cleared — banner will show again.');
                    }}
                  >
                    Reset cookie preference (show banner again)
                  </button>
                </div>
              )}
{activeTab === 'refunds' && (
                <div className="mt-4 space-y-4 text-zinc-300 leading-relaxed text-sm max-w-2xl">
                  <p className="text-xs text-zinc-500">Last updated: November 2026 · UK only</p>
                  <p><strong className="text-white">Shipping</strong><br />
                  We ship within the United Kingdom. UK shipping is based on package size set per product (envelope / box). If the basket has several items, the highest package rate is charged once. Address is collected on the payment page.</p>
                  <p><strong className="text-white">Pre-order interest</strong><br />
                  Joining a pre-order list is not a paid order. To cancel interest, contact {SUPPORT_EMAIL}.</p>
                  <p><strong className="text-white">Paid orders — faulty or not as described</strong><br />
                  Contact {SUPPORT_EMAIL} with your order details. We will arrange a fair fix, replacement, or refund. Return postage for genuine faults is covered by us as appropriate.</p>
                  <p><strong className="text-white">Change of mind</strong><br />
                  If we accept a return for change of mind, you usually pay return postage. We refund the product price after we receive the item in good condition. Original outbound shipping is only refunded if required by law or we agree otherwise. There is no separate “refund fee”.</p>
                  <p><strong className="text-white">How to request</strong><br />
                  Email {SUPPORT_EMAIL} — do not pay extra on the site to get a refund. Refunds go back to the original payment method.</p>
                  <p><strong className="text-white">Tracking</strong><br />
                  When your order ships, status is updated in Order History and we email where possible, including tracking when available.</p>
                </div>
              )}
              {activeTab === 'terms' && (
                <div className="mt-4 space-y-4 text-zinc-300 leading-relaxed text-sm max-w-2xl">
                  <p className="text-xs text-zinc-500">Last updated: November 2026 · Governing law: England and Wales</p>
                  <p><strong className="text-white">1. About these terms</strong><br />
                  These terms govern use of zortius.com. By using the site you agree to them. If you do not agree, do not use the site.</p>
                  <p><strong className="text-white">2. Who we are</strong><br />
                  Zortius is a UK trading name. Contact {SUPPORT_EMAIL}. Postal: {COMPANY_POSTAL}.</p>
                  <p><strong className="text-white">3. Eligibility</strong><br />
                  You must be 16 or older to create an account. Purchases, when enabled, must be made by someone legally able to enter the contract (typically 18+ or with a parent/guardian’s involvement where required).</p>
                  <p><strong className="text-white">4. Accounts</strong><br />
                  Keep your login details confidential. You are responsible for activity under your account. We may suspend accounts that abuse the service or break the law.</p>
                  <p><strong className="text-white">5. Products, pre-orders and UK supply</strong><br />
                  Product descriptions and prices may change. Pre-order interest is not a completed purchase until payment checkout is offered and completed. Unless we say otherwise, fulfilment is intended for the United Kingdom only.</p>
                  <p><strong className="text-white">6. Acceptable use</strong><br />
                  Do not misuse the site, attempt unauthorised access, scrape in an abusive way, upload unlawful content, or interfere with other users.</p>
                  <p><strong className="text-white">7. User content</strong><br />
                  If you post comments or forum content, you grant us a licence to display it on the service. You must not post illegal or infringing material. See /dmca for copyright notices.</p>
                  <p><strong className="text-white">8. Intellectual property</strong><br />
                  Site design, branding, and our content belong to us or our licensors. You may not copy them for commercial use without permission.</p>
                  <p><strong className="text-white">9. Liability</strong><br />
                  Nothing in these terms excludes liability that cannot be excluded under UK law (including for death or personal injury caused by negligence, or fraud). The site is provided as available; we are not liable for losses that were not reasonably foreseeable.</p>
                  <p><strong className="text-white">10. Privacy</strong><br />
                  Personal data is handled as described in our Privacy Policy and Cookies notice.</p>
                  <p><strong className="text-white">11. Changes</strong><br />
                  We may update these terms. Continued use after changes means you accept the updated terms.</p>
                  <p><strong className="text-white">12. Contact</strong><br />
                  {SUPPORT_EMAIL}</p>
                </div>
              )}
              
              {activeTab === 'account' && (
                <div className="mt-5 space-y-3">
                  <p className="text-zinc-300">{sessionUser ? `Signed in as ${user.email}` : 'Sign in to manage your account and applications.'}</p>
                  <button onClick={() => setProfileModalOpen(true)} className="rounded-xl bg-emerald-500 px-5 py-3 text-sm font-black text-zinc-950">
                    {sessionUser ? 'Account settings' : 'Sign in / create account'}
                  </button>
                </div>
              )}
              {activeTab === 'contact' && (
                <div className="mt-5 space-y-3">
                  <p className="text-zinc-300">For help with orders, accounts or applications, contact our support team.</p>
                  <a className="text-zinc-200 underline" href={`mailto:${SUPPORT_EMAIL}`}>
                    {SUPPORT_EMAIL}
                  </a>
                  <div>
                    <button onClick={() => setContactModalOpen(true)} className="rounded-xl bg-emerald-500 px-5 py-3 text-sm font-black text-zinc-950">
                      Open contact form
                    </button>
                  </div>
                </div>
              )}
            </section>
          </div>
        )}

        {/* SHOP CATALOG */}
        
        {/* ========== HOME (Apple-style) ========== */}
        {activeTab === 'home' && (
          <div className="space-y-16 sm:space-y-24 -mt-2">
            {/* —— 2027 New Year —— */}
            <section className="relative overflow-hidden rounded-3xl border border-emerald-500/30 bg-gradient-to-b from-zinc-950 via-zinc-900 to-zinc-950 px-4 py-16 sm:py-24 text-center min-h-[420px] sm:min-h-[480px]">
              <style>{`
                @keyframes zny-burst {
                  0% { transform: translate(0, 0) scale(0.2); opacity: 1; }
                  40% { opacity: 1; }
                  100% { transform: translate(var(--tx), var(--ty)) scale(1.1); opacity: 0; }
                }
                @keyframes zny-burst2 {
                  0% { transform: translate(0, 0) scale(0.15); opacity: 1; }
                  50% { opacity: 0.9; }
                  100% { transform: translate(var(--tx), var(--ty)) scale(1.3); opacity: 0; }
                }
                @keyframes zny-rocket {
                  0% { transform: translateY(80px); opacity: 0; }
                  15% { opacity: 1; }
                  70% { opacity: 1; }
                  100% { transform: translateY(-120px); opacity: 0; }
                }
                @keyframes zny-glow {
                  0%, 100% { opacity: 0.35; }
                  50% { opacity: 1; }
                }
                @keyframes zny-rise {
                  0% { transform: translateY(24px); opacity: 0; }
                  100% { transform: translateY(0); opacity: 1; }
                }
                @keyframes zny-twinkle {
                  0%, 100% { opacity: 0.2; transform: scale(0.8); }
                  50% { opacity: 1; transform: scale(1.2); }
                }
                .zny-spark {
                  position: absolute;
                  width: 5px; height: 5px;
                  border-radius: 9999px;
                  animation: zny-burst 2s ease-out infinite;
                  box-shadow: 0 0 10px 2px currentColor;
                }
                .zny-spark-lg {
                  position: absolute;
                  width: 8px; height: 8px;
                  border-radius: 9999px;
                  animation: zny-burst2 2.4s ease-out infinite;
                  box-shadow: 0 0 16px 4px currentColor;
                }
                .zny-rocket {
                  position: absolute;
                  width: 3px; height: 14px;
                  border-radius: 2px;
                  animation: zny-rocket 2.2s ease-in infinite;
                  box-shadow: 0 0 12px 2px currentColor;
                }
                .zny-star {
                  position: absolute;
                  width: 3px; height: 3px;
                  border-radius: 9999px;
                  background: #fff;
                  animation: zny-twinkle 1.6s ease-in-out infinite;
                }
              `}</style>
              <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
                {/* Background stars */}
                {[
                  ['8%', '12%', '0s'], ['15%', '55%', '0.4s'], ['25%', '8%', '0.8s'],
                  ['35%', '70%', '0.2s'], ['48%', '18%', '1s'], ['58%', '62%', '0.6s'],
                  ['68%', '10%', '0.3s'], ['75%', '50%', '0.9s'], ['88%', '22%', '0.1s'],
                  ['92%', '68%', '0.7s'], ['5%', '40%', '1.1s'], ['42%', '45%', '0.5s'],
                ].map((s, i) => (
                  <span key={'st'+i} className="zny-star" style={{ left: s[0], top: s[1], animationDelay: s[2] }} />
                ))}
                {/* Rockets going up */}
                {[
                  { l: '18%', c: '#34d399', d: '0s' },
                  { l: '35%', c: '#fb923c', d: '0.7s' },
                  { l: '52%', c: '#fbbf24', d: '0.3s' },
                  { l: '68%', c: '#34d399', d: '1.1s' },
                  { l: '82%', c: '#f97316', d: '0.5s' },
                ].map((r, i) => (
                  <span
                    key={'rk'+i}
                    className="zny-rocket"
                    style={{ left: r.l, bottom: '8%', background: r.c, color: r.c, animationDelay: r.d }}
                  />
                ))}
                {/* Firework bursts */}
                {[
                  { l: '10%', t: '16%', c: '#34d399', tx: '-55px', ty: '-75px', d: '0s', cls: 'zny-spark' },
                  { l: '10%', t: '16%', c: '#6ee7b7', tx: '45px', ty: '-70px', d: '0.05s', cls: 'zny-spark' },
                  { l: '10%', t: '16%', c: '#a7f3d0', tx: '-30px', ty: '-95px', d: '0.1s', cls: 'zny-spark' },
                  { l: '10%', t: '16%', c: '#34d399', tx: '60px', ty: '-40px', d: '0.15s', cls: 'zny-spark' },
                  { l: '10%', t: '16%', c: '#059669', tx: '0px', ty: '-110px', d: '0s', cls: 'zny-spark-lg' },
                  { l: '28%', t: '22%', c: '#fb923c', tx: '-50px', ty: '-80px', d: '0.4s', cls: 'zny-spark' },
                  { l: '28%', t: '22%', c: '#fdba74', tx: '55px', ty: '-75px', d: '0.45s', cls: 'zny-spark' },
                  { l: '28%', t: '22%', c: '#f97316', tx: '-20px', ty: '-100px', d: '0.5s', cls: 'zny-spark' },
                  { l: '28%', t: '22%', c: '#ea580c', tx: '40px', ty: '-50px', d: '0.35s', cls: 'zny-spark-lg' },
                  { l: '50%', t: '12%', c: '#fbbf24', tx: '-60px', ty: '-70px', d: '0.2s', cls: 'zny-spark' },
                  { l: '50%', t: '12%', c: '#fde68a', tx: '50px', ty: '-85px', d: '0.25s', cls: 'zny-spark' },
                  { l: '50%', t: '12%', c: '#f59e0b', tx: '0px', ty: '-105px', d: '0.3s', cls: 'zny-spark-lg' },
                  { l: '50%', t: '12%', c: '#fbbf24', tx: '70px', ty: '-40px', d: '0.22s', cls: 'zny-spark' },
                  { l: '50%', t: '12%', c: '#fef3c7', tx: '-45px', ty: '-55px', d: '0.28s', cls: 'zny-spark' },
                  { l: '72%', t: '18%', c: '#34d399', tx: '-55px', ty: '-80px', d: '0.55s', cls: 'zny-spark' },
                  { l: '72%', t: '18%', c: '#6ee7b7', tx: '50px', ty: '-70px', d: '0.6s', cls: 'zny-spark' },
                  { l: '72%', t: '18%', c: '#fb923c', tx: '20px', ty: '-100px', d: '0.65s', cls: 'zny-spark' },
                  { l: '72%', t: '18%', c: '#34d399', tx: '-40px', ty: '-45px', d: '0.5s', cls: 'zny-spark-lg' },
                  { l: '88%', t: '28%', c: '#f97316', tx: '-50px', ty: '-75px', d: '0.8s', cls: 'zny-spark' },
                  { l: '88%', t: '28%', c: '#fb923c', tx: '35px', ty: '-90px', d: '0.85s', cls: 'zny-spark' },
                  { l: '88%', t: '28%', c: '#fbbf24', tx: '0px', ty: '-110px', d: '0.9s', cls: 'zny-spark-lg' },
                  { l: '18%', t: '38%', c: '#a7f3d0', tx: '-40px', ty: '-60px', d: '1s', cls: 'zny-spark' },
                  { l: '18%', t: '38%', c: '#34d399', tx: '45px', ty: '-55px', d: '1.05s', cls: 'zny-spark' },
                  { l: '40%', t: '32%', c: '#fb923c', tx: '-35px', ty: '-70px', d: '1.2s', cls: 'zny-spark' },
                  { l: '40%', t: '32%', c: '#fbbf24', tx: '50px', ty: '-65px', d: '1.25s', cls: 'zny-spark' },
                  { l: '60%', t: '35%', c: '#34d399', tx: '-55px', ty: '-50px', d: '0.15s', cls: 'zny-spark' },
                  { l: '60%', t: '35%', c: '#6ee7b7', tx: '40px', ty: '-85px', d: '0.2s', cls: 'zny-spark-lg' },
                  { l: '80%', t: '42%', c: '#fde68a', tx: '-40px', ty: '-60px', d: '0.7s', cls: 'zny-spark' },
                  { l: '80%', t: '42%', c: '#fb923c', tx: '30px', ty: '-75px', d: '0.75s', cls: 'zny-spark' },
                  { l: '35%', t: '48%', c: '#34d399', tx: '25px', ty: '-50px', d: '1.4s', cls: 'zny-spark' },
                  { l: '55%', t: '50%', c: '#fb923c', tx: '-30px', ty: '-55px', d: '1.5s', cls: 'zny-spark' },
                  { l: '45%', t: '20%', c: '#ffffff', tx: '15px', ty: '-90px', d: '0.9s', cls: 'zny-spark' },
                  { l: '65%', t: '24%', c: '#ffffff', tx: '-25px', ty: '-80px', d: '1.1s', cls: 'zny-spark' },
                ].map((s, i) => (
                  <span
                    key={'fw'+i}
                    className={s.cls}
                    style={{
                      left: s.l,
                      top: s.t,
                      color: s.c,
                      background: s.c,
                      ['--tx']: s.tx,
                      ['--ty']: s.ty,
                      animationDelay: s.d,
                    }}
                  />
                ))}
                <div className="absolute inset-x-0 top-0 h-40 bg-gradient-to-b from-emerald-500/15 via-orange-400/5 to-transparent" style={{ animation: 'zny-glow 2.5s ease-in-out infinite' }} />
                <div className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-zinc-950 to-transparent" />
              </div>
              <div className="relative z-10 space-y-4" style={{ animation: 'zny-rise 0.8s ease-out' }}>
                <p className="text-[11px] sm:text-xs font-bold tracking-[0.25em] uppercase text-orange-400">
                  Happy New Year
                </p>
                <h1 className="text-6xl sm:text-8xl md:text-9xl font-black tracking-tighter text-transparent bg-clip-text bg-gradient-to-b from-white via-emerald-100 to-emerald-400 drop-shadow-[0_0_40px_rgba(52,211,153,0.35)]">
                  2027
                </h1>
                <p className="text-sm sm:text-base text-zinc-300 max-w-lg mx-auto leading-relaxed">
                  New year. New builds. Quiet performance for the year ahead — with a limited New Year offer on the shop.
                </p>
                <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                  <span className="inline-flex items-center gap-2 rounded-full border border-orange-400/40 bg-orange-400/10 px-4 py-1.5 text-xs font-bold text-orange-300">
                    New Year sale · limited time
                  </span>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-3 pt-4">
                  <button
                    type="button"
                    onClick={() => navigateTo('shop', '/shop')}
                    className="px-6 py-3 rounded-xl bg-emerald-500 text-zinc-950 text-sm font-black hover:bg-emerald-400 transition shadow-[0_0_24px_rgba(52,211,153,0.35)]"
                  >
                    Shop New Year deals
                  </button>
                  <button
                    type="button"
                    onClick={() => navigateTo('careers', '/careers')}
                    className="px-6 py-3 rounded-xl border border-zinc-600 text-zinc-200 text-sm font-bold hover:border-zinc-400 transition"
                  >
                    Join the team
                  </button>
                </div>
                <p className="text-[10px] text-zinc-500 pt-2">
                  UK store · See shop for live stock and prices
                </p>
              </div>
            </section>

            {storeSettings.hiringOpen && (
              <div className="rounded-2xl border border-emerald-500/25 bg-zinc-900/80 px-4 py-3 sm:px-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-bold text-emerald-300">We&apos;re hiring</p>
                  <p className="text-xs text-zinc-400">
                    {openJobApplications().length > 0
                      ? `${openJobApplications().length} open role${openJobApplications().length === 1 ? '' : 's'} — apply on the website.`
                      : 'Join the team — view roles on Careers.'}
                  </p>
                </div>
                <button type="button" onClick={() => navigateTo('applications', '/careers')} className="px-4 py-2 rounded-full bg-white text-zinc-950 text-xs font-bold shrink-0">
                  View careers
                </button>
              </div>
            )}

            {/* Trust strip */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              {[
                { t: 'UK fulfilment', s: 'Dispatch from the UK' },
                { t: 'Secure checkout', s: 'Card payments via Stripe' },
                { t: 'Order updates', s: 'Email when status changes' },
                { t: 'Human support', s: 'help@zortius.com' },
              ].map((x) => (
                <div key={x.t} className="rounded-2xl border border-zinc-800/80 bg-zinc-900/40 px-3 py-3 sm:px-4">
                  <p className="text-xs font-bold text-white">{x.t}</p>
                  <p className="text-[11px] text-zinc-500 mt-0.5">{x.s}</p>
                </div>
              ))}
            </div>

            {/* Hero — Apple-style featured pre-orders */}
            <section className="space-y-6">
              {(() => {
                const featuredOpen = products.filter((p) => {
                  const av = getProductAvailability(p);
                  return av.showInShop && (av.mode === 'preorder_open' || av.mode === 'preorder_buy' || av.mode === 'preorder_scheduled');
                });
                const spotlight = featuredOpen[0];
                if (spotlight) {
                  const av = getProductAvailability(spotlight);
                  return (
                    <div className="relative overflow-hidden rounded-[2rem] sm:rounded-[2.5rem] border border-zinc-800 bg-zinc-950">
                      <div className="grid lg:grid-cols-2 gap-0 items-center min-h-[420px] sm:min-h-[480px]">
                        <div className="relative order-2 lg:order-1 p-8 sm:p-12 lg:p-16 text-left">
                          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-zinc-500 mb-3">
                            {av.mode === 'preorder_open' ? 'Pre-order open' : 'Coming soon'}
                          </p>
                          <h1 className="text-3xl sm:text-5xl font-semibold tracking-tight text-white leading-tight">
                            {spotlight.name}
                          </h1>
                          <p className="mt-4 text-sm sm:text-base text-zinc-400 max-w-md leading-relaxed">
                            {av.label}
                            {spotlight.description ? ` — ${String(spotlight.description).slice(0, 120)}${String(spotlight.description).length > 120 ? '…' : ''}` : ''}
                          </p>
                          <p className="mt-3 text-lg font-semibold text-white">
                            From £{Number(spotlight.price).toLocaleString('en-GB')}
                          </p>
                          <div className="mt-8 flex flex-wrap gap-3">
                            <button
                              type="button"
                              onClick={() => openProduct(spotlight)}
                              className="px-8 py-3.5 rounded-full bg-emerald-400 hover:bg-emerald-300 text-zinc-950 font-semibold text-sm transition"
                            >
                              {av.mode === 'preorder_open' ? 'Pre-order' : 'View details'}
                            </button>
                            <button
                              type="button"
                              onClick={() => navigateTo('shop', '/shop')}
                              className="px-8 py-3.5 rounded-full border border-zinc-700 text-white text-sm font-semibold hover:bg-zinc-900 transition"
                            >
                              Browse all
                            </button>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => openProduct(spotlight)}
                          className="order-1 lg:order-2 relative aspect-[4/3] lg:aspect-auto lg:h-full min-h-[240px] bg-zinc-900 overflow-hidden cursor-pointer group"
                        >
                          <img
                            src={spotlight.image}
                            alt={spotlight.name}
                            className="w-full h-full object-cover group-hover:scale-[1.03] transition duration-700"
                          />
                          <span className={`absolute top-4 left-4 px-3 py-1 rounded-full text-[11px] font-bold ${
                            av.mode === 'preorder_open' ? 'bg-emerald-500 text-white' : 'bg-emerald-500 text-white'
                          }`}>
                            {av.badge}
                          </span>
                        </button>
                      </div>
                      {featuredOpen.length > 1 && (
                        <div className="border-t border-zinc-800 px-4 sm:px-8 py-4 flex gap-3 overflow-x-auto">
                          {featuredOpen.slice(0, 6).map((p) => {
                            const a = getProductAvailability(p);
                            return (
                              <button
                                key={p.id}
                                type="button"
                                onClick={() => openProduct(p)}
                                className={`flex-shrink-0 flex items-center gap-3 rounded-2xl border px-3 py-2 text-left transition ${
                                  p.id === spotlight.id ? 'border-emerald-500/50 bg-zinc-900' : 'border-zinc-800 hover:border-zinc-600 bg-zinc-950'
                                }`}
                              >
                                <img src={p.image} alt="" className="w-12 h-12 rounded-xl object-cover bg-zinc-900" />
                                <div className="min-w-0">
                                  <p className="text-xs font-semibold text-white truncate max-w-[8rem]">{p.name}</p>
                                  <p className="text-[10px] text-zinc-500">{a.badge}</p>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                }
                // Default brand hero when no pre-order is open/scheduled
                return (
                  <div className="relative overflow-hidden rounded-[2rem] sm:rounded-[2.5rem] border border-zinc-800 bg-zinc-950 px-6 py-20 sm:px-14 sm:py-28 text-center">
                    <div className="absolute inset-0 bg-[radial-gradient(ellipse_70%_50%_at_50%_0%,_rgba(56,189,248,0.12),_transparent_55%)]" />
                    <div className="relative max-w-3xl mx-auto">
                      <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-zinc-500 mb-4">Zortius</p>
                      <h1 className="text-4xl sm:text-6xl font-semibold tracking-tight text-white leading-[1.05]">
                        Hardware with nothing to hide.
                      </h1>
                      <p className="mt-6 text-base sm:text-lg text-zinc-400 max-w-xl mx-auto leading-relaxed">
                        Products in the catalog only — clear pricing, pre-orders, and status. Honest listings.
                      </p>
                      <div className="mt-10 flex flex-col sm:flex-row items-center justify-center gap-3">
                        <button type="button" onClick={() => navigateTo('shop', '/shop')} className="w-full sm:w-auto px-9 py-3.5 rounded-full bg-emerald-400 hover:bg-emerald-300 text-zinc-950 font-semibold text-sm transition">
                          Browse collection
                        </button>
                        <button type="button" onClick={() => navigateTo('compare', '/compare')} className="w-full sm:w-auto px-9 py-3.5 rounded-full border border-zinc-700 text-white font-semibold text-sm hover:bg-zinc-900 transition">
                          Compare systems
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })()}
            </section>

            {/* Feature strip */}
            <section className="grid sm:grid-cols-3 gap-px bg-zinc-800/50 rounded-2xl overflow-hidden border border-zinc-800">
              {[
                { t: 'Quiet power', d: 'Systems tuned for long renders and compiles — not RGB theater.' },
                { t: 'Clear specs', d: 'What you read is what ships. No inflated marketing rows.' },
                { t: 'Real support', d: 'Chat, tickets, and humans — not a dead FAQ wall.' },
              ].map((f) => (
                <div key={f.t} className="bg-zinc-950 p-6 sm:p-8">
                  <h3 className="text-sm font-semibold text-white tracking-tight">{f.t}</h3>
                  <p className="text-xs text-zinc-500 mt-2 leading-relaxed">{f.d}</p>
                </div>
              ))}
            </section>

            <section className="text-center py-6">
              <p className="text-[11px] uppercase tracking-[0.2em] text-zinc-600 mb-3">Designed for</p>
              <p className="text-sm text-zinc-400 max-w-lg mx-auto">Studios · Research labs · Engineering teams · Independent creators</p>
            </section>

            
            <section className="flex flex-wrap items-center justify-center gap-x-8 gap-y-3 text-[11px] sm:text-xs text-zinc-500 tracking-wide">
              <span>Secure accounts</span>
              <span className="hidden sm:inline text-slate-700">·</span>
              <span>GBP pricing</span>
              <span className="hidden sm:inline text-slate-700">·</span>
              <span>Pre-order interest open</span>
              <span className="hidden sm:inline text-slate-700">·</span>
              <span>UK support</span>
            </section>

            
                        <section className="rounded-3xl border border-zinc-800 bg-zinc-900/50 p-8 sm:p-12">
              <div className="grid md:grid-cols-2 gap-10 items-center">
                <div>
                  <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-zinc-500">Stay in the loop</p>
                  <h2 className="text-3xl sm:text-4xl font-semibold text-white tracking-tight mt-3 leading-tight">Be first when orders open.</h2>
                  <p className="text-sm text-zinc-400 mt-4 leading-relaxed max-w-md">
                    Launch windows, hardware notes, and careers — occasional emails, no noise. If nothing arrives, check junk once and mark us as safe.
                  </p>
                  <ul className="mt-6 space-y-2 text-xs text-zinc-500">
                    <li className="flex gap-2"><span className="text-white">✓</span> Pre-order open alerts</li>
                    <li className="flex gap-2"><span className="text-white">✓</span> New system announcements</li>
                    <li className="flex gap-2"><span className="text-white">✓</span> Unsubscribe any time</li>
                  </ul>
                </div>
                <form onSubmit={handleNewsletterSignup} className="rounded-2xl border border-zinc-800 bg-zinc-950 p-6 space-y-4">
                  <label className="block text-xs font-medium text-zinc-400">Email address</label>
                  <input
                    type="email"
                    required
                    value={newsletterEmail}
                    onChange={(e) => setNewsletterEmail(e.target.value)}
                    placeholder="name@company.com"
                    className="w-full bg-zinc-900 border border-zinc-700 rounded-xl px-4 py-3.5 text-sm text-white placeholder:text-zinc-600 outline-none focus:border-zinc-400 transition"
                  />
                  <button
                    type="submit"
                    disabled={newsletterBusy}
                    className="w-full py-3.5 rounded-xl bg-white hover:bg-zinc-200 text-zinc-950 font-semibold text-sm transition disabled:opacity-50"
                  >
                    {newsletterBusy ? 'Submitting…' : 'Subscribe'}
                  </button>
                  <p className="text-[10px] text-zinc-600 leading-relaxed">By subscribing you agree to receive product updates from Zortius. We never sell your address.</p>
                </form>
              </div>
            </section>

<section className="space-y-6">
              <div className="flex items-end justify-between gap-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-widest text-zinc-100/90">Collection</p>
                  <h2 className="text-2xl sm:text-3xl font-semibold text-white tracking-tight mt-1">Featured systems</h2>
                </div>
                <button type="button" onClick={() => navigateTo('shop', '/shop')} className="text-xs font-semibold text-zinc-100 hover:text-zinc-200">View all →</button>
              </div>
              <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {visibleProducts().slice(0, 4).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => openProduct(p)}
                    className="group text-left rounded-2xl border border-zinc-800 bg-zinc-900/50 overflow-hidden hover:border-zinc-600 transition"
                  >
                    <div className="aspect-[4/3] bg-zinc-950 overflow-hidden relative">
                      <img src={p.image} alt={p.name} className="w-full h-full object-cover group-hover:scale-105 transition duration-500" />
                      {getProductAvailability(p).badge && (
                        <span className="absolute top-2 left-2 px-2 py-0.5 rounded-md text-[10px] font-bold bg-black/70 text-white">{getProductAvailability(p).badge}</span>
                      )}
                    </div>
                    <div className="p-4">
                      <p className="text-[10px] text-zinc-500 uppercase tracking-wide">{p.category}</p>
                      <h3 className="text-sm font-bold text-white mt-1 group-hover:text-zinc-200 transition">{p.name}</h3>
                      <p className="text-zinc-100 font-semibold text-sm mt-2">
                      {(() => {
                        const now = effectiveProductPrice(p);
                        const was = Number(p.price) || 0;
                        if (now < was - 0.001) {
                          return (
                            <>
                              <span className="text-zinc-500 line-through mr-2 text-xs">£{was.toLocaleString('en-GB')}</span>
                              <span className="text-orange-400">£{now.toLocaleString('en-GB')}</span>
                            </>
                          );
                        }
                        return <>£{was.toLocaleString('en-GB')}</>;
                      })()}
                    </p>
                    </div>
                  </button>
                ))}
              </div>
            </section>

            {/* Pre-order strip */}
            <section className="rounded-[1.5rem] border border-zinc-700 bg-zinc-900/50 px-6 py-8 sm:px-10 flex flex-col lg:flex-row lg:items-center gap-6">
              <div className="flex-1">
                <h2 className="text-xl sm:text-2xl font-semibold text-white tracking-tight">Pre-order interest</h2>
                <p className="mt-2 text-sm sm:text-base text-zinc-400 leading-relaxed">We are not processing payments yet. Register your interest and we will notify you when pre-orders open.</p>
              </div>
              <form onSubmit={(e) => { e.preventDefault(); handlePreorder(null); }} className="flex flex-col sm:flex-row gap-2 w-full lg:w-auto lg:min-w-0 lg:max-w-md w-full">
                <input type="email" required value={waitlistEmail} onChange={(e) => setWaitlistEmail(e.target.value)} placeholder="Email address" className="flex-1 rounded-full bg-zinc-950 border border-zinc-700 px-5 py-3 text-sm text-white outline-none focus:border-emerald-500" />
                <button type="submit" disabled={waitlistSubmitting} className="rounded-full bg-white text-zinc-950 font-semibold text-sm px-6 py-3 hover:bg-slate-100 disabled:opacity-60 whitespace-nowrap">
                  {waitlistSubmitting ? 'Saving…' : 'Notify me'}
                </button>
              </form>
            </section>

            {/* Featured */}
            <section>
              <div className="flex items-end justify-between mb-6 sm:mb-8 px-1">
                <div>
                  <h2 className="text-2xl sm:text-3xl font-semibold text-white tracking-tight">Featured</h2>
                  <p className="text-sm text-zinc-400 mt-1">A closer look at the lineup.</p>
                </div>
                <button type="button" onClick={() => navigateTo('shop', '/shop')} className="text-sm font-medium text-zinc-100 hover:text-zinc-200">View all →</button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
                {visibleProducts().slice(0, 4).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => openProduct(p)}
                    className="group text-left rounded-[1.5rem] border border-white/5 bg-zinc-900/80 overflow-hidden hover:border-white/15 transition-all"
                  >
                    <div className="aspect-[16/10] bg-zinc-950 overflow-hidden">
                      <img src={p.image} alt={p.name} className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-700" />
                    </div>
                    <div className="p-5 sm:p-6">
                      <p className="text-xs font-medium text-zinc-500 uppercase tracking-wider">{p.category}</p>
                      <h3 className="mt-1 text-lg sm:text-xl font-semibold text-white tracking-tight">{p.name}</h3>
                      <p className="mt-2 text-sm text-zinc-400 line-clamp-2">{p.description}</p>
                      <p className="mt-4 text-base font-medium text-white">From £{Number(p.price).toLocaleString('en-GB', { minimumFractionDigits: 0 })}</p>
                    </div>
                  </button>
                ))}
              </div>
            </section>

            {/* Values strip */}
            <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {[
                { t: 'Precision build', d: 'Materials and thermal design tuned for sustained professional workloads.' },
                { t: 'Clear pricing', d: 'Transparent GBP pricing. Pre-order interest now — checkout when we launch.' },
                { t: 'Human support', d: 'Real engineers on the other side of Support when you need them.' },
              ].map((x) => (
                <div key={x.t} className="rounded-2xl border border-white/5 bg-zinc-900/50 p-6">
                  <h3 className="text-base font-semibold text-white">{x.t}</h3>
                  <p className="mt-2 text-sm text-zinc-400 leading-relaxed">{x.d}</p>
                </div>
              ))}
            </section>
          </div>
        )}


        {activeTab === 'shop' && !selectedProduct && (
          <div className="space-y-8">
            <div className="relative rounded-3xl bg-gradient-to-br from-slate-900 via-slate-900 to-zinc-950 p-8 sm:p-12 border border-zinc-800 overflow-hidden shadow-2xl">
              <div className="relative z-10 max-w-2xl">
                <span className={`inline-flex items-center gap-2 px-3 py-1 rounded-full border text-xs font-semibold mb-4 ${storeSettings.takingOrders ? 'bg-zinc-900/80 border-emerald-500/30 text-emerald-300' : 'bg-orange-500/10 border-orange-500/30 text-orange-200'}`}>
                  <Zap className="w-3.5 h-3.5" /> {storeSettings.statusLabel}
                </span>
                <p className="text-xs text-zinc-400 mb-4 max-w-md">{storeSettings.announcement}</p>
                <h1 className="text-3xl sm:text-5xl font-black text-white tracking-tight leading-tight">Designed for focus.</h1>
                <p className="mt-4 text-sm sm:text-base text-zinc-300 leading-relaxed max-w-xl">
                  Handheld systems and hardware from Zortius. Only products listed in the shop are available — no custom PCs or workstations.
                </p>
                <div className="mt-6 flex flex-wrap gap-3">
                  <button type="button" onClick={() => { const el = document.getElementById('catalog-grid'); if (el) el.scrollIntoView({ behavior: 'smooth' }); }} className="px-5 py-3 rounded-xl bg-white hover:bg-zinc-200 text-zinc-950 font-bold text-sm">Shop</button>
                  <button type="button" onClick={() => setAiDrawerOpen(true)} className="px-5 py-3 rounded-xl border border-zinc-600 bg-zinc-800 hover:bg-zinc-800 text-zinc-200 font-bold text-sm flex items-center gap-2"><Bot className="w-4 h-4" /> Ask support</button>
                </div>
              </div>
            </div>

            
            <div className="rounded-2xl border border-zinc-600 bg-gradient-to-r from-slate-900 via-slate-900 to-zinc-950 px-4 py-4 sm:px-6 sm:py-5">
              <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-bold text-white">Pre-order interest — get notified at launch</p>
                  <p className="text-xs text-zinc-300 mt-1 leading-relaxed">Payments are not open yet. Join the pre-order list and we will email you when you can complete a purchase.</p>
                </div>
                <form onSubmit={(e) => { e.preventDefault(); handlePreorder(null); }} className="flex flex-col sm:flex-row gap-2 w-full sm:w-auto sm:min-w-0 w-full sm:max-w-sm">
                  <input
                    type="email"
                    required
                    value={waitlistEmail}
                    onChange={(e) => setWaitlistEmail(e.target.value)}
                    placeholder="you@email.com"
                    className="flex-1 bg-zinc-950 border border-zinc-700 rounded-xl px-4 py-2.5 text-sm text-white outline-none focus:border-emerald-500"
                  />
                  <button
                    type="submit"
                    disabled={waitlistSubmitting}
                    className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-orange-400 disabled:opacity-60 text-zinc-950 font-bold text-sm whitespace-nowrap"
                  >
                    {waitlistSubmitting ? 'Saving…' : 'Join pre-order list'}
                  </button>
                </form>
              </div>
            </div>

            <div className="space-y-4 bg-zinc-900/60 p-4 rounded-2xl border border-zinc-800">
              <div className="flex flex-wrap gap-2">
                {['All', ...(Array.isArray(productCategories) ? productCategories : [])].map((cat) => (
                  <button
                    key={cat}
                    onClick={() => setSelectedCategory(cat)}
                    className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                      selectedCategory === cat ? 'bg-white text-zinc-950 shadow-md' : 'bg-zinc-950 text-zinc-400 hover:text-white border border-zinc-800'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
              <div className="relative w-full">
                <Search className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Search catalog items, specs..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl pl-10 pr-4 py-2.5 text-sm text-white focus:outline-none focus:border-emerald-500"
                />
              </div>
              <select
                value={shopSort}
                onChange={(e) => setShopSort(e.target.value)}
                className="bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-xs text-zinc-200 focus:outline-none focus:border-emerald-500"
                aria-label="Sort products"
              >
                <option value="featured">Sort: Featured</option>
                <option value="price-asc">Price: Low → High</option>
                <option value="price-desc">Price: High → Low</option>
                <option value="name">Name A–Z</option>
              </select>
            </div>
            <p className="text-[11px] text-zinc-500">{filteredProducts.length} item{filteredProducts.length === 1 ? '' : 's'}</p>

            {recentlyViewed.length > 0 && !searchQuery && (
              <div className="space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">Recently viewed</p>
                <div className="flex gap-2 overflow-x-auto pb-1">
                  {recentlyViewed.map((r) => {
                    const p = products.find((x) => x.id === r.id);
                    if (!p) return null;
                    return (
                      <button key={r.id} type="button" onClick={() => openProduct(p)} className="shrink-0 w-28 text-left rounded-xl border border-zinc-800 bg-zinc-900/50 overflow-hidden hover:border-zinc-600">
                        <div className="aspect-video bg-zinc-950">
                          {r.image ? <img src={r.image} alt="" className="w-full h-full object-cover opacity-90" /> : null}
                        </div>
                        <p className="p-2 text-[10px] text-zinc-300 line-clamp-2">{r.name}</p>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {filteredProducts.length === 0 && (
              <div className="rounded-2xl border border-zinc-800 bg-zinc-900/40 p-10 text-center space-y-3">
                <p className="text-lg font-semibold text-white">Nothing listed right now</p>
                <p className="text-sm text-zinc-400">Pre-order windows and products appear here when published.</p>
                <div className="flex flex-wrap gap-2 justify-center pt-2">
                  <button type="button" onClick={() => navigateTo('newsletter', '/newsletter')} className="px-4 py-2 rounded-full bg-emerald-400 text-zinc-950 text-xs font-bold">Updates</button>
                  <button type="button" onClick={() => navigateTo('socials', '/socials')} className="px-4 py-2 rounded-full border border-zinc-700 text-xs text-white font-semibold">Socials</button>
                </div>
              </div>
            )}
            <div id="catalog-grid" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {filteredProducts.map((product) => (
                <div
                  key={product.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => openProduct(product)}
                  onKeyDown={(e) => { if (e.key === 'Enter') openProduct(product); }}
                  className="group bg-zinc-900/70 hover:bg-zinc-900 border border-white/5 hover:border-zinc-600 rounded-[1.25rem] overflow-hidden transition-all duration-300 shadow-xl flex flex-col justify-between cursor-pointer"
                >
                  <div>
                    <div
                      className="relative aspect-video overflow-hidden bg-zinc-950 cursor-pointer"
                      onClick={() => openProduct(product)}
                    >
                      <img src={product.image} alt={product.name} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500 opacity-90" />
                      <span className="absolute top-3 right-3 px-2.5 py-1 bg-zinc-950/80 backdrop-blur-md rounded-lg text-[10px] font-bold text-zinc-100 border border-zinc-800">
                        {renderSafe(product.category)}
                      </span>
                      {(() => {
                        const av = getProductAvailability(product);
                        const st = getAvailableStock(product);
                        let label = av.badge;
                        let color =
                          av.mode === 'preorder_open' ? 'bg-emerald-500/90 text-white' :
                          av.mode === 'preorder_scheduled' ? 'bg-emerald-500/90 text-white' :
                          av.mode === 'preorder_closed' ? 'bg-zinc-600 text-zinc-200' :
                          av.mode === 'retail_open' ? 'bg-white text-zinc-950' :
                          av.mode === 'sold_out' ? 'bg-rose-500/90 text-white' :
                          'bg-zinc-800 text-zinc-300';
                        if (av.mode === 'sold_out' || st === 0) {
                          label = 'Sold out';
                          color = 'bg-rose-500/90 text-white';
                        } else if (st !== null && st <= 3) {
                          label = `Only ${st} left`;
                          color = 'bg-orange-400 text-zinc-950';
                        }
                        if (!label) return null;
                        return (
                          <span className={`absolute top-3 left-3 px-2.5 py-1 rounded-lg text-[10px] font-bold ${color}`}>
                            {label}
                          </span>
                        );
                      })()}
                    </div>
                    <div className="p-6 space-y-3">
                      <div className="flex items-center gap-1.5 text-orange-400 text-xs">
                        {(() => {
                          const list = reviews[product.id] || [];
                          const n = list.length;
                          if (!n) return <span className="text-zinc-500 font-medium">Reviews (N/A)</span>;
                          const avg = list.reduce((s, r) => s + (Number(r.rating) || 0), 0) / n;
                          return (
                            <>
                              <Star className="w-4 h-4 fill-current" />
                              <span className="font-bold text-white">{avg.toFixed(1)}</span>
                              <span className="text-zinc-500">({n})</span>
                            </>
                          );
                        })()}
                      </div>
                      <h3
                        onClick={() => openProduct(product)}
                        className="text-lg font-bold text-white group-hover:text-zinc-100 transition-colors cursor-pointer line-clamp-1"
                      >
                        {renderSafe(product.name)}
                      </h3>
                      <p className="text-xs text-zinc-400 line-clamp-2 leading-relaxed">{renderSafe(product.description)}</p>
                    </div>
                  </div>
                  <div className="p-6 pt-0 space-y-4">
                    <div className="flex items-center justify-between border-t border-zinc-800 pt-4">
                      <div>
                        <span className="text-[10px] text-zinc-500 block uppercase tracking-wider font-semibold">Unit Price</span>
                        <span className="text-xl font-black text-white">£{Number(product.price).toLocaleString('en-GB', { minimumFractionDigits: 2 })}</span>
                      </div>
                      <button
                        onClick={(e) => {
                        e.stopPropagation();
                        if (product.options?.colors?.length) setSelectedColor((() => { const cols = product.options?.colors || []; const first = cols.find((col) => !colorIsSoldOut(col, product)) || cols[0]; return typeof first === 'string' ? first : (first?.label || 'Standard'); })());
                          addToCart(product);
                        }}
                        className="px-4 py-2.5 rounded-xl bg-white hover:bg-zinc-200 text-zinc-950 font-bold text-xs transition-all flex items-center gap-1.5 cursor-pointer"
                      >
                        <ShoppingCart className="w-4 h-4" /> Add
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* PRODUCT DETAIL */}
        {activeTab === 'shop' && selectedProduct && (
          <div className="space-y-8 max-w-5xl mx-auto">
            <button
              onClick={() => {
                setSelectedProduct(null);
                navigateTo('shop', '/shop');
              }}
              className="inline-flex items-center gap-2 text-xs font-bold text-zinc-400 hover:text-zinc-100 transition-colors cursor-pointer"
            >
              ← Back to Catalog
            </button>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 sm:gap-10 bg-zinc-900/60 rounded-2xl sm:rounded-3xl border border-zinc-800 p-4 sm:p-10 shadow-2xl">
              <div className="space-y-3">
                <div className="aspect-square min-h-[280px] sm:min-h-[420px] rounded-2xl overflow-hidden bg-zinc-950 border border-zinc-800 relative">
                  {(selectedProduct.images && selectedProduct.images.length
                    ? selectedProduct.images
                    : [selectedProduct.image]
                  ).map((src, i) => (
                    i === productGalleryIndex ? (
                      <img key={src + i} src={src} alt={`${selectedProduct.name} ${i + 1}`} className="w-full h-full object-cover" />
                    ) : null
                  ))}
                  {selectedProduct.videoUrl && productGalleryIndex === -1 && (
                    selectedProduct.videoUrl.includes('youtube.com') || selectedProduct.videoUrl.includes('youtu.be') ? (
                      <iframe
                        title="Product video"
                        className="absolute inset-0 w-full h-full"
                        src={selectedProduct.videoUrl.replace('watch?v=', 'embed/').replace('youtu.be/', 'www.youtube.com/embed/')}
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                        allowFullScreen
                      />
                    ) : (
                      <video src={selectedProduct.videoUrl} controls className="w-full h-full object-cover" />
                    )
                  )}
                </div>
                <div className="flex gap-2 overflow-x-auto pb-1">
                  {(selectedProduct.images && selectedProduct.images.length
                    ? selectedProduct.images
                    : selectedProduct.image
                      ? [selectedProduct.image]
                      : []
                  ).map((src, i) => (
                    <button
                      key={src + i}
                      type="button"
                      onClick={() => setProductGalleryIndex(i)}
                      className={`shrink-0 w-16 h-16 rounded-lg overflow-hidden border ${productGalleryIndex === i ? 'border-emerald-400 ring-1 ring-orange-400' : 'border-zinc-800'}`}
                    >
                      <img src={src} alt="" className="w-full h-full object-cover" />
                    </button>
                  ))}
                  {selectedProduct.videoUrl && (
                    <button
                      type="button"
                      onClick={() => setProductGalleryIndex(-1)}
                      className={`shrink-0 w-16 h-16 rounded-lg border flex items-center justify-center text-[10px] font-bold ${productGalleryIndex === -1 ? 'border-emerald-400 text-zinc-200' : 'border-zinc-800 text-zinc-400'}`}
                    >
                      VIDEO
                    </button>
                  )}
                </div>
              </div>

              <div className="space-y-6 flex flex-col justify-between">
                <div>
                  <span className="px-3 py-1 rounded-full bg-zinc-800 border border-zinc-600 text-zinc-100 text-xs font-semibold">{renderSafe(selectedProduct.category)}</span>
                  <h1 className="text-2xl sm:text-4xl font-extrabold text-white mt-3 mb-2">{renderSafe(selectedProduct.name)}</h1>
                  <div className="flex items-center gap-2 text-sm mb-4">
                    {(() => {
                      const list = reviews[selectedProduct.id] || [];
                      const n = list.length;
                      if (!n) {
                        return <span className="text-zinc-500 font-medium">Reviews (N/A)</span>;
                      }
                      const avg = list.reduce((s, r) => s + (Number(r.rating) || 0), 0) / n;
                      return (
                        <span className="flex items-center gap-1.5 text-orange-400">
                          <Star className="w-4 h-4 fill-current" />
                          <span className="font-bold text-white">{avg.toFixed(1)}</span>
                          <span className="text-zinc-500">({n})</span>
                        </span>
                      );
                    })()}
                  </div>
                  <p className="text-sm text-zinc-300 leading-relaxed mb-6">{renderSafe(selectedProduct.description)}</p>

                  {selectedProduct.specs && (
                    <ul className="mb-4 space-y-1">
                      {selectedProduct.specs.map((s, i) => (
                        <li key={i} className="text-xs text-zinc-400 flex items-center gap-2">
                          <CheckCircle className="w-3.5 h-3.5 text-zinc-100" /> {s}
                        </li>
                      ))}
                    </ul>
                  )}

                  {selectedProduct.options?.colors?.length > 0 && !(selectedProduct.options?.types || []).length && (
                    <div className="mb-4">
                      <span className="text-sm font-bold text-zinc-300 block mb-3">Choose colour / finish</span>
                      <div className="flex flex-wrap gap-2">
                        {(selectedProduct.options?.colors || []).map((col, idx) => {
                          const label = colorLabel(col);
                          const sold = colorIsSoldOut(col);
                          const isOn = selectedColor === label;
                          return (
                          <button
                            key={idx}
                            type="button"
                            disabled={sold}
                            onClick={() => { if (!sold) setSelectedColor(label); }}
                            title={sold ? 'Sold out' : label}
                            className={`px-3 py-1.5 rounded-xl text-xs font-mono transition ${
                              sold
                                ? 'bg-zinc-900/80 text-zinc-600 border border-zinc-800 line-through cursor-not-allowed opacity-60'
                                : isOn
                                  ? 'bg-white text-zinc-950 font-bold cursor-pointer'
                                  : 'bg-zinc-950 text-zinc-300 border border-zinc-800 hover:border-emerald-500/50 cursor-pointer'
                            }`}
                          >
                            {label}{sold ? ' · Sold out' : ''}
                          </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                  {(selectedProduct.options?.types || []).map((group, gi) => (
                    <div key={gi} className="mb-4">
                      <span className="text-sm font-bold text-zinc-300 block mb-3">
                        {group.name || 'Option'}
                        {group.required ? <span className="text-orange-400 font-semibold"> · required</span> : <span className="text-zinc-600 font-normal"> · optional</span>}
                      </span>
                      <div className="flex flex-wrap gap-2">
                        {(group.values || []).map((v, idx) => {
                          if (v.kind === 'text') {
                            const cur = selectedTypeMap[group.name] || { ...v, __type: group.name, kind: 'text' };
                            return (
                              <div key={idx} className="w-full">
                                <input
                                  type="text"
                                  value={cur.textValue || ''}
                                  placeholder={`Enter ${group.name || 'text'}…`}
                                  onChange={(e) => {
                                    const packed = { ...v, kind: 'text', textValue: e.target.value, __type: group.name };
                                    setSelectedTypeMap((m) => ({ ...m, [group.name]: packed }));
                                    setSelectedTypeValue(packed);
                                  }}
                                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-emerald-500/50"
                                />
                                {v.priceAdd > 0 && <p className="text-[10px] text-zinc-500 mt-1">+£{v.priceAdd}</p>}
                              </div>
                            );
                          }
                          if (v.kind === 'image') {
                            const cur = selectedTypeMap[group.name] || { ...v, __type: group.name, kind: 'image' };
                            return (
                              <div key={idx} className="w-full space-y-1">
                                <input
                                  type="url"
                                  value={cur.imageUrl || ''}
                                  placeholder="Paste image URL (https://…)"
                                  onChange={(e) => {
                                    const packed = { ...v, kind: 'image', imageUrl: e.target.value, __type: group.name };
                                    setSelectedTypeMap((m) => ({ ...m, [group.name]: packed }));
                                    setSelectedTypeValue(packed);
                                  }}
                                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-emerald-500/50"
                                />
                                {v.priceAdd > 0 && <p className="text-[10px] text-zinc-500">+£{v.priceAdd}</p>}
                                {cur.imageUrl && String(cur.imageUrl).startsWith('http') && (
                                  <img src={cur.imageUrl} alt="" className="h-16 w-16 object-cover rounded-lg border border-zinc-800" onError={(e) => { e.currentTarget.style.display = 'none'; }} />
                                )}
                              </div>
                            );
                          }
                          const isOn = selectedTypeMap[group.name]?.label === v.label;
                          const sold = !!v.soldOut;
                          return (
                            <button
                              key={idx}
                              type="button"
                              disabled={sold}
                              onClick={() => {
                                if (sold) return;
                                const packed = { ...v, kind: 'select', __type: group.name };
                                setSelectedTypeMap((m) => ({ ...m, [group.name]: packed }));
                                setSelectedTypeValue(packed);
                                const mi = Number(v.mediaIndex);
                                if (Number.isFinite(mi) && mi >= 0) setProductGalleryIndex(mi);
                              }}
                              title={sold ? 'Sold out' : v.label}
                              className={`px-3 py-1.5 rounded-xl text-xs font-mono transition ${
                                sold
                                  ? 'bg-zinc-900/80 text-zinc-600 border border-zinc-800 line-through cursor-not-allowed opacity-60'
                                  : isOn
                                  ? 'bg-emerald-400 text-zinc-950 font-bold cursor-pointer'
                                  : 'bg-zinc-950 text-zinc-300 border border-zinc-800 hover:border-zinc-600 cursor-pointer'
                              }`}
                            >
                              {v.label}
                              {v.priceAdd > 0 ? ` (+£${v.priceAdd})` : ''}
                              {v.soldOut ? ' · Sold out' : ''}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="pt-6 border-t border-zinc-800 space-y-4">
                  {/* Price + primary actions */}
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                    <div className="shrink-0">
                      <span className="text-xs text-zinc-500 block">Total price (GBP)</span>
                      <span className="text-3xl font-black text-white tracking-tight">
                        {(() => {
                        const base = effectiveProductPrice(selectedProduct);
                        const extras = Object.values(selectedTypeMap || {}).reduce((s, v) => s + (Number(v?.priceAdd) || 0), 0);
                        const total = base + extras;
                        const was = Number(selectedProduct.price) || 0;
                        return (
                          <>
                            {selectedProduct.salePrice != null && Number(selectedProduct.salePrice) > 0 && Number(selectedProduct.salePrice) < was && (
                              <span className="text-zinc-500 line-through text-lg mr-2">£{was.toLocaleString('en-GB', { minimumFractionDigits: 2 })}</span>
                            )}
                            <span className={selectedProduct.salePrice != null && Number(selectedProduct.salePrice) < was ? 'text-orange-400' : ''}>
                              £{total.toLocaleString('en-GB', { minimumFractionDigits: 2 })}
                            </span>
                          </>
                        );
                      })()}
                      </span>
                    </div>
                    <div className="flex flex-col gap-2 w-full sm:w-auto sm:items-end">
                      {(() => {
                        const av = getProductAvailability(selectedProduct);
                        if (av.canPreorder) {
                          return (
                            <button
                              type="button"
                              disabled={waitlistSubmitting}
                              onClick={() => { if (user?.email) setWaitlistEmail(user.email); handlePreorder(selectedProduct); }}
                              className="w-full sm:w-auto px-6 py-3.5 rounded-full bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-semibold text-sm disabled:opacity-60"
                            >
                              {waitlistSubmitting ? 'Saving…' : 'Register interest'}
                            </button>
                          );
                        }
                        if (av.canBuy) {
                          const st = getAvailableStock(selectedProduct);
                          const inBasket = cartQtyForProduct(selectedProduct.id);
                          return (
                            <div className="flex flex-col gap-2 w-full sm:items-end">
                              {st !== null && (
                                <p className={`text-xs font-semibold ${st <= 3 ? 'text-orange-300' : 'text-zinc-400'}`}>
                                  {st <= 0 ? 'Out of stock' : st <= 3 ? `Only ${st} left` : `${st} in stock`}
                                  {inBasket > 0 ? ` · ${inBasket} in basket` : ''}
                                </p>
                              )}
                              <div className="flex flex-wrap gap-2 justify-start sm:justify-end">
                                <button
                                  type="button"
                                  onClick={() => addToCart(selectedProduct)}
                                  disabled={st !== null && inBasket >= st}
                                  className="px-6 py-3.5 rounded-full bg-emerald-400 hover:bg-emerald-300 text-zinc-950 font-semibold text-sm flex items-center justify-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed"
                                >
                                  <ShoppingCart className="w-4 h-4" />
                                  {st !== null && inBasket >= st ? 'Max in basket' : 'Add to basket'}
                                </button>
                                <button type="button" onClick={() => shareProduct(selectedProduct)} className="px-4 py-3.5 rounded-full border border-zinc-700 text-zinc-200 text-sm font-semibold hover:border-emerald-500/40">
                                  Share
                                </button>
                                <button type="button" onClick={() => copyText(`${window.location.origin}/shop/${selectedProduct.slug || selectedProduct.id}`, 'Link copied')} className="px-4 py-3.5 rounded-full border border-zinc-800 text-zinc-400 text-sm hover:text-zinc-200">
                                  Copy link
                                </button>
                              </div>
                            </div>
                          );
                        }
                        // Scheduled / closed / sold out — status chip, not a giant overlapping pill
                        return (
                          <div className="inline-flex max-w-full items-center rounded-full border border-zinc-700 bg-zinc-900/90 px-3.5 py-2">
                            <span className="text-xs font-semibold text-zinc-200 whitespace-normal text-left leading-snug">
                              {av.label || 'Unavailable'}
                            </span>
                          </div>
                        );
                      })()}
                    </div>
                  </div>

                  {/* Status + warranty + secondary actions — own row, never overlaps price */}
                  <div className="space-y-2">
                    {(() => {
                      const av = getProductAvailability(selectedProduct);
                      if (!av.label) return null;
                      return (
                        <p className={`text-xs font-medium ${av.mode === 'preorder_open' ? 'text-emerald-300' : av.mode === 'preorder_scheduled' ? 'text-orange-300' : 'text-zinc-500'}`}>
                          {av.label}
                          {selectedProduct.name ? ` · ${selectedProduct.name}` : ''}
                        </p>
                      );
                    })()}
                    <p className="text-[11px] text-zinc-500 leading-relaxed max-w-xl">
                      Warranty details confirmed at purchase. Typical coverage aims for 12 months on systems unless stated otherwise. See Shipping &amp; returns for delivery rules.
                    </p>
                    <p className="text-[11px] text-zinc-400">
                      UK shipping from product package rate · Typical dispatch 2–5 working days after payment (pre-orders ship after release).
                    </p>
                    <div className="flex flex-wrap items-center gap-4 pt-1">
                      <button
                        type="button"
                        onClick={() => toggleWishlist(selectedProduct)}
                        className="text-xs font-semibold text-zinc-400 hover:text-zinc-200 transition"
                      >
                        {wishlist.some((x) => x.id === selectedProduct.id) ? '♥ Saved' : '♡ Save for later'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          try {
                            const raw = JSON.parse(localStorage.getItem('zortius_compare') || '[]');
                            const id = selectedProduct.id;
                            let next = Array.isArray(raw) ? raw.filter((x) => x !== id) : [];
                            if (next.length >= 3 && !raw.includes(id)) {
                              showNotification('Compare is limited to 3 products. Remove one on Compare.', 'error');
                              return;
                            }
                            if (!raw.includes(id)) next = [...next, id].slice(0, 3);
                            else next = raw.filter((x) => x !== id);
                            localStorage.setItem('zortius_compare', JSON.stringify(next));
                            showNotification(next.includes(id) ? 'Added to compare' : 'Removed from compare');
                          } catch (_) {
                            showNotification('Could not update compare', 'error');
                          }
                        }}
                        className="text-xs font-semibold text-zinc-400 hover:text-zinc-200 transition"
                      >
                        Compare
                      </button>
                      <button
                        type="button"
                        onClick={() => copyText(`${window.location.origin}/shop/${selectedProduct.slug || selectedProduct.id}`, 'Link copied')}
                        className="text-xs font-semibold text-zinc-500 hover:text-white transition"
                      >
                        Copy link
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Reviews — only after Delivered */}
            <div className="bg-zinc-900 border border-zinc-800 rounded-3xl p-6 sm:p-8 space-y-6">
              {(() => {
                const list = reviews[selectedProduct.id] || [];
                const n = list.length;
                const avg = n ? (list.reduce((s, r) => s + (Number(r.rating) || 0), 0) / n) : null;
                return (
                  <h3 className="text-lg font-bold text-white flex flex-wrap items-baseline gap-2">
                    Reviews
                    <span className="text-sm font-semibold text-zinc-400">
                      ({n === 0 ? 'N/A' : n})
                    </span>
                    {avg != null && (
                      <span className="text-sm font-medium text-orange-400">{avg.toFixed(1)}★</span>
                    )}
                  </h3>
                );
              })()}
              {hasUserReceivedProduct(selectedProduct.id) ? (
                <form onSubmit={submitReview} className="bg-zinc-950 p-6 rounded-2xl border border-zinc-800 space-y-4">
                  <h4 className="text-xs font-bold text-zinc-100 uppercase">
                    {(reviews[selectedProduct.id] || []).some((r) => user && r.userId === user.uid)
                      ? 'Update your review'
                      : 'Write a verified review'}
                  </h4>
                  <select value={newReviewRating} onChange={(e) => setNewReviewRating(Number(e.target.value))} className="bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-white">
                    <option value="5">5 Stars</option>
                    <option value="4">4 Stars</option>
                    <option value="3">3 Stars</option>
                    <option value="2">2 Stars</option>
                    <option value="1">1 Star</option>
                  </select>
                  <div className="flex flex-wrap gap-1">
                    {[1,2,3,4,5].map((n) => (
                      <button key={n} type="button" onClick={() => setNewReviewRating(n)} className={`text-lg ${n <= newReviewRating ? 'text-orange-400' : 'text-zinc-600'}`}>★</button>
                    ))}
                    <span className="text-xs text-zinc-500 self-center ml-2">{newReviewRating}/5</span>
                  </div>
                  <textarea rows="3" value={newReviewComment} onChange={(e) => setNewReviewComment(e.target.value)} placeholder="Share your experience..." className="w-full bg-zinc-900 border border-zinc-800 rounded-xl p-3 text-sm text-white" />
                  <input
                    type="text"
                    value={newReviewImages}
                    onChange={(e) => setNewReviewImages(e.target.value)}
                    placeholder="Image URLs (optional, comma-separated https://…)"
                    className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-white"
                  />
                  <p className="text-[10px] text-emerald-400/90 font-semibold">✓ Will show as Verified buyer</p>
                  <button type="submit" className="px-5 py-2.5 bg-white hover:bg-zinc-200 text-zinc-950 font-bold text-xs rounded-xl cursor-pointer">
                    Submit review
                  </button>
                </form>
              ) : (
                <div className="p-4 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-zinc-400 flex items-center gap-2">
                  <Lock className="w-4 h-4 text-zinc-100" />
                  <span>Only verified buyers whose order status is <strong className="text-emerald-400">Delivered</strong> can submit reviews.</span>
                </div>
              )}

              <div className="space-y-4 pt-2">
                {!reviews[selectedProduct.id] || reviews[selectedProduct.id].length === 0 ? (
                  <p className="text-sm text-zinc-500">N/A — no reviews yet.</p>
                ) : (
                  reviews[selectedProduct.id].map((rev) => (
                    <div key={rev.id} className="bg-zinc-950 p-4 rounded-2xl border border-zinc-800 space-y-3">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-bold text-white">{rev.userName}</span>
                          {rev.verified !== false && (
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-zinc-900 text-emerald-400 border border-emerald-500/30 font-semibold">✓ Verified buyer</span>
                          )}
                          <span className="text-[10px] text-zinc-500">{rev.date || ''}</span>
                        </div>
                        {(isAdmin || (user && rev.userId === user.uid)) && (
                          <button type="button" onClick={() => deleteReview(rev)} className="text-[10px] text-rose-400 font-semibold">Delete</button>
                        )}
                      </div>
                      <div className="flex items-center gap-0.5 text-orange-400 text-sm">
                        {Array.from({ length: 5 }).map((_, i) => (
                          <span key={i} className={i < (rev.rating || 0) ? 'opacity-100' : 'opacity-25'}>★</span>
                        ))}
                      </div>
                      <p className="text-sm text-zinc-300 whitespace-pre-wrap">{rev.comment}</p>
                      {Array.isArray(rev.images) && rev.images.length > 0 && (
                        <div className="flex flex-wrap gap-2">
                          {rev.images.map((src, i) => (
                            <a key={i} href={src} target="_blank" rel="noreferrer" className="block w-20 h-20 rounded-lg overflow-hidden border border-zinc-800">
                              <img src={src} alt="" className="w-full h-full object-cover" />
                            </a>
                          ))}
                        </div>
                      )}
                      {rev.staffReply && (
                        <div className="rounded-xl border border-emerald-500/20 bg-zinc-900/50 p-3 text-xs text-zinc-300">
                          <p className="font-bold text-orange-300 mb-1">Zortius staff</p>
                          <p className="whitespace-pre-wrap">{rev.staffReply}</p>
                        </div>
                      )}
                      {isAdminEffective && (
                        <div className="flex flex-col sm:flex-row gap-2 pt-1">
                          <input
                            type="text"
                            value={staffReplyDraft[rev.id] || ''}
                            onChange={(e) => setStaffReplyDraft((p) => ({ ...p, [rev.id]: e.target.value }))}
                            placeholder="Staff reply…"
                            className="flex-1 bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2 text-xs text-white"
                          />
                          <button type="button" onClick={() => submitStaffReply(rev)} className="px-3 py-2 rounded-lg bg-zinc-900 border border-emerald-500/40 text-orange-200 text-xs font-bold">
                            Reply
                          </button>
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {/* MEDIA / BLOG */}
        {activeTab === 'blog' && (
          <div className="max-w-3xl mx-auto space-y-8">
            {storeSettings.blogOpen === false && (
              <p className="text-sm text-orange-200/90 rounded-xl border border-orange-500/30 bg-orange-500/10 p-4">Blog is offline for the public right now{isAdmin ? ' (you still see posts as admin)' : ''}.</p>
            )}
            {(storeSettings.blogOpen !== false || isAdmin) && (
            <>
            <div>
              <p className="text-xs font-semibold uppercase tracking-widest text-zinc-100/90">Official media</p>
              <h1 className="text-3xl sm:text-4xl font-semibold text-white tracking-tight mt-1">News & engineering notes</h1>
              <p className="text-sm text-zinc-400 mt-2">Updates from the Zortius team. Post settings control comments and likes.</p>
            </div>
            {selectedBlog ? (
              <article className="space-y-6">
                {(() => { const post = blogPosts.find((x) => x.id === selectedBlog.id) || selectedBlog; return (
                <>
                <button type="button" onClick={() => setSelectedBlog(null)} className="text-xs text-zinc-400 hover:text-zinc-200">← All posts</button>
                <h2 className="text-2xl font-bold text-white">{post.title}</h2>
                <p className="text-xs text-zinc-500">{post.authorName} · {post.createdAt ? new Date(post.createdAt).toLocaleDateString('en-GB') : ''}</p>
                <div className="text-sm text-zinc-300 leading-relaxed whitespace-pre-wrap">{post.body}</div>
                {post.allowLikes !== false && storeSettings.likesOpen !== false && (
                  <button
                    type="button"
                    onClick={() => handleLikeBlog(post)}
                    className={`inline-flex items-center gap-2 px-4 py-2 rounded-full border text-xs font-semibold transition ${
                      userLikedPost(post)
                        ? 'border-emerald-400/60 bg-zinc-900 text-emerald-200'
                        : 'border-zinc-700 text-zinc-200 hover:border-emerald-500/50'
                    }`}
                  >
                    <ThumbsUp className={`w-3.5 h-3.5 ${userLikedPost(post) ? 'text-emerald-300 fill-orange-300/30' : 'text-zinc-100'}`} />
                    {userLikedPost(post) ? 'Liked' : 'Like'} · {(post.likes || []).length}
                    {!user ? ' (sign in)' : ''}
                  </button>
                )}
                {post.allowComments !== false && (
                  <div className="space-y-3 border-t border-zinc-800 pt-4">
                    <h3 className="text-sm font-bold text-white">Comments</h3>
                    {(post.comments || []).map((cm) => (
                      <div key={cm.id} className="rounded-xl bg-zinc-950 border border-zinc-800 p-3 text-xs">
                        <div className="flex justify-between gap-2 items-start">
                          <span className="font-bold text-zinc-200">{cm.userName}</span>
                          {(isAdmin || (user && cm.userId === user.uid)) && (
                            <button type="button" onClick={() => deleteBlogComment(post, cm)} className="text-[10px] text-rose-400 shrink-0">Delete</button>
                          )}
                        </div>
                        <p className="text-zinc-300 mt-1 whitespace-pre-wrap">{cm.text}</p>
                      </div>
                    ))}
                    {sessionUser ? (
                      <form onSubmit={(e) => { e.preventDefault(); handleBlogComment(post); }} className="flex gap-2">
                        <input value={blogComment} onChange={(e) => setBlogComment(e.target.value)} placeholder="Write a comment…" className="flex-1 bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-white" />
                        <button type="submit" className="px-4 py-2 rounded-xl bg-white text-zinc-950 font-bold text-xs">Post</button>
                      </form>
                    ) : (
                      <p className="text-xs text-zinc-500">Sign in to comment.</p>
                    )}
                  </div>
                )}
                </>
                ); })()}
              </article>
            ) : blogPosts.length === 0 ? (
              <p className="text-sm text-zinc-500 py-12 text-center border border-dashed border-zinc-800 rounded-3xl">No posts yet. Editors publish official posts from the internal tools.</p>
            ) : (
              <div className="space-y-4">
                {blogPosts.map((p) => (
                  <button key={p.id} type="button" onClick={() => setSelectedBlog(p)} className="w-full text-left rounded-2xl border border-zinc-800 bg-zinc-900/50 hover:border-zinc-600 p-5 transition">
                    <h2 className="text-lg font-bold text-white">{p.title}</h2>
                    <p className="text-xs text-zinc-500 mt-1">{p.authorName} · {(p.likes || []).length} likes · {(p.comments || []).length} comments</p>
                    <p className="text-sm text-zinc-400 mt-2 line-clamp-2">{p.body}</p>
                  </button>
                ))}
              </div>
            )}
            </>
            )}
          </div>
        )}

        {/* FORUM */}
        {activeTab === 'forum' && (
          <div className="max-w-3xl mx-auto space-y-8">
            <div>
              <p className="text-xs font-semibold uppercase tracking-widest text-zinc-100/90">Community</p>
              <h1 className="text-3xl font-semibold text-white tracking-tight mt-1">Forum</h1>
              <p className="text-sm text-zinc-400 mt-2">Anyone can read. Posting requires sign-in. Sign in → write title & message → Post thread.</p>
            </div>
            {storeSettings.forumOpen === false && (
              <p className="text-sm text-orange-200/90 rounded-xl border border-orange-500/30 bg-orange-500/10 p-4">Forum is temporarily closed by admin. Reading may still work; new posts are off.</p>
            )}
            {selectedThread ? (
              <div className="space-y-6">
                {(() => { const thread = forumThreads.find((x) => x.id === selectedThread.id) || selectedThread; return (
                <>
                <button type="button" onClick={() => setSelectedThread(null)} className="text-xs text-zinc-400 hover:text-zinc-200">← All threads</button>
                <div className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-5 space-y-3">
                  <div className="flex justify-between gap-2">
                    <h2 className="text-xl font-bold text-white">{thread.title}</h2>
                    {(isAdmin || (user && thread.authorId === user.uid)) && <button type="button" onClick={() => handleDeleteThread(thread)} className="text-xs text-rose-400 shrink-0">Delete thread</button>}
                  </div>
                  <p className="text-xs text-zinc-500">{thread.authorName} · {thread.createdAt ? new Date(thread.createdAt).toLocaleString('en-GB') : ''}</p>
                  <p className="text-sm text-zinc-300 whitespace-pre-wrap">{thread.body}</p>
                </div>
                <div className="space-y-3">
                  <h3 className="text-sm font-bold text-white">Replies ({(thread.replies || []).length})</h3>
                  {(thread.replies || []).map((r) => (
                    <div key={r.id} className="rounded-xl border border-zinc-800 bg-zinc-950 p-3 text-xs">
                      <div className="flex justify-between gap-2 items-start">
                        <span className="font-bold text-zinc-200">{r.userName}</span>
                        {(isAdmin || (user && r.userId === user.uid)) && (
                          <button type="button" onClick={() => handleDeleteOwnReply(thread, r)} className="text-[10px] text-rose-400 shrink-0">Delete</button>
                        )}
                      </div>
                      <p className="text-zinc-300 mt-1 whitespace-pre-wrap">{r.text}</p>
                    </div>
                  ))}
                  {sessionUser ? (
                    <form onSubmit={(e) => { e.preventDefault(); handleForumReply(thread); }} className="space-y-2">
                      <textarea rows={3} value={forumReply} onChange={(e) => setForumReply(e.target.value)} placeholder="Write a reply…" className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-sm text-white" />
                      <button type="submit" className="px-4 py-2 rounded-xl bg-white text-zinc-950 font-bold text-xs">Reply</button>
                    </form>
                  ) : (
                    <button type="button" onClick={() => setProfileModalOpen(true)} className="text-xs text-zinc-100">Sign in to reply</button>
                  )}
                </div>
                </>
                ); })()}
              </div>
            ) : (
              <>
                <form onSubmit={handleCreateThread} className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-5 space-y-3">
                  <h3 className="text-sm font-bold text-white">New thread</h3>
                  {!user && <p className="text-xs text-orange-200">You must be signed in to post.</p>}
                  <input value={forumTitle} onChange={(e) => setForumTitle(e.target.value)} placeholder="Title" className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-sm text-white" disabled={!user} />
                  <textarea rows={4} value={forumBody} onChange={(e) => setForumBody(e.target.value)} placeholder="Write your post (signed-in users only)" className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-sm text-white" disabled={!user} />
                  <button type="submit" disabled={!user} className="px-5 py-2.5 rounded-xl bg-white text-zinc-950 font-bold text-sm disabled:opacity-50">Post thread to forum</button>
                </form>
                <div className="space-y-3">
                  {forumThreads.length === 0 ? (
                    <p className="text-sm text-zinc-500 text-center py-10">No threads yet — start the first discussion.</p>
                  ) : forumThreads.map((t) => (
                    <button key={t.id} type="button" onClick={() => setSelectedThread(t)} className="w-full text-left rounded-2xl border border-zinc-800 hover:border-zinc-600 bg-zinc-900/40 p-4 transition">
                      <h2 className="text-base font-bold text-white">{t.title}</h2>
                      <p className="text-xs text-zinc-500 mt-1">{t.authorName} · {(t.replies || []).length} replies</p>
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        )}

        {/* COMPARE SPECS */}
        {activeTab === 'compare' && (
          <div className="max-w-6xl mx-auto space-y-8">
            <div>
              <p className="text-xs font-semibold uppercase tracking-widest text-zinc-100/90">Specs</p>
              <h1 className="text-3xl font-semibold text-white tracking-tight mt-1">Compare systems</h1>
            </div>
            <div className="overflow-x-auto rounded-2xl border border-zinc-800">
              <table className="w-full text-left text-xs min-w-0 sm:min-w-[640px]">
                <thead className="bg-zinc-950 text-zinc-400">
                  <tr>
                    <th className="px-4 py-3">Feature</th>
                    {visibleProducts().slice(0, 4).map((p) => (
                      <th key={p.id} className="px-4 py-3 text-white font-bold">{p.name}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800 text-zinc-300">
                  <tr>
                    <td className="px-4 py-3 text-zinc-500">Price</td>
                    {visibleProducts().slice(0, 4).map((p) => (
                      <td key={p.id} className="px-4 py-3 text-zinc-200 font-bold">£{Number(p.price).toLocaleString('en-GB')}</td>
                    ))}
                  </tr>
                  <tr>
                    <td className="px-4 py-3 text-zinc-500">Category</td>
                    {visibleProducts().slice(0, 4).map((p) => (
                      <td key={p.id} className="px-4 py-3">{p.category}</td>
                    ))}
                  </tr>
                  <tr>
                    <td className="px-4 py-3 text-zinc-500">Mode</td>
                    {visibleProducts().slice(0, 4).map((p) => (
                      <td key={p.id} className="px-4 py-3">{p.isPreorder !== false ? 'Pre-order' : 'Standard'}</td>
                    ))}
                  </tr>
                  <tr>
                    <td className="px-4 py-3 text-zinc-500 align-top">Specs</td>
                    {visibleProducts().slice(0, 4).map((p) => (
                      <td key={p.id} className="px-4 py-3">
                        <ul className="space-y-1 list-disc list-inside">
                          {(p.specs || []).map((s, i) => <li key={i}>{s}</li>)}
                        </ul>
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        )}



        {/* SHIPPING & RETURNS */}

        
        
        
        {activeTab === 'dmca' && (
          <div className="max-w-xl mx-auto space-y-6 py-10 text-sm text-zinc-300 leading-relaxed">
            <h1 className="text-3xl font-semibold text-white tracking-tight">DMCA / copyright</h1>
            <p>If you believe content on zortius.com infringes your copyright, email <strong className="text-white">{SUPPORT_EMAIL}</strong> with:</p>
            <ul className="list-disc pl-5 space-y-1 text-zinc-400">
              <li>Your contact details</li>
              <li>Description of the work and the URL on our site</li>
              <li>A statement that you have a good-faith belief the use is not authorised</li>
              <li>A statement under penalty of perjury that the information is accurate and you are the owner or authorised agent</li>
              <li>Your physical or electronic signature</li>
            </ul>
            <p className="text-xs text-zinc-500">US operators should also register a designated agent at copyright.gov (DMCA designated agent directory). This page is informational, not legal advice.</p>
          </div>
        )}

        
        {activeTab === 'studios' && (
          <div className="max-w-6xl mx-auto space-y-12 pb-16">
            <section className="relative overflow-hidden rounded-3xl border border-zinc-800 bg-zinc-900">
              {studioHero.bannerUrl ? (
                <img src={studioHero.bannerUrl} alt="" className="absolute inset-0 w-full h-full object-cover opacity-30" />
              ) : null}
              <div className="relative p-8 sm:p-12 space-y-4">
                <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-emerald-400">Zortius Studios</p>
                <h1 className="text-3xl sm:text-5xl font-black text-white tracking-tight">{studioHero.title || 'Zortius Studios'}</h1>
                <p className="text-zinc-300 max-w-2xl text-sm sm:text-base">{studioHero.tagline}</p>
                <div className="flex flex-wrap gap-2 pt-2">
                  {[
                    { id: 'games', label: 'Games' },
                    { id: 'upcoming', label: 'Upcoming' },
                    { id: 'downloads', label: 'Downloads' },
                    { id: 'trailers', label: 'Trailers' },
                    { id: 'patches', label: 'Patch notes' },
                    { id: 'beta', label: 'Beta testing' }
                  ].map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setStudioTab(t.id)}
                      className={`px-3 py-1.5 rounded-full text-xs font-bold border transition ${
                        studioTab === t.id ? 'bg-white text-zinc-950 border-white' : 'border-zinc-700 text-zinc-300 hover:border-zinc-500'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
                {studioHero.trailerUrl && (
                  <a href={studioHero.trailerUrl} target="_blank" rel="noreferrer" className="inline-flex mt-2 text-xs font-bold text-orange-400 hover:text-orange-300">
                    Watch featured trailer →
                  </a>
                )}
              </div>
            </section>

            {(studioTab === 'games' || studioTab === 'upcoming' || studioTab === 'downloads' || studioTab === 'trailers') && (
              <section className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
                {studioGames
                  .filter((g) => {
                    if (studioTab === 'upcoming') return g.status === 'upcoming';
                    if (studioTab === 'downloads') return g.status === 'released' && g.downloadUrl;
                    if (studioTab === 'trailers') return !!g.trailerUrl;
                    return true;
                  })
                  .map((g) => (
                    <article key={g.id} className="rounded-2xl border border-zinc-800 bg-zinc-900/80 overflow-hidden flex flex-col">
                      {g.coverUrl ? (
                        <img src={g.coverUrl} alt={g.title} className="w-full aspect-video object-cover bg-zinc-950" />
                      ) : (
                        <div className="w-full aspect-video bg-zinc-950 flex items-center justify-center text-zinc-600 text-xs">No cover</div>
                      )}
                      <div className="p-4 space-y-2 flex-1 flex flex-col">
                        <div className="flex items-center gap-2">
                          <h2 className="text-base font-bold text-white">{g.title}</h2>
                          <span className="text-[10px] uppercase font-bold text-zinc-500">{g.status}</span>
                        </div>
                        <p className="text-xs text-zinc-400 leading-relaxed flex-1">{g.description || '—'}</p>
                        {(g.platforms || []).length > 0 && (
                          <p className="text-[10px] text-zinc-500">{(g.platforms || []).join(' · ')}</p>
                        )}
                        <div className="flex flex-wrap gap-2 pt-1">
                          {g.trailerUrl && (
                            <a href={g.trailerUrl} target="_blank" rel="noreferrer" className="px-3 py-1.5 rounded-lg bg-zinc-800 text-[11px] font-bold text-white hover:bg-zinc-700">Trailer</a>
                          )}
                          {(g.status === 'released' || g.downloadUrl || Number(g.price) > 0) && (
                            <>
                              {Number(g.price) > 0 && (hasStudioPurchase(g.id) || isAdmin) ? (
                                <>
                                  <span className="px-3 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-500/40 text-[11px] font-bold text-emerald-400">
                                    Purchased
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => downloadStudioGame(g)}
                                    className="px-3 py-1.5 rounded-lg bg-emerald-500 text-[11px] font-bold text-zinc-950"
                                  >
                                    Download
                                  </button>
                                </>
                              ) : Number(g.price) > 0 ? (
                                <button
                                  type="button"
                                  onClick={() => buyStudioGame(g)}
                                  className="px-3 py-1.5 rounded-lg bg-emerald-500 text-[11px] font-bold text-zinc-950"
                                >
                                  {`Buy £${Number(g.price).toFixed(2)}`}
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => downloadStudioGame(g)}
                                  className="px-3 py-1.5 rounded-lg bg-emerald-500 text-[11px] font-bold text-zinc-950"
                                >
                                  Download
                                </button>
                              )}
                            </>
                          )}
                          {(g.status === 'preorder' || g.status === 'upcoming') && (
                            <button
                              type="button"
                              onClick={() => handlePreorder({ id: g.id, name: g.title, title: g.title, studioGame: true }, { source: 'studio', gameId: g.id, gameTitle: g.title })}
                              className="px-3 py-1.5 rounded-lg bg-orange-400 text-[11px] font-bold text-zinc-950"
                            >
                              Pre-order
                            </button>
                          )}
                          {g.status === 'upcoming' && (
                            <span className="px-3 py-1.5 rounded-lg border border-orange-500/40 text-[11px] font-bold text-orange-300">Coming soon</span>
                          )}
                          {g.status === 'beta' && (
                            <button type="button" onClick={() => { setStudioTab('beta'); setBetaGameId(g.id); }} className="px-3 py-1.5 rounded-lg bg-orange-400 text-[11px] font-bold text-zinc-950">Join beta</button>
                          )}
                        </div>
                      </div>
                    </article>
                  ))}
                {studioGames.filter((g) => {
                  if (studioTab === 'upcoming') return g.status === 'upcoming';
                  if (studioTab === 'downloads') return g.status === 'released' && g.downloadUrl;
                  if (studioTab === 'trailers') return !!g.trailerUrl;
                  return true;
                }).length === 0 && (
                  <p className="text-sm text-zinc-500 sm:col-span-2 lg:col-span-3">Nothing here yet — check back soon.</p>
                )}
              </section>
            )}

            {studioTab === 'patches' && (
              <section className="space-y-4">
                <h2 className="text-xl font-bold text-white">Patch notes</h2>
                {studioPatches.length === 0 && <p className="text-sm text-zinc-500">No patch notes published yet.</p>}
                {studioPatches.map((p) => (
                  <article key={p.id} className="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-5 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-bold text-white">{p.title}</h3>
                      {p.version && <span className="text-[10px] font-mono text-emerald-400">v{p.version}</span>}
                      {p.gameTitle && <span className="text-[10px] text-zinc-500">{p.gameTitle}</span>}
                    </div>
                    <p className="text-xs text-zinc-300 whitespace-pre-wrap leading-relaxed">{p.body}</p>
                    <p className="text-[10px] text-zinc-600">{p.createdAt ? new Date(p.createdAt).toLocaleString() : ''}</p>
                  </article>
                ))}
              </section>
            )}

            {studioTab === 'beta' && (
              <section className="max-w-lg space-y-4">
                <h2 className="text-xl font-bold text-white">Beta testing</h2>
                <p className="text-sm text-zinc-400">Sign up to test upcoming Zortius Studios builds. We will email you when a slot opens.</p>
                <form onSubmit={submitStudioBeta} className="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-900 p-5">
                  <select value={betaGameId} onChange={(e) => setBetaGameId(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm text-white">
                    <option value="">General beta interest</option>
                    {studioGames.filter((g) => g.status === 'beta' || g.status === 'upcoming').map((g) => (
                      <option key={g.id} value={g.id}>{g.title}</option>
                    ))}
                  </select>
                  <input type="email" required value={betaEmail || user?.email || ''} onChange={(e) => setBetaEmail(e.target.value)} placeholder="Email" className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm text-white" />
                  <textarea value={betaNote} onChange={(e) => setBetaNote(e.target.value)} placeholder="Optional note (platform, experience…)" rows={2} className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm text-white" />
                  <button type="submit" className="w-full py-3 rounded-xl bg-orange-400 text-zinc-950 text-sm font-bold">Join beta list</button>
                </form>
              </section>
            )}

            <p className="text-center text-xs text-zinc-500">
              Hardware &amp; devices: <a className="text-emerald-400 hover:underline" href="https://www.zortius.com">www.zortius.com</a>
              {' · '}
              Games: <a className="text-orange-400 hover:underline" href="https://studios.zortius.com">studios.zortius.com</a>
            </p>
          </div>
        )}

{activeTab === 'notfound' && (
          <div className="max-w-lg mx-auto text-center space-y-6 py-16">
            <p className="text-[11px] font-medium uppercase tracking-[0.2em] text-zinc-500">404</p>
            <h1 className="text-3xl sm:text-4xl font-semibold text-white tracking-tight">This page doesn’t exist.</h1>
            <p className="text-sm text-zinc-400">The link may be old, or the product is no longer listed.</p>
            <div className="flex flex-col sm:flex-row gap-3 justify-center">
              <button type="button" onClick={() => navigateTo(isStudiosHost ? 'studios' : 'home', isStudiosHost ? '/' : '/')} className="px-6 py-3 rounded-full bg-emerald-400 text-zinc-950 text-sm font-semibold">Home</button>
              <button type="button" onClick={() => navigateTo('shop', '/shop')} className="px-6 py-3 rounded-full border border-zinc-700 text-white text-sm font-semibold">Shop</button>
              <button type="button" onClick={() => navigateTo('contact', '/contact')} className="px-6 py-3 rounded-full border border-zinc-700 text-white text-sm font-semibold">Contact</button>
            </div>
          </div>
        )}

        {activeTab === 'socials' && (
          <div className="max-w-2xl mx-auto space-y-10">
            <div>
              <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-zinc-500">Community</p>
              <h1 className="text-3xl sm:text-4xl font-semibold text-white tracking-tight mt-2">Socials</h1>
              <p className="text-sm text-zinc-400 mt-3 leading-relaxed">
                Builds, launches, and behind-the-scenes. Follow the channels you use — same brand everywhere.
              </p>
            </div>
            <div className="grid sm:grid-cols-2 gap-3">
              {SOCIALS.map((s) => (
                <a
                  key={s.id}
                  href={s.url}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center justify-between gap-3 rounded-2xl border border-zinc-800 bg-zinc-900/50 px-5 py-4 hover:border-zinc-600 transition"
                >
                  <div>
                    <p className="text-sm font-semibold text-white">{s.label}</p>
                    <p className="text-xs text-zinc-500 mt-0.5">{s.handle}</p>
                  </div>
                  <span className="text-xs text-emerald-400 font-medium">Open →</span>
                </a>
              ))}
            </div>
            <p className="text-xs text-zinc-600">
              Prefer email? <button type="button" onClick={() => navigateTo('newsletter', '/newsletter')} className="text-emerald-400 hover:underline">Join Updates</button>
              {' · '}
              <button type="button" onClick={() => navigateTo('unsubscribe', '/unsubscribe')} className="text-zinc-500 hover:underline">Unsubscribe</button>
            </p>
          </div>
        )}

        {activeTab === 'newsletter' && (
          <div className="max-w-3xl mx-auto space-y-10">
            {!(newsletterSubscribed || isAdmin || (user?.email && newsletters.some((n) => (n.email || '').toLowerCase() === user.email.toLowerCase()))) ? (
              <div className="rounded-3xl border border-zinc-800 bg-zinc-900/60 p-8 space-y-5">
                <h1 className="text-2xl font-semibold text-white">Updates — members only</h1>
                <p className="text-sm text-zinc-400">Subscribe with your email to unlock the updates feed. Already joined? Sign in with the same email.</p>
                <form onSubmit={handleNewsletterSignup} className="flex flex-col sm:flex-row gap-2">
                  <input type="email" required value={newsletterEmail} onChange={(e) => setNewsletterEmail(e.target.value)} placeholder="you@email.com" className="flex-1 bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2.5 text-sm text-white" />
                  <button type="submit" disabled={newsletterBusy} className="px-5 py-2.5 rounded-xl bg-white text-zinc-950 text-sm font-bold disabled:opacity-50">{newsletterBusy ? 'Joining…' : 'Join updates'}</button>
                </form>
                {user && (
                  <button type="button" className="text-xs text-emerald-400 underline" onClick={() => {
                    const em = (user.email || '').toLowerCase();
                    if (newsletters.some((n) => (n.email || '').toLowerCase() === em)) {
                      setNewsletterSubscribed(true);
                      try { localStorage.setItem('zortius_newsletter_' + em, '1'); } catch (_) {}
                      showNotification('Welcome back — updates unlocked.');
                    } else {
                      showNotification('This account email is not on the list yet. Join above.', 'error');
                    }
                  }}>I already subscribed with this account</button>
                )}
              </div>
            ) : (
            <>
            <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
              <div>
                <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-zinc-500">Subscriber hub</p>
                <h1 className="text-3xl sm:text-4xl font-semibold text-white tracking-tight mt-2">Updates</h1>
                <p className="text-sm text-zinc-400 mt-2">Launches, notes, and archive. Follow {INSTAGRAM_HANDLE} on Instagram.</p>
              </div>
              <div className="flex flex-wrap gap-2">
                {SOCIALS.slice(0, 4).map((s) => (
                  <a key={s.id} href={s.url} target="_blank" rel="noreferrer" className="px-3 py-2 rounded-full border border-zinc-700 text-zinc-200 text-xs font-semibold hover:bg-zinc-900">
                    {s.label}
                  </a>
                ))}
                <button type="button" onClick={() => { setUnsubDone(false); navigateTo('unsubscribe', '/unsubscribe'); }} className="px-4 py-2 rounded-full border border-zinc-700 text-zinc-300 text-xs font-semibold hover:bg-zinc-900">
                  Unsubscribe
                </button>
              </div>
            </div>

            {!newsletterSubscribed && !isAdmin && (
              <form onSubmit={handleNewsletterSignup} className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-5 flex flex-col sm:flex-row gap-3">
                <input type="email" value={newsletterEmail} onChange={(e) => setNewsletterEmail(e.target.value)} placeholder="Join to unlock Updates" className="flex-1 bg-zinc-950 border border-zinc-700 rounded-xl px-4 py-2.5 text-sm text-white" />
                <button type="submit" disabled={newsletterBusy} className="px-5 py-2.5 rounded-full bg-emerald-400 text-zinc-950 text-xs font-bold">Join</button>
              </form>
            )}

            <div className="space-y-6">
              <h2 className="text-sm font-semibold text-white uppercase tracking-wider">Archive</h2>
              {newsletterEditions.length === 0 && (
                <p className="text-sm text-zinc-500">No updates yet — check back soon, or follow us on Instagram.</p>
              )}
              {newsletterEditions.map((ed) => (
                <article key={ed.id} className="rounded-2xl border border-zinc-800 bg-zinc-900/40 p-5 sm:p-6 space-y-3">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="text-lg font-semibold text-white">{ed.title}</h3>
                    <time className="text-[11px] text-zinc-500">
                      {ed.createdAt ? new Date(ed.createdAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : ''}
                    </time>
                  </div>
                  <p className="text-sm text-zinc-300 whitespace-pre-wrap leading-relaxed">{ed.body}</p>
                  <div className="pt-3 border-t border-zinc-800 space-y-2">
                    <p className="text-[11px] text-zinc-500 font-medium">Comments</p>
                    <div className="flex gap-2">
                      <input
                        value={nlComment}
                        onChange={(e) => setNlComment(e.target.value)}
                        placeholder={user ? 'Add a comment…' : 'Sign in to comment'}
                        className="flex-1 bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-white"
                        disabled={!user}
                      />
                      <button type="button" disabled={!user || !nlComment.trim()} onClick={() => postNewsletterComment(ed.id)} className="px-3 py-2 rounded-xl bg-zinc-800 text-xs text-white font-semibold disabled:opacity-40">
                        Post
                      </button>
                    </div>
                    <p className="text-[10px] text-zinc-600">Comments are stored for the team. Keep them respectful.</p>
                  </div>
                </article>
              ))}
            </div>
            </>
            )}
          </div>
        )}

        {activeTab === 'unsubscribe' && (
          <div className="max-w-md mx-auto space-y-8 py-10">
            <div>
              <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-zinc-500">Email preferences</p>
              <h1 className="text-3xl font-semibold text-white tracking-tight mt-2">Unsubscribe</h1>
              <p className="text-sm text-zinc-400 mt-3 leading-relaxed">
                Opt out of Zortius marketing emails. Order, application, and security messages may still be sent when required.
              </p>
            </div>
            {unsubDone ? (
              <div className="rounded-2xl border border-emerald-500/25 bg-zinc-900/80 p-6 space-y-3">
                <p className="text-sm text-emerald-300 font-semibold">You are unsubscribed.</p>
                <button type="button" onClick={() => navigateTo(isStudiosHost ? 'studios' : 'home', isStudiosHost ? '/' : '/')} className="text-xs text-emerald-400">Back to home</button>
              </div>
            ) : (
              <form onSubmit={handleUnsubscribe} className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-6 space-y-4">
                <input type="email" required value={unsubEmail} onChange={(e) => setUnsubEmail(e.target.value)} placeholder="you@example.com" className="w-full bg-zinc-950 border border-zinc-700 rounded-xl px-4 py-3 text-sm text-white" />
                <button type="submit" disabled={unsubBusy} className="w-full py-3.5 rounded-full bg-white text-zinc-950 text-sm font-semibold disabled:opacity-50">
                  {unsubBusy ? 'Processing…' : 'Confirm unsubscribe'}
                </button>
              </form>
            )}
          </div>
        )}

        {activeTab === 'shipping' && (
          <div className="max-w-2xl mx-auto space-y-10">
            <div>
              <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-zinc-500">Policies</p>
              <h1 className="text-3xl sm:text-4xl font-semibold text-white tracking-tight mt-2">Shipping & returns</h1>
              <p className="text-sm text-zinc-400 mt-3 leading-relaxed">Clear rules so you know what to expect when orders open.</p>
            </div>
            <section className="space-y-3">
              <h2 className="text-sm font-semibold text-white">Shipping</h2>
              <ul className="text-sm text-zinc-400 space-y-2 leading-relaxed list-disc list-inside">
                <li>We plan UK-first fulfilment with tracked delivery.</li>
                <li>Pre-order items ship after manufacturing batches — dates shown at purchase when live.</li>
                <li>International shipping may open later; join the newsletter for updates.</li>
              </ul>
            </section>
            <section className="space-y-3">
              <h2 className="text-sm font-semibold text-white">Returns</h2>
              <ul className="text-sm text-zinc-400 space-y-2 leading-relaxed list-disc list-inside">
                <li>Faulty or DOA units: contact support within 14 days of delivery with order ID and photos.</li>
                <li>Change-of-mind returns will follow the policy published at checkout when orders open.</li>
                <li>Custom configured systems may have different return terms.</li>
              </ul>
            </section>
            <section className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-6 space-y-3">
              <h2 className="text-sm font-semibold text-white">Need help now?</h2>
              <p className="text-xs text-zinc-500">Open Support in the header or email the team from Contact.</p>
              <button type="button" onClick={() => setAiDrawerOpen(true)} className="px-5 py-2.5 rounded-full bg-white text-zinc-950 text-xs font-semibold">Open support</button>
            </section>
          </div>
        )}

        {/* WISHLIST */}
        {activeTab === 'wishlist' && (
          <div className="max-w-3xl mx-auto space-y-6">
            <div>
              <p className="text-xs font-semibold uppercase tracking-widest text-zinc-100/90">Saved</p>
              <h1 className="text-3xl font-semibold text-white tracking-tight mt-1">Your list</h1>
              <p className="text-sm text-zinc-400 mt-2">Saved on this device — sign in later to keep exploring.</p>
            </div>
            {wishlist.length === 0 ? (
              <p className="text-sm text-zinc-500 text-center py-16 border border-dashed border-zinc-800 rounded-3xl">No saved items yet. Heart a product on the shop.</p>
            ) : (
              <div className="space-y-3">
                {wishlist.map((w) => (
                  <div key={w.id} className="flex gap-4 items-center rounded-2xl border border-zinc-800 bg-zinc-900/50 p-3">
                    <img src={w.image} alt="" className="w-16 h-16 rounded-xl object-cover bg-zinc-950" />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-bold text-white truncate">{w.name}</p>
                      <p className="text-xs text-zinc-100">£{Number(w.price).toLocaleString('en-GB')}</p>
                    </div>
                    <button type="button" onClick={() => { const p = products.find((x) => x.id === w.id); if (p) openProduct(p); }} className="text-xs text-zinc-100 font-semibold">View</button>
                    <button type="button" onClick={() => toggleWishlist(w)} className="text-xs text-zinc-500">Remove</button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* CART */}
        {activeTab === 'cart' && (
          <div className="max-w-4xl mx-auto space-y-6">
            <h1 className="text-3xl font-extrabold text-white mb-2">Shopping Basket</h1>
            {cart.length === 0 ? (
              <div className="text-center py-20 bg-zinc-900/40 rounded-3xl border border-zinc-800">
                <ShoppingCart className="w-16 h-16 text-zinc-600 mx-auto mb-4" />
                <h3 className="text-lg font-bold text-zinc-300">Your basket is empty</h3>
                <button onClick={() => setActiveTab('shop')} className="mt-4 px-6 py-3 rounded-xl bg-white text-zinc-950 font-bold text-sm cursor-pointer">
                  Return to Catalog
                </button>
              </div>
            ) : (
              <div className="space-y-6">
                <div className="bg-zinc-900/60 rounded-3xl border border-zinc-800 divide-y divide-slate-800 overflow-hidden shadow-2xl">
                  {cart.map((item) => (
                    <div key={`${item.id}-${colorLabel(item.selectedColor)}`} className="p-6 flex items-center justify-between gap-4">
                      <div className="flex items-center gap-4">
                        <img src={item.image} alt={item.name} className="w-20 h-20 rounded-xl object-cover bg-zinc-950 border border-zinc-800 flex-shrink-0" />
                        <div>
                          <h3 className="text-base font-bold text-white">{renderSafe(item.name)}</h3>
                          <span className="text-xs font-mono text-zinc-200 block">{item.optionsLabel || formatOptionsLabel(item.selectedTypes, item.selectedColor) || colorLabel(item.selectedColor) || 'Standard'}</span>
                          <span className="text-sm font-semibold text-zinc-100">£{Number(item.price).toLocaleString('en-GB', { minimumFractionDigits: 2 })}</span>
                        </div>
                      </div>
                      <div className="flex items-center gap-6">
                        <div className="flex items-center gap-3 bg-zinc-950 px-3 py-1.5 rounded-xl border border-zinc-800">
                          <button onClick={() => updateCartQty(item.id, item.selectedColor, -1, item.typeKey || "")} className="text-zinc-400 hover:text-white cursor-pointer">
                            <Minus className="w-4 h-4" />
                          </button>
                          <span className="text-sm font-bold text-white w-6 text-center">{renderSafe(item.qty)}</span>
                          <button onClick={() => updateCartQty(item.id, item.selectedColor, 1, item.typeKey || "")} className="text-zinc-400 hover:text-white cursor-pointer">
                            <Plus className="w-4 h-4" />
                          </button>
                        </div>
                        <button onClick={() => removeFromCart(item.id, item.selectedColor)} className="text-zinc-500 hover:text-rose-400 cursor-pointer">
                          <Trash2 className="w-5 h-5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="bg-zinc-900/80 rounded-3xl border border-zinc-800 p-8 space-y-6 shadow-2xl">
                  <div className="space-y-2">
                    <div className="flex gap-2">
                      <input type="text" placeholder="PROMO CODE" value={appliedCode} onChange={(e) => setAppliedCode(e.target.value)} className="bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2 text-xs uppercase text-white flex-1 outline-none" />
                      <button onClick={handleApplyDiscount} className="bg-slate-800 hover:bg-slate-700 text-zinc-200 text-xs px-4 py-2 rounded-xl font-bold cursor-pointer">
                        Apply
                      </button>
                    </div>
                    {discountError && <p className="text-[11px] text-rose-400">{discountError}</p>}
                    <p className="text-[11px] text-zinc-500">UK shipping ~£{cartShippingGbp().toFixed(2)} at payment (from package size; highest in basket).</p>
                    {appliedDiscount && (
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-[11px] text-emerald-400 font-bold">
                          ✓ {appliedDiscount.code} — saving £{calculateDiscount().toFixed(2)}
                        </p>
                        <button type="button" onClick={handleRemoveDiscount} className="text-[11px] text-zinc-400 hover:text-rose-400 font-semibold">
                          Remove
                        </button>
                      </div>
                    )}
                  </div>
                  <div className="space-y-3 text-sm pt-4 border-t border-zinc-800">
                    <div className="flex justify-between text-zinc-400">
                      <span>Subtotal</span>
                      <span>£{subtotal.toFixed(2)}</span>
                    </div>
                    {appliedDiscount && (
                      <div className="flex justify-between text-emerald-400">
                        <span>Discount</span>
                        <span>-£{calculateDiscount().toFixed(2)}</span>
                      </div>
                    )}
                    <div className="pt-3 border-t border-zinc-800 flex justify-between text-lg font-black text-white">
                      <span>Total</span>
                      <span>£{grandTotal.toFixed(2)}</span>
                    </div>
                  </div>
                  <button onClick={handleInitiateCheckout} className="w-full py-4 rounded-xl bg-white hover:bg-zinc-200 text-zinc-950 font-extrabold text-base transition-all flex items-center justify-center gap-2 cursor-pointer">
                    <Lock className="w-5 h-5" /> Proceed to Secure Checkout
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ORDERS HISTORY (customer) */}
        
        
        {activeTab === 'order-success' && orderSuccess && (
          <div className="max-w-lg mx-auto py-12 sm:py-16 text-center space-y-8">
            <div className="mx-auto w-24 h-24 rounded-full bg-zinc-900 border-2 border-emerald-400/50 flex items-center justify-center shadow-[0_0_40px_rgba(52,211,153,0.25)]">
              <CheckCircle className="w-14 h-14 text-emerald-400" strokeWidth={2.5} />
            </div>
            <div className="space-y-2">
              <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-emerald-400">Payment successful</p>
              <h1 className="text-3xl sm:text-4xl font-semibold text-white tracking-tight">Order confirmed</h1>
              <p className="text-sm text-zinc-400">Your payment went through. We&apos;re preparing your order now.</p>
              <p className="text-xs text-zinc-500">Confirmation email to {orderSuccess.customerEmail || 'your email'} · usually within a few minutes (check spam).</p>
            </div>
            <div className="rounded-2xl border border-emerald-500/20 bg-zinc-900/50 p-4 text-left text-xs text-zinc-300 space-y-2">
              <p className="font-bold text-emerald-300">What happens next</p>
              <ol className="list-decimal list-inside space-y-1 text-zinc-400">
                <li>We receive your payment (already done)</li>
                <li>We pack and dispatch your order</li>
                <li>You get email updates (processing → shipped)</li>
                <li>Track anytime under Order History</li>
              </ol>
            </div>
            <div className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-5 text-left space-y-3 text-sm">
              <div className="flex justify-between gap-3">
                <span className="text-zinc-500">Order</span>
                <span className="font-mono text-white font-bold">{orderSuccess.id}</span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-zinc-500">Status</span>
                <span className="text-emerald-400 font-semibold uppercase tracking-wide">{orderSuccess.status || 'paid'}</span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-zinc-500">Total</span>
                <span className="text-white font-bold">£{Number(orderSuccess.total || 0).toFixed(2)}</span>
              </div>
              {orderSuccess.shippingAddress && (
                <div className="pt-2 border-t border-zinc-800">
                  <p className="text-zinc-500 text-xs mb-1">Ship to</p>
                  <p className="text-zinc-300 text-xs whitespace-pre-wrap">{orderSuccess.shippingAddress}</p>
                </div>
              )}
              {Array.isArray(orderSuccess.items) && orderSuccess.items.length > 0 && (
                <div className="pt-2 border-t border-zinc-800 space-y-1">
                  <p className="text-zinc-500 text-xs">Items</p>
                  {orderSuccess.items.map((it, i) => (
                    <p key={i} className="text-zinc-300 text-xs">
                      {it.qty || 1}× {it.name}
                      {(it.optionsLabel || it.selectedColor) ? ` · ${it.optionsLabel || formatOptionsLabel(it.selectedTypes, it.selectedColor) || colorLabel(it.selectedColor)}` : ''}
                    </p>
                  ))}
                </div>
              )}
            </div>
            <div className="flex flex-col sm:flex-row gap-3 justify-center">
              <button
                type="button"
                onClick={() => { setActiveTab('orders'); window.history.pushState({}, '', '/account/orders'); }}
                className="px-6 py-3 rounded-full bg-emerald-400 text-zinc-950 text-sm font-bold"
              >
                View order status
              </button>
              <button
                type="button"
                onClick={() => { setOrderSuccess(null); navigateTo('shop', '/shop'); }}
                className="px-6 py-3 rounded-full border border-zinc-700 text-white text-sm font-semibold"
              >
                Continue shopping
              </button>
            </div>
          </div>
        )}

        {activeTab === 'order-success' && !orderSuccess && (
          <div className="max-w-md mx-auto py-16 text-center space-y-4">
            <p className="text-zinc-400 text-sm">No recent order on this device.</p>
            <button type="button" onClick={() => navigateTo('orders', '/account/orders')} className="text-emerald-400 text-sm font-semibold">Go to Order History</button>
          </div>
        )}

        {activeTab === 'orders' && (
          <div className="max-w-4xl mx-auto space-y-6">
            <h1 className="text-3xl font-extrabold text-white mb-2">Order History</h1>
            {orders.length === 0 ? (
              <div className="text-center py-20 bg-zinc-900/40 rounded-3xl border border-zinc-800">
                <Package className="w-16 h-16 text-zinc-600 mx-auto mb-4" />
                <h3 className="text-lg font-bold text-zinc-300">No order history found</h3>
                <button onClick={() => setActiveTab('shop')} className="mt-4 px-6 py-3 rounded-xl bg-white text-zinc-950 font-bold text-sm cursor-pointer">
                  Shop
                </button>
              </div>
            ) : (
              <div className="space-y-6">
                {orders.map((order) => (
                  <div key={order.docId || order.id} className="bg-zinc-900/60 rounded-3xl border border-zinc-800 p-6 sm:p-8 space-y-6 shadow-2xl">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-zinc-800">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-base font-black text-white font-mono">{renderSafe(order.id)}</span>
                          <button type="button" onClick={() => copyText(order.id || order.docId, 'Order ID copied')} className="text-[10px] text-orange-400 hover:text-emerald-300 font-semibold">Copy ID</button>
                          <span
                            className={`px-3 py-0.5 rounded-full text-xs font-semibold border ${
                              order.status === 'Delivered'
                                ? 'bg-zinc-900/80 border-emerald-500/30 text-emerald-400'
                                : order.status === 'Shipped'
                                  ? 'bg-zinc-800 border-zinc-600 text-zinc-100'
                                  : order.status === 'Canceled'
                                    ? 'bg-rose-500/10 border-rose-500/30 text-rose-400'
                                    : 'bg-orange-500/10 border-orange-500/30 text-orange-400'
                            }`}
                          >
                            {renderSafe(order.status || 'Processing')}
                          </span>
                        </div>
                        <span className="text-xs text-zinc-400 mt-1 block">
                          Placed on {renderSafe(order.date)} via {renderSafe(order.paymentMethod)}
                        </span>
                        {order.shippingAddress && <span className="text-xs text-zinc-400 mt-1 block">Ship to: {order.shippingAddress}</span>}
                      </div>
                      <div className="text-right">
                        <span className="text-xs text-zinc-500 block">Total</span>
                        <span className="text-xl font-black text-white">£{Number(order.total).toLocaleString('en-GB', { minimumFractionDigits: 2 })}</span>
                      </div>
                    </div>
                    {Array.isArray(order.items) && (
                      <div className="space-y-2">
                        {order.items.map((item, idx) => (
                          <div key={idx} className="flex items-center gap-3 text-xs">
                            {item.image && <img src={item.image} alt="" className="w-10 h-10 rounded-lg object-cover" />}
                            <div>
                              <span className="font-bold text-white">{item.name}</span>
                              <span className="text-zinc-200 ml-2">{item.optionsLabel || formatOptionsLabel(item.selectedTypes, item.selectedColor) || colorLabel(item.selectedColor) || 'Standard'}</span>
                              <span className="text-zinc-400 ml-2">
                                ×{item.qty} · £{(item.price * item.qty).toFixed(2)}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        <footer className="mt-20 border-t border-zinc-800/80 bg-zinc-950">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-10 mb-12">
              <div className="col-span-2 md:col-span-1 space-y-4">
                <div className="flex items-center gap-3">
                  <img src="/logo.jpg?v=4" alt="Zortius" className="h-9 w-auto max-w-[110px] object-contain" />
                  <p className="text-sm font-semibold text-white tracking-tight">Zortius</p>
                </div>
                <p className="text-xs text-zinc-500 leading-relaxed">Hardware listed in the shop only — clear prices, stock, and pre-order dates.</p>
              </div>
              <div>
                <p className="text-[11px] font-medium uppercase tracking-wider text-zinc-500 mb-3">Explore</p>
                <div className="flex flex-col gap-2 text-xs text-zinc-400">
                  <button type="button" onClick={() => navigateTo('shop', '/shop')} className="text-left hover:text-white transition">Shop</button>
                  <button type="button" onClick={() => navigateTo('compare', '/compare')} className="text-left hover:text-white transition">Compare</button>
                  <button type="button" onClick={() => navigateTo('blog', '/blog')} className="text-left hover:text-white transition">Blog</button>
                  <button type="button" onClick={() => navigateTo('newsletter', '/newsletter')} className="text-left hover:text-white transition">Updates</button>
                  <button type="button" onClick={() => navigateTo('forum', '/forum')} className="text-left hover:text-white transition">Forum</button>
                </div>
              </div>
              <div>
                <p className="text-[11px] font-medium uppercase tracking-wider text-zinc-500 mb-3">Company</p>
                <div className="flex flex-col gap-2 text-xs text-zinc-400">
                  <button type="button" onClick={() => navigateTo('about', '/about')} className="text-left hover:text-white transition">About</button>
                  <button type="button" onClick={() => navigateTo('applications', '/careers')} className="text-left hover:text-white transition">Careers</button>
                  <button type="button" onClick={() => navigateTo('faq', '/faq')} className="text-left hover:text-white transition">FAQ</button>
                  <button type="button" onClick={() => navigateTo('shipping', '/shipping')} className="text-left hover:text-white transition">Shipping</button>
                  <button type="button" onClick={() => navigateTo('unsubscribe', '/unsubscribe')} className="text-left hover:text-white transition">Unsubscribe</button>
                  <button type="button" onClick={() => navigateTo('contact', '/contact')} className="text-left hover:text-white transition">Contact</button>
                </div>
              </div>
              <div>
                <p className="text-[11px] font-medium uppercase tracking-wider text-zinc-500 mb-3">Newsletter</p>
                <form onSubmit={handleNewsletterSignup} className="space-y-2">
                  <input type="email" required value={newsletterEmail} onChange={(e) => setNewsletterEmail(e.target.value)} placeholder="Email" className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-white outline-none focus:border-zinc-500" />
                  <button type="submit" disabled={newsletterBusy} className="w-full py-2 rounded-lg bg-white text-zinc-950 text-xs font-semibold hover:bg-zinc-200 disabled:opacity-50">{newsletterBusy ? '…' : 'Subscribe'}</button>
                </form>
              </div>
            </div>
            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-8 border-t border-zinc-900 text-[11px] text-zinc-600">
              <span>© {new Date().getFullYear()} Zortius. All rights reserved. · UK fulfilment · Accounts 16+
                <span className="block sm:inline sm:before:content-['·_'] mt-1 sm:mt-0">
                  Support {SUPPORT_EMAIL} · Admissions {ADMISSIONS_EMAIL} · Hello {HELLO_EMAIL}
                </span>
              </span>
              <div className="flex gap-4">
                <button type="button" onClick={() => navigateTo('privacy', '/privacy')} className="hover:text-zinc-400">Privacy</button>
                <button type="button" onClick={() => navigateTo('terms', '/terms')} className="hover:text-zinc-400">Terms</button>
                <button type="button" onClick={() => setCmdOpen(true)} className="hover:text-zinc-400">Menu</button>
              </div>
            </div>
          </div>
        </footer>
      </main>

      {/* CHECKOUT MODAL — proper address + Stripe */}
      {checkoutModalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-zinc-950/80 backdrop-blur-md">
          <div className="bg-zinc-900 border border-zinc-800 rounded-t-3xl sm:rounded-3xl p-5 sm:p-7 max-w-md w-full shadow-2xl space-y-5 relative max-h-[92vh] overflow-y-auto">
            <button type="button" onClick={() => setCheckoutModalOpen(false)} className="absolute top-5 right-5 p-2 rounded-xl bg-zinc-950 text-zinc-400 hover:text-white">
              <X className="w-5 h-5" />
            </button>
            {!paymentsOpen() ? (
              <>
                <div className="flex items-center gap-2 text-orange-400">
                  <AlertCircle className="w-6 h-6" />
                  <h3 className="text-lg font-extrabold text-white">Checkout unavailable</h3>
                </div>
                <div className="rounded-xl border border-orange-500/40 bg-orange-500/10 p-4 text-sm text-orange-100 leading-relaxed">
                  <p className="font-bold text-orange-200 mb-1">Payments not open for this basket</p>
                  <p>Turn on <strong>Orders OPEN</strong> in Admin → Launch control, or enable purchase on a pre-order product. Your basket is saved.</p>
                </div>
                <button type="button" onClick={() => setCheckoutModalOpen(false)} className="w-full py-3 rounded-xl bg-slate-800 text-white font-bold text-sm">Back to basket</button>
              </>
            ) : (
              <form onSubmit={handleProcessPayment} className="space-y-4">
                <h3 className="text-lg font-extrabold text-white pr-8">Checkout</h3>
                <p className="text-xs text-zinc-400">
                  Items <strong className="text-white">£{grandTotal.toFixed(2)}</strong>
                  {appliedDiscount ? ` · promo ${appliedDiscount.code}` : ''}
                  {' · '}UK shipping <strong className="text-white">£{cartShippingGbp().toFixed(2)}</strong>
                </p>
                <p className="text-[11px] text-zinc-500 leading-relaxed rounded-xl border border-zinc-800 bg-zinc-950/50 p-3">
                  Address and card are entered once on the payment page (UK only). Shipping is a flat UK rate; remote areas use the same rate for simplicity.
                </p>
                <input
                  placeholder="Full name (optional)"
                  value={shipFullName}
                  onChange={(e) => setShipFullName(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2.5 text-sm text-white"
                />
                <p className="text-[11px] text-zinc-500 leading-relaxed">
                  UK only. Shipping shown above. By paying you agree to our{' '}
                  <button type="button" className="text-emerald-400 underline" onClick={() => { setCheckoutModalOpen(false); navigateTo('terms', '/terms'); }}>Terms</button>
                  {' · '}
                  <button type="button" className="text-emerald-400 underline" onClick={() => { setCheckoutModalOpen(false); navigateTo('refunds', '/refunds'); }}>Refunds</button>
                  {' · '}
                  <button type="button" className="text-emerald-400 underline" onClick={() => { setCheckoutModalOpen(false); navigateTo('privacy', '/privacy'); }}>Privacy</button>.
                  Card details are entered on Stripe — not stored on this site.
                </p>
                <button type="submit" disabled={isProcessingPayment} className="w-full py-3.5 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-zinc-950 font-bold text-sm disabled:opacity-50">
                  {isProcessingPayment ? 'Redirecting…' : 'Continue to payment'}
                </button>
              </form>
            )}
          </div>
        </div>
      )}

            {profileModalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-zinc-950/80 backdrop-blur-md">
          <div className="bg-zinc-900 border border-zinc-800 rounded-t-3xl sm:rounded-3xl p-5 sm:p-7 max-w-md w-full shadow-2xl relative max-h-[92vh] overflow-y-auto">
            <button
              onClick={() => {
                if (otpGateActive) {
                  // Must verify or sign out — cannot dismiss gate
                  return;
                }
                setProfileModalOpen(false);
                setAuthError('');
                setEmail('');
                setPassword('');
                setForgotMode(false);
                setForgotSent(false);
                setVerifyMode(false);
              }}
              className="absolute top-5 right-5 p-2 rounded-xl bg-zinc-950 text-zinc-400 hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>

            {sessionUser ? (
              <div className="space-y-6">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-xl bg-zinc-800 border border-zinc-600 flex items-center justify-center">
                    <User className="w-6 h-6 text-zinc-100" />
                  </div>
                  <div>
                    <h3 className="text-lg font-bold text-white">Your Account</h3>
                    <p className="text-xs text-zinc-400">{user.email}</p>
                  </div>
                </div>
                <div className="space-y-2.5">
                  <p className="text-[11px] font-bold text-zinc-500 uppercase tracking-wider">Profile details</p>
                  <div>
                    <label className="block text-xs font-semibold text-zinc-400 mb-1">Display name</label>
                    <input type="text" value={userName} onChange={(e) => setUserName(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2 text-sm text-white focus:outline-none focus:border-emerald-500" />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-zinc-400 mb-1">Phone</label>
                    <input type="tel" value={profilePhone} onChange={(e) => setProfilePhone(e.target.value)} placeholder="+44…" className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2 text-sm text-white focus:outline-none focus:border-emerald-500" />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-zinc-400 mb-1">Company / school</label>
                    <input type="text" value={profileCompany} onChange={(e) => setProfileCompany(e.target.value)} placeholder="Optional" className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2 text-sm text-white focus:outline-none focus:border-emerald-500" />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-zinc-400 mb-1">Location</label>
                    <input type="text" value={profileLocation} onChange={(e) => setProfileLocation(e.target.value)} placeholder="City, country" className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2 text-sm text-white focus:outline-none focus:border-emerald-500" />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-zinc-400 mb-1">Bio</label>
                    <textarea rows="2" value={profileBio} onChange={(e) => setProfileBio(e.target.value)} placeholder="Short intro…" className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2 text-sm text-white focus:outline-none focus:border-emerald-500" />
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await saveUserDataToFirestore(cart, orders, userName);
                      showNotification('Profile saved');
                    }}
                    className="w-full px-4 py-2.5 rounded-xl bg-white hover:bg-zinc-200 text-zinc-950 font-bold text-sm"
                  >
                    Save profile
                  </button>
                </div>
                {isAdminEffective && (
                  <div className="rounded-xl bg-zinc-800 border border-zinc-600 p-3 text-xs text-zinc-200">
                    You are logged in as <strong>{isFullAdmin ? 'Full Admin' : 'Limited Admin'}</strong>
                  </div>
                )}
                <div className="space-y-2 border-t border-zinc-800 pt-4">
                  <button
                    type="button"
                    onClick={() => { setProfileModalOpen(false); navigateTo('orders', '/account/orders'); }}
                    className="w-full text-left px-4 py-3 rounded-xl bg-zinc-950 border border-zinc-800 text-sm text-zinc-200 hover:border-zinc-600 flex items-center justify-between"
                  >
                    <span className="flex items-center gap-2"><Package className="w-4 h-4 text-zinc-100" /> Order history</span>
                    <span className="text-xs text-zinc-500">{orders.length}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => { setProfileModalOpen(false); setContactModalOpen(true); }}
                    className="w-full text-left px-4 py-3 rounded-xl bg-zinc-950 border border-zinc-800 text-sm text-zinc-200 hover:border-zinc-600 flex items-center gap-2"
                  >
                    <Headphones className="w-4 h-4 text-zinc-100" /> Contact support
                  </button>
                  {isAdminEffective && (
                    <button
                      type="button"
                      onClick={() => { setProfileModalOpen(false); navigateTo('admin', '/admin'); }}
                      className="w-full text-left px-4 py-3 rounded-xl bg-zinc-900/80 border border-emerald-500/40 text-sm text-emerald-200 font-bold"
                    >
                      {isFullAdmin ? 'Open admin panel' : 'Open admin (limited)'}
                    </button>
                  )}
                </div>
                <button onClick={handleSignOut} className="w-full py-3 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-rose-300 font-bold text-sm flex items-center justify-center gap-2">
                  <LogOut className="w-4 h-4" /> Sign Out
                </button>
              </div>
            ) : (
              <div className="space-y-5">
                {verifyMode ? (
                  <>
                    <div className="text-center">
                      <h3 className="text-xl font-bold text-white">Enter verification code</h3>
                      <p className="text-xs text-zinc-400 mt-1">You are not signed in until you enter the code sent to <span className="text-zinc-200">{pendingVerifyEmail || email}</span></p>
                      <p className="text-[11px] text-orange-200/90 bg-orange-500/10 border border-orange-500/20 rounded-xl px-3 py-2">Check <strong>Inbox</strong>, <strong>Junk / Spam</strong>, and <strong>Promotions</strong>. Subject looks like “Zortius code 123456”.</p>
                    </div>
                    <form onSubmit={handleVerifyCodeSubmit} className="space-y-3">
                      <input
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        maxLength={6}
                        required
                        value={verifyCode}
                        onChange={(e) => setVerifyCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        placeholder="000000"
                        className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-3 text-center text-2xl tracking-[0.4em] font-mono text-white focus:outline-none focus:border-emerald-500"
                      />
                      {authError && <div className="text-xs text-rose-400 bg-rose-500/10 border border-rose-500/30 rounded-xl p-3">{authError}</div>}
                      <button type="submit" disabled={authSubmitting} className="w-full py-3 rounded-xl bg-white hover:bg-zinc-200 text-zinc-950 font-bold text-sm disabled:opacity-60">
                        {authSubmitting ? 'Checking…' : 'Verify email'}
                      </button>
                      <button type="button" disabled={authSubmitting} onClick={handleResendVerifyCode} className="w-full text-xs text-zinc-100 hover:text-zinc-200">
                        Resend code
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          clearOtpUnlocked(user?.uid);
                          setOtpGateActive(false);
                          setVerifyMode(false);
                          if (auth) await signOut(auth);
                        }}
                        className="w-full text-xs text-zinc-500 hover:text-white"
                      >
                        Cancel and sign out
                      </button>
                    </form>
                  </>
                ) : (
                <>
                <div className="text-center">
                  <h3 className="text-xl font-bold text-white">{authMode === 'login' ? 'Welcome back' : 'Create account'}</h3>
                  <p className="text-xs text-zinc-400 mt-1">{authMode === 'login' ? 'Sign in to continue' : 'Join Zortius'}</p>
                </div>
                <div className="flex bg-zinc-950 rounded-xl p-1 border border-zinc-800">
                  <button onClick={() => { setAuthMode('login'); setAuthError(''); }} className={`flex-1 py-2 rounded-lg text-xs font-bold transition ${authMode === 'login' ? 'bg-white text-zinc-950' : 'text-zinc-400'}`}>
                    Login
                  </button>
                  <button onClick={() => { setAuthMode('signup'); setAuthError(''); }} className={`flex-1 py-2 rounded-lg text-xs font-bold transition ${authMode === 'signup' ? 'bg-white text-zinc-950' : 'text-zinc-400'}`}>
                    Sign Up
                  </button>
                </div>
                <form onSubmit={authMode === 'login' ? handleEmailSignIn : handleEmailSignUp} className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-zinc-400 mb-1">Email</label>
                    <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2 text-sm text-white focus:outline-none focus:border-emerald-500" />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-zinc-400 mb-1">Password</label>
                    <div className="relative">
                      <input type={showPassword ? 'text' : 'password'} required value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-emerald-500 pr-10" />
                      <button type="button" onClick={() => setShowPassword(!showPassword)} className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-white">
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                  {authMode === 'signup' && (
                    <label className="flex items-start gap-2 text-xs text-zinc-400 cursor-pointer">
                      <input type="checkbox" checked={signupAgeOk} onChange={(e) => setSignupAgeOk(e.target.checked)} className="mt-0.5 rounded border-zinc-600" />
                      <span>I confirm I am <strong className="text-zinc-200">16 or older</strong>. Accounts are not offered to children under 16.</span>
                    </label>
                  )}
                  <label className="flex items-center gap-2 text-xs text-zinc-400">
                    <input type="checkbox" checked={rememberMe} onChange={(e) => setRememberMe(e.target.checked)} />
                    Remember me
                  </label>
                  {authError && <div className="text-xs text-rose-400 bg-rose-500/10 border border-rose-500/30 rounded-xl p-3">{authError}</div>}
                  <button type="submit" disabled={authSubmitting} className="w-full py-3 rounded-xl bg-white hover:bg-zinc-200 text-zinc-950 font-bold text-sm flex items-center justify-center gap-2 disabled:opacity-60">
                    {authSubmitting ? <RefreshCw className="w-4 h-4 animate-spin" /> : authMode === 'login' ? <LogIn className="w-4 h-4" /> : <UserCheck className="w-4 h-4" />}
                    {authSubmitting ? 'Please wait...' : authMode === 'login' ? 'Sign In' : 'Create Account'}
                  </button>
                </form>
                {!forgotMode ? (
                  <>
                    <button type="button" onClick={() => { setForgotMode(true); setAuthError(''); setForgotSent(false); }} className="w-full text-center text-xs text-zinc-100 hover:text-zinc-200">
                      Forgot password?
                    </button>
                    <button onClick={handleGoogleSignIn} disabled={authSubmitting} className="w-full py-3 rounded-xl bg-zinc-950 hover:bg-slate-800 border border-zinc-800 text-white font-bold text-sm flex items-center justify-center gap-2">
                      Continue with Google
                    </button>
                    <p className="text-[10px] text-zinc-500 text-center leading-relaxed">
                      By continuing you confirm you are 16+. On phones, Google opens a secure page then returns you here signed in. Use the same browser — not private mode.
                    </p>
                  </>
                ) : (
                  <div className="space-y-3 border-t border-zinc-800 pt-4">
                    <p className="text-sm font-bold text-white">Reset password</p>
                    <p className="text-xs text-zinc-400 leading-relaxed">
                      We email a reset link to your address. We cannot see or send your current password — it is encrypted and only you can set a new one.
                    </p>
                    {forgotSent ? (
                      <div className="rounded-xl bg-zinc-900/80 border border-emerald-500/30 p-3 text-xs text-emerald-300">
                        Reset email sent to <strong>{email}</strong>. Check inbox and spam. Then sign in with the new password.
                      </div>
                    ) : (
                      <form onSubmit={handleForgotPassword} className="space-y-3">
                        <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Account email" className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-emerald-500" />
                        {authError && <div className="text-xs text-rose-400 bg-rose-500/10 border border-rose-500/30 rounded-xl p-3">{authError}</div>}
                        <button type="submit" disabled={authSubmitting} className="w-full py-3 rounded-xl bg-white hover:bg-zinc-200 text-zinc-950 font-bold text-sm disabled:opacity-60">
                          {authSubmitting ? 'Sending…' : 'Send reset email'}
                        </button>
                      </form>
                    )}
                    <button type="button" onClick={() => { setForgotMode(false); setForgotSent(false); setAuthError(''); }} className="w-full text-center text-xs text-zinc-400 hover:text-white">
                      ← Back to sign in
                    </button>
                    <button type="button" onClick={() => { setProfileModalOpen(false); setContactModalOpen(true); setForgotMode(false); }} className="w-full text-center text-xs text-zinc-100 hover:text-zinc-200">
                      Still stuck? Contact support
                    </button>
                  </div>
                )}
                </>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
    </ErrorBoundary>
  );
}
