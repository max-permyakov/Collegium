export const marketCategories = {
  Practical: 'Практические работы',
  Coursework: 'Курсовые',
  Essay: 'Эссе',
  Tutoring: 'Консультации',
  Other: 'Другое',
} as const;

export type MarketCategory = keyof typeof marketCategories;

export interface MarketListing {
  id: string;
  sellerId: string;
  sellerName: string;
  title: string;
  description: string;
  category: MarketCategory;
  telegramUserName: string | null;
  createdAt: string;
  version: string;
  photoIds: string[];
  rating: number | null;
  reviewCount: number;
}

export interface MarketReview {
  authorId: string;
  authorName: string;
  rating: number;
  text: string;
  updatedAt: string;
}

export interface MarketPageResult<T> {
  items: T[];
  hasMore: boolean;
}

export interface MarketReviews extends MarketPageResult<MarketReview> {
  myReview: MarketReview | null;
}
