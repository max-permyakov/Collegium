# No "syntax=" directive on purpose: it forces BuildKit to pull the external
# frontend image (docker/dockerfile:1) from Docker Hub before every build,
# which stalls for minutes on slow/blocked registries. This file uses only
# syntax supported by the frontend built into BuildKit.
# ---- Build stage ----
FROM node:22-alpine AS build
WORKDIR /app

COPY package.json package-lock.json .npmrc ./
# npm reads legacy-peer-deps from .npmrc; the flag is a safety net.
# The lockfile resolves a peer conflict between eslint 10 and
# eslint-plugin-react (which declares support up to eslint 9).
#
# The tarball cache lives in a BuildKit cache mount instead of a layer: when a
# dependency changes, only the changed packages are downloaded again. Without
# it every rebuild that invalidates this layer re-downloads all ~600 packages.
# --no-audit/--no-fund drop two extra registry round-trips per install.
RUN --mount=type=cache,target=/root/.npm \
    npm ci --legacy-peer-deps --no-audit --no-fund

COPY . .

# The SPA calls the API on the same origin (reverse-proxied by nginx),
# so the default base path is "/api".
ARG VITE_API_URL=/api
ENV VITE_API_URL=$VITE_API_URL

# A malformed value (e.g. several build args merged into one) silently makes
# every API request in the bundle invalid and ships an app stuck on /welcome.
# Fail loudly at build time instead.
RUN if printf '%s' "$VITE_API_URL" | grep -q '[[:space:]]'; then \
      echo "VITE_API_URL must not contain whitespace: '$VITE_API_URL'" >&2; \
      exit 1; \
    fi

# Unique build id for /version.json. Clients compare it with their embedded
# version and hard-refresh when a new deploy is detected. A commit SHA keeps
# it deterministic in CI; empty falls back to a build timestamp.
ARG APP_VERSION=""
ENV APP_VERSION=$APP_VERSION
RUN npm run build

# ---- Runtime stage ----
FROM nginx:1.27-alpine AS runtime
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
