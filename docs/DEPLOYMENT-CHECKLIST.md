# CADAM deployment and release checklist

This checklist prepares the web application and its supporting services for a controlled deployment. It does not deploy anything automatically.

## Deployment topology

- **Web application:** Vercel or another host that supports the TanStack Start/Nitro server output produced by `npm run build`.
- **Database, authentication, and object storage:** Supabase project configured for this deployment.
- **AI and media providers:** server-side provider credentials configured as host secrets.
- **CADAM MCP:** separate Deno/OpenSCAD service under `packages/cadam-mcp/deno`. It is not bundled into the web application build.

The Vite app is mounted at `/cadam` (see `vite.config.ts`). Configure the production domain and any reverse proxy to preserve that path, or deliberately change the Vite/TanStack base path before deployment.

## 1. Required deployment configuration

Set the following in the hosting provider's production environment. Use the same values for Preview only when they point to a non-production Supabase project and test credentials.

| Variable                                     | Exposure             | Requirement                                                                                |
| -------------------------------------------- | -------------------- | ------------------------------------------------------------------------------------------ |
| `VITE_SUPABASE_URL`                          | Browser-visible      | Required; production Supabase project URL                                                  |
| `VITE_SUPABASE_ANON_KEY`                     | Browser-visible      | Required; publishable/anon key only; database access must be protected by RLS              |
| `OPENAI_API_KEY`                             | Server secret        | Required only if OpenAI models are enabled                                                 |
| `ANTHROPIC_API_KEY`                          | Server secret        | Required only if Anthropic models are enabled                                              |
| `GOOGLE_API_KEY`                             | Server secret        | Required only if Google models are enabled                                                 |
| `OPENROUTER_API_KEY`                         | Server secret        | Required only if OpenRouter models are enabled                                             |
| `FAL_KEY`                                    | Server secret        | Required only if FAL image/media features are enabled                                      |
| `SUPABASE_SERVICE_ROLE_KEY`                  | Server secret        | Only if a server-side privileged Supabase operation requires it; never prefix with `VITE_` |
| `ACCOUNT_PURGE_SECRET`                       | Server secret        | Required only when the upstream account-deletion worker calls the internal purge endpoint  |
| `BILLING_SERVICE_URL`, `BILLING_SERVICE_KEY` | Server secret        | Required only when the external billing integration is enabled                             |
| `WEBHOOK_BASE_URL`                           | Server configuration | Public canonical application URL when webhook callbacks are used                           |
| `VITE_SENTRY_DSN`, `VITE_SENTRY_ENVIRONMENT` | Browser-visible      | Optional error monitoring configuration                                                    |
| `VITE_POSTHOG_PROJECT_KEY`                   | Browser-visible      | Optional product analytics configuration                                                   |
| `VITE_SSO_PROVIDER`, `VITE_ACCOUNT_URL`      | Browser-visible      | Optional SSO/account-management configuration                                              |

The authoritative variable usage is the application source and `.env.local.template`; this table identifies the deployment-facing configuration currently documented in the repository. Confirm optional integrations against the features enabled in the target environment.

**Never expose** provider API keys, service-role keys, billing secrets, webhook secrets, or the MCP bearer token through `VITE_*`, client-side code, build logs, or committed files. `VITE_*` values are embedded into browser assets.

## 2. Supabase production preparation

1. Create or select a dedicated production Supabase project.
2. Configure Auth site URL to the production origin and add exact redirect URLs used by the application (including the `/cadam` base path where applicable).
3. Review enabled OAuth providers and set their production callback URLs and secrets.
4. Apply reviewed SQL migrations using the team's approved Supabase release process. Inspect every migration and take a database backup/restore point first.
5. Run the SQL access-control tests in a disposable or staging database; verify RLS policies and storage bucket policies for every user-owned table and bucket.
6. Verify required storage buckets and database extensions exist in production.
7. Confirm that anon-key access cannot read or mutate another user's project, assets, prompts, billing data, or private storage objects.
8. Keep Edge Function deployment under the human operator's release process; this repository's deployment policy reserves that action for the project owner.

Do not point Preview deployments at production data by default.

## 3. Build and quality gates

Run from the repository root with Node.js `^20.19.0 || >=22.12.0` and npm 10 or later:

