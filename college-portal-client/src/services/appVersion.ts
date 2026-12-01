/**
 * Проверка актуальности фронтенда.
 *
 * Каждая сборка получает уникальную версию (`__APP_VERSION__`) и кладёт её же
 * в `/version.json`. Пока у пользователя открыта вкладка, клиент периодически
 * (и при возврате на вкладку) сверяет версии.
 *
 * Обновление применяется только когда вкладка скрыта. На видимой странице
 * клиент лишь запоминает новую версию и ждёт, пока пользователь переключится
 * на другую вкладку или приложение: тогда service worker забирает свежий
 * precache, а страница перезагружается в фоне. Вернувшись, пользователь сразу
 * видит новую версию — без мигания и без потери контекста на глазах.
 *
 * Это эквивалент Ctrl+F5 для оболочки приложения: `index.html` отдаётся с
 * `Cache-Control: no-cache`, имена бандлов захешированы, старые записи
 * precache вычищает `cleanupOutdatedCaches`. Cookies не затрагиваются —
 * HttpOnly-куки авторизации остаются, вход не сбрасывается.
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
/**
 * Отметка «эту версию уже применили перезагрузкой в этой вкладке». Держим её до
 * тех пор, пока сервер не начнёт отдавать ту же версию: одна неудачная
 * перезагрузка не должна превращаться в перезагрузку каждые пару минут.
 */
const RELOAD_GUARD_KEY = 'kkep:reloaded-version';

let lastCheckAt = 0;
let checkPromise: Promise<void> | null = null;
let started = false;
/** Версия с сервера, которую ещё не применили: ждём, пока вкладку скроют. */
let pendingVersion: string | null = null;
let applying = false;
/** Критичные операции (загрузка файла), во время которых reload недопустим. */
let updateHolds = 0;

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
    const parsed = JSON.parse(raw) as { version?: unknown };
    return parsed.version === version;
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

