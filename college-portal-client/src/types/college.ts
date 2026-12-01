export interface CollegeCatalog {
  groups: string[];
  teachers: string[];
  audiences: string[];
}

export interface CollegeLessonItem {
  startTime: string;
  endTime: string;
  name: string;
  teacherName?: string | null;
  audience?: string | null;
}

export interface CollegeScheduleSearchResult {
  type: 'group' | 'teacher' | 'audience';
  query: string;
  date: string;
  lessons: CollegeLessonItem[];
}

export interface CollegeFreeAudiences {
  date: string | null;
  freeAudiences: string[];
  occupiedAudiences: string[];
  groupsChecked: number;
  groupsWithSchedule: number;
  groupsFailed: number;
  lessonsCount: number;
  updatedAt: string | null;
}

export interface CollegeTeacher {
  id: string;
  fullName: string;
  position?: string | null;
  pageUrl?: string | null;
  phone?: string | null;
  email?: string | null;
  photoUrl?: string | null;
  disciplines: string[];
  updatedAt: string;
  rating: number | null;
  reviewCount: number;
}

export interface TeacherReview {
  id: string;
  authorName: string | null;
  rating: number;
  text: string;
  isAnonymous: boolean;
  updatedAt: string;
}

export interface TeacherReviews {
  items: TeacherReview[];
  hasMore: boolean;
  myReview: TeacherReview | null;
}