```sh
npm ci
npm run typecheck
npm run lint
npm run build
npx tsx --test src/server/modelCapabilities.test.ts
```

The GitHub Actions workflow `CADAM MCP smoke test` runs the application typecheck, lint, model-routing test, production build, engineering package tests/builds, Deno MCP typecheck/tests, and an OpenSCAD STL export smoke test. Treat a green run on the exact release commit as a required release gate.

## Android test APK

The `Build Android test APK` GitHub Actions workflow builds a debug APK on pushes, pull requests, or manual dispatch and uploads it as the `cadam-android-test-apk` artifact for 14 days. The APK is for testing and uses placeholder Supabase settings; it is not a signed production release.

To build locally, install Node.js 24, npm 10, the Android SDK, and Java 21, then run:

```sh
npm install --global npm@10.9.4
npm ci
npm run build:android
npx cap add android # first build only
npx cap sync android
cd android
./gradlew testDebugUnitTest assembleDebug
```

The Android project is generated locally and ignored by Git. The mobile build uses the app root as its base path and packages the same static assets into the WebView; the regular web build remains mounted at `/cadam`.

## Desktop installers

The `Build desktop installers` workflow produces Windows NSIS setup, macOS DMG, and Linux AppImage/deb artifacts on pushes, pull requests, or manual dispatch. Download the matching `cadam-desktop-*` artifact from the workflow run. These are unsigned test installers, retained for 14 days; production signing/notarization is not configured.

The desktop wrapper loads `https://adam.new/cadam`, so the app requires an internet connection and uses the deployed backend. To build for the current desktop OS locally, install Node.js 24 and npm 10, then run:

```sh
npm install --global npm@10.9.4
npm run desktop:install
npm run desktop:dist
```

Installers are written to `desktop/release/`. Packaging is performed natively on each platform; Windows, macOS, and Linux installers should be built on their matching runners.

## 4. Preview deployment acceptance

After deploying to a Preview URL:

- Confirm `/cadam` loads directly and refreshes without a 404.
- Confirm authentication, sign-out, password reset, OAuth callback, and protected deep links.
- Confirm a signed-in user can create, reload, update, and delete only their own CAD projects.
- Generate a small model, verify the 3D preview, adjust a parameter, and export STL/SCAD/DXF.
- Verify AI generation with each provider enabled in that environment; confirm missing provider credentials produce a controlled error.
- Verify uploads, downloads, storage permissions, and shared links.
- Verify billing/token flows in sandbox mode only.
- Check browser console, server logs, Sentry, and Supabase logs for errors and leaked secrets.
- Verify mobile/responsive layout and a clean browser session.
- Confirm rate limits, abuse controls, and RLS policies before opening the deployment to users.

## 5. Deno MCP bridge deployment (separate service)

The Deno MCP bridge requires a host with Deno 2, persistent workspace storage, and OpenSCAD installed for server-side exports. Follow `packages/cadam-mcp/deno/README.md`.

Before exposing it remotely:

- Replace the development shared bearer-token design with OAuth 2.1 and per-user/project authorization for multi-user production.
- Configure exact Host and Origin allowlists.
- Restrict network ingress and OpenSCAD execution resources.
- Use persistent storage and backups for the workspace.
- Test MCP initialization, tool discovery, model create/read/update, and export through the deployed HTTPS endpoint.
- Do not assume a bearer-token-only endpoint is compatible with every ChatGPT client or account.

## 6. Production release and rollback

1. Require a green CI run on the exact commit to be released.
2. Deploy to Preview and complete the acceptance checks above.
3. Review database changes and confirm a restorable backup exists.
4. Promote the verified Preview build to Production through the hosting provider.
5. Run post-deploy smoke tests and monitor errors, latency, provider usage, and Supabase health.
6. If critical checks fail, roll back the application deployment and follow the database rollback plan; do not assume schema migrations are automatically reversible.

## Current known boundaries

- OpenSCAD formats do not include STEP/IGES; those require a separate FreeCAD/OpenCascade worker.
- The Deno MCP starter currently uses one shared bearer credential and local workspace files; it is not yet a tenant-aware production gateway.
- A successful build does not validate production secrets, OAuth callbacks, database RLS, billing credentials, or external provider quotas. Those require environment-specific acceptance tests.
