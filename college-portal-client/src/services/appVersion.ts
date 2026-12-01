/**
 * Проверка актуальности фронтенда.
 *
 * Каждая сборка получает уникальную версию (`__APP_VERSION__`) и кладёт её же
 * в `/version.json`. Пока у пользователя открыта вкладка, клиент периодически
 * (и при возврате на вкладку) сверяет версии. Если сервер отдаёт новую версию,
 * приложение обновляет service worker, дожидается, пока тот возьмёт страницу
 * под контроль, и перезагружается.
 *
 * Это эквивалент Ctrl+F5 для оболочки приложения: новый воркер приносит свежий
 * precache (старые записи вычищает `cleanupOutdatedCaches`), `index.html`
 * отдаётся с `Cache-Control: no-cache`, а имена бандлов захешированы. Cookies
 * не затрагиваются — HttpOnly-куки авторизации остаются, вход не сбрасывается.
 *
 * Важно: воркер не разрегистрируется. Push-подписка привязана к регистрации
 * service worker'а, и `unregister()` молча отключил бы уведомления.
 */

const VERSION_URL = '/version.json';
const CURRENT_VERSION = __APP_VERSION__;

/** Как часто проверять версию в открытой вкладке. */
const CHECK_INTERVAL_MS = 5 * 60 * 1000;
/** Не чаще одного запроса за это время (focus + visibilitychange + online). */
const MIN_GAP_MS = 30 * 1000;
/** Сколько ждём, пока новый service worker возьмёт страницу под контроль. */
const SW_UPDATE_TIMEOUT_MS = 15 * 1000;
/** Защита от цикла, если после перезагрузки сервер всё ещё отдаёт другую версию. */
const RELOAD_GUARD_KEY = 'kkep:reloaded-version';
const RELOAD_GUARD_TTL_MS = 2 * 60 * 1000;

let lastCheckAt = 0;
let checkPromise: Promise<void> | null = null;
let started = false;

