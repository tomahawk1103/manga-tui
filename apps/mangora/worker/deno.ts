import { mangoraWorkerFetch } from "./src/index.ts";

declare const Deno: {
  serve: (handler: (request: Request) => Response | Promise<Response>) => unknown;
};

Deno.serve((request: Request) => mangoraWorkerFetch(request));
