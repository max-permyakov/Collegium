/** One user who joined through the current user's referral link. */
export interface ReferralInviteDto {
  displayName: string;
  avatarDataUrl?: string | null;
  joinedAt: string;
  coinsAwarded: number;
}

export interface ReferralSummaryDto {
  referralCode: string;
  kepkaCoins: number;
  totalInvited: number;
  invites: ReferralInviteDto[];
  rewardCodes: string[];
  nicknameColor?: string | null;
  avatarFrameColor?: string | null;
  showAvatarFrame?: boolean;
  showBadges?: boolean;
}

export interface ShopItemDto {
  code: string;
  title: string;
  description: string;
  icon: string;
  price: number;
  purchased: boolean;
}

export interface ShopResponseDto {
  kepkaCoins: number;
  items: ShopItemDto[];
}

export interface PurchaseResultDto {
  success: boolean;
  error?: string | null;
  kepkaCoins: number;
  itemCode?: string | null;
}

export interface ClaimReferralResultDto {
  success: boolean;
  error?: string | null;
  coinsAwarded: number;
  alreadyClaimed: boolean;
}

export interface ReferralCodeValidationDto {
  valid: boolean;
  inviterDisplayName?: string | null;
}

export interface NicknameColorResultDto {
  success: boolean;
  error?: string | null;
  nicknameColor?: string | null;
}

export interface SetCosmeticsRequest {
  avatarFrameColor?: string | null;
  showAvatarFrame?: boolean | null;
  showBadges?: boolean | null;
}

export interface CosmeticsResultDto {
  success: boolean;
  error?: string | null;
  avatarFrameColor?: string | null;
  showAvatarFrame: boolean;
  showBadges: boolean;
}

/** Personal chat background appearance; one setting applies to every chat. */
export interface ChatBackgroundDto {
  owned: boolean;
  effect?: string | null;
  tint?: string | null;
  brightness: number;
  speed: number;
  opacity: number;
  hasImage: boolean;
  imageUpdatedAt?: string | null;
}

/** Partial update: omitted fields stay unchanged on the server. */
export interface SetChatBackgroundRequest {
  effect?: string | null;
  tint?: string | null;
  brightness?: number | null;
  speed?: number | null;
  opacity?: number | null;
  imageDataUrl?: string | null;
  removeImage?: boolean | null;
}

export interface ChatBackgroundResultDto {
  success: boolean;
  error?: string | null;
  effect?: string | null;
  tint?: string | null;
  brightness: number;
  speed: number;
  opacity: number;
  hasImage: boolean;
  imageUpdatedAt?: string | null;
}

/** Full-site appearance unlocked by the "app-theme" shop item. */
export interface AppAppearanceDto {
  owned: boolean;
  theme?: string | null;
  backgroundBlur: number;
  backgroundOpacity: number;
  hasBackgroundImage: boolean;
  backgroundImageUpdatedAt?: string | null;
  gradientStart?: string | null;
  gradientEnd?: string | null;
}

/** Partial update: omitted fields stay unchanged on the server. */
export interface SetAppAppearanceRequest {
  theme?: string | null;
  backgroundBlur?: number | null;
  backgroundOpacity?: number | null;
  backgroundImageDataUrl?: string | null;
  removeBackgroundImage?: boolean | null;
  gradientStart?: string | null;
  gradientEnd?: string | null;
}

export interface AppAppearanceResultDto {
  success: boolean;
  error?: string | null;
  theme?: string | null;
  backgroundBlur: number;
  backgroundOpacity: number;
  hasBackgroundImage: boolean;
  backgroundImageUpdatedAt?: string | null;
  gradientStart?: string | null;
  gradientEnd?: string | null;
}
