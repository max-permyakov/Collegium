export const MAX_HULL = 5;
export const abilities = ['shield', 'shards', 'beam'] as const;
export type Ability = typeof abilities[number];
export type Ranks = Record<Ability, number>;
export const modules = {
  shield: 'Фазовый щит',
  shards: 'Кассетный снаряд',
  beam: 'Сквозной лазер',
  rapid: 'Скорострельность',
  salvo: 'Дополнительные стволы',
  drive: 'Маневровый двигатель',
  velocity: 'Ускоритель снарядов',
  power: 'Плазменное ядро',
  repair: 'Ремкомплект',
  primed: 'Быстрый старт',
  plating: 'Бронепластины',
  grace: 'Аварийное поле',
  combo: 'Длинная серия',
  multiplier: 'Множитель очков',
  caliber: 'Крупный калибр',
  stasis: 'Замедление',
  critical: 'Критический удар',
  siege: 'Охотник на боссов',
  recycle: 'Отвод тепла',
  pierce: 'Пробой',
  bounty: 'Охотник за трофеями',
} as const;
export type Module = keyof typeof modules;
export type Upgrade = { id: Module; amount: number };
export const MAX_RANK = 3;
export const shieldDelay = (rank: number) => 20 - rank * 2;
export const shardCount = (rank: number) => rank + 1;
export const beamDamage = (rank: number) => 1 + rank;
export const beamDelay = (rank: number) => 8 - rank;
export const isStrongWave = (wave: number) => wave % 3 === 0;
// A boss unlocks its module draft at the next strong reward, including wave 15 itself.
export const isModuleWave = (wave: number) => isStrongWave(wave) && wave % 5 <= 2;
export const waveTier = (wave: number) => Math.min(5, 1 + Math.floor((wave - 1) / 5));
export function isAbility(key: Module): key is Ability {
  return key === 'shield' || key === 'shards' || key === 'beam';
}

export function describeModule({ id, amount }: Upgrade) {
  const seconds = (amount / 1000).toLocaleString('ru-RU');
  switch (id) {
    case 'shield': return `${amount} ${amount === 1 ? 'заряд' : 'заряда'}. Защита от попадания. Заряд возвращается за ${shieldDelay(amount)} с.`;
    case 'shards': return `При первом попадании снаряд выпускает ${shardCount(amount)} осколка по соседним целям.`;
    case 'beam': return `Наносит ${beamDamage(amount)} ед. урона всем целям на линии огня каждые ${beamDelay(amount)} с.`;
    case 'rapid': return `−${amount}% ко времени между залпами.`;
    case 'salvo': return `+${amount} ${amount === 1 ? 'снаряд' : 'снаряда'} в каждом залпе.`;
    case 'drive': return `+${amount}% к базовой скорости корабля.`;
    case 'velocity': return `+${amount}% к базовой скорости снарядов.`;
    case 'power': return `+${amount} к урону каждого основного снаряда.`;
    case 'repair': return `+${amount} к текущей прочности корпуса.`;
    case 'primed': return `Первые ${amount} залпов следующей волны идут вдвое чаще. Первый залп мгновенный.`;
    case 'plating': return `+${amount} к максимальной и текущей прочности корпуса.`;
    case 'grace': return `+${seconds} с неуязвимости после попадания.`;
    case 'combo': return `+${seconds} с на продолжение серии уничтожений.`;
    case 'multiplier': return `+${amount} к максимальному множителю серии.`;
    case 'caliber': return `+${amount * 2} к ширине основных снарядов.`;
    case 'stasis': return `−${amount}% к базовой скорости вражеских снарядов.`;
    case 'critical': return `+${amount}% к шансу нанести двойной урон основным снарядом.`;
    case 'siege': return `+${amount} к урону основных снарядов по боссам.`;
    case 'recycle': return `Уничтожение цели ускоряет следующий залп на ${seconds} с.`;
    case 'pierce': return `Снаряд пробивает ещё ${amount} ${amount === 1 ? 'цель' : 'цели'} по пути.`;
    case 'bounty': return `+${amount} очк. за каждую уничтоженную цель до конца полёта.`;
  }
}
