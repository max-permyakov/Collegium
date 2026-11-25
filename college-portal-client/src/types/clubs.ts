export interface ClubListDto {
  id: string;
  name: string;
  description?: string | null;
  /** Avatars are streamed from /api/avatars/clubs/{id}, never inlined. */
  hasAvatar: boolean;
  isPrivate: boolean;
  joinByLink: boolean;
  isPinned: boolean;
  ownerId: string;
  ownerName: string;
  memberCount: number;
  isMember: boolean;
  isLeader: boolean;
  createdAt: string;
}

export interface ClubMemberDto {
  userId: string;
  displayName: string;
  /** Avatars are streamed from /api/avatars/users/{userId}, never inlined. */
  hasAvatar: boolean;
  isLeader: boolean;
  joinedAt: string;
  nicknameColor?: string | null;
}

export interface ClubMessageDto {
  id: string;
  clubId: string;
  userId: string;
  userName: string;
  userAvatar?: string | null;
  text: string;
  createdAt: string;
  updatedAt?: string | null;
  userNicknameColor?: string | null;
}

/** A club message matched by search, with enough club context to render it. */
export interface ClubMessageHitDto {
  clubId: string;
  clubName: string;
  hasAvatar: boolean;
  message: ClubMessageDto;
}

export interface ClubSearchResultDto {
  clubs: ClubListDto[];
  messages: ClubMessageHitDto[];
}

export interface ClubDetailDto {
  id: string;
  name: string;
  description?: string | null;
  avatarDataUrl?: string | null;
  isPrivate: boolean;
  joinByLink: boolean;
  isPinned: boolean;
  inviteToken?: string | null;
  ownerId: string;
  ownerName: string;
  memberCount: number;
  isMember: boolean;
  isLeader: boolean;
  canManage: boolean;
  canJoin: boolean;
  createdAt: string;
  members: ClubMemberDto[];
}

export interface CreateClubDto {
  name: string;
  description?: string | null;
  avatarDataUrl?: string | null;
  isPrivate: boolean;
  joinByLink: boolean;
}

export interface UpdateClubDto {
  name: string;
  description?: string | null;
  avatarDataUrl?: string | null;
  isPrivate: boolean;
  joinByLink: boolean;
}
