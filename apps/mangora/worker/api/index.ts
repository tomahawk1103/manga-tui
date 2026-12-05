import { mangoraWorkerFetch } from "../src/index.js";

function buildForwardedRequest(request: Request): Request {
  const url = new URL(request.url);
  if (url.searchParams.has("__path")) {
    const rawPath = url.searchParams.get("__path") ?? "";
    url.searchParams.delete("__path");
    const clean = rawPath.replace(/^\/+/, "");
    url.pathname = clean ? `/${clean}` : "/";
  } else if (url.pathname === "/api" || url.pathname === "/api/index") {
    url.pathname = "/";
  }
  return new Request(url.href, {
    method: request.method,
    headers: request.headers,
  });
}

async function handleRequest(request: Request): Promise<Response> {
  return mangoraWorkerFetch(buildForwardedRequest(request));
}

export async function GET(request: Request): Promise<Response> {
  return handleRequest(request);
}

export async function HEAD(request: Request): Promise<Response> {
  return handleRequest(request);
}

export async function OPTIONS(request: Request): Promise<Response> {
  return handleRequest(request);
}
