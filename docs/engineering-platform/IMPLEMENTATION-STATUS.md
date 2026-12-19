# CADAM engineering implementation status

This branch contains executable foundations, not a production-certified engineering suite.

## Implemented packages

| Package | Implemented scope | Explicit limitation |
|---|---|---|
| `@cadam/engineering-core` | Project, asset, revision, issue and workflow schemas; dependency-cycle checks; evidence and release gates | Persistence, tenant isolation, UI and approval identity integration are not connected |
| `@cadam/bim-ifc` | IFC STEP header/schema/entity inventory and a `web-ifc` parser adapter | No full IDS/MVD validation, geometry QA, BCF workflow, clash engine, or Revit round-trip |
| `@cadam/plant-engineering` | P&ID graph schema, unique tags, endpoint checks, disconnected-node and missing design-basis warnings | No graphical P&ID editor, hydraulic solver, stress analysis, spec catalogue, PCF writer, or Plant 3D bridge |
| `@cadam/fabrication-engineering` | Bend allowance using an explicitly supplied K-factor, controlled shop-job schema and evidence/release gates | No automatic material property inference, qualified joining parameters, nesting optimiser, CNC postprocessor or machine control |
| `packages/cadam-mcp` | Local stdio MCP tools plus a Deno 2 Streamable HTTP bridge with bearer-token, host and origin checks for OpenSCAD workspace/model operations and supported exports | Shared-token starter only; no OAuth 2.1, tenant isolation, Supabase ACL integration, or verified ChatGPT client registration |

## AI provider routing

OpenAI-prefixed model IDs now route through the first-party `@ai-sdk/openai` adapter and `OPENAI_API_KEY`. Anthropic and Google retain their direct adapters. Other catalogue providers continue through OpenRouter. Existing model IDs and pricing logic are not replaced wholesale.

## Verification

The GitHub Actions workflow typechecks the application, runs model-routing tests, tests/builds each engineering package, checks/tests the Deno MCP bridge, compiles the stdio MCP server, and exports a sample STL with OpenSCAD. The workflow also keeps the root npm lockfile synchronized when dependencies change.

A passing CI run proves the listed software checks only. It does not certify IFC deliverables, engineering calculations, native Autodesk integrations, fabrication procedures, or released designs.

## Next production work

1. Persist shared engineering objects in Supabase with tenant-scoped authorization and immutable audit events.
2. Add full IFC property/geometry extraction, IDS checks, BCF issue exchange and real-world IFC fixtures.
3. Add Revit and Plant 3D adapters that execute inside supported Autodesk environments.
4. Add FreeCAD/OpenCascade workers for B-rep, STEP/IGES, drawings and robust geometry validation.
5. Add material/vendor data, qualified procedure references, nesting and machine-specific postprocessors.
6. Replace the Deno bridge's shared bearer token with OAuth 2.1 and per-user/tenant authorization, then deploy a stable HTTPS endpoint and verify each supported ChatGPT client separately.
