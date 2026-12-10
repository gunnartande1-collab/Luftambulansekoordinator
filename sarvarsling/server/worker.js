
import { DurableObject } from "cloudflare:workers";

/* ==========================================
   OPSIX – SAVNET HELIKOPTER
   SERVER – TILKOBLINGSTEST
   ========================================== */

export class SarSession extends DurableObject {

  constructor(ctx, env) {
    super(ctx, env);
  }

  async health() {
    return {
      status: "ok",
      durableObject: "connected"
    };
  }

}

export default {

  async fetch(request, env) {

    const url = new URL(request.url);

    if (request.method !== "GET") {
      return new Response("Method not allowed", {
        status: 405
      });
    }

    if (url.pathname !== "/health") {
      return new Response("OPSIX SAR Server", {
        status: 200
      });
    }

    try {

      const id = env.SAR_SESSIONS.idFromName(
        "connection-test"
      );

      const session = env.SAR_SESSIONS.get(id);

      const result = await session.health();

      return Response.json({
        service: "OPSIX Savnet helikopter",
        version: "3.0.0",
        worker: "connected",
        ...result
      });

    } catch (error) {

      console.error(error);

      return Response.json({
        status: "error",
        message: "Connection test failed"
      }, {
        status: 500
      });

    }

  }

};
