export const marketCategories = {
  Programming: 'Программирование',
  Linux: 'Linux и сети',
  Electronics: 'Электроника и пайка',
  Practical: 'Практические работы',
  Coursework: 'Курсовые',
  Essay: 'Эссе',
  Tutoring: 'Консультации',
  Other: 'Другое',
} as const;

export const marketFormats = { Unspecified: 'Уточнить в чате', InPerson: 'Очно', Online: 'Онлайн', Either: 'Очно или онлайн' } as const;
export const marketTerms = { Unspecified: 'Уточнить в чате', Free: 'Бесплатно', Exchange: 'Обмен', Negotiable: 'По договорённости' } as const;

export type MarketCategory = keyof typeof marketCategories;

export interface MarketListing {
  id: string;
  sellerId: string;
  sellerName: string;
  title: string;
  description: string;
  category: MarketCategory;
  format: keyof typeof marketFormats;
  terms: keyof typeof marketTerms;
  telegramUserName: string | null;
  createdAt: string;
  version: string;
  photoIds: string[];
  rating: number | null;
  reviewCount: number;
}

export function describeOffer(listing: MarketListing) {
  const format = listing.format && listing.format !== 'Unspecified' ? marketFormats[listing.format] : '';
  const terms = listing.terms && listing.terms !== 'Unspecified' ? marketTerms[listing.terms] : '';
  if (!format && !terms) return 'Формат и условия уточняются в чате';
  return [format || 'Формат уточняется', terms || 'Условия уточняются'].join(' · ');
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
