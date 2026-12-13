export type UserRole = 'user' | 'admin';

export interface UserProfile {
  uid: string;
  uniqueUserId: string;
  displayName: string;
  email: string;
  photoURL: string;
  role: UserRole;
  isVip: boolean;
  vipExpiresAt: string;
  isBanned: boolean;
  canUpload?: boolean;
  shopSellerActive?: boolean;
  shopSellerExpiresAt?: string;
  shopSellerBlocked?: boolean;
  walletBalanceUsd?: number;
  lastUnlockedVideoId?: string;
  lastSeenNotifMs: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Playlist {
  id: string;
  title: string;
  description: string;
  coverUrl: string;
  driveFolderId: string;
  category: string;
  isVip: boolean;
  episodeCount: number;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface VideoItem {
  id: string;
  title: string;
  description: string;
  thumbnailUrl: string;
  driveFileId: string;
  driveUrl: string;
  playbackMode: 'drive_embed' | 'direct_mp4';
  playlistId: string;
  episodeNumber: number;
  durationLabel: string;
  tags: string[];
  category: string;
  contentType?: 'drama' | 'short';
  isVip: boolean;
  isPaidEpisode?: boolean;
  paidPriceUsd?: number;
  paidPriceKhr?: number;
  paidCurrency?: 'USD' | 'KHR';
  isAdRequired?: boolean;
  adPromoUrl?: string;
  adSkipDelaySec?: number;
  views: number;
  likesCount?: number;
  votesCount?: number;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UnlockedVideoRecord {
  videoId: string;
  userUid: string;
  amountPaidUsd: number;
  amountPaidKhr: number;
  currencyUsed: 'USD' | 'KHR';
  paymentSource: 'wallet' | 'direct_qr';
  unlockedAt?: unknown;
}

export interface VideoReaction {
  uid: string;
  liked: boolean;
  voted: boolean;
  updatedAt?: unknown;
}

export interface VideoComment {
  id: string;
  videoId: string;
  authorUid: string;
  authorUniqueId: string;
  authorName: string;
  authorIsVip: boolean;
  text: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type AdNetworkType = 'admob' | 'adsterra' | 'google_ads';

export type AdSlotId =
  | 'home_top_banner'
  | 'feed_between_rows'
  | 'player_pre_roll'
  | 'player_below'
  | 'sidebar_up_next'
  | 'episode_switch_interstitial'
  | 'footer_banner';

export interface AdPlacementConfig {
  id: string;
  slot: AdSlotId;
  label: string;
  enabled: boolean;
  network: AdNetworkType;
  adUnitId: string;
  customTagOrLink: string;
  cooldownSec: number;
  skipDelaySec: number;
  maxWidthPx: number;
}

export interface AdNetworksConfig {
  admob: {
    enabled: boolean;
    appId: string;
    bannerUnitId: string;
    interstitialUnitId: string;
  };
  adsterra: {
    enabled: boolean;
    publisherId: string;
    bannerScriptKey: string;
    smartLinkUrl: string;
  };
  google_ads: {
    enabled: boolean;
    publisherClientId: string;
    displaySlotId: string;
    inFeedSlotId: string;
  };
}

export interface HeroBannerConfig {
  useCustomHero: boolean;
  eyebrow: string;
  title: string;
  description: string;
  imageUrl: string;
  khmerFont: string;
  applyFontGlobally: boolean;
  overlayOpacity: number;
  eyebrowColor: string;
  titleColor: string;
  titleSize?: 'sm' | 'md' | 'lg' | 'xl';
}

export interface SponsorOverlayConfig {
  id: string;
  name: string;
  enabled: boolean;
  mediaType: 'image' | 'video';
  mediaUrl: string;
  clickUrl: string;
  posX: number;
  posY: number;
  widthPercent: number;
  heightPercent: number;
  intervalMinutes: number;
  startDelaySec: number;
  displayDurationSec: number;
  skipAfterSec: number;
  showToVip: boolean;
  targetPlaylistIds: string[];
  aiReasonKhmer?: string;
}

export interface AppSettings {
  vipPriceUsd: number;
  vipPriceKhr: number;
  abaQrUrl: string;
  abaAccountName: string;
  abaAccountNumber: string;
  acledaQrUrl: string;
  acledaAccountName: string;
  acledaAccountNumber: string;
  adsEnabled: boolean;
  adsShowToVip: boolean;
  adsRecommendApplied: boolean;
  adsGlobalCooldownSec: number;
  adsMaxPerPage: number;
  adsNetworks: AdNetworksConfig;
  adsPlacements: AdPlacementConfig[];
  heroBanner?: HeroBannerConfig;
  publicAppUrl?: string;
  adminTelegramUrl?: string;
  adminContactQrUrl?: string;
  shopEnabled?: boolean;
  shopSellerFeeUsd?: number;
  shopSellerFeeKhr?: number;
  shopTitle?: string;
  shopHeroImageUrl?: string;
  shopCustomCategories?: string[];
  sponsors?: SponsorOverlayConfig[];
  usdToKhrRate?: number;
  updatedAt?: unknown;
}

export interface PaymentRequest {
  id: string;
  userUid: string;
  userUniqueId: string;
  userName: string;
  userEmail: string;
  bankMethod: 'ABA' | 'ACLEDA';
  purpose?: 'vip' | 'shop_seller' | 'wallet_topup' | 'episode_unlock';
  amountUsd: number;
  amountKhr?: number;
  currencyUsed?: 'USD' | 'KHR';
  targetVideoId?: string;
  targetVideoTitle?: string;
  receiptImageUrl: string;
  transactionNote: string;
  status: 'pending' | 'approved' | 'rejected';
  adminNote: string;
  reviewedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ShopProduct {
  id: string;
  sellerUid: string;
  sellerUniqueId: string;
  sellerName: string;
  sellerTier: 'vip' | 'monthly_fee' | 'admin';
  title: string;
  description: string;
  priceUsd: number;
  priceKhr: number;
  category: string;
  stock: number;
  imageUrl: string;
  contactPhone: string;
  contactTelegram: string;
  status: 'active' | 'hidden';
  soldCount: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ShopOrder {
  id: string;
  productId: string;
  productTitle: string;
  productImageUrl: string;
  quantity: number;
  unitPriceUsd: number;
  totalUsd: number;
  totalKhr: number;
  buyerUid: string;
  buyerUniqueId: string;
  buyerName: string;
  buyerPhone: string;
  shippingAddress: string;
  paymentMethod: 'COD' | 'ABA' | 'ACLEDA';
  paymentProofNote: string;
  sellerUid: string;
  sellerName: string;
  status: 'pending' | 'confirmed' | 'shipping' | 'completed' | 'cancelled';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AppNotification {
  id: string;
  targetScope: 'all' | 'admin' | 'user';
  targetUid: string;
  type:
    | 'new_video'
    | 'new_episode'
    | 'vip_approved'
    | 'vip_rejected'
    | 'payment_submitted'
    | 'shop_seller_approved'
    | 'shop_seller_rejected'
    | 'shop_order_placed'
    | 'wallet_topup_approved'
    | 'wallet_topup_rejected'
    | 'episode_unlock_approved'
    | 'episode_unlock_rejected';
  title: string;
  message: string;
  videoId: string;
  playlistId: string;
  thumbnailUrl: string;
  actorName: string;
  actorUniqueId: string;
  createdAt?: unknown;
}

export interface SupportChatThread {
  uid: string;
  uniqueUserId: string;
  userName: string;
  userEmail: string;
  lastMessage: string;
  lastSenderRole: 'user' | 'admin';
  unreadForAdmin: number;
  unreadForUser: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SupportChatMessage {
  id: string;
  chatUid: string;
  senderUid: string;
  senderName: string;
  senderUniqueId: string;
  senderRole: 'user' | 'admin';
  text: string;
  createdAt?: unknown;
}

export interface DriveFileSummary {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  thumbnailLink?: string;
  webViewLink?: string;
  parents?: string[];
  createdTime?: string;
}
