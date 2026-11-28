import { Badge } from '../ui/Badge';
import {
  REWARD_APP_THEME,
  REWARD_AVATAR_FRAME,
  REWARD_GOLD_BADGE,
  REWARD_NICKNAME_COLOR,
  frameClass,
} from '../../utils/rewards';

interface RewardPreviewProps {
  code: string;
  icon: string;
  /** Цвет рамки для живого превью (по умолчанию золото). */
  frameColor?: string;
}

/**
 * Живое превью награды в магазине: настоящая металлическая рамка,
 * переливающийся никнейм и металлический значок вместо абстрактных эмодзи.
 */
export function RewardPreview({ code, icon, frameColor }: RewardPreviewProps) {
  if (code === REWARD_AVATAR_FRAME) {
    return (
      <div className={`avatar-frame ${frameClass(frameColor)} h-14 w-14 shrink-0`} aria-hidden="true">
        <span className="avatar-frame__spin" />
        <span className="avatar-frame__inner items-center justify-center bg-dark-card text-lg">
          🦫
        </span>
        <span className="avatar-frame__shine" />
      </div>
    );
  }

  if (code === REWARD_NICKNAME_COLOR) {
    return (
      <div
        className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-dark-card ring-1 ring-dark-border"
        aria-hidden="true"
      >
        <span className="nick-rgb text-lg font-bold">Aa</span>
      </div>
    );
  }

  if (code === REWARD_APP_THEME) {
    return (
      <div
        className="relative flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl ring-1 ring-dark-border"
        aria-hidden="true"
        style={{
          background:
            'linear-gradient(135deg, #030a04 0%, #0f172a 32%, #3b1a63 62%, #ec4899 100%)',
        }}
      >
        <span className="absolute inset-0 bg-[radial-gradient(circle_at_30%_25%,rgba(255,255,255,0.55),transparent_55%)]" />
        <span className="relative text-xl">🪄</span>
      </div>
    );
  }

  if (code === REWARD_GOLD_BADGE) {
    return (
      <div className="flex h-14 w-14 shrink-0 items-center justify-center" aria-hidden="true">
        <Badge variant="warning" size="lg" className="badge-gold shadow-lg">
          ★
        </Badge>
      </div>
    );
  }

  return (
    <span
      className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-dark-card text-2xl ring-1 ring-dark-border"
      aria-hidden="true"
    >
      {icon}
    </span>
  );
}
