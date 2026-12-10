
import { DurableObject } from "cloudflare:workers";

/* OPSIX – Savnet helikopter
   Server 3.0.0 – Grunnoppsett */

export class SarSession extends DurableObject {

  constructor(ctx, env) {
    super(ctx, env);
  }

  async getStatus() {
    return {
      status: "online",
      durableObject: true,
      version: "3.0.0"
    };
  }

}

export default {

  async fetch(request, env) {

    const url = new URL(request.url);

    if (url.pathname === "/health") {

      const id = env.SAR_SESSIONS.idFromName("health-check");
      const stub = env.SAR_SESSIONS.get(id);

      return Response.json(await stub.getStatus());

    }

    return Response.json({
      service: "OPSIX Savnet helikopter",
      version: "3.0.0",
      status: "online",
      mode: "development"
    });

  }

};
