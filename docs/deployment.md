# Развёртывание College Portal в контейнерах

## Архитектура

```
                ┌───────────────┐
   :80/:443 ───▶│  caddy (opt.) │  автоматический HTTPS (Let's Encrypt)
                └──────┬────────┘
                       │
                ┌──────▼────────┐
       :8080 ──▶│   web (nginx) │  SPA + прокси /api → api:8080
                └──────┬────────┘
                       │  internal docker network
                ┌──────▼────────┐        ┌──────────────┐
                │   api (.NET)  │───────▶│ db (Postgres)│
                └───────────────┘        └──────────────┘
```

- **web** — статически собранный React-SPA (nginx). Запросы к `/api/*` проксируются на **api**.
- **api** — ASP.NET Core. При старте применяет EF-миграции (`Database__AutoMigrate=true`) и создаёт роли + администратора.
- **db** — PostgreSQL 16 (лёгкий, ~150 МБ RAM).
- **caddy** — опционально: терминирует TLS и раздаёт HTTPS на вашем домене.

Всё общение браузера с API идёт через тот же домен (`/api`), поэтому CORS и
`SameSite`-куки работают без дополнительных настроек.

## 1. Предпосылки

- Docker Engine 24+ и Docker Compose v2 (`docker compose`).
- Минимум ~512 МБ RAM (PostgreSQL потребляет немного).
- Свободные порты (по умолчанию `8080` для web; `80`/`443` при включённом HTTPS).

## 2. Подготовка

```bash
# клонировать репозиторий и перейти в него
git clone <repo-url> collegium && cd collegium

# создать .env из шаблона и заполнить секреты
cp .env.example .env
```

В `.env` обязательно задайте:

| Переменная         | Назначение                                                        |
|--------------------|-------------------------------------------------------------------|
| `POSTGRES_PASSWORD`| Пароль суперпользователя PostgreSQL (любая непустая строка).      |
| `JWT_KEY`          | Ключ подписи JWT, **минимум 32 байта**. `openssl rand -base64 48`.|
| `ADMIN_EMAIL`      | E-mail/логин bootstrap-администратора.                           |
| `ADMIN_PASSWORD`   | Пароль администратора (мин. 8 символов).                         |
| `WEB_PORT`         | Порт хоста, на котором доступен сайт (по умолчанию 8080).        |
| `PUBLIC_ORIGIN`    | Публичный origin для CORS (например `https://portal.example.com`).|

> `.env` в `.gitignore` — никогда не коммитьте его.

## 3. Сборка и запуск

Образы `api` и `web` собираются в GitHub Actions
(`.github/workflows/build-images.yml`) и публикуются в GHCR при каждом пуше в
`main`. Серверу Docker Hub и npm-реестр не нужны — он только тянет готовые
образы.

```bash
# на сервере: скачать свежие образы и поднять стек
docker compose pull
docker compose up -d

# логи (проверить, что миграции применились и админ создан)
docker compose logs -f api
```

Приложение будет доступно на `http://<host>:8080`.

### Если пакет в GHCR приватный

По умолчанию пакеты GHCR наследуют видимость репозитория. Для SSH-деплоя без
интерактивного входа добавьте в `.env` токен с правом `read:packages`:

```bash
echo "$GHCR_TOKEN" | docker login ghcr.io -u <github-username> --password-stdin
```

### Сборка на сервере (без CI)

`docker compose up -d --build` по-прежнему собирает образы локально — это
нужно только если CI недоступен. Учтите: первый холодный `npm ci` скачивает
~520 пакетов и на медленном канале занимает несколько минут. Повторные сборки
быстрые: кеш npm лежит в BuildKit cache-mount (`/root/.npm`), а не в слое
образа.

Если реестр Docker Hub с сервера недоступен (таймауты на `auth.docker.io`),
загрузите базовые образы с другой машины:

```bash
# там, где Docker Hub работает
docker pull node:22-alpine
docker pull nginx:1.27-alpine
docker save node:22-alpine nginx:1.27-alpine -o base-images.tar

# на сервере
docker load -i base-images.tar
docker compose build --pull=false
docker compose up -d
```

### Откат на предыдущую версию

CI тегирует каждый образ коротким SHA коммита. Чтобы откатиться, зафиксируйте
теги в `.env` и перезапустите:

```bash
COLLEGIUM_API_IMAGE=ghcr.io/max-permyakov/collegium-api:a845e7c
COLLEGIUM_WEB_IMAGE=ghcr.io/max-permyakov/collegium-web:a845e7c
```

```bash
docker compose pull && docker compose up -d
```

Проверка:

```bash
# SPA отвечает
curl -I http://localhost:8080

# API жив (401 без авторизации — это ожидаемо)
curl -i http://localhost:8080/api/auth/me
```

## 4. Свой домен

### Вариант A — автоматический HTTPS через Caddy (рекомендуется)

1. В DNS вашего домена создайте запись **A** (и `AAAA`, если есть IPv6),
   указывающую на IP сервера:
   ```
   portal.example.com.   A   203.0.113.10
   ```
2. В `.env` укажите:
   ```
   CADDY_DOMAIN=portal.example.com
   PUBLIC_ORIGIN=https://portal.example.com
   ```
3. Откройте порты 80 и 443, затем запустите профиль `tls`:
   ```bash
   docker compose --profile tls up -d
   ```
   Caddy сам получит и будет продлевать сертификат Let's Encrypt.
   Готово: `https://portal.example.com`.

### Вариант B — свой reverse proxy на хосте

