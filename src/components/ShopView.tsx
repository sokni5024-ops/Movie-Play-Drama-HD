import { useEffect, useMemo, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  AlertCircle,
  Bot,
  Briefcase,
  Check,
  CheckCircle2,
  Clock,
  Crown,
  ExternalLink,
  Eye,
  EyeOff,
  Home,
  ImagePlus,
  LocateFixed,
  Lock,
  MapPin,
  Minus,
  Navigation,
  Package,
  Pencil,
  Phone,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  Sparkles,
  Store,
  Tag,
  Trash2,
  Truck,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import {
  CAMBODIA_DELIVERY_CARRIERS,
  CAMBODIA_PROVINCES,
  compressImageFile,
  DEFAULT_APP_SETTINGS,
  DEFAULT_HERO_BANNER,
  DeliveryAddressDraft,
  DeliveryCarrierId,
  evaluateShopSellerEligibility,
  formatDateTime,
  formatDeliveryAddressForOrder,
  generateId,
  getDeliveryCarrierLabel,
  parseDeliveryGpsFromAddress,
  SHOP_CATEGORIES,
  SHOP_HERO_DEFAULT_IMAGE,
  SHOP_PRODUCT_DEFAULT_IMAGE,
  toMillis,
} from '../lib/utils';
import type {
  AppSettings,
  PaymentRequest,
  ShopOrder,
  ShopProduct,
  UserProfile,
} from '../types/app';

interface ShopViewProps {
  userProfile: UserProfile;
  isAdmin: boolean;
  settings: AppSettings;
  products: ShopProduct[];
  orders: ShopOrder[];
  userPayments: PaymentRequest[];
  nowMs: number;
  onOpenVipModal: () => void;
  onOpenSupportChat: () => void;
  onGoHome: () => void;
  onQuickToggleShopOpen?: (open: boolean) => Promise<void>;
}

interface CartEntry {
  product: ShopProduct;
  quantity: number;
}

interface AiGateVerification {
  checked: boolean;
  loading: boolean;
  allowed: boolean;
  tier: string;
  aiMessage: string;
  engine: string;
  checkedAt: string;
}

export function ShopView({
  userProfile,
  isAdmin,
  settings,
  products,
  orders,
  userPayments,
  nowMs,
  onOpenVipModal,
  onOpenSupportChat,
  onGoHome,
  onQuickToggleShopOpen,
}: ShopViewProps) {
  const shopOpen = Boolean(settings.shopEnabled);
  const sellerFeeUsd = typeof settings.shopSellerFeeUsd === 'number' ? settings.shopSellerFeeUsd : 0.5;
  const sellerFeeKhr =
    typeof settings.shopSellerFeeKhr === 'number'
      ? settings.shopSellerFeeKhr
      : Math.round(sellerFeeUsd * 4000);
  const shopTitle = settings.shopTitle?.trim() || 'ហាងលក់អីវ៉ាន់ Movie Play Drama HD';
  const shopHeroImageUrl = settings.shopHeroImageUrl?.trim() || SHOP_HERO_DEFAULT_IMAGE;

  const [shopTab, setShopTab] = useState<'browse' | 'seller' | 'orders'>('browse');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>(SHOP_CATEGORIES[0]);
  const [localCustomCategories, setLocalCustomCategories] = useState<string[]>([]);
  const [showAddCategoryInput, setShowAddCategoryInput] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [savingCategory, setSavingCategory] = useState(false);

  // Admin Storefront Hero Image Modal
  const [showHeroEditor, setShowHeroEditor] = useState(false);
  const [heroImageDraft, setHeroImageDraft] = useState(settings.shopHeroImageUrl || '');
  const [heroTitleDraft, setHeroTitleDraft] = useState(shopTitle);
  const [savingShopHero, setSavingShopHero] = useState(false);

  // Product Detail & Cart
  const [activeProduct, setActiveProduct] = useState<ShopProduct | null>(null);
  const [pdpQuantity, setPdpQuantity] = useState(1);
  const [cart, setCart] = useState<CartEntry[]>([]);
  const [showCartDrawer, setShowCartDrawer] = useState(false);

  // Delivery-App Checkout & Saved Address State
  const deliveryStorageKey = `khemara_delivery_addr_${userProfile.uid}`;
  const [deliveryCarrier, setDeliveryCarrier] = useState<DeliveryCarrierId>('vireak_buntham');
  const [customCarrierName, setCustomCarrierName] = useState('');
  const [addressLabel, setAddressLabel] = useState<'ផ្ទះ' | 'កន្លែងធ្វើការ' | 'ផ្សេងៗ'>('ផ្ទះ');
  const [buyerName, setBuyerName] = useState(userProfile.displayName || '');
  const [buyerPhone, setBuyerPhone] = useState('');
  const [deliveryProvince, setDeliveryProvince] = useState<string>(CAMBODIA_PROVINCES[0]);
  const [districtStreet, setDistrictStreet] = useState('');
  const [deliveryLandmark, setDeliveryLandmark] = useState('');
  const [deliveryGpsCoords, setDeliveryGpsCoords] = useState('');
  const [gpsDetecting, setGpsDetecting] = useState(false);
  const [gpsNotice, setGpsNotice] = useState('');
  const [isEditingDelivery, setIsEditingDelivery] = useState(true);
  const [checkoutPayMethod, setCheckoutPayMethod] = useState<'COD' | 'ABA' | 'ACLEDA'>('COD');
  const [checkoutNote, setCheckoutNote] = useState('');
  const [checkoutError, setCheckoutError] = useState('');
  const [placingOrder, setPlacingOrder] = useState(false);
  const [confirmedOrderIds, setConfirmedOrderIds] = useState<string[]>([]);

  const selectedCarrierMeta = useMemo(
    () =>
      CAMBODIA_DELIVERY_CARRIERS.find((c) => c.id === deliveryCarrier) ||
      CAMBODIA_DELIVERY_CARRIERS[0],
    [deliveryCarrier]
  );

  useEffect(() => {
    try {
      const raw = localStorage.getItem(deliveryStorageKey);
      if (!raw) return;
      const saved = JSON.parse(raw) as Partial<DeliveryAddressDraft>;
      if (
        saved.carrier &&
        CAMBODIA_DELIVERY_CARRIERS.some((c) => c.id === saved.carrier)
      ) {
        setDeliveryCarrier(saved.carrier);
      }
      if (saved.customCarrierName) setCustomCarrierName(saved.customCarrierName);
      if (saved.label === 'ផ្ទះ' || saved.label === 'កន្លែងធ្វើការ' || saved.label === 'ផ្សេងៗ') {
        setAddressLabel(saved.label);
      }
      if (saved.recipientName?.trim()) setBuyerName(saved.recipientName);
      if (saved.phone?.trim()) setBuyerPhone(saved.phone);
      if (saved.province?.trim()) setDeliveryProvince(saved.province);
      if (saved.districtStreet?.trim()) setDistrictStreet(saved.districtStreet);
      if (saved.landmark) setDeliveryLandmark(saved.landmark);
      if (saved.gpsCoords) setDeliveryGpsCoords(saved.gpsCoords);
      if (saved.recipientName?.trim() && saved.phone?.trim() && saved.districtStreet?.trim()) {
        setIsEditingDelivery(false);
      }
    } catch {
      // Ignore corrupted local delivery storage
    }
  }, [deliveryStorageKey]);

  // Seller AI Gatekeeper State (Free Unlimited AI)
  const localEligibility = useMemo(
    () => evaluateShopSellerEligibility(userProfile, nowMs),
    [userProfile, nowMs]
  );
  const [aiGate, setAiGate] = useState<AiGateVerification>({
    checked: false,
    loading: false,
    allowed: localEligibility.allowed,
    tier: localEligibility.tier,
    aiMessage: localEligibility.summaryKhmer,
    engine: 'free-unlimited-ai-policy',
    checkedAt: '',
  });

  // Seller $0.50 Monthly Payment Form State
  const [bankMethod, setBankMethod] = useState<'ABA' | 'ACLEDA'>('ABA');
  const [receiptPreview, setReceiptPreview] = useState('');
  const [paymentNote, setPaymentNote] = useState('');
  const [submittingSellerPay, setSubmittingSellerPay] = useState(false);
  const [sellerPayStatus, setSellerPayStatus] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );

  // Seller Product Creation & Edit Form State
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [prodTitle, setProdTitle] = useState('');
  const [prodDesc, setProdDesc] = useState('');
  const [prodCategory, setProdCategory] = useState<string>(SHOP_CATEGORIES[0]);
  const [isCustomCategoryMode, setIsCustomCategoryMode] = useState(false);
  const [prodPriceUsd, setProdPriceUsd] = useState<string>('5.00');
  const [prodPriceKhr, setProdPriceKhr] = useState<string>('20000');
  const [prodStock, setProdStock] = useState<string>('10');
  const [prodPhone, setProdPhone] = useState<string>('');
  const [prodTelegram, setProdTelegram] = useState<string>('');
  const [prodImageUrl, setProdImageUrl] = useState<string>('');
  const [aiProductLoading, setAiProductLoading] = useState(false);
  const [publishingProduct, setPublishingProduct] = useState(false);
  const [feedbackBanner, setFeedbackBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );

  const availableCategories = useMemo(() => {
    const set = new Set<string>(['ទំនិញទាំងអស់']);
    for (const c of settings.shopCustomCategories || []) {
      const trimmed = (c || '').trim();
      if (trimmed) set.add(trimmed);
    }
    for (const c of localCustomCategories) {
      const trimmed = (c || '').trim();
      if (trimmed) set.add(trimmed);
    }
    for (const p of products) {
      if (p.status === 'active' || p.sellerUid === userProfile.uid) {
        const trimmed = (p.category || '').trim();
        if (trimmed) set.add(trimmed);
      }
    }
    return Array.from(set);
  }, [settings.shopCustomCategories, localCustomCategories, products, userProfile.uid]);

  // Run Free Unlimited AI Verification when Seller Center opens or profile flags change
  const runAiSellerCheck = async () => {
    setAiGate((prev) => ({ ...prev, loading: true }));
    try {
      const idToken = await auth.currentUser?.getIdToken();
      const res = await fetch('/api/ai/verify-seller-access', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          profile: {
            displayName: userProfile.displayName,
            uniqueUserId: userProfile.uniqueUserId,
            role: userProfile.role,
            isVip: userProfile.isVip,
            vipExpiresAt: userProfile.vipExpiresAt,
            shopSellerActive: userProfile.shopSellerActive,
            shopSellerExpiresAt: userProfile.shopSellerExpiresAt,
            isBanned: userProfile.isBanned,
            shopSellerBlocked: userProfile.shopSellerBlocked,
          },
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          allowed: boolean;
          tier: string;
          aiMessage: string;
          engine: string;
          checkedAt: string;
        };
        setAiGate({
          checked: true,
          loading: false,
          allowed: Boolean(data.allowed) && localEligibility.allowed,
          tier: data.tier || localEligibility.tier,
          aiMessage: data.aiMessage || localEligibility.summaryKhmer,
          engine: data.engine || 'free-unlimited-ai',
          checkedAt: data.checkedAt || new Date().toISOString(),
        });
        return;
      }
    } catch {
      // Fallback to local policy
    }
    setAiGate({
      checked: true,
      loading: false,
      allowed: localEligibility.allowed,
      tier: localEligibility.tier,
      aiMessage: localEligibility.summaryKhmer,
      engine: 'free-unlimited-ai-policy',
      checkedAt: new Date().toISOString(),
    });
  };

  useEffect(() => {
    if (shopTab === 'seller') {
      void runAiSellerCheck();
    }
  }, [
    shopTab,
    userProfile.isVip,
    userProfile.vipExpiresAt,
    userProfile.shopSellerActive,
    userProfile.shopSellerExpiresAt,
    userProfile.isBanned,
    userProfile.shopSellerBlocked,
  ]);

  const activeCatalogProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products
      .filter((p) => {
        if (p.status !== 'active') return false;
        if (selectedCategory !== SHOP_CATEGORIES[0] && p.category !== selectedCategory) {
          return false;
        }
        if (q) {
          const hay = `${p.title} ${p.description} ${p.category} ${p.sellerName}`.toLowerCase();
          return hay.includes(q);
        }
        return true;
      })
      .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
  }, [products, searchQuery, selectedCategory]);

  const myProducts = useMemo(
    () =>
      products
        .filter((p) => p.sellerUid === userProfile.uid)
        .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt)),
    [products, userProfile.uid]
  );

  const myBuyerOrders = useMemo(
    () =>
      orders
        .filter((o) => o.buyerUid === userProfile.uid)
        .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt)),
    [orders, userProfile.uid]
  );

  const mySellerOrders = useMemo(
    () =>
      orders
        .filter((o) => o.sellerUid === userProfile.uid)
        .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt)),
    [orders, userProfile.uid]
  );

  const mySellerPayments = useMemo(
    () => userPayments.filter((p) => p.purpose === 'shop_seller'),
    [userPayments]
  );
  const hasPendingSellerPayment = mySellerPayments.some((p) => p.status === 'pending');

  const cartCount = cart.reduce((acc, c) => acc + c.quantity, 0);
  const cartTotalUsd = cart.reduce((acc, c) => acc + c.product.priceUsd * c.quantity, 0);
  const cartTotalKhr = cart.reduce((acc, c) => acc + c.product.priceKhr * c.quantity, 0);

  const addToCart = (product: ShopProduct, qty = 1, silent = false) => {
    if (product.stock <= 0) {
      setFeedbackBanner({ type: 'err', text: 'ទំនិញនេះអស់ស្តុកហើយ។' });
      return false;
    }
    setCart((prev) => {
      const existing = prev.find((item) => item.product.id === product.id);
      if (existing) {
        return prev.map((item) =>
          item.product.id === product.id
            ? { ...item, quantity: Math.min(product.stock, item.quantity + qty) }
            : item
        );
      }
      return [...prev, { product, quantity: Math.min(product.stock, Math.max(1, qty)) }];
    });
    setConfirmedOrderIds([]);
    if (!silent) {
      setFeedbackBanner({ type: 'ok', text: `បានបន្ថែម "${product.title}" ចូលកន្ត្រក!` });
    }
    return true;
  };

  const handleBuyNowWithDelivery = (product: ShopProduct, qty = 1) => {
    const added = addToCart(product, qty, true);
    if (!added) return;
    setCheckoutError('');
    const addressComplete =
      buyerName.trim().length >= 2 &&
      buyerPhone.trim().length >= 4 &&
      districtStreet.trim().length >= 4;
    setIsEditingDelivery(!addressComplete);
    setShowCartDrawer(true);
  };

  const handleDetectCurrentLocation = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsNotice('ឧបករណ៍នេះមិនគាំទ្រការចាប់យកទីតាំង GPS ស្វ័យប្រវត្តិទេ។ សូមវាយបញ្ចូលអាសយដ្ឋានដោយផ្ទាល់។');
      return;
    }
    setGpsDetecting(true);
    setGpsNotice('');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude.toFixed(5);
        const lng = pos.coords.longitude.toFixed(5);
        setDeliveryGpsCoords(`${lat},${lng}`);
        setGpsNotice(`បានចាប់យកទីតាំង GPS (${lat}, ${lng}) រួចរាល់!`);
        setGpsDetecting(false);
      },
      () => {
        setGpsNotice('មិនអាចទាញយក GPS បានទេ (សូមបើក Location ឬវាយអាសយដ្ឋានលម្អិតខាងក្រោម)។');
        setGpsDetecting(false);
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const persistDeliveryProfile = () => {
    try {
      const draft: DeliveryAddressDraft = {
        carrier: deliveryCarrier,
        customCarrierName: customCarrierName.trim(),
        label: addressLabel,
        recipientName: buyerName.trim(),
        phone: buyerPhone.trim(),
        province: deliveryProvince,
        districtStreet: districtStreet.trim(),
        landmark: deliveryLandmark.trim(),
        gpsCoords: deliveryGpsCoords.trim(),
      };
      localStorage.setItem(deliveryStorageKey, JSON.stringify(draft));
    } catch {
      // Ignore storage quota errors
    }
  };

  const handleSaveDeliveryCard = () => {
    if (deliveryCarrier === 'other_carrier' && customCarrierName.trim().length < 2) {
      setCheckoutError('សូមបញ្ជាក់ឈ្មោះក្រុមហ៊ុនដឹកជញ្ជូន (ឧ. Capitol / Flash / Kerry)។');
      return;
    }
    if (buyerName.trim().length < 2) {
      setCheckoutError('សូមបញ្ចូលឈ្មោះអ្នកទទួលទំនិញ។');
      return;
    }
    if (buyerPhone.trim().length < 4) {
      setCheckoutError('សូមបញ្ចូលលេខទូរស័ព្ទទាក់ទងដើម្បីអ្នកដឹកជញ្ជូនហៅពេលទៅដល់។');
      return;
    }
    if (districtStreet.trim().length < 4) {
      setCheckoutError('សូមបញ្ចូលអាសយដ្ឋានសាខាដឹកជញ្ជូន (ឧ. សាខាវិរៈប៊ុនថាំ / ZTO) ឬអាសយដ្ឋានផ្ទះឱ្យបានច្បាស់លាស់។');
      return;
    }
    setCheckoutError('');
    persistDeliveryProfile();
    setIsEditingDelivery(false);
  };

  const updateCartQty = (productId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) =>
          item.product.id === productId
            ? {
                ...item,
                quantity: Math.min(item.product.stock, item.quantity + delta),
              }
            : item
        )
        .filter((item) => item.quantity > 0)
    );
  };

  const handleCheckoutSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cart.length === 0) return;
    if (deliveryCarrier === 'other_carrier' && customCarrierName.trim().length < 2) {
      setCheckoutError('សូមបញ្ជាក់ឈ្មោះក្រុមហ៊ុនដឹកជញ្ជូនជាមុនសិន។');
      setIsEditingDelivery(true);
      return;
    }
    if (buyerName.trim().length < 2) {
      setCheckoutError('សូមបំពេញឈ្មោះអ្នកទទួលទំនិញជាមុនសិន។');
      setIsEditingDelivery(true);
      return;
    }
    if (buyerPhone.trim().length < 4) {
      setCheckoutError('សូមបំពេញលេខទូរស័ព្ទទាក់ទង (យ៉ាងតិច ៤ ខ្ទង់) ជាមុនសិន។');
      setIsEditingDelivery(true);
      return;
    }
    if (districtStreet.trim().length < 4) {
      setCheckoutError('សូមបំពេញអាសយដ្ឋានសាខា វិរៈប៊ុនថាំ / ZTO / ឬអាសយដ្ឋានផ្ទះដឹកជញ្ជូនជាមុនសិន។');
      setIsEditingDelivery(true);
      return;
    }

    const formattedShippingAddress = formatDeliveryAddressForOrder({
      carrier: deliveryCarrier,
      customCarrierName: customCarrierName.trim(),
      label: addressLabel,
      recipientName: buyerName,
      phone: buyerPhone,
      province: deliveryProvince,
      districtStreet,
      landmark: deliveryLandmark,
      gpsCoords: deliveryGpsCoords,
    });

    if (formattedShippingAddress.length < 4) {
      setCheckoutError('អាសយដ្ឋានដឹកជញ្ជូនមិនត្រឹមត្រូវទេ សូមពិនិត្យម្តងទៀត។');
      setIsEditingDelivery(true);
      return;
    }

    setCheckoutError('');
    persistDeliveryProfile();
    setIsEditingDelivery(false);
    setPlacingOrder(true);
    const createdIds: string[] = [];
    try {
      for (const entry of cart) {
        const orderId = generateId('ord');
        const unitUsd = entry.product.priceUsd;
        const totalUsd = Number((unitUsd * entry.quantity).toFixed(2));
        const totalKhr = Math.round(entry.product.priceKhr * entry.quantity);

        await setDoc(doc(collection(db, 'shopOrders'), orderId), {
          id: orderId,
          productId: entry.product.id,
          productTitle: entry.product.title.slice(0, 180),
          productImageUrl: entry.product.imageUrl || SHOP_PRODUCT_DEFAULT_IMAGE,
          quantity: entry.quantity,
          unitPriceUsd: unitUsd,
          totalUsd,
          totalKhr,
          buyerUid: userProfile.uid,
          buyerUniqueId: userProfile.uniqueUserId,
          buyerName: buyerName.trim().slice(0, 80),
          buyerPhone: buyerPhone.trim().slice(0, 64),
          shippingAddress: formattedShippingAddress,
          paymentMethod: checkoutPayMethod,
          paymentProofNote: checkoutNote.trim().slice(0, 300),
          sellerUid: entry.product.sellerUid,
          sellerName: entry.product.sellerName.slice(0, 80),
          status: 'pending',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        createdIds.push(orderId);

        // Notify seller about new order including Delivery address
        if (entry.product.sellerUid !== userProfile.uid) {
          const notifId = generateId('notif');
          await setDoc(doc(collection(db, 'notifications'), notifId), {
            id: notifId,
            targetScope: 'user',
            targetUid: entry.product.sellerUid,
            type: 'shop_order_placed',
            title: `ការបញ្ជាទិញថ្មី៖ ${entry.product.title.slice(0, 80)}`,
            message: `${buyerName.trim()} បានបញ្ជាទិញ ${entry.quantity}x ($${totalUsd.toFixed(2)} · ${checkoutPayMethod}) | ទូរស័ព្ទ៖ ${buyerPhone.trim()} | ដឹកទៅ៖ ${formattedShippingAddress.slice(0, 140)}`,
            videoId: '',
            playlistId: '',
            thumbnailUrl: entry.product.imageUrl || '',
            actorName: buyerName.trim().slice(0, 80),
            actorUniqueId: userProfile.uniqueUserId,
            createdAt: serverTimestamp(),
          });
        }
      }

      setConfirmedOrderIds(createdIds);
      setCart([]);
      setCheckoutNote('');
      setFeedbackBanner({
        type: 'ok',
        text: `បញ្ជាទិញជោគជ័យ (${createdIds.length} មុខ)! អាសយដ្ឋានដឹកជញ្ជូនរបស់អ្នកត្រូវបានផ្ញើទៅអ្នកលក់រួចរាល់។`,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'shopOrders');
    } finally {
      setPlacingOrder(false);
    }
  };

  const handleSellerPaymentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!receiptPreview) {
      setSellerPayStatus({
        type: 'err',
        text: 'សូម Upload រូបភាពវិក្កយប័ត្របង់ប្រាក់ $0.50 ជាមុនសិន។',
      });
      return;
    }

    setSubmittingSellerPay(true);
    setSellerPayStatus(null);
    const reqId = generateId('pay');
    const notifId = generateId('notif');

    try {
      await setDoc(doc(collection(db, 'paymentRequests'), reqId), {
        id: reqId,
        userUid: userProfile.uid,
        userUniqueId: userProfile.uniqueUserId,
        userName: userProfile.displayName,
        userEmail: userProfile.email,
        bankMethod,
        purpose: 'shop_seller',
        amountUsd: sellerFeeUsd,
        receiptImageUrl: receiptPreview,
        transactionNote: paymentNote.trim().slice(0, 280),
        status: 'pending',
        adminNote: '',
        reviewedBy: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await setDoc(doc(collection(db, 'notifications'), notifId), {
        id: notifId,
        targetScope: 'admin',
        targetUid: '',
        type: 'payment_submitted',
        title: `សំណើបើកលក់ទំនិញហាង ($${sellerFeeUsd.toFixed(2)}/ខែ · ${bankMethod})`,
        message: `${userProfile.displayName} (ID: ${userProfile.uniqueUserId}) បានផ្ញើវិក្កយប័ត្រ $${sellerFeeUsd.toFixed(2)} ដើម្បីដាក់លក់ទំនិញក្នុងហាង។`,
        videoId: '',
        playlistId: '',
        thumbnailUrl: receiptPreview,
        actorName: userProfile.displayName,
        actorUniqueId: userProfile.uniqueUserId,
        createdAt: serverTimestamp(),
      });

      setReceiptPreview('');
      setPaymentNote('');
      setSellerPayStatus({
        type: 'ok',
        text: 'បានបញ្ជូនវិក្កយប័ត្រ $0.50/ខែ ជោគជ័យ! សូមរង់ចាំ Admin Approve ដើម្បីបើកសិទ្ធិដាក់លក់។',
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `paymentRequests/${reqId}`);
    } finally {
      setSubmittingSellerPay(false);
    }
  };

  const handleAiGenerateProduct = async (withImage: boolean) => {
    const topic = prodTitle.trim() || prodDesc.trim();
    if (!topic) {
      setFeedbackBanner({
        type: 'err',
        text: 'សូមសរសេរឈ្មោះទំនិញបឋមជាមុនសិន ដើម្បីឱ្យ AI Free Model ជួយរៀបចំទិន្នន័យ។',
      });
      return;
    }
    setAiProductLoading(true);
    setFeedbackBanner(null);
    try {
      const idToken = await auth.currentUser?.getIdToken();
      const res = await fetch('/api/ai/generate-shop-product', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ topic, generateImage: withImage }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'AI error');
      if (data.title) setProdTitle(data.title);
      if (data.description) setProdDesc(data.description);
      if (data.category && typeof data.category === 'string') {
        const cat = data.category.trim().slice(0, 64) || 'ទំនិញទាំងអស់';
        setProdCategory(cat);
        if (!availableCategories.includes(cat)) {
          setLocalCustomCategories((prev) => Array.from(new Set([...prev, cat])));
        }
      }
      if (data.generatedImageUrl) {
        setProdImageUrl(data.generatedImageUrl);
      }
      setFeedbackBanner({
        type: 'ok',
        text: withImage
          ? 'Free AI បានសរសេរព័ត៌មាន និងបង្កើតរូបភាពទំនិញរួចរាល់!'
          : 'Free AI បានសរសេរព័ត៌មានទំនិញរួចរាល់!',
      });
    } catch (err) {
      setFeedbackBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'មិនអាចប្រើ AI បានទេ',
      });
    } finally {
      setAiProductLoading(false);
    }
  };

  const resetProductForm = () => {
    setEditingProductId(null);
    setProdTitle('');
    setProdDesc('');
    setProdCategory('ទំនិញទាំងអស់');
    setIsCustomCategoryMode(false);
    setProdPriceUsd('5.00');
    setProdPriceKhr('20000');
    setProdStock('10');
    setProdPhone('');
    setProdTelegram('');
    setProdImageUrl('');
  };

  const handleStartEditProduct = (p: ShopProduct) => {
    setEditingProductId(p.id);
    setProdTitle(p.title);
    setProdDesc(p.description || '');
    setProdCategory(p.category || 'ទំនិញទាំងអស់');
    setIsCustomCategoryMode(false);
    setProdPriceUsd(String(p.priceUsd));
    setProdPriceKhr(String(p.priceKhr));
    setProdStock(String(p.stock));
    setProdPhone(p.contactPhone || '');
    setProdTelegram(p.contactTelegram || '');
    setProdImageUrl(p.imageUrl || '');
    setFeedbackBanner({
      type: 'ok',
      text: `កំពុងកែសម្រួលទំនិញ "${p.title}" — អ្នកអាចផ្លាស់ប្តូររូបភាព តម្លៃ ឬប្រភេទទំនិញបាន។`,
    });
  };

  const handleAddCustomCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newCategoryName.trim().slice(0, 64);
    if (!cleaned) return;
    if (cleaned === 'ទំនិញទាំងអស់') {
      setSelectedCategory('ទំនិញទាំងអស់');
      setShowAddCategoryInput(false);
      setNewCategoryName('');
      return;
    }

    if (isAdmin) {
      setSavingCategory(true);
      try {
        const nextCats = Array.from(
          new Set([...(settings.shopCustomCategories || []), cleaned])
        ).slice(0, 40);
        await setDoc(doc(db, 'appSettings', 'config'), {
          ...DEFAULT_APP_SETTINGS,
          ...settings,
          heroBanner: settings.heroBanner || DEFAULT_HERO_BANNER,
          publicAppUrl: settings.publicAppUrl || '',
          shopHeroImageUrl: settings.shopHeroImageUrl || '',
          shopCustomCategories: nextCats,
          updatedAt: serverTimestamp(),
        });
        setFeedbackBanner({
          type: 'ok',
          text: `បានបង្កើតប្រភេទទំនិញ "${cleaned}" ដោយជោគជ័យ!`,
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, 'appSettings/config');
      } finally {
        setSavingCategory(false);
      }
    } else {
      setLocalCustomCategories((prev) => Array.from(new Set([...prev, cleaned])));
      setProdCategory(cleaned);
      setFeedbackBanner({
        type: 'ok',
        text: `បានបង្កើតប្រភេទ "${cleaned}" រួចរាល់! ប្រភេទនេះត្រូវបានជ្រើសរើសសម្រាប់ដាក់លក់ទំនិញថ្មីរបស់អ្នក។`,
      });
    }

    setSelectedCategory(cleaned);
    setNewCategoryName('');
    setShowAddCategoryInput(false);
  };

  const handleRemoveCustomCategory = async (catToRemove: string) => {
    if (!isAdmin || catToRemove === 'ទំនិញទាំងអស់') return;
    try {
      const nextCats = (settings.shopCustomCategories || []).filter((c) => c !== catToRemove);
      await setDoc(doc(db, 'appSettings', 'config'), {
        ...DEFAULT_APP_SETTINGS,
        ...settings,
        heroBanner: settings.heroBanner || DEFAULT_HERO_BANNER,
        publicAppUrl: settings.publicAppUrl || '',
        shopHeroImageUrl: settings.shopHeroImageUrl || '',
        shopCustomCategories: nextCats,
        updatedAt: serverTimestamp(),
      });
      if (selectedCategory === catToRemove) {
        setSelectedCategory('ទំនិញទាំងអស់');
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'appSettings/config');
    }
  };

  const handleSaveShopHeroSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    setSavingShopHero(true);
    try {
      await setDoc(doc(db, 'appSettings', 'config'), {
        ...DEFAULT_APP_SETTINGS,
        ...settings,
        heroBanner: settings.heroBanner || DEFAULT_HERO_BANNER,
        publicAppUrl: settings.publicAppUrl || '',
        shopTitle: heroTitleDraft.trim().slice(0, 120) || DEFAULT_APP_SETTINGS.shopTitle,
        shopHeroImageUrl: heroImageDraft.trim().slice(0, 250000),
        shopCustomCategories: settings.shopCustomCategories || [],
        updatedAt: serverTimestamp(),
      });
      setShowHeroEditor(false);
      setFeedbackBanner({
        type: 'ok',
        text: 'បានរក្សាទុករូបភាព និងចំណងជើងហាងដោយជោគជ័យ!',
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'appSettings/config');
    } finally {
      setSavingShopHero(false);
    }
  };

  const handlePublishProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!localEligibility.allowed) {
      setFeedbackBanner({
        type: 'err',
        text: 'គណនីរបស់អ្នកមិនមានសិទ្ធិដាក់លក់ទំនិញទេ។ សូមពិនិត្យ VIP ឬបង់ $0.50/ខែ ជាមុនសិន។',
      });
      return;
    }
    if (!prodTitle.trim()) {
      setFeedbackBanner({ type: 'err', text: 'សូមបញ្ចូលឈ្មោះទំនិញ។' });
      return;
    }

    const usd = Math.max(0.01, Number(prodPriceUsd) || 0);
    const khr = Math.max(100, Number(prodPriceKhr) || Math.round(usd * 4000));
    const stockNum = Math.max(0, Math.round(Number(prodStock) || 0));
    const finalCategory = prodCategory.trim().slice(0, 64) || 'ទំនិញទាំងអស់';

    setPublishingProduct(true);
    try {
      if (editingProductId) {
        await updateDoc(doc(db, 'shopProducts', editingProductId), {
          title: prodTitle.trim().slice(0, 180),
          description: prodDesc.trim().slice(0, 3000),
          priceUsd: Number(usd.toFixed(2)),
          priceKhr: khr,
          category: finalCategory,
          stock: stockNum,
          imageUrl: (prodImageUrl || SHOP_PRODUCT_DEFAULT_IMAGE).slice(0, 250000),
          contactPhone: prodPhone.trim().slice(0, 64),
          contactTelegram: prodTelegram.trim().slice(0, 120),
          updatedAt: serverTimestamp(),
        });
        resetProductForm();
        setFeedbackBanner({
          type: 'ok',
          text: 'បានកែសម្រួលព័ត៌មាន និងរូបភាពទំនិញរួចរាល់!',
        });
      } else {
        const productId = generateId('prod');
        await setDoc(doc(collection(db, 'shopProducts'), productId), {
          id: productId,
          sellerUid: userProfile.uid,
          sellerUniqueId: userProfile.uniqueUserId,
          sellerName: userProfile.displayName,
          sellerTier: localEligibility.tier === 'none' ? 'monthly_fee' : localEligibility.tier,
          title: prodTitle.trim().slice(0, 180),
          description: prodDesc.trim().slice(0, 3000),
          priceUsd: Number(usd.toFixed(2)),
          priceKhr: khr,
          category: finalCategory,
          stock: stockNum,
          imageUrl: (prodImageUrl || SHOP_PRODUCT_DEFAULT_IMAGE).slice(0, 250000),
          contactPhone: prodPhone.trim().slice(0, 64),
          contactTelegram: prodTelegram.trim().slice(0, 120),
          status: 'active',
          soldCount: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        resetProductForm();
        setFeedbackBanner({
          type: 'ok',
          text: 'បានដាក់លក់ទំនិញក្នុងហាងដោយជោគជ័យ!',
        });
      }
    } catch (err) {
      handleFirestoreError(
        err,
        editingProductId ? OperationType.UPDATE : OperationType.CREATE,
        editingProductId ? `shopProducts/${editingProductId}` : 'shopProducts'
      );
    } finally {
      setPublishingProduct(false);
    }
  };

  const handleToggleProductVisibility = async (p: ShopProduct) => {
    try {
      await updateDoc(doc(db, 'shopProducts', p.id), {
        status: p.status === 'active' ? 'hidden' : 'active',
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `shopProducts/${p.id}`);
    }
  };

  const handleDeleteOwnProduct = async (p: ShopProduct) => {
    try {
      await deleteDoc(doc(db, 'shopProducts', p.id));
      if (editingProductId === p.id) {
        resetProductForm();
      }
      setFeedbackBanner({ type: 'ok', text: `បានលុបទំនិញ "${p.title}" រួចរាល់។` });
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `shopProducts/${p.id}`);
    }
  };

  const handleUpdateOrderStatus = async (
    order: ShopOrder,
    nextStatus: ShopOrder['status']
  ) => {
    try {
      await updateDoc(doc(db, 'shopOrders', order.id), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `shopOrders/${order.id}`);
    }
  };

  // GATE: Shop closed by Admin Manager (regular users see locked gate)
  if (!shopOpen && !isAdmin) {
    return (
      <main className="max-w-3xl mx-auto px-4 sm:px-6 py-12">
        <div className="bg-[#12141C] border border-white/10 rounded-2xl p-8 sm:p-10 text-center space-y-5">
          <div className="w-16 h-16 rounded-2xl bg-amber-500/15 border border-amber-400/25 flex items-center justify-center mx-auto">
            <Lock className="w-8 h-8 text-amber-400" />
          </div>
          <div className="space-y-2 max-w-md mx-auto">
            <h1 className="text-xl sm:text-2xl font-bold text-white">
              ហាងលក់អីវ៉ាន់កំពុងបិទបណ្តោះអាសន្ន
            </h1>
            <p className="text-sm text-slate-400 leading-relaxed">
              អ្នកប្រើប្រាស់អាចចូលទស្សនា ទិញ និងដាក់លក់ទំនិញក្នុងហាងបាន លុះត្រាតែ Admin Manager
              ចុចបើកហាងជាមុនសិន។
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={onGoHome}
              className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-sm font-semibold text-white transition-colors"
            >
              ត្រឡប់ទៅទំព័រដើម
            </button>
            <button
              type="button"
              onClick={onOpenSupportChat}
              className="px-5 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-sm font-semibold text-slate-200 transition-colors"
            >
              សួរនាំ Admin Manager
            </button>
          </div>
        </div>
      </main>
    );
  }

  const qrUrl = bankMethod === 'ABA' ? settings.abaQrUrl : settings.acledaQrUrl;
  const acctName = bankMethod === 'ABA' ? settings.abaAccountName : settings.acledaAccountName;
  const acctNumber = bankMethod === 'ABA' ? settings.abaAccountNumber : settings.acledaAccountNumber;

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* Admin Preview Notice when Shop is currently closed to users */}
      {!shopOpen && isAdmin && (
        <div className="bg-amber-500/10 border border-amber-400/30 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Lock className="w-5 h-5 text-amber-400 shrink-0" />
            <div className="text-xs">
              <p className="font-bold text-amber-300">
                ហាងកំពុងបិទសម្រាប់ Users ទូទៅ (Admin Preview)
              </p>
              <p className="text-slate-300">
                សមាជិកទូទៅមិនទាន់អាចចូលមើលហាងបានទេ រហូតដល់អ្នកចុចបើកហាង។
              </p>
            </div>
          </div>
          {onQuickToggleShopOpen && (
            <button
              type="button"
              onClick={() => onQuickToggleShopOpen(true)}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white transition-colors"
            >
              បើកហាងឥឡូវនេះ (Open Shop)
            </button>
          )}
        </div>
      )}

      {/* Storefront Hero Banner */}
      <section className="relative rounded-2xl overflow-hidden border border-white/10 min-h-[200px] sm:min-h-[250px] flex items-end">
        <img
          src={shopHeroImageUrl}
          alt={shopTitle}
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0A0B0F] via-[#0A0B0F]/75 to-black/30" />

        {isAdmin && (
          <button
            type="button"
            onClick={() => {
              setHeroImageDraft(settings.shopHeroImageUrl || '');
              setHeroTitleDraft(shopTitle);
              setShowHeroEditor(true);
            }}
            className="absolute top-4 right-4 z-20 inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-black/65 hover:bg-black/85 backdrop-blur-md border border-white/20 text-xs font-semibold text-white transition-colors"
          >
            <ImagePlus className="w-3.5 h-3.5 text-emerald-400" />
            <span>ប្តូររូបភាពហាង</span>
          </button>
        )}

        <div className="relative z-10 w-full p-5 sm:p-8 flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-2 max-w-2xl">
            <p className="text-xs font-medium text-emerald-400">
              ទីផ្សារអនឡាញផ្លូវការ · VIP ដាក់លក់ដោយឥតគិតថ្លៃ ឬ ${sellerFeeUsd.toFixed(2)}/ខែ
            </p>
            <h1 className="text-2xl sm:text-3xl font-bold text-white [text-wrap:balance]">
              {shopTitle}
            </h1>
            <p className="text-xs sm:text-sm text-slate-300">
              ទិញ-លក់ទំនិញគុណភាពល្អដោយផ្ទាល់ មានស្តង់ដារត្រួតពិនិត្យសិទ្ធិអ្នកលក់ដោយ AI ប្រចាំកម្មវិធី។
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setShopTab('seller')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap"
            >
              <Store className="w-4 h-4" />
              <span>ដាក់លក់ទំនិញ (Seller)</span>
            </button>
            <button
              type="button"
              onClick={() => setShowCartDrawer(true)}
              className="relative inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#12141C]/90 border border-white/20 hover:border-white/40 text-white text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap"
            >
              <ShoppingCart className="w-4 h-4 text-rose-400" />
              <span>កន្ត្រកទំនិញ</span>
              {cartCount > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-rose-600 text-[11px] font-bold tabular-nums">
                  {cartCount}
                </span>
              )}
            </button>
          </div>
        </div>
      </section>

      {/* Store Sub-Navigation Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5 bg-[#12141C] border border-white/10 rounded-xl p-1">
          {[
            { id: 'browse' as const, label: `ទំនិញក្នុងហាង (${activeCatalogProducts.length})`, icon: ShoppingBag },
            { id: 'seller' as const, label: 'មជ្ឈមណ្ឌលអ្នកលក់ (Sell)', icon: Store },
            { id: 'orders' as const, label: `ការបញ្ជាទិញ (${myBuyerOrders.length})`, icon: Package },
          ].map((t) => {
            const Icon = t.icon;
            const active = shopTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setShopTab(t.id)}
                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  active ? 'bg-rose-600 text-white' : 'text-slate-300 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {shopTab === 'browse' && (
          <div className="flex items-center bg-[#12141C] border border-white/10 rounded-xl px-3.5 py-2 w-full sm:w-72">
            <Search className="w-4 h-4 text-slate-400 mr-2 shrink-0" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ស្វែងរកឈ្មោះទំនិញ ឬអ្នកលក់..."
              className="w-full bg-transparent text-xs text-white placeholder:text-slate-500 focus:outline-none"
            />
          </div>
        )}
      </div>

      {feedbackBanner && (
        <div
          className={`flex items-center justify-between gap-3 px-4 py-3 rounded-xl border text-xs ${
            feedbackBanner.type === 'ok'
              ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/25 text-rose-300'
          }`}
        >
          <span>{feedbackBanner.text}</span>
          <button type="button" onClick={() => setFeedbackBanner(null)} className="p-1">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* TAB 1: STOREFRONT CATALOG */}
      {shopTab === 'browse' && (
        <div className="space-y-5">
          {/* Categories (Starts with only ទំនិញទាំងអស់ + user/admin custom created categories) */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {availableCategories.map((cat) => {
                const isCustomSaved =
                  cat !== 'ទំនិញទាំងអស់' && (settings.shopCustomCategories || []).includes(cat);
                return (
                  <div key={cat} className="inline-flex items-center shrink-0">
                    <button
                      type="button"
                      onClick={() => setSelectedCategory(cat)}
                      className={`px-3.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                        isAdmin && isCustomSaved ? 'rounded-l-lg' : 'rounded-lg'
                      } ${
                        selectedCategory === cat
                          ? 'bg-rose-600 text-white'
                          : 'bg-[#12141C] border border-white/10 text-slate-300 hover:text-white'
                      }`}
                    >
                      {cat}
                    </button>
                    {isAdmin && isCustomSaved && (
                      <button
                        type="button"
                        onClick={() => handleRemoveCustomCategory(cat)}
                        title="លុបប្រភេទទំនិញនេះ"
                        className={`px-1.5 py-1.5 rounded-r-lg border-l border-white/15 text-xs transition-colors ${
                          selectedCategory === cat
                            ? 'bg-rose-700 hover:bg-rose-800 text-white'
                            : 'bg-[#12141C] border border-l-0 border-white/10 text-slate-400 hover:text-rose-400'
                        }`}
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}

              <button
                type="button"
                onClick={() => setShowAddCategoryInput((v) => !v)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-300 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>បង្កើតប្រភេទថ្មី</span>
              </button>
            </div>

            {showAddCategoryInput && (
              <form
                onSubmit={handleAddCustomCategory}
                className="flex flex-wrap items-center gap-2 bg-[#12141C] border border-white/10 rounded-xl p-2.5 max-w-md"
              >
                <input
                  type="text"
                  maxLength={64}
                  required
                  value={newCategoryName}
                  onChange={(e) => setNewCategoryName(e.target.value)}
                  placeholder="វាយឈ្មោះប្រភេទទំនិញថ្មី (ឧ. ទូរស័ព្ទ, ស្បែកជើង)..."
                  className="flex-1 min-w-[180px] px-3 py-2 rounded-lg bg-[#1A1D28] border border-white/10 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-400"
                />
                <button
                  type="submit"
                  disabled={savingCategory}
                  className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold whitespace-nowrap"
                >
                  {savingCategory ? 'កំពុងបន្ថែម...' : 'បង្កើត'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowAddCategoryInput(false);
                    setNewCategoryName('');
                  }}
                  className="px-2.5 py-2 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 text-xs"
                >
                  បិទ
                </button>
              </form>
            )}
          </div>

          {activeCatalogProducts.length === 0 ? (
            <div className="bg-[#12141C] border border-white/10 rounded-2xl p-10 text-center space-y-3">
              <ShoppingBag className="w-10 h-10 text-slate-600 mx-auto" />
              <p className="text-sm text-slate-300">
                មិនទាន់មានទំនិញក្នុងប្រភេទនេះនៅឡើយទេ
              </p>
              <button
                type="button"
                onClick={() => setShopTab('seller')}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white"
              >
                ចុចដាក់លក់ទំនិញដំបូងគេ
              </button>
            </div>
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
              {activeCatalogProducts.map((product) => (
                <div
                  key={product.id}
                  className="group bg-[#12141C] border border-white/10 rounded-2xl overflow-hidden hover:border-white/25 hover:-translate-y-0.5 transition-all flex flex-col"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setActiveProduct(product);
                      setPdpQuantity(1);
                    }}
                    className="relative aspect-[4/3] w-full bg-[#181B26] overflow-hidden text-left"
                  >
                    {product.imageUrl ? (
                      <img
                        src={product.imageUrl}
                        alt={product.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                      />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-slate-800 to-slate-950 text-slate-500">
                        <ShoppingBag className="w-8 h-8 mb-1" />
                        <span className="text-xs px-3 truncate max-w-full">{product.title}</span>
                      </div>
                    )}
                    <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded bg-black/75 text-[10px] font-medium text-slate-100">
                      {product.stock > 0 ? `ស្តុក ${product.stock}` : 'អស់ស្តុក'}
                    </span>
                  </button>

                  <div className="p-4 space-y-2.5 flex-1 flex flex-col justify-between">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveProduct(product);
                        setPdpQuantity(1);
                      }}
                      className="text-left space-y-1"
                    >
                      <p className="text-[11px] text-slate-400 truncate">
                        {product.category} · លក់ដោយ {product.sellerName}
                      </p>
                      <h3 className="text-sm font-semibold text-white line-clamp-2 group-hover:text-rose-400 transition-colors">
                        {product.title}
                      </h3>
                    </button>

                    <div className="space-y-3 pt-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-base font-bold text-amber-400 tabular-nums">
                          ${product.priceUsd.toFixed(2)}
                        </span>
                        <span className="text-xs text-slate-400 tabular-nums">
                          {product.priceKhr.toLocaleString()} ៛
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          disabled={product.stock <= 0}
                          onClick={() => addToCart(product, 1)}
                          className="py-2 px-3 rounded-xl bg-white/10 hover:bg-white/15 disabled:opacity-40 text-xs font-medium text-white inline-flex items-center justify-center gap-1.5 transition-colors"
                        >
                          <ShoppingCart className="w-3.5 h-3.5" />
                          <span>ដាក់កន្ត្រក</span>
                        </button>
                        <button
                          type="button"
                          disabled={product.stock <= 0}
                          onClick={() => handleBuyNowWithDelivery(product, 1)}
                          className="py-2 px-3 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-40 text-xs font-semibold text-white inline-flex items-center justify-center gap-1.5 transition-colors"
                        >
                          <Truck className="w-3.5 h-3.5" />
                          <span>ទិញឥឡូវ</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: SELLER CENTER (Free Unlimited AI Gatekeeper + $0.50 Payment + Product Manager) */}
      {shopTab === 'seller' && (
        <div className="space-y-6">
          {/* Free Unlimited AI Gatekeeper Status Card */}
          <div
            className={`rounded-2xl border p-5 sm:p-6 space-y-4 ${
              localEligibility.allowed
                ? 'bg-emerald-500/10 border-emerald-500/30'
                : 'bg-amber-500/10 border-amber-500/30'
            }`}
          >
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                <div
                  className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                    localEligibility.allowed ? 'bg-emerald-500/20' : 'bg-amber-500/20'
                  }`}
                >
                  {aiGate.loading ? (
                    <RefreshCw className="w-5 h-5 text-white animate-spin" />
                  ) : localEligibility.allowed ? (
                    <ShieldCheck className="w-6 h-6 text-emerald-400" />
                  ) : (
                    <ShieldAlert className="w-6 h-6 text-amber-400" />
                  )}
                </div>
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base sm:text-lg font-bold text-white">
                      {localEligibility.allowed
                        ? 'AI អនុញ្ញាតឱ្យដាក់លក់ទំនិញបាន (Verified Seller)'
                        : 'AI មិនអនុញ្ញាតឱ្យដាក់លក់ទំនិញទេ (No VIP / Unpaid)'}
                    </h2>
                    {localEligibility.tier === 'vip' && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 text-xs font-semibold">
                        <Crown className="w-3.5 h-3.5" />
                        <span>VIP Auto-Allow (ឥតគិតថ្លៃ)</span>
                      </span>
                    )}
                  </div>
                  <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
                    {aiGate.aiMessage}
                  </p>
                  <p className="text-[11px] text-slate-400 flex items-center gap-1.5">
                    <Bot className="w-3.5 h-3.5 text-sky-400" />
                    <span>
                      ត្រួតពិនិត្យដោយ Free Unlimited AI Model ({aiGate.engine})
                      {localEligibility.expiresAt
                        ? ` · ផុតកំណត់នៅ៖ ${formatDateTime(localEligibility.expiresAt)}`
                        : ''}
                    </span>
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={runAiSellerCheck}
                disabled={aiGate.loading}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#12141C] border border-white/15 hover:border-white/35 text-xs font-semibold text-white transition-colors"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${aiGate.loading ? 'animate-spin' : ''}`} />
                <span>ស្កេនត្រួតពិនិត្យឡើងវិញ</span>
              </button>
            </div>
          </div>

          {/* IF NOT ALLOWED: $0.50/month Payment Flow (same ABA/ACLEDA QR style) OR Upgrade to VIP */}
          {!localEligibility.allowed && (
            <div className="grid lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-7 bg-[#12141C] border border-white/10 rounded-2xl p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-lg font-bold text-white">
                      បង់ប្រាក់ ${sellerFeeUsd.toFixed(2)} / ខែ ដើម្បីដាក់លក់ទំនិញដោយសេរី
                    </h3>
                    <p className="text-xs text-slate-400 mt-0.5">
                      ឬ {sellerFeeKhr.toLocaleString()} ៛ / ខែ · ប្រើវិធីស្កេន QR ABA / ACLEDA ដូចការបង់ VIP
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onOpenVipModal}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/30 text-amber-300 text-xs font-semibold"
                  >
                    <Crown className="w-4 h-4" />
                    <span>ឬចូល VIP (ដាក់លក់ Free ស្វ័យប្រវត្តិ)</span>
                  </button>
                </div>

                {hasPendingSellerPayment && (
                  <div className="flex items-center gap-2.5 bg-amber-500/10 border border-amber-400/25 rounded-xl p-3.5 text-xs text-amber-300">
                    <Clock className="w-4 h-4 shrink-0" />
                    <span>
                      អ្នកមានវិក្កយប័ត្រ ${sellerFeeUsd.toFixed(2)} កំពុងរង់ចាំ Admin Manager Approve។
                    </span>
                  </div>
                )}

                <div className="flex items-center gap-2 p-1 bg-[#1A1D28] rounded-xl w-fit border border-white/10">
                  <button
                    type="button"
                    onClick={() => setBankMethod('ABA')}
                    className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors ${
                      bankMethod === 'ABA' ? 'bg-sky-600 text-white' : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    ABA Pay QR
                  </button>
                  <button
                    type="button"
                    onClick={() => setBankMethod('ACLEDA')}
                    className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors ${
                      bankMethod === 'ACLEDA'
                        ? 'bg-amber-600 text-white'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    ACLEDA QR
                  </button>
                </div>

                <div className="grid sm:grid-cols-2 gap-5 items-center bg-[#1A1D28] border border-white/10 rounded-xl p-4">
                  <div className="flex flex-col items-center justify-center bg-white rounded-xl p-3 min-h-[190px]">
                    {qrUrl ? (
                      <img
                        src={qrUrl}
                        alt={`${bankMethod} QR`}
                        referrerPolicy="no-referrer"
                        className="max-h-[180px] w-auto object-contain rounded-lg"
                      />
                    ) : (
                      <div className="text-center text-slate-600 space-y-1.5 p-3">
                        <QrCode className="w-10 h-10 mx-auto text-slate-400" />
                        <p className="text-xs">Admin មិនទាន់បាន Upload QR {bankMethod} ទេ</p>
                      </div>
                    )}
                  </div>

                  <div className="space-y-2.5 text-xs text-slate-300">
                    <p className="text-sm font-semibold text-white">របៀបបង់ប្រាក់អ្នកលក់ ($0.50/ខែ)</p>
                    <ol className="list-decimal list-inside space-y-1.5 leading-relaxed">
                      <li>ស្កេន QR {bankMethod} ខាងឆ្វេង</li>
                      <li>
                        ផ្ទេរប្រាក់ <strong className="text-amber-300">${sellerFeeUsd.toFixed(2)}</strong> ({sellerFeeKhr.toLocaleString()} ៛)
                      </li>
                      <li>Upload រូបវិក្កយប័ត្រខាងក្រោម ហើយចុចផ្ញើ</li>
                      <li>Admin Approve រួច អ្នកអាចដាក់លក់ទំនិញបានភ្លាមៗ</li>
                    </ol>
                    <div className="pt-2 border-t border-white/10 text-slate-400 space-y-0.5">
                      <p>ឈ្មោះគណនី៖ <span className="text-white">{acctName || '—'}</span></p>
                      <p>លេខគណនី៖ <span className="font-mono text-white">{acctNumber || '—'}</span></p>
                    </div>
                  </div>
                </div>

                <form onSubmit={handleSellerPaymentSubmit} className="space-y-4">
                  <label className="flex flex-col items-center justify-center border border-dashed border-white/20 hover:border-emerald-400/60 rounded-xl p-5 cursor-pointer bg-[#1A1D28]/60 transition-colors">
                    {receiptPreview ? (
                      <img
                        src={receiptPreview}
                        alt="Seller receipt preview"
                        referrerPolicy="no-referrer"
                        className="max-h-44 rounded-lg object-contain"
                      />
                    ) : (
                      <div className="text-center space-y-1.5">
                        <Upload className="w-6 h-6 text-slate-400 mx-auto" />
                        <p className="text-xs text-slate-300">
                          Upload រូបភាពវិក្កយប័ត្របង់ប្រាក់ ${sellerFeeUsd.toFixed(2)}
                        </p>
                      </div>
                    )}
                    <input
                      type="file"
                      accept="image/*"
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        if (!f) return;
                        setReceiptPreview(await compressImageFile(f, 900, 0.78));
                      }}
                      className="hidden"
                    />
                  </label>

                  <input
                    type="text"
                    value={paymentNote}
                    onChange={(e) => setPaymentNote(e.target.value)}
                    maxLength={280}
                    placeholder="ចំណាំប្រតិបត្តិការ (ឧ. លេខយោង ឬឈ្មោះអ្នកផ្ទេរ)..."
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#1A1D28] border border-white/10 text-sm text-white placeholder:text-slate-500"
                  />

                  {sellerPayStatus && (
                    <div
                      className={`p-3 rounded-xl text-xs border ${
                        sellerPayStatus.type === 'ok'
                          ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-300'
                          : 'bg-rose-500/10 border-rose-500/25 text-rose-300'
                      }`}
                    >
                      {sellerPayStatus.text}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submittingSellerPay}
                    className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-sm font-semibold transition-colors"
                  >
                    {submittingSellerPay
                      ? 'កំពុងផ្ញើវិក្កយប័ត្រ...'
                      : `ផ្ញើវិក្កយប័ត្រ $${sellerFeeUsd.toFixed(2)} ដើម្បីបើកសិទ្ធិដាក់លក់`}
                  </button>
                </form>
              </div>

              <div className="lg:col-span-5 bg-[#12141C] border border-white/10 rounded-2xl p-6 space-y-4">
                <h3 className="text-base font-bold text-white">ប្រវត្តិសំណើបើកសិទ្ធិអ្នកលក់ ($0.50/ខែ)</h3>
                {mySellerPayments.length === 0 ? (
                  <p className="text-xs text-slate-500 py-6 text-center">
                    មិនទាន់មានសំណើបង់ប្រាក់អ្នកលក់នៅឡើយទេ។
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {mySellerPayments.map((pay) => (
                      <div
                        key={pay.id}
                        className="flex items-center justify-between gap-3 bg-[#1A1D28] border border-white/5 rounded-xl px-3.5 py-2.5 text-xs"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          {pay.status === 'approved' ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                          ) : pay.status === 'rejected' ? (
                            <XCircle className="w-4 h-4 text-rose-400 shrink-0" />
                          ) : (
                            <Clock className="w-4 h-4 text-amber-400 shrink-0" />
                          )}
                          <div className="min-w-0">
                            <p className="text-white font-medium truncate">
                              {pay.bankMethod} · ${pay.amountUsd.toFixed(2)}
                            </p>
                            <p className="text-slate-400 truncate">
                              {formatDateTime(pay.createdAt)}
                              {pay.adminNote ? ` · ${pay.adminNote}` : ''}
                            </p>
                          </div>
                        </div>
                        <span
                          className={`font-semibold shrink-0 ${
                            pay.status === 'approved'
                              ? 'text-emerald-400'
                              : pay.status === 'rejected'
                              ? 'text-rose-400'
                              : 'text-amber-400'
                          }`}
                        >
                          {pay.status === 'approved'
                            ? 'Approved'
                            : pay.status === 'rejected'
                            ? 'Rejected'
                            : 'Pending'}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* IF ALLOWED: Full Seller Product Posting Studio + Seller Orders */}
          {localEligibility.allowed && (
            <div className="grid lg:grid-cols-12 gap-6 items-start">
              <form
                onSubmit={handlePublishProduct}
                className="lg:col-span-6 bg-[#12141C] border border-white/10 rounded-2xl p-6 space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-lg font-bold text-white">
                      {editingProductId
                        ? 'កែសម្រួលទំនិញ (Edit Product)'
                        : 'ដាក់លក់ទំនិញថ្មី (+ Add Product)'}
                    </h3>
                    <p className="text-xs text-slate-400">
                      បង្ហោះរូបភាពទំនិញរបស់អ្នកផ្ទាល់ តម្លៃ និងប្រភេទទំនិញដែលអ្នកចង់បង្កើត
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={aiProductLoading}
                      onClick={() => handleAiGenerateProduct(false)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/30 text-amber-300 text-xs font-semibold"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>{aiProductLoading ? 'AI...' : 'Free AI សរសេរ'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={aiProductLoading}
                      onClick={() => handleAiGenerateProduct(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/30 text-sky-300 text-xs font-semibold"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>AI + រូបភាព</span>
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    ឈ្មោះទំនិញ (Product Name)
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={180}
                    value={prodTitle}
                    onChange={(e) => setProdTitle(e.target.value)}
                    placeholder="ឧ. អាវយឺតខ្មែរ Premium ឬ កាស Bluetooth..."
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#1A1D28] border border-white/10 text-sm text-white"
                  />
                </div>

                {/* Prominent Product Photo Upload Box */}
                <div className="space-y-2 bg-[#1A1D28]/70 border border-white/10 rounded-xl p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-semibold text-white flex items-center gap-1.5">
                      <ImagePlus className="w-4 h-4 text-emerald-400" />
                      <span>រូបភាពទំនិញរបស់អ្នក (Upload រូបភាព ឬដាក់ Image URL)</span>
                    </label>
                    {prodImageUrl && (
                      <button
                        type="button"
                        onClick={() => setProdImageUrl('')}
                        className="text-[11px] text-rose-400 hover:text-rose-300"
                      >
                        លុបរូបភាព
                      </button>
                    )}
                  </div>

                  <label className="flex flex-col items-center justify-center border border-dashed border-white/20 hover:border-emerald-400/60 rounded-xl p-4 cursor-pointer bg-[#12141C] transition-colors">
                    {prodImageUrl ? (
                      <img
                        src={prodImageUrl}
                        alt="Product preview"
                        referrerPolicy="no-referrer"
                        className="max-h-44 w-auto rounded-lg object-contain"
                      />
                    ) : (
                      <div className="text-center space-y-1.5 py-2">
                        <Upload className="w-6 h-6 text-emerald-400 mx-auto" />
                        <p className="text-xs font-medium text-slate-200">
                          ចុចទីនេះដើម្បីជ្រើសរើសរូបភាពទំនិញពីទូរស័ព្ទ ឬកុំព្យូទ័រ
                        </p>
                        <p className="text-[11px] text-slate-500">
                          JPG, PNG, WEBP (បង្ហាញស្តង់ដារ 4:3 ក្នុងហាង)
                        </p>
                      </div>
                    )}
                    <input
                      type="file"
                      accept="image/*"
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        if (!f) return;
                        setProdImageUrl(await compressImageFile(f, 800, 0.78));
                      }}
                      className="hidden"
                    />
                  </label>

                  <input
                    type="text"
                    value={prodImageUrl}
                    onChange={(e) => setProdImageUrl(e.target.value)}
                    placeholder="ឬដាក់ Image URL រូបភាពទំនិញ..."
                    className="w-full px-3 py-2 rounded-xl bg-[#12141C] border border-white/10 text-xs text-white placeholder:text-slate-500"
                  />
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">
                      តម្លៃ (USD $)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      required
                      value={prodPriceUsd}
                      onChange={(e) => {
                        setProdPriceUsd(e.target.value);
                        const num = Number(e.target.value);
                        if (!Number.isNaN(num)) {
                          setProdPriceKhr(String(Math.round(num * 4000)));
                        }
                      }}
                      className="w-full px-3 py-2.5 rounded-xl bg-[#1A1D28] border border-white/10 text-sm font-mono text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">
                      តម្លៃ (រៀល ៛)
                    </label>
                    <input
                      type="number"
                      step="100"
                      min="100"
                      required
                      value={prodPriceKhr}
                      onChange={(e) => setProdPriceKhr(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-xl bg-[#1A1D28] border border-white/10 text-sm font-mono text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">
                      ចំនួនស្តុក (Stock)
                    </label>
                    <input
                      type="number"
                      min="0"
                      required
                      value={prodStock}
                      onChange={(e) => setProdStock(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-xl bg-[#1A1D28] border border-white/10 text-sm font-mono text-white"
                    />
                  </div>
                </div>

                <div className="grid sm:grid-cols-2 gap-3">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <label className="block text-xs font-medium text-slate-300">
                        ប្រភេទទំនិញ
                      </label>
                      <button
                        type="button"
                        onClick={() => setIsCustomCategoryMode((v) => !v)}
                        className="text-[11px] font-semibold text-emerald-400 hover:text-emerald-300"
                      >
                        {isCustomCategoryMode
                          ? 'ជ្រើសរើសពីបញ្ជី'
                          : '+ បង្កើតប្រភេទថ្មីខ្លួនឯង'}
                      </button>
                    </div>
                    {isCustomCategoryMode ? (
                      <input
                        type="text"
                        maxLength={64}
                        value={prodCategory}
                        onChange={(e) => setProdCategory(e.target.value)}
                        placeholder="វាយឈ្មោះប្រភេទទំនិញថ្មី (ឧ. នាឡិកា)..."
                        className="w-full px-3.5 py-2.5 rounded-xl bg-[#1A1D28] border border-emerald-500/40 text-sm text-white placeholder:text-slate-500"
                      />
                    ) : (
                      <select
                        value={
                          availableCategories.includes(prodCategory)
                            ? prodCategory
                            : 'ទំនិញទាំងអស់'
                        }
                        onChange={(e) => {
                          if (e.target.value === '__custom__') {
                            setIsCustomCategoryMode(true);
                            setProdCategory('');
                          } else {
                            setProdCategory(e.target.value);
                          }
                        }}
                        className="w-full px-3 py-2.5 rounded-xl bg-[#1A1D28] border border-white/10 text-sm text-white"
                      >
                        {availableCategories.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                        <option value="__custom__">+ បង្កើតប្រភេទទំនិញថ្មី...</option>
                      </select>
                    )}
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-2">
                      លេខទូរស័ព្ទទំនាក់ទំនង
                    </label>
                    <input
                      type="text"
                      maxLength={64}
                      value={prodPhone}
                      onChange={(e) => setProdPhone(e.target.value)}
                      placeholder="012 345 678"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#1A1D28] border border-white/10 text-sm text-white"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Telegram អ្នកលក់ (ឧ. https://t.me/username)
                  </label>
                  <input
                    type="text"
                    maxLength={120}
                    value={prodTelegram}
                    onChange={(e) => setProdTelegram(e.target.value)}
                    placeholder="https://t.me/your_shop"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#1A1D28] border border-white/10 text-sm text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    ការពិពណ៌នាទំនិញ
                  </label>
                  <textarea
                    rows={3}
                    maxLength={3000}
                    value={prodDesc}
                    onChange={(e) => setProdDesc(e.target.value)}
                    placeholder="លក្ខណៈសម្បត្តិទំនិញ ទំហំ ពណ៌ និងសេវាកម្មដឹកជញ្ជូន..."
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#1A1D28] border border-white/10 text-sm text-white"
                  />
                </div>

                <div className="flex flex-wrap gap-2.5">
                  <button
                    type="submit"
                    disabled={publishingProduct}
                    className="flex-1 py-3 px-4 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-sm font-semibold transition-colors"
                  >
                    {publishingProduct
                      ? 'កំពុងរក្សាទុក...'
                      : editingProductId
                      ? 'រក្សាទុកការកែសម្រួលទំនិញ'
                      : 'ដាក់លក់ទំនិញក្នុងហាងឥឡូវនេះ'}
                  </button>
                  {editingProductId && (
                    <button
                      type="button"
                      onClick={resetProductForm}
                      className="px-4 py-3 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-slate-200"
                    >
                      បោះបង់ការកែ
                    </button>
                  )}
                </div>
              </form>

              <div className="lg:col-span-6 space-y-5">
                {/* My Listed Products */}
                <div className="bg-[#12141C] border border-white/10 rounded-2xl p-5 space-y-3">
                  <h3 className="text-base font-bold text-white">
                    ទំនិញដែលអ្នកបានដាក់លក់ ({myProducts.length})
                  </h3>
                  {myProducts.length === 0 ? (
                    <p className="text-xs text-slate-500 text-center py-6">
                      អ្នកមិនទាន់បានដាក់លក់ទំនិញណាមួយនៅឡើយទេ។
                    </p>
                  ) : (
                    <div className="space-y-2.5 max-h-80 overflow-y-auto">
                      {myProducts.map((p) => (
                        <div
                          key={p.id}
                          className="flex items-center justify-between gap-3 bg-[#1A1D28] border border-white/5 rounded-xl p-3 text-xs"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <img
                              src={p.imageUrl || SHOP_PRODUCT_DEFAULT_IMAGE}
                              alt={p.title}
                              referrerPolicy="no-referrer"
                              className="w-12 h-12 rounded-lg object-cover shrink-0 bg-slate-900"
                            />
                            <div className="min-w-0">
                              <p className="font-semibold text-white truncate">{p.title}</p>
                              <p className="text-slate-400 tabular-nums">
                                ${p.priceUsd.toFixed(2)} · ស្តុក {p.stock} ·{' '}
                                <span
                                  className={
                                    p.status === 'active' ? 'text-emerald-400' : 'text-amber-400'
                                  }
                                >
                                  {p.status === 'active' ? 'កំពុងលក់' : 'បានលាក់'}
                                </span>
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleStartEditProduct(p)}
                              title="កែសម្រួលទំនិញ និងរូបភាព"
                              className="p-2 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 text-sky-300"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleToggleProductVisibility(p)}
                              title={p.status === 'active' ? 'លាក់ទំនិញ' : 'បង្ហាញឡើងវិញ'}
                              className="p-2 rounded-lg bg-white/5 hover:bg-white/15 text-slate-300"
                            >
                              {p.status === 'active' ? (
                                <EyeOff className="w-4 h-4" />
                              ) : (
                                <Eye className="w-4 h-4" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteOwnProduct(p)}
                              title="លុបទំនិញ"
                              className="p-2 rounded-lg bg-rose-500/10 hover:bg-rose-500/25 text-rose-300"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Seller Incoming Customer Orders */}
                <div className="bg-[#12141C] border border-white/10 rounded-2xl p-5 space-y-3">
                  <h3 className="text-base font-bold text-white">
                    ការបញ្ជាទិញពីអតិថិជន ({mySellerOrders.length})
                  </h3>
                  {mySellerOrders.length === 0 ? (
                    <p className="text-xs text-slate-500 text-center py-6">
                      មិនទាន់មានអតិថិជនបញ្ជាទិញទំនិញរបស់អ្នកនៅឡើយទេ។
                    </p>
                  ) : (
                    <div className="space-y-3 max-h-[28rem] overflow-y-auto">
                      {mySellerOrders.map((ord) => {
                        const parsedAddr = parseDeliveryGpsFromAddress(ord.shippingAddress);
                        return (
                          <div
                            key={ord.id}
                            className="bg-[#1A1D28] border border-white/10 rounded-xl p-3.5 text-xs space-y-2.5"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold text-white truncate">
                                {ord.productTitle} (x{ord.quantity})
                              </span>
                              <span className="font-mono font-bold text-amber-400 shrink-0">
                                ${ord.totalUsd.toFixed(2)}
                              </span>
                            </div>

                            <div className="bg-[#12141C] border border-white/5 rounded-lg p-2.5 space-y-1.5">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="text-slate-200 font-semibold">
                                  អ្នកទិញ៖ {ord.buyerName}
                                </span>
                                <a
                                  href={`tel:${ord.buyerPhone}`}
                                  className="inline-flex items-center gap-1 text-emerald-400 hover:text-emerald-300 font-semibold"
                                >
                                  <Phone className="w-3 h-3" />
                                  <span>{ord.buyerPhone}</span>
                                </a>
                              </div>
                              <p className="text-slate-300 flex items-start gap-1.5 leading-relaxed">
                                <MapPin className="w-3.5 h-3.5 text-rose-400 shrink-0 mt-0.5" />
                                <span>{parsedAddr.cleanAddress}</span>
                              </p>
                              {parsedAddr.mapsUrl && (
                                <a
                                  href={parsedAddr.mapsUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-[11px] text-sky-400 hover:text-sky-300 font-medium"
                                >
                                  <Navigation className="w-3 h-3" />
                                  <span>បើកទីតាំងដឹកជញ្ជូនលើ Google Maps</span>
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              )}
                              {ord.paymentProofNote && (
                                <p className="text-[11px] text-slate-400">
                                  សារបន្ថែម៖ {ord.paymentProofNote}
                                </p>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                              <span className="text-[11px] text-slate-500">
                                {ord.paymentMethod} · {formatDateTime(ord.createdAt)}
                              </span>
                              <select
                                value={ord.status}
                                onChange={(e) =>
                                  handleUpdateOrderStatus(ord, e.target.value as ShopOrder['status'])
                                }
                                className="px-2.5 py-1.5 rounded-lg bg-[#12141C] border border-white/15 text-xs text-white"
                              >
                                <option value="pending">Pending (រង់ចាំបញ្ជាក់)</option>
                                <option value="confirmed">Confirmed (បានរៀបចំ)</option>
                                <option value="shipping">Shipping (កំពុងដឹកជញ្ជូន)</option>
                                <option value="completed">Completed (ដល់ដៃអតិថិជន)</option>
                                <option value="cancelled">Cancelled (បោះបង់)</option>
                              </select>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: MY BUYER ORDERS (Delivery App Tracking Style) */}
      {shopTab === 'orders' && (
        <div className="bg-[#12141C] border border-white/10 rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-lg font-bold text-white flex items-center gap-2">
              <Truck className="w-5 h-5 text-emerald-400" />
              <span>តាមដានការដឹកជញ្ជូន & ការបញ្ជាទិញ ({myBuyerOrders.length})</span>
            </h2>
          </div>
          {myBuyerOrders.length === 0 ? (
            <p className="text-sm text-slate-500 text-center py-10">
              អ្នកមិនទាន់បានបញ្ជាទិញទំនិញណាមួយពីហាងនៅឡើយទេ។
            </p>
          ) : (
            <div className="grid md:grid-cols-2 gap-4">
              {myBuyerOrders.map((ord) => {
                const parsedAddr = parseDeliveryGpsFromAddress(ord.shippingAddress);
                const deliverySteps = [
                  { key: 'pending', label: 'បានបញ្ជាទិញ' },
                  { key: 'confirmed', label: 'កំពុងរៀបចំ' },
                  { key: 'shipping', label: 'កំពុងដឹកជញ្ជូន' },
                  { key: 'completed', label: 'បានទទួល' },
                ] as const;
                const currentIdx = deliverySteps.findIndex((s) => s.key === ord.status);
                return (
                  <div
                    key={ord.id}
                    className="bg-[#1A1D28] border border-white/10 rounded-xl p-4 space-y-3 text-xs"
                  >
                    <div className="flex gap-3.5 items-start">
                      <img
                        src={ord.productImageUrl || SHOP_PRODUCT_DEFAULT_IMAGE}
                        alt={ord.productTitle}
                        referrerPolicy="no-referrer"
                        className="w-16 h-16 rounded-lg object-cover shrink-0 bg-slate-900"
                      />
                      <div className="flex-1 min-w-0 space-y-1">
                        <div className="flex items-start justify-between gap-2">
                          <p className="font-bold text-white truncate">
                            {ord.productTitle} (x{ord.quantity})
                          </p>
                          <span className="font-bold text-amber-400 tabular-nums shrink-0">
                            ${ord.totalUsd.toFixed(2)}
                          </span>
                        </div>
                        <p className="text-slate-400">
                          អ្នកលក់៖ {ord.sellerName} · {ord.paymentMethod}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {formatDateTime(ord.createdAt)}
                        </p>
                      </div>
                    </div>

                    {/* Delivery Address Card inside Order */}
                    <div className="bg-[#12141C] border border-white/5 rounded-lg p-2.5 space-y-1">
                      <div className="flex items-center justify-between gap-2 text-[11px] text-slate-300">
                        <span className="font-semibold">អ្នកទទួល៖ {ord.buyerName}</span>
                        <span className="text-emerald-400">{ord.buyerPhone}</span>
                      </div>
                      <p className="text-slate-300 flex items-start gap-1.5 leading-relaxed">
                        <MapPin className="w-3.5 h-3.5 text-rose-400 shrink-0 mt-0.5" />
                        <span>{parsedAddr.cleanAddress}</span>
                      </p>
                      {parsedAddr.mapsUrl && (
                        <a
                          href={parsedAddr.mapsUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] text-sky-400 hover:text-sky-300"
                        >
                          <Navigation className="w-3 h-3" />
                          <span>មើលទីតាំងលើផែនទី</span>
                        </a>
                      )}
                    </div>

                    {/* Delivery Status Stepper */}
                    {ord.status === 'cancelled' ? (
                      <div className="px-3 py-2 rounded-lg bg-rose-500/10 border border-rose-500/20 text-rose-300 font-semibold text-center">
                        ការបញ្ជាទិញនេះត្រូវបានបោះបង់ (Cancelled)
                      </div>
                    ) : (
                      <div className="grid grid-cols-4 gap-1.5 pt-1">
                        {deliverySteps.map((step, idx) => {
                          const reached = currentIdx >= idx;
                          return (
                            <div key={step.key} className="space-y-1 text-center">
                              <div
                                className={`h-1.5 rounded-full ${
                                  reached ? 'bg-emerald-500' : 'bg-white/10'
                                }`}
                              />
                              <p
                                className={`text-[10px] leading-tight ${
                                  reached ? 'text-emerald-300 font-semibold' : 'text-slate-500'
                                }`}
                              >
                                {step.label}
                              </p>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* PRODUCT DETAIL MODAL (PDP) */}
      {activeProduct && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 overflow-y-auto"
          onClick={() => setActiveProduct(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-3xl bg-[#12141C] border border-white/10 rounded-2xl overflow-hidden my-auto"
          >
            <div className="grid md:grid-cols-2">
              <div className="bg-[#181B26] aspect-[4/3] md:aspect-auto md:min-h-[360px] relative">
                <img
                  src={activeProduct.imageUrl || SHOP_PRODUCT_DEFAULT_IMAGE}
                  alt={activeProduct.title}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>

              <div className="p-6 flex flex-col justify-between space-y-5">
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs text-slate-400">
                      {activeProduct.category} · លក់ដោយ {activeProduct.sellerName}
                    </p>
                    <button
                      type="button"
                      onClick={() => setActiveProduct(null)}
                      className="p-1 text-slate-400 hover:text-white"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>

                  <h2 className="text-xl font-bold text-white leading-snug">
                    {activeProduct.title}
                  </h2>

                  <div className="flex items-baseline gap-3">
                    <span className="text-2xl font-bold text-amber-400 tabular-nums">
                      ${activeProduct.priceUsd.toFixed(2)}
                    </span>
                    <span className="text-sm text-slate-400 tabular-nums">
                      ({activeProduct.priceKhr.toLocaleString()} ៛)
                    </span>
                  </div>

                  <p className="text-xs text-emerald-400 font-medium">
                    {activeProduct.stock > 0
                      ? `មានក្នុងស្តុក (${activeProduct.stock} ឯកតា)`
                      : 'អស់ស្តុកបណ្តោះអាសន្ន'}
                  </p>

                  <p className="text-xs sm:text-sm text-slate-300 leading-relaxed whitespace-pre-line">
                    {activeProduct.description || 'ទំនិញគុណភាពល្អ មានសេវាដឹកជញ្ជូនដល់ទីកន្លែង។'}
                  </p>

                  {(activeProduct.contactPhone || activeProduct.contactTelegram) && (
                    <div className="bg-[#1A1D28] border border-white/10 rounded-xl p-3 text-xs space-y-1.5">
                      {activeProduct.contactPhone && (
                        <p className="flex items-center gap-2 text-slate-200">
                          <Phone className="w-3.5 h-3.5 text-emerald-400" />
                          <span>ទូរស័ព្ទអ្នកលក់៖ {activeProduct.contactPhone}</span>
                        </p>
                      )}
                      {activeProduct.contactTelegram && (
                        <a
                          href={
                            activeProduct.contactTelegram.startsWith('http')
                              ? activeProduct.contactTelegram
                              : `https://t.me/${activeProduct.contactTelegram.replace(/^@/, '')}`
                          }
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-sky-400 hover:text-sky-300"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>ទាក់ទង Telegram អ្នកលក់</span>
                        </a>
                      )}
                    </div>
                  )}
                </div>

                <div className="space-y-3 pt-2 border-t border-white/10">
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-slate-300">បរិមាណ (Quantity)</span>
                    <div className="flex items-center gap-2 bg-[#1A1D28] border border-white/10 rounded-xl p-1">
                      <button
                        type="button"
                        onClick={() => setPdpQuantity((q) => Math.max(1, q - 1))}
                        className="p-1.5 rounded-lg hover:bg-white/10 text-slate-300"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="px-3 text-sm font-bold text-white tabular-nums">
                        {pdpQuantity}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setPdpQuantity((q) => Math.min(Math.max(1, activeProduct.stock), q + 1))
                        }
                        className="p-1.5 rounded-lg hover:bg-white/10 text-slate-300"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      disabled={activeProduct.stock <= 0}
                      onClick={() => {
                        addToCart(activeProduct, pdpQuantity);
                        setActiveProduct(null);
                      }}
                      className="py-2.5 px-4 rounded-xl bg-white/10 hover:bg-white/15 disabled:opacity-40 text-xs font-semibold text-white"
                    >
                      ដាក់ចូលកន្ត្រក
                    </button>
                    <button
                      type="button"
                      disabled={activeProduct.stock <= 0}
                      onClick={() => {
                        const qty = pdpQuantity;
                        const prod = activeProduct;
                        setActiveProduct(null);
                        handleBuyNowWithDelivery(prod, qty);
                      }}
                      className="py-2.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-40 text-xs font-semibold text-white inline-flex items-center justify-center gap-1.5"
                    >
                      <Truck className="w-3.5 h-3.5" />
                      <span>ទិញ & ដាក់ទីតាំងដឹក</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SLIDE-OVER DELIVERY-APP CHECKOUT & ADDRESS DRAWER */}
      {showCartDrawer && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/75 backdrop-blur-sm"
          onClick={() => setShowCartDrawer(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-[#12141C] border-l border-white/10 h-full flex flex-col"
          >
            <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-rose-600/20 border border-rose-500/30 flex items-center justify-center">
                  <Truck className="w-4 h-4 text-rose-400" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">
                    បញ្ជាទិញ & ដឹកជញ្ជូន ({cartCount})
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    បំពេញអាសយដ្ឋានដឹកជញ្ជូនដូច App Delivery
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowCartDrawer(false)}
                className="p-1.5 text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {confirmedOrderIds.length > 0 && cart.length === 0 && (
                <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-xl p-4 space-y-2.5 text-xs">
                  <div className="flex items-center gap-2 text-emerald-300 font-bold">
                    <CheckCircle2 className="w-5 h-5" />
                    <span>បញ្ជាទិញ & ផ្ញើអាសយដ្ឋានដឹកជញ្ជូនរួចរាល់!</span>
                  </div>
                  <p className="text-slate-300">
                    លេខបញ្ជាទិញ៖ <span className="font-mono">{confirmedOrderIds.join(', ')}</span>
                  </p>
                  <p className="text-slate-400">
                    អ្នកលក់បានទទួលឈ្មោះ លេខទូរស័ព្ទ និងអាសយដ្ឋានរបស់អ្នកហើយ។
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setShowCartDrawer(false);
                      setShopTab('orders');
                    }}
                    className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold"
                  >
                    តាមដានការដឹកជញ្ជូនរបស់ខ្ញុំ
                  </button>
                </div>
              )}

              {cart.length === 0 && confirmedOrderIds.length === 0 && (
                <div className="text-center py-12 space-y-2">
                  <Tag className="w-10 h-10 text-slate-600 mx-auto" />
                  <p className="text-sm text-slate-400">កន្ត្រកទំនិញរបស់អ្នកនៅទទេ</p>
                </div>
              )}

              {cart.length > 0 && (
                <form onSubmit={handleCheckoutSubmit} className="space-y-4">
                  {checkoutError && (
                    <div className="bg-rose-500/15 border border-rose-500/35 rounded-xl p-3 flex items-start gap-2 text-xs text-rose-200">
                      <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                      <span>{checkoutError}</span>
                    </div>
                  )}

                  {/* DELIVERY APP ADDRESS BLOCK */}
                  <div className="bg-[#1A1D28] border border-emerald-500/30 rounded-2xl p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <MapPin className="w-4 h-4 text-emerald-400 shrink-0" />
                        <span className="text-xs font-bold text-white">
                          អាសយដ្ឋានដឹកជញ្ជូន (Delivery Address)
                        </span>
                      </div>
                      {!isEditingDelivery ? (
                        <button
                          type="button"
                          onClick={() => setIsEditingDelivery(true)}
                          className="text-[11px] font-semibold text-sky-400 hover:text-sky-300"
                        >
                          ផ្លាស់ប្តូរទីតាំង
                        </button>
                      ) : (
                        buyerName.trim().length >= 2 &&
                        buyerPhone.trim().length >= 4 &&
                        districtStreet.trim().length >= 4 && (
                          <button
                            type="button"
                            onClick={handleSaveDeliveryCard}
                            className="text-[11px] font-semibold text-emerald-400 hover:text-emerald-300"
                          >
                            រក្សាទុករួចរាល់
                          </button>
                        )
                      )}
                    </div>

                    {!isEditingDelivery ? (
                      <div className="bg-[#12141C] border border-white/10 rounded-xl p-3 space-y-1.5 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 font-bold text-amber-300">
                            <Truck className="w-3.5 h-3.5" />
                            <span>ដឹកតាម៖ {getDeliveryCarrierLabel(deliveryCarrier, customCarrierName)}</span>
                          </span>
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-300">
                            {addressLabel === 'ផ្ទះ' ? (
                              <Home className="w-3 h-3" />
                            ) : addressLabel === 'កន្លែងធ្វើការ' ? (
                              <Briefcase className="w-3 h-3" />
                            ) : (
                              <MapPin className="w-3 h-3" />
                            )}
                            <span>{addressLabel}</span>
                          </span>
                        </div>
                        <p className="text-slate-200 font-semibold flex items-center gap-1.5">
                          <Phone className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                          <span>
                            {buyerName} · {buyerPhone}
                          </span>
                        </p>
                        <p className="text-slate-300 leading-relaxed">
                          {districtStreet}, {deliveryProvince}
                        </p>
                        {deliveryLandmark && (
                          <p className="text-[11px] text-slate-400">
                            ចំណុចសម្គាល់៖ {deliveryLandmark}
                          </p>
                        )}
                        {deliveryGpsCoords && (
                          <p className="text-[11px] text-sky-400 flex items-center gap-1">
                            <LocateFixed className="w-3 h-3" />
                            <span>GPS Pin: {deliveryGpsCoords}</span>
                          </p>
                        )}
                      </div>
                    ) : (
                      <div className="space-y-3 text-xs">
                        {/* Step 1: Delivery Carrier Selection (Vireak Buntham, ZTO, J&T, Direct, Other) */}
                        <div className="space-y-1.5">
                          <label className="block text-[11px] font-bold text-amber-300">
                            ១. ជ្រើសរើសក្រុមហ៊ុនដឹកជញ្ជូន (វិរៈប៊ុនថាំ / ZTO / J&T / ដល់ផ្ទះ) *
                          </label>
                          <div className="grid grid-cols-2 gap-1.5">
                            {CAMBODIA_DELIVERY_CARRIERS.map((carrier) => {
                              const active = deliveryCarrier === carrier.id;
                              return (
                                <button
                                  key={carrier.id}
                                  type="button"
                                  onClick={() => setDeliveryCarrier(carrier.id)}
                                  className={`py-2 px-2.5 rounded-xl border text-left text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors ${
                                    carrier.id === 'other_carrier' ? 'col-span-2' : ''
                                  } ${
                                    active
                                      ? 'bg-rose-600 border-rose-500 text-white'
                                      : 'bg-[#12141C] border-white/10 text-slate-200 hover:border-white/25'
                                  }`}
                                >
                                  <Truck className="w-3.5 h-3.5 shrink-0" />
                                  <span className="truncate">{carrier.label}</span>
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        {deliveryCarrier === 'other_carrier' && (
                          <div>
                            <label className="block text-[11px] text-slate-300 mb-1">
                              ឈ្មោះក្រុមហ៊ុនដឹកជញ្ជូនផ្សេងៗ *
                            </label>
                            <input
                              type="text"
                              required
                              maxLength={60}
                              value={customCarrierName}
                              onChange={(e) => setCustomCarrierName(e.target.value)}
                              placeholder="ឧ. Capitol Express, Flash Express, Kerry Express..."
                              className="w-full px-3 py-2 rounded-xl bg-[#12141C] border border-white/10 text-xs text-white"
                            />
                          </div>
                        )}

                        {/* Crystal-Clear Guidance Box for Buyers */}
                        <div className="bg-amber-500/10 border border-amber-500/25 rounded-xl p-2.5 text-[11px] text-amber-200 leading-relaxed space-y-1">
                          <p className="font-bold text-amber-300">
                            ការណែនាំច្បាស់លាស់សម្រាប់អ្នកទិញ៖
                          </p>
                          <p>{selectedCarrierMeta.guideText}</p>
                        </div>

                        {/* Step 2: Label & GPS Quick Row */}
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="grid grid-cols-3 gap-1.5 flex-1">
                            {(
                              [
                                { id: 'ផ្ទះ', icon: Home },
                                { id: 'កន្លែងធ្វើការ', icon: Briefcase },
                                { id: 'ផ្សេងៗ', icon: MapPin },
                              ] as const
                            ).map((tag) => {
                              const TagIcon = tag.icon;
                              const active = addressLabel === tag.id;
                              return (
                                <button
                                  key={tag.id}
                                  type="button"
                                  onClick={() => setAddressLabel(tag.id)}
                                  className={`py-1.5 px-2 rounded-lg border text-[11px] font-semibold inline-flex items-center justify-center gap-1 transition-colors ${
                                    active
                                      ? 'bg-emerald-600 border-emerald-500 text-white'
                                      : 'bg-[#12141C] border-white/10 text-slate-300 hover:text-white'
                                  }`}
                                >
                                  <TagIcon className="w-3 h-3" />
                                  <span>{tag.id}</span>
                                </button>
                              );
                            })}
                          </div>

                          <button
                            type="button"
                            onClick={handleDetectCurrentLocation}
                            disabled={gpsDetecting}
                            className="py-1.5 px-2.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/30 text-sky-300 text-[11px] font-semibold inline-flex items-center gap-1 shrink-0"
                          >
                            <LocateFixed className={`w-3.5 h-3.5 ${gpsDetecting ? 'animate-spin' : ''}`} />
                            <span>{gpsDetecting ? 'កំពុងស្វែងរក...' : 'យកទីតាំង GPS'}</span>
                          </button>
                        </div>

                        {gpsNotice && (
                          <p className="text-[11px] text-sky-300 bg-sky-500/10 border border-sky-500/20 rounded-lg px-2.5 py-1.5">
                            {gpsNotice}
                          </p>
                        )}

                        {/* Step 3: Name & Phone Number clearly emphasized */}
                        <div className="space-y-2">
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-200 mb-1">
                              ២. ឈ្មោះអ្នកទទួលឥវ៉ាន់ *
                            </label>
                            <input
                              type="text"
                              required
                              maxLength={80}
                              value={buyerName}
                              onChange={(e) => setBuyerName(e.target.value)}
                              placeholder="សរសេរឈ្មោះអ្នកទៅទទួលទំនិញ..."
                              className="w-full px-3 py-2 rounded-xl bg-[#12141C] border border-white/10 text-xs text-white"
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] font-bold text-emerald-300 mb-1">
                              ៣. លេខទូរស័ព្ទទាក់ទង (សម្រាប់ក្រុមហ៊ុនដឹកជញ្ជូនហៅពេលឥវ៉ាន់ដល់) *
                            </label>
                            <input
                              type="tel"
                              required
                              maxLength={64}
                              value={buyerPhone}
                              onChange={(e) => setBuyerPhone(e.target.value)}
                              placeholder="ឧ. 012 345 678 / 096 123 4567 (សូមដាក់លេខប្រើប្រចាំថ្ងៃ)"
                              className="w-full px-3 py-2 rounded-xl bg-[#12141C] border border-emerald-500/35 text-xs text-white"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold text-slate-200 mb-1">
                            ៤. រាជធានី / ខេត្ត *
                          </label>
                          <select
                            value={deliveryProvince}
                            onChange={(e) => setDeliveryProvince(e.target.value)}
                            className="w-full px-3 py-2 rounded-xl bg-[#12141C] border border-white/10 text-xs text-white"
                          >
                            {CAMBODIA_PROVINCES.map((prov) => (
                              <option key={prov} value={prov}>
                                {prov}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="block text-[11px] font-bold text-slate-200 mb-1">
                            ៥. {selectedCarrierMeta.addressLabel}
                          </label>
                          <textarea
                            rows={2}
                            required
                            maxLength={220}
                            value={districtStreet}
                            onChange={(e) => setDistrictStreet(e.target.value)}
                            placeholder={selectedCarrierMeta.addressPlaceholder}
                            className="w-full px-3 py-2 rounded-xl bg-[#12141C] border border-white/10 text-xs text-white"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] text-slate-300 mb-1">
                            ចំណុចសម្គាល់បន្ថែម ឬសារទៅអ្នកលក់/អ្នកដឹកជញ្ជូន (ជម្រើស)
                          </label>
                          <input
                            type="text"
                            maxLength={120}
                            value={deliveryLandmark}
                            onChange={(e) => setDeliveryLandmark(e.target.value)}
                            placeholder="ឧ. ផ្ញើដល់សាខាវិរៈប៊ុនថាំផ្សារដើមគរ ហើយជួយតេប្រាប់ខ្ញុំ..."
                            className="w-full px-3 py-2 rounded-xl bg-[#12141C] border border-white/10 text-xs text-white"
                          />
                        </div>

                        <button
                          type="button"
                          onClick={handleSaveDeliveryCard}
                          className="w-full py-2 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/30 text-emerald-300 text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>បញ្ជាក់ និងរក្សាទុកអាសយដ្ឋាននេះ</span>
                        </button>
                      </div>
                    )}
                  </div>

                  {/* ORDER ITEMS */}
                  <div className="space-y-2.5">
                    <h4 className="text-xs font-bold text-slate-300">
                      ទំនិញក្នុងការបញ្ជាទិញ ({cartCount})
                    </h4>
                    {cart.map((entry) => (
                      <div
                        key={entry.product.id}
                        className="flex items-center gap-3 bg-[#1A1D28] border border-white/10 rounded-xl p-2.5 text-xs"
                      >
                        <img
                          src={entry.product.imageUrl || SHOP_PRODUCT_DEFAULT_IMAGE}
                          alt={entry.product.title}
                          referrerPolicy="no-referrer"
                          className="w-12 h-12 rounded-lg object-cover shrink-0"
                        />
                        <div className="flex-1 min-w-0 space-y-0.5">
                          <p className="font-semibold text-white truncate">{entry.product.title}</p>
                          <p className="text-amber-400 font-bold tabular-nums">
                            ${(entry.product.priceUsd * entry.quantity).toFixed(2)}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => updateCartQty(entry.product.id, -1)}
                            className="p-1 rounded bg-white/10 hover:bg-white/20 text-white"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="w-6 text-center font-bold tabular-nums">
                            {entry.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => updateCartQty(entry.product.id, 1)}
                            className="p-1 rounded bg-white/10 hover:bg-white/20 text-white"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* PAYMENT & SUMMARY */}
                  <div className="bg-[#1A1D28] border border-white/10 rounded-xl p-3.5 space-y-2.5 text-xs">
                    <div className="space-y-1.5">
                      <label className="block text-[11px] font-semibold text-slate-300">
                        វិធីសាស្ត្រទូទាត់ប្រាក់
                      </label>
                      <select
                        value={checkoutPayMethod}
                        onChange={(e) =>
                          setCheckoutPayMethod(e.target.value as 'COD' | 'ABA' | 'ACLEDA')
                        }
                        className="w-full px-3 py-2 rounded-xl bg-[#12141C] border border-white/10 text-xs text-white"
                      >
                        <option value="COD">ទូទាត់ពេលទទួលទំនិញ (Cash on Delivery)</option>
                        <option value="ABA">ABA Bank Transfer</option>
                        <option value="ACLEDA">ACLEDA Transfer</option>
                      </select>
                      <input
                        type="text"
                        maxLength={300}
                        value={checkoutNote}
                        onChange={(e) => setCheckoutNote(e.target.value)}
                        placeholder="សារបន្ថែម ឬលេខប្រតិបត្តិការទូទាត់ (ជម្រើស)..."
                        className="w-full px-3 py-2 rounded-xl bg-[#12141C] border border-white/10 text-xs text-white"
                      />
                    </div>

                    <div className="border-t border-white/10 pt-2.5 space-y-1">
                      <div className="flex items-center justify-between text-slate-300">
                        <span>ថ្លៃទំនិញសរុប</span>
                        <span className="text-base font-bold text-amber-400 tabular-nums">
                          ${cartTotalUsd.toFixed(2)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-slate-400">
                        <span>គិតជាប្រាក់រៀល</span>
                        <span className="tabular-nums">{cartTotalKhr.toLocaleString()} ៛</span>
                      </div>
                      <p className="text-[11px] text-emerald-300 pt-0.5">
                        ការដឹកជញ្ជូន៖ អ្នកលក់នឹងទាក់ទងបញ្ជាក់ថ្លៃដឹកជញ្ជូនតាមអាសយដ្ឋានខាងលើ។
                      </p>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={placingOrder}
                    className="w-full py-3.5 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors"
                  >
                    <Truck className="w-4 h-4" />
                    <span>
                      {placingOrder
                        ? 'កំពុងបញ្ជូនការបញ្ជាទិញ...'
                        : `បញ្ជាទិញ & ផ្ញើអាសយដ្ឋាន ($${cartTotalUsd.toFixed(2)})`}
                    </span>
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      )}
      {/* ADMIN SHOP HERO IMAGE EDITOR MODAL */}
      {showHeroEditor && isAdmin && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 overflow-y-auto"
          onClick={() => setShowHeroEditor(false)}
        >
          <form
            onSubmit={handleSaveShopHeroSettings}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-[#12141C] border border-white/10 rounded-2xl p-6 space-y-4 my-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <ImagePlus className="w-5 h-5 text-emerald-400" />
                <span>កែសម្រួលរូបភាព និងឈ្មោះហាង</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowHeroEditor(false)}
                className="p-1 text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                ឈ្មោះហាងលក់អីវ៉ាន់
              </label>
              <input
                type="text"
                maxLength={120}
                value={heroTitleDraft}
                onChange={(e) => setHeroTitleDraft(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#1A1D28] border border-white/10 text-sm text-white"
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium text-slate-300">
                  រូបភាព Banner ហាង (Upload រូបភាពរបស់អ្នក ឬដាក់ URL)
                </label>
                {heroImageDraft && (
                  <button
                    type="button"
                    onClick={() => setHeroImageDraft('')}
                    className="text-[11px] text-rose-400 hover:text-rose-300"
                  >
                    ប្រើរូបភាពដើមវិញ
                  </button>
                )}
              </div>
              <label className="flex flex-col items-center justify-center border border-dashed border-white/20 hover:border-emerald-400/60 rounded-xl p-4 cursor-pointer bg-[#1A1D28] transition-colors">
                <img
                  src={heroImageDraft || SHOP_HERO_DEFAULT_IMAGE}
                  alt="Shop Hero Preview"
                  referrerPolicy="no-referrer"
                  className="max-h-40 w-full rounded-lg object-cover"
                />
                <span className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
                  <Upload className="w-4 h-4" />
                  <span>Upload រូបភាពថ្មីពីទូរស័ព្ទ ឬកុំព្យូទ័រ</span>
                </span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    setHeroImageDraft(await compressImageFile(f, 1200, 0.78));
                  }}
                  className="hidden"
                />
              </label>
              <input
                type="text"
                value={heroImageDraft}
                onChange={(e) => setHeroImageDraft(e.target.value)}
                placeholder="ឬដាក់ Image URL..."
                className="w-full px-3.5 py-2 rounded-xl bg-[#1A1D28] border border-white/10 text-xs text-white"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowHeroEditor(false)}
                className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-xs font-semibold text-slate-300"
              >
                បោះបង់
              </button>
              <button
                type="submit"
                disabled={savingShopHero}
                className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-xs font-semibold text-white"
              >
                {savingShopHero ? 'កំពុងរក្សាទុក...' : 'រក្សាទុក'}
              </button>
            </div>
          </form>
        </div>
      )}
    </main>
  );
}
