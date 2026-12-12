export const MAX_HULL = 5;
export const abilities = ['shield', 'shards', 'beam'] as const;
export type Ability = typeof abilities[number];
export type Ranks = Record<Ability, number>;
export const modules = {
  shield: ['Фазовый щит', 'Поглощает попадания и восстанавливает заряды в бою'],
  shards: ['Кассетный снаряд', 'При попадании выпускает осколки по соседним целям'],
  beam: ['Сквозной лазер', 'Автоматически поражает все цели на линии огня'],
  rapid: ['Настройка затвора', 'Сокращает время между залпами на 5%.'],
  salvo: ['Разветвитель', '+1 снаряд в каждом залпе'],
  drive: ['Настройка двигателя', '+5% к базовой скорости корабля.'],
  velocity: ['Ускоритель снарядов', '+5% к базовой скорости основных снарядов.'],
  power: ['Плазменное ядро', '+1 к урону каждого основного снаряда'],
  repair: ['Ремкомплект', 'Восстанавливает 1 единицу корпуса.'],
  primed: ['Заряженный затвор', 'В начале следующей волны корабль сразу даст первый залп.'],
} as const;
export type Module = keyof typeof modules;
export const MAX_RANK = 3;
export const shieldDelay = (rank: number) => 16 - rank * 2;
export const shardCount = (rank: number) => rank * 2;
export const beamDamage = (rank: number) => 1 + rank * 2;
export const beamDelay = (rank: number) => 7 - rank;
export function isAbility(key: Module): key is Ability {
  return key === 'shield' || key === 'shards' || key === 'beam';
}
export function describeModule(key: Module, ranks: Ranks) {
  switch (key) {
    case 'shield': {
      const rank = ranks.shield + 1;
      return `${rank} ${rank === 1 ? 'заряд' : 'заряда'}. Каждый поглощает попадание и восстанавливается за ${shieldDelay(rank)} с.`;
    }
    case 'shards': {
      const count = shardCount(ranks.shards + 1);
      return `При попадании выпускает ${count} ${count === 6 ? 'осколков' : 'осколка'} по соседним целям.`;
    }
    case 'beam': return `Наносит ${beamDamage(ranks.beam + 1)} ед. урона всем целям на линии огня. Перезарядка за ${beamDelay(ranks.beam + 1)} с.`;
    default: return modules[key][1];
  }
}
