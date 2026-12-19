import { createMcpHandler, McpServer, hostHeaderValidationResponse, originValidationResponse } from "@modelcontextprotocol/server";
import * as z from "zod";

const WORKSPACE = Deno.env.get("CADAM_WORKSPACE") ?? "./cadam-workspace";
const OPENSCAD_BIN = Deno.env.get("OPENSCAD_BIN") ?? "openscad";
const MCP_TOKEN = Deno.env.get("CADAM_MCP_TOKEN") ?? "";
const PORT_PATH = "/mcp";

export function safeModelName(name: string): string {
  const clean = name.trim().replace(/[^a-zA-Z0-9_-]/g, "-").replace(/-+/g, "-").replace(/^-+|-+$/g, "");
  if (!clean || clean.length > 80) {
    throw new Error("Name must contain 1–80 letters, numbers, hyphens, or underscores.");
  }
  return clean;
}

function modelPath(name: string): string {
  return `${WORKSPACE.replace(/[\\/]+$/, "")}/${safeModelName(name)}.scad`;
}

function configuredHosts(key: string, fallback: string[]): string[] {
  const value = Deno.env.get(key);
  return value ? value.split(",").map((item) => item.trim()).filter(Boolean) : fallback;
}

function constantTimeEqual(left: string, right: string): boolean {
  if (left.length !== right.length) return false;
  let mismatch = 0;
  for (let i = 0; i < left.length; i++) mismatch |= left.charCodeAt(i) ^ right.charCodeAt(i);
  return mismatch === 0;
}

function authorized(request: Request): boolean {
  const supplied = request.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(.+)$/i.exec(supplied);
  return Boolean(MCP_TOKEN) && Boolean(match) && constantTimeEqual(match![1], MCP_TOKEN);
}

const mcpHandler = createMcpHandler(() => {
  const server = new McpServer({ name: "cadam-ai-deno", version: "0.2.0" });

  server.registerTool("cad_list_models", {
    description: "List OpenSCAD models in the CADAM workspace.",
    inputSchema: z.object({}),
  }, async () => {
    await Deno.mkdir(WORKSPACE, { recursive: true });
    const names: string[] = [];
    for await (const entry of Deno.readDir(WORKSPACE)) {
      if (entry.isFile && entry.name.endsWith(".scad")) names.push(entry.name.slice(0, -5));
    }
    names.sort();
    return { content: [{ type: "text", text: names.length ? names.join("\n") : "No models yet." }] };
  });

  server.registerTool("cad_create_model", {
    description: "Create a parametric OpenSCAD model. Provide complete source in millimetres with editable top-level variables.",
    inputSchema: z.object({
      name: z.string().min(1).max(80),
      description: z.string().max(1000).optional(),
      source: z.string().min(1).max(200000),
    }),
  }, async ({ name, description, source }) => {
    await Deno.mkdir(WORKSPACE, { recursive: true });
    const target = modelPath(name);
    await Deno.writeTextFile(target, source.endsWith("\n") ? source : source + "\n", { createNew: true });
    return { content: [{ type: "text", text: `Created ${target}${description ? "\n" + description : ""}` }] };
  });

  server.registerTool("cad_read_model", {
    description: "Read the complete OpenSCAD source for a model.",
    inputSchema: z.object({ name: z.string().min(1).max(80) }),
  }, async ({ name }) => ({
    content: [{ type: "text", text: await Deno.readTextFile(modelPath(name)) }],
  }));

  server.registerTool("cad_update_model", {
    description: "Replace an existing model's complete OpenSCAD source.",
    inputSchema: z.object({
      name: z.string().min(1).max(80),
      source: z.string().min(1).max(200000),
    }),
  }, async ({ name, source }) => {
    const target = modelPath(name);
    await Deno.stat(target);
    await Deno.writeTextFile(target, source.endsWith("\n") ? source : source + "\n");
    return { content: [{ type: "text", text: `Updated ${target}` }] };
  });

  server.registerTool("cad_set_parameter", {
    description: "Change an existing numeric top-level OpenSCAD parameter.",
    inputSchema: z.object({
      name: z.string().min(1).max(80),
      parameter: z.string().regex(/^[A-Za-z_][A-Za-z0-9_]*$/),
      value: z.number().finite().min(-1000000).max(1000000),
    }),
  }, async ({ name, parameter, value }) => {
    const target = modelPath(name);
    const source = await Deno.readTextFile(target);
    const pattern = new RegExp("(^\\s*" + parameter + "\\s*=\\s*)([-+]?(?:\\d*\\.)?\\d+)(\\s*;)", "m");
    if (!pattern.test(source)) throw new Error(`Numeric top-level parameter '${parameter}' was not found.`);
    const updated = source.replace(pattern, (_match, before, _old, after) => before + String(value) + after);
    await Deno.writeTextFile(target, updated);
    return { content: [{ type: "text", text: `Set ${parameter} = ${value} in ${safeModelName(name)}.scad` }] };
  });

  server.registerTool("cad_export", {
    description: "Render/export an OpenSCAD model. Supported formats: stl, off, amf, 3mf, csg, dxf, svg, png.",
    inputSchema: z.object({
      name: z.string().min(1).max(80),
      format: z.enum(["stl", "off", "amf", "3mf", "csg", "dxf", "svg", "png"]),
    }),
  }, async ({ name, format }) => {
    await Deno.mkdir(WORKSPACE, { recursive: true });
    const input = modelPath(name);
    const output = `${WORKSPACE.replace(/[\\/]+$/, "")}/${safeModelName(name)}.${format}`;
    const result = await new Deno.Command(OPENSCAD_BIN, {
      args: ["-o", output, input],
      stdout: "piped",
      stderr: "piped",
    }).output();
    const log = new TextDecoder().decode(result.stdout) + new TextDecoder().decode(result.stderr);
    if (!result.success) throw new Error("OpenSCAD export failed:\n" + log);
    return { content: [{ type: "text", text: `Exported ${output}\n${log}` }] };
  });

  server.registerTool("cad_open_workspace", {
    description: "Return the configured CADAM workspace and OpenSCAD executable.",
    inputSchema: z.object({}),
  }, async () => ({
    content: [{ type: "text", text: `Workspace: ${WORKSPACE}\nOpenSCAD executable: ${OPENSCAD_BIN}` }] },
  }));

  return server;
});

const guardedHandler = {
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/health" && request.method === "GET") {
      return new Response(JSON.stringify({ status: "ok", service: "cadam-ai-deno" }), {
        headers: { "content-type": "application/json" },
      });
    }
    if (url.pathname !== PORT_PATH) return new Response("Not found", { status: 404 });
    if (!MCP_TOKEN) return new Response("CADAM_MCP_TOKEN is not configured", { status: 503 });
    if (!authorized(request)) return new Response("Unauthorized", {
      status: 401,
      headers: { "www-authenticate": 'Bearer realm="CADAM MCP"' },
    });

    const hostRejected = hostHeaderValidationResponse(
      request,
      configuredHosts("CADAM_ALLOWED_HOSTS", ["localhost", "127.0.0.1"]),
    );
    if (hostRejected) return hostRejected;

    const originRejected = originValidationResponse(
      request,
      configuredHosts("CADAM_ALLOWED_ORIGINS", ["localhost", "127.0.0.1"]),
    );
    if (originRejected) return originRejected;

    return mcpHandler.fetch(request);
  },
};

export default guardedHandler;