Если на сервере уже есть nginx/Apache/Traefik:

1. Оставьте контейнер `web` на `WEB_PORT` (например `8080`).
2. Проксируйте домен на `http://127.0.0.1:8080`, передавая заголовки
   `Host`, `X-Forwarded-For`, `X-Forwarded-Proto`.
3. TLS (certbot) настраивается на хосте.

Пример конфига nginx на хосте:

```nginx
server {
    listen 443 ssl;
    server_name portal.example.com;

    ssl_certificate     /etc/letsencrypt/live/portal.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/portal.example.com/privkey.pem;

    location / {
        proxy_pass http://127.0.0.1:8080;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

> Учтите: в Production cookie авторизации помечается `Secure`, поэтому сайт
> должен открываться по **HTTPS** — иначе браузер не сохранит куку входа.

### Вариант C — без домена (IP-адрес)

Просто задайте `PUBLIC_ORIGIN=http://<IP>:8080` и используйте
`http://<IP>:8080`. HTTPS при этом не будет — для боевого использования
настоятельно рекомендуется вариант A или B.

## 5. Обновление версии

```bash
git pull
docker compose pull
docker compose up -d
```

Образы приходят из GHCR, поэтому сборки на сервере нет: обновление занимает
секунды. Миграции применятся автоматически при старте `api`.

Собрать на сервере (если CI недоступен или вы правили код локально):
`docker compose up -d --build`.

### Если база данных на другом хосте

Не правьте `docker-compose.yml`: этот файл отслеживается git, и любая ручная
правка блокирует следующий `git pull` (`Your local changes ... would be
overwritten by merge`). Вместо этого задайте хост в `.env`:

```dotenv
POSTGRES_HOST=100.93.145.55
```

Строка подключения собирается из `POSTGRES_HOST`, `POSTGRES_USER`,
`POSTGRES_DB` и `POSTGRES_PASSWORD` при каждом `docker compose up`, поэтому
смена хоста или пароля не требует правки отслеживаемых файлов. `.env` в
`.gitignore` — секреты туда не попадают.

Если база вынесена наружу, контейнер `db` из `docker-compose.yml` больше не
нужен; остановить его можно через `docker compose up -d --scale db=0`.

## 6. Резервное копирование

Данные PostgreSQL лежат в томе `pgdata`. Сделать дамп:

```bash
docker compose exec db pg_dump -U "${POSTGRES_USER:-postgres}" -d "${POSTGRES_DB:-CollegePortal}" -F c \
  -f /tmp/collegeportal.dump
docker compose cp db:/tmp/collegeportal.dump ./backup/
```

Восстановление:

```bash
docker compose cp ./backup/collegeportal.dump db:/tmp/collegeportal.dump
docker compose exec db pg_restore -U "${POSTGRES_USER:-postgres}" -d "${POSTGRES_DB:-CollegePortal}" --clean --if-exists /tmp/collegeportal.dump
```

Ключи Data Protection лежат в томе `dpkeys` — без них после потери тома
невозможно расшифровать данные дневника, поэтому их тоже стоит бэкапить.

В рабочей установке пользовательские файлы хранятся на домашнем Linux в
`/srv/collegium-files/{chat-files,knowledge-files,rewards}`. VPS подключает
эти каталоги через NFSv4 по Tailscale. Рабочий `docker-compose.override.yml`
задаёт для томов `chatfiles`, `knowledgefiles` и `rewardfiles` драйвер
`local` с параметрами `type: nfs`, `o: addr=100.93.145.55,nfsvers=4.2,proto=tcp,rw,hard`
и `device` соответственно `:/chat-files`, `:/knowledge-files`, `:/rewards`.
Имена томов Docker — `collegium_home_chatfiles`, `collegium_home_knowledgefiles`
и `collegium_home_rewardfiles`. Используйте этот override при обновлении API.
При недоступности домашнего сервера файловые операции могут ждать восстановления
соединения. В резервную копию домашнего сервера включайте весь `/srv/collegium-files`
вместе с дампом PostgreSQL.

Дамп PostgreSQL сохраняет карточки базы знаний. Для скачивания по прежним
ссылкам нужны и оригиналы файлов из тома `knowledgefiles`: путь каждого
оригинала относительно корня тома записан в `KnowledgeFiles.StorageKey`.
Сохраняйте дерево каталогов вместе с дампом и храните копию вне VPS.

После обновления Compose, перед открытием загрузок, проверьте работающий API.
Команда должна вывести имя постоянного тома напротив `/data/knowledge-files`,
а следующая — тот же путь внутри контейнера.

```bash
docker inspect cp-api --format '{{range .Mounts}}{{println .Name .Destination}}{{end}}'
docker compose exec -T api printenv Knowledge__FilesRoot
```

Если API ещё пишет в `/app/Storage/knowledge-files`, перед пересозданием
остановите API и скопируйте этот каталог через `docker cp` из остановленного
контейнера. Перенесите содержимое в постоянный том и сверьте контрольные суммы.
Для резервной копии уже подключённого тома во время паузы загрузок:

```bash
mkdir -p backup
docker compose exec -T api tar -C /data/knowledge-files -czf - . > "backup/knowledge-files-$(date -u +%Y%m%dT%H%M%SZ).tgz"
```

## 7. Полезные команды

```bash
docker compose ps                 # статус контейнеров
docker compose logs -f api        # логи бэкенда
docker compose down               # остановить
docker compose down -v            # остановить и УДАЛИТЬ данные (осторожно)
```
