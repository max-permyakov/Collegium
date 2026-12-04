# No "syntax=" directive on purpose: it forces BuildKit to pull the external
# frontend image (docker/dockerfile:1) from Docker Hub before every build,
# which stalls for minutes on slow/blocked registries. This file uses only
# syntax supported by the frontend built into BuildKit.
# ---- Build stage ----
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src

# Restore layer (only project files -> better layer caching)
COPY CollegePortal.Api/CollegePortal.Api.csproj CollegePortal.Api/
COPY CollegePortal.Application/CollegePortal.Application.csproj CollegePortal.Application/
COPY CollegePortal.Domain/CollegePortal.Domain.csproj CollegePortal.Domain/
COPY CollegePortal.Infrastructure/CollegePortal.Infrastructure.csproj CollegePortal.Infrastructure/
RUN dotnet restore CollegePortal.Api/CollegePortal.Api.csproj

# Copy sources and publish
COPY CollegePortal.Api/ CollegePortal.Api/
COPY CollegePortal.Application/ CollegePortal.Application/
COPY CollegePortal.Domain/ CollegePortal.Domain/
COPY CollegePortal.Infrastructure/ CollegePortal.Infrastructure/
# Publish for a single RID. Without -r, native packages (e.g. SkiaSharp)
# ship binaries for every platform — win-x64/win-x86/win-arm64 PDBs alone
# added ~290 MB, plus unused linux-arm/riscv64/loongarch64 .so files.
# Targeting linux-x64 keeps only the runtime the container actually uses.
# Debug symbols are dropped too: they are not needed in production.
RUN dotnet publish CollegePortal.Api/CollegePortal.Api.csproj -c Release -o /app/publish \
    -r linux-x64 --self-contained false \
    /p:UseAppHost=false /p:DebugType=None /p:DebugSymbols=false

# ---- Runtime stage ----
FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS runtime
WORKDIR /app

ENV ASPNETCORE_URLS=http://+:8080 \
    ASPNETCORE_ENVIRONMENT=Production \
    TZ=Europe/Moscow \
    DOTNET_EnableDiagnostics=0

EXPOSE 8080

COPY --from=build /app/publish ./

ENTRYPOINT ["dotnet", "CollegePortal.Api.dll"]