async function readServerVersion(): Promise<string | null> {
  try {
    const response = await fetch(`${VERSION_URL}?t=${Date.now()}`, {
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) return null;

    const payload = (await response.json()) as { version?: unknown };
    const version = typeof payload?.version === 'string' ? payload.version.trim() : '';
    return version || null;
  } catch {
    // Офлайн или старый деплой без version.json — просто ждём следующей проверки.
    return null;
  }
}

function wasJustReloadedFor(version: string): boolean {
  try {
    const raw = sessionStorage.getItem(RELOAD_GUARD_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as { version?: unknown; at?: unknown };
    return (
      parsed.version === version &&
      typeof parsed.at === 'number' &&
      Date.now() - parsed.at < RELOAD_GUARD_TTL_MS
    );
  } catch {
    return false;
  }
}

function rememberReload(version: string): void {
  try {
    sessionStorage.setItem(RELOAD_GUARD_KEY, JSON.stringify({ version, at: Date.now() }));
  } catch {
    // Приватный режим может запрещать storage — перезагрузка всё равно нужна.
  }
}

/** Убирает осиротевшие кеши, когда service worker'а ещё нет. */
async function clearCacheStorage(): Promise<void> {
  if (typeof caches === 'undefined') return;
  try {
    const keys = await caches.keys();
    await Promise.all(keys.map((key) => caches.delete(key)));
  } catch {
    // ignore
  }
}

function waitForControllerChange(timeoutMs: number): Promise<boolean> {
  if (!('serviceWorker' in navigator)) return Promise.resolve(false);

  return new Promise((resolve) => {
    let settled = false;
    const finish = (changed: boolean) => {
      if (settled) return;
      settled = true;
      navigator.serviceWorker.removeEventListener('controllerchange', onChange);
      window.clearTimeout(timer);
      resolve(changed);
    };
    const onChange = () => finish(true);
    const timer = window.setTimeout(() => finish(false), timeoutMs);

    navigator.serviceWorker.addEventListener('controllerchange', onChange);
  });
}

/**
 * `registerType: 'autoUpdate'` уже перезагружает страницу на `activated`, так
 * что сразу reload() дал бы двойную навигацию. Даём воркеру время сделать это
 * самому и перезагружаемся только если страница всё ещё жива.
 */
function reloadIfStillActive(): void {
  window.setTimeout(() => window.location.reload(), 1500);
}

async function applyUpdate(version: string): Promise<void> {
  rememberReload(version);

  // Без контролирующего воркера страница пришла из сети — можно смело чистить
  // кеш и перезагружаться. Регистрации нет, значит и push-подписки нет.
  if (!('serviceWorker' in navigator) || !navigator.serviceWorker.controller) {
    await clearCacheStorage();
    window.location.reload();
    return;
  }

  const registration = await navigator.serviceWorker.getRegistration().catch(() => null);
  if (!registration) {
    await clearCacheStorage();
    window.location.reload();
    return;
  }

  // Обновление регистрации не трогает push-подписку. Новый воркер ставит
  // свежий precache и через skipWaiting + clients.claim() забирает страницу.
  let controllerChanged = false;
  const controllerChange = waitForControllerChange(SW_UPDATE_TIMEOUT_MS).then((changed) => {
    controllerChanged = changed;
    return changed;
  });

  const updated = await registration.update().then(
    () => true,
    () => false,
  );
  if (!updated) return; // сеть/сервер недоступны — попробуем при следующей проверке

  if (registration.installing || registration.waiting) {
    // Новый воркер уже ставит свежий precache; дождёмся, пока он заберёт
    // страницу, и перезагрузимся уже под ним.
    await controllerChange;
    reloadIfStillActive();
    return;
  }

  if (controllerChanged) {
    // Воркер успел активироваться прямо во время update().
    reloadIfStillActive();
    return;
  }

  // sw.js не изменился: precache на странице уже актуален, перезагрузка
  // покажет тот же shell. Просто ждём следующего деплоя.
  try {
    sessionStorage.removeItem(RELOAD_GUARD_KEY);
  } catch {
    // ignore
  }
}

/**
 * Одна проверка версии. Безопасно вызывать сколько угодно раз: параллельные
 * вызовы переиспользуют один запрос.
 */
export async function checkForAppUpdate(): Promise<void> {
  if (checkPromise) return checkPromise;

  checkPromise = (async () => {
    lastCheckAt = Date.now();

    const serverVersion = await readServerVersion();
    if (!serverVersion) return;

    if (serverVersion === CURRENT_VERSION) {
      // Успешно обновились — снимаем защиту от повторной перезагрузки.
      try {
        sessionStorage.removeItem(RELOAD_GUARD_KEY);
      } catch {
        // ignore
      }
      return;
    }

    if (!navigator.onLine) return;
    if (wasJustReloadedFor(serverVersion)) return;

    await applyUpdate(serverVersion);
  })().finally(() => {
    checkPromise = null;
  });

  return checkPromise;
}

/**
 * Запускает фоновые проверки: сразу после старта, по таймеру и при возврате
 * пользователя на вкладку. Возвращает функцию остановки наблюдателя.
 */
export function startAppVersionWatcher(): () => void {
  if (started) return () => undefined;
  started = true;

  const checkThrottled = () => {
    if (Date.now() - lastCheckAt < MIN_GAP_MS) return;
    void checkForAppUpdate();
  };

  const onVisibilityChange = () => {
    if (document.visibilityState === 'visible') checkThrottled();
  };

  // Не мешаем первой отрисовке и загрузке данных.
  const initialTimer = window.setTimeout(() => void checkForAppUpdate(), 10_000);

  const intervalTimer = window.setInterval(() => {
    if (document.visibilityState === 'visible') void checkForAppUpdate();
  }, CHECK_INTERVAL_MS);

  window.addEventListener('focus', checkThrottled);
  window.addEventListener('online', checkThrottled);
  document.addEventListener('visibilitychange', onVisibilityChange);

  return () => {
    started = false;
    window.clearTimeout(initialTimer);
    window.clearInterval(intervalTimer);
    window.removeEventListener('focus', checkThrottled);
    window.removeEventListener('online', checkThrottled);
    document.removeEventListener('visibilitychange', onVisibilityChange);
  };
}
