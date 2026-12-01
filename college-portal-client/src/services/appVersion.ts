const CURRENT_VERSION = __APP_VERSION__;
const INITIAL_DELAY_MS = 10_000;
const CHECK_INTERVAL_MS = 5 * 60_000;
const MIN_CHECK_GAP_MS = 30_000;
const SW_ACTIVATION_TIMEOUT_MS = 15_000;
const SW_VERSION_TIMEOUT_MS = 2_000;
const RELOAD_COOLDOWN_MS = 2 * 60_000;
const RELOAD_GUARD_KEY = 'kkep:reloaded-version';

let lastCheckAt = 0;
let checkPromise: Promise<void> | null = null;
let started = false;
let updateHolds = 0;
let pendingWorker: ServiceWorker | null = null;
let reloadRequested = false;

async function readServerVersion(): Promise<string | null> {
  try {
    const response = await fetch('/version.json', {
      cache: 'no-store',
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(SW_ACTIVATION_TIMEOUT_MS),
    });
    if (!response.ok) return null;

    const payload = (await response.json()) as { version?: unknown } | null;
    return typeof payload?.version === 'string' ? payload.version.trim() || null : null;
  } catch {
    return null;
  }
}

function waitForControl(serviceWorkers: ServiceWorkerContainer, worker: ServiceWorker): Promise<boolean> {
  return new Promise((resolve) => {
    const finish = (controlled: boolean) => {
      window.clearTimeout(timer);
      serviceWorkers.removeEventListener('controllerchange', check);
      worker.removeEventListener('statechange', check);
      resolve(controlled);
    };
    const check = () => {
      if (worker.state === 'redundant') finish(false);
      else if (worker.state === 'activated' && serviceWorkers.controller === worker) finish(true);
    };
    const timer = window.setTimeout(() => finish(false), SW_ACTIVATION_TIMEOUT_MS);
    serviceWorkers.addEventListener('controllerchange', check);
    worker.addEventListener('statechange', check);
    check();
  });
}

function readWorkerVersion(worker: ServiceWorker): Promise<unknown> {
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    const finish = (version: unknown) => {
      window.clearTimeout(timer);
      channel.port1.close();
      resolve(version);
    };
    const timer = window.setTimeout(() => finish(null), SW_VERSION_TIMEOUT_MS);
    channel.port1.onmessage = (event) => finish(event.data);
    try {
      worker.postMessage({ type: 'GET_APP_VERSION' }, [channel.port2]);
    } catch {
      channel.port2.close();
      finish(null);
    }
  });
}

async function updateWorker(version: string): Promise<ServiceWorker | null> {
  if (!('serviceWorker' in navigator)) return null;

  const serviceWorkers = navigator.serviceWorker;
  try {
    const registration = await serviceWorkers.getRegistration();
    if (!registration) return null;

    await registration.update();
    // Воркер мог успеть активироваться к моменту, когда update() завершился.
    const worker = registration.installing ?? registration.waiting ?? registration.active;
    if (!worker || !(await waitForControl(serviceWorkers, worker))) return null;

    // Подтверждение версии отличает готовый precache от обновления одного version.json.
    return (await readWorkerVersion(worker)) === version ? worker : null;
  } catch {
    return null;
  }
}

function recordReload(): boolean {
  try {
    const now = Date.now();
    const raw = sessionStorage.getItem(RELOAD_GUARD_KEY);
    const lastReload = raw ? (JSON.parse(raw) as { at?: unknown } | null)?.at : null;
    if (typeof lastReload === 'number' && now - lastReload < RELOAD_COOLDOWN_MS) return false;
    sessionStorage.setItem(RELOAD_GUARD_KEY, JSON.stringify({ at: now }));
    return true;
  } catch {
    // Без отметки нельзя ограничить частоту перезагрузок между навигациями.
    return false;
  }
}

function reloadIfReady(): void {
  if (reloadRequested || updateHolds > 0 || !navigator.onLine || !pendingWorker) return;
  if (navigator.serviceWorker.controller !== pendingWorker || !recordReload()) return;

  reloadRequested = true;
  window.location.reload();
}

function checkForAppUpdate(): Promise<void> {
  if (checkPromise) return checkPromise;
  if (reloadRequested) return Promise.resolve();

  checkPromise = (async () => {
    lastCheckAt = Date.now();
    pendingWorker = null;
    const version = await readServerVersion();
    if (!version || version === CURRENT_VERSION) return;

    pendingWorker = await updateWorker(version);
    reloadIfReady();
  })().finally(() => {
    checkPromise = null;
  });
  return checkPromise;
}

/** Откладывает перезагрузку до завершения критичной операции. */
export function holdAppUpdate(): () => void {
  updateHolds += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    updateHolds -= 1;
    reloadIfReady();
  };
}

export function startAppVersionWatcher(): () => void {
  if (started) return () => undefined;
  started = true;

  let initialCheckPending = true;
  const checkThrottled = () => {
    if (initialCheckPending || Date.now() - lastCheckAt < MIN_CHECK_GAP_MS) return;
    void checkForAppUpdate();
  };
  const onVisibilityChange = () => {
    if (document.visibilityState === 'visible') checkThrottled();
  };

  const initialTimer = window.setTimeout(() => {
    initialCheckPending = false;
    void checkForAppUpdate();
  }, INITIAL_DELAY_MS);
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
