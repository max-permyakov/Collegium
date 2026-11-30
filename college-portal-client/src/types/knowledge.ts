/** Раздел базы знаний: практическая работа, отчёт или обычный файл. */
export type KnowledgeFileCategory = 'Practical' | 'Report' | 'Other';

export interface KnowledgeGroupDto {
  key: string;
  fileCount: number;
  totalBytes: number;
}

/** Дневной лимит загрузок текущего пользователя (обновляется в 00:00 МСК). */
export interface KnowledgeQuotaDto {
  limitBytes: number;
  usedBytes: number;
  remainingBytes: number;
  resetsAt: string;
}

export interface KnowledgeOverviewDto {
  groups: KnowledgeGroupDto[];
  quota: KnowledgeQuotaDto;
  currentGroupKey?: string | null;
}

export interface KnowledgeFileDto {
  id: string;
  groupKey: string;
  category: KnowledgeFileCategory;
  fileName: string;
  description?: string | null;
  contentType: string;
  sizeBytes: number;
  uploaderId: string;
  uploaderName: string;
  uploaderAvatarDataUrl?: string | null;
  createdAt: string;
  canDelete: boolean;
}

export interface KnowledgeFilesResponseDto {
  items: KnowledgeFileDto[];
  total: number;
  page: number;
  pageSize: number;
}

export interface KnowledgeUploadResultDto {
  success: boolean;
  error?: string | null;
  file?: KnowledgeFileDto | null;
  quota: KnowledgeQuotaDto;
}
