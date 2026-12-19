# CADAM MCP on Deno (ChatGPT bridge)

This is the Deno-native remote transport for the existing CADAM OpenSCAD tools. It uses the MCP TypeScript SDK v2 web-standard handler and Streamable HTTP, while leaving the existing Node/stdio server intact.

## What this enables

- A web-standard MCP endpoint at `/mcp`, suitable for Deno Deploy or another HTTPS host.
- The same CADAM model operations: list, create, read, update, set numeric parameter, export, and workspace information.
- Bearer-token authentication, host validation, origin validation, and a health endpoint.
- A Deno runtime that can run locally or be deployed. The Deno process must have OpenSCAD installed for exports.

## Run locally

Install Deno 2.x and OpenSCAD, then from this directory:

```sh
export CADAM_MCP_TOKEN="$(openssl rand -hex 32)"
export CADAM_WORKSPACE="../../cadam-workspace"
deno task check
deno task test
deno task serve
```

The endpoint is `http://localhost:8000/mcp`; health is `http://localhost:8000/health`.

For a local MCP Inspector test, configure Streamable HTTP with the endpoint URL and add this request header:

```
Authorization: Bearer <the same CADAM_MCP_TOKEN>
```

Example protocol probe:

```sh
curl -i http://localhost:8000/mcp \
  -H "Authorization: Bearer $CADAM_MCP_TOKEN" \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-11-25","capabilities":{},"clientInfo":{"name":"cadam-smoke","version":"1.0.0"}}}'
```

## Least-privilege runtime permissions

The task grants only network access, environment reads, workspace file access, and execution of the configured OpenSCAD binary. Do not add `--allow-all` to production commands. Set `OPENSCAD_BIN` to an absolute executable path if it is not on PATH.

## Connect to ChatGPT

1. Deploy this handler to a stable HTTPS host (Deno Deploy or a container/VM running Deno). Install OpenSCAD in the same runtime if CAD export is required.
2. Configure `CADAM_MCP_TOKEN` in the host's secret manager. Never commit it or put it in a URL.
3. Set `CADAM_ALLOWED_HOSTS` and `CADAM_ALLOWED_ORIGINS` to comma-separated hostname allowlists (for example, `cadam.example.com` and `chatgpt.com`, respectively).
4. Verify `https://YOUR_HOST/mcp` with MCP Inspector and the bearer header before registering it in ChatGPT.
5. In ChatGPT, open Settings → Apps (or Connectors, depending on the client rollout) → Advanced settings / Developer mode, then add a custom MCP app/server using the HTTPS MCP endpoint and its supported authentication method. Tool availability and custom-server setup differ by ChatGPT plan, workspace policy, and client. If the ChatGPT UI requires OAuth and does not offer a bearer-token field, this token-only starter is not sufficient for that registration: add an OAuth 2.1 authorization server before exposing it to that client.

ChatGPT's hosted clients cannot call a process bound only to localhost. A public HTTPS endpoint with real authentication is required, or use OpenAI's supported Secure MCP Tunnel for a private/local MCP server where that feature is available. Do not expose an unauthenticated CAD execution endpoint.

## Security and current boundaries

- All MCP requests require a bearer token; the server fails closed when no token is configured.
- Host and Origin checks mitigate DNS-rebinding/browser-origin abuse. Configure production allowlists explicitly.
- The token is a single shared service credential, not per-user identity, OAuth, or tenant isolation. Do not use this as a multi-customer production gateway.
- CADAM workspace access is local to the Deno host. It does not yet connect to Supabase project storage or enforce per-user project ACLs.
- OpenSCAD export formats are not STEP/IGES; those require a FreeCAD/OpenCascade worker.
- A successful local Deno check/test does not prove that a ChatGPT account can register this connector. That must be verified in the target ChatGPT client and account.

## Runtime commands

```sh
deno task check
deno task test
deno task serve
```