function clearReloadGuard(): void {
  try {
    sessionStorage.removeItem(RELOAD_GUARD_KEY);
  } catch {
    // ignore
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

/** Ждёт, пока устанавливаемый воркер дойдёт до состояния `activated`. */
function waitForWorkerActivation(worker: ServiceWorker, timeoutMs: number): Promise<boolean> {
  if (worker.state === 'activated') return Promise.resolve(true);

  return new Promise((resolve) => {
    let settled = false;
    const finish = (activated: boolean) => {
      if (settled) return;
      settled = true;
      worker.removeEventListener('statechange', onState);
      window.clearTimeout(timer);
      resolve(activated);
    };
    const onState = () => {
      if (worker.state === 'activated') finish(true);
      else if (worker.state === 'redundant') finish(false);
    };
    const timer = window.setTimeout(() => finish(false), timeoutMs);
    worker.addEventListener('statechange', onState);
  });
}

/**
 * Обновляет service worker и перезагружает страницу.
 *
 * Вызывается только при скрытой вкладке: перезагрузка происходит в фоне, пока
 * пользователь работает в другом месте. Возвращает `false`, если обновление
 * не удалось применить (сеть, установка не успела) — тогда попробуем позже.
 */
async function performUpdate(): Promise<boolean> {
  // Без контролирующего воркера страница пришла из сети — можно смело чистить
  // кеш и перезагружаться. Регистрации нет, значит и push-подписки нет.
  if (!('serviceWorker' in navigator) || !navigator.serviceWorker.controller) {
    await clearCacheStorage();
    window.location.reload();
    return true;
  }

  const registration = await navigator.serviceWorker.getRegistration().catch(() => null);
  if (!registration) {
    await clearCacheStorage();
    window.location.reload();
    return true;
  }

  // Обновление регистрации не трогает push-подписку: она привязана к самой
  // регистрации, а не к конкретному воркеру.
  const updated = await registration.update().then(
    () => true,
    () => false,
  );
  if (!updated) return false; // сеть/сервер недоступны — попробуем позже

  // Воркер сам вызывает `skipWaiting`, поэтому ждём именно активации: пока в
  // precache лежит старая оболочка, перезагрузка покажет прежнюю версию.
  const installing = registration.installing;
  if (installing) {
    if (!(await waitForWorkerActivation(installing, SW_UPDATE_TIMEOUT_MS))) return false;
    window.location.reload();
    return true;
  }

  const waiting = registration.waiting;
  if (waiting) {
    const controllerChange = waitForControllerChange(SW_UPDATE_TIMEOUT_MS);
    waiting.postMessage({ type: 'SKIP_WAITING' });
    if (!(await controllerChange)) return false;
    window.location.reload();
    return true;
  }

  // Нового воркера нет: он уже обновился и активировался раньше (своё
  // `skipWaiting` + `clients.claim()`), свежий precache на месте. Расхождение
  // осталось только у загруженной оболочки — достаточно перезагрузки.
  window.location.reload();
  return true;
}

/**
 * Применяет отложенное обновление. Работает только при скрытой вкладке и
 * только если не идёт критичная операция — так пользователь не увидит ни
 * перезагрузки, ни мигания контента.
 */
async function applyPendingUpdate(): Promise<void> {
  if (!pendingVersion || applying) return;
  if (document.visibilityState !== 'hidden') return;
  if (updateHolds > 0) return;
  if (!navigator.onLine) return;
  if (wasJustReloadedFor(pendingVersion)) return;

  applying = true;
  const version = pendingVersion;
  try {
    rememberReload(version);
    const applied = await performUpdate();
    // Не удалось (сеть/установка) — снимаем защиту, чтобы повторить при
    // следующем скрытии вкладки, а не ждать отметки о перезагрузке.
    if (!applied) clearReloadGuard();
  } finally {
    applying = false;
  }
}

/**
 * Одна проверка версии. Безопасно вызывать сколько угодно раз: параллельные
 * вызовы переиспользуют один запрос. Видимую страницу не перезагружает —
 * обновление лишь ставится в очередь до следующего скрытия вкладки.
 */
export async function checkForAppUpdate(): Promise<void> {
  if (checkPromise) return checkPromise;

  checkPromise = (async () => {
    lastCheckAt = Date.now();

    const serverVersion = await readServerVersion();
    if (!serverVersion) return;

    if (serverVersion === CURRENT_VERSION) {
      pendingVersion = null;
      clearReloadGuard();
      return;
    }

    if (!navigator.onLine) return;
    if (wasJustReloadedFor(serverVersion)) return;

    pendingVersion = serverVersion;
    await applyPendingUpdate();
  })().finally(() => {
    checkPromise = null;
  });

  return checkPromise;
}

/**
 * Придерживает фоновое обновление, пока идёт операция, которую нельзя
 * прерывать перезагрузкой (например, загрузка большого файла). Возвращает
 * функцию, снимающую блокировку.
 */
export function holdAppUpdate(): () => void {
  updateHolds += 1;
  let released = false;

  return () => {
    if (released) return;
    released = true;
    updateHolds = Math.max(0, updateHolds - 1);
    // Если вкладка уже скрыта и версия ждёт — применим сразу.
    void applyPendingUpdate();
  };
}

/**
 * Запускает фоновые проверки: сразу после старта, по таймеру и при возврате
 * пользователя на вкладку. Скрытие вкладки — момент, когда обновление можно
 * применить незаметно для пользователя.
 *
 * Возвращает функцию остановки наблюдателя.
 */
export function startAppVersionWatcher(): () => void {
  if (started) return () => undefined;
  started = true;

  const checkThrottled = () => {
    if (Date.now() - lastCheckAt < MIN_GAP_MS) return;
    void checkForAppUpdate();
  };

  const onVisibilityChange = () => {
    if (document.visibilityState === 'hidden') {
      // Вкладку скрыли: заодно проверим версию и, если она новая, применим
      // обновление прямо сейчас — перезагрузку пользователь не увидит.
      void checkForAppUpdate();
      return;
    }
    checkThrottled();
  };

  // Не мешаем первой отрисовке и загрузке данных.
  const initialTimer = window.setTimeout(() => void checkForAppUpdate(), 10_000);

  // В фоновой вкладке таймеры браузер замедляет, но проверка полезна: если
  // деплой случился, пока вкладка скрыта, обновление применится сразу.
  const intervalTimer = window.setInterval(() => void checkForAppUpdate(), CHECK_INTERVAL_MS);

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
