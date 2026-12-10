
import { DurableObject } from "cloudflare:workers";

/* ==========================================
   OPSIX – SAVNET HELIKOPTER
   SERVER 3.1.0 – AKSJONER OG DELTAKERE
   ========================================== */

const ALLOWED_ORIGINS = [
  "https://gunnartande1-collab.github.io"
];

function json(data, status = 200) {
  return Response.json(data, {
    status,
    headers: {
      "Cache-Control": "no-store"
    }
  });
}

function randomCode() {
  const bytes = crypto.getRandomValues(
    new Uint8Array(12)
  );

  return Array.from(bytes, b =>
    b.toString(16).padStart(2, "0")
  ).join("").toUpperCase();
}

function cors(response, origin) {
  const headers = new Headers(response.headers);

  headers.set("Access-Control-Allow-Origin", origin);
  headers.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  headers.set("Access-Control-Allow-Headers", "Content-Type, Authorization");
  headers.set("Vary", "Origin");

  return new Response(response.body, {
    status: response.status,
    headers
  });
}

/* ==========================================
   DURABLE OBJECT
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

  async fetch(request) {

    const url = new URL(request.url);
    const path = url.pathname;

    if (path === "/create" && request.method === "POST") {

      const ownerToken = crypto.randomUUID();

      const session = {
        createdAt: Date.now(),
        expiresAt: Date.now() + 24 * 60 * 60 * 1000,
        ownerToken,
        participantToken: null
      };

      await this.ctx.storage.put("session", session);
      await this.ctx.storage.setAlarm(session.expiresAt);

      return json({
        role: "LA1",
        token: ownerToken
      }, 201);
    }

    const session = await this.ctx.storage.get("session");

    if (!session || Date.now() >= session.expiresAt) {
      return json({
        error: "Aksjonen finnes ikke eller har utløpt."
      }, 404);
    }

    if (path === "/join" && request.method === "POST") {

      if (session.participantToken) {
        return json({
          error: "Aksjonen har allerede en LA2."
        }, 409);
      }

      session.participantToken = crypto.randomUUID();

      await this.ctx.storage.put("session", session);

      return json({
        role: "LA2",
        token: session.participantToken
      });
    }

    if (path === "/connect") {

      if (request.headers.get("Upgrade")?.toLowerCase()
          !== "websocket") {
        return json({
          error: "WebSocket kreves."
        }, 426);
      }

      const token = url.searchParams.get("token");

      let role = null;

      if (token && token === session.ownerToken) {
        role = "LA1";
      } else if (
        token &&
        token === session.participantToken
      ) {
        role = "LA2";
      }

      if (!role) {
        return json({
          error: "Ugyldig tilgang."
        }, 403);
      }

      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);

      this.ctx.acceptWebSocket(server, [role]);

      server.serializeAttachment({ role });

      this.broadcastPresence();

      return new Response(null, {
        status: 101,
        webSocket: client
      });
    }

    if (path === "/leave" && request.method === "POST") {

      const token = request.headers
        .get("Authorization")
        ?.replace(/^Bearer /, "");

      if (!token || (
        token !== session.ownerToken &&
        token !== session.participantToken
      )) {
        return json({ error: "Ugyldig tilgang." }, 403);
      }

      const role = token === session.ownerToken
        ? "LA1"
        : "LA2";

      if (role === "LA2") {
        session.participantToken = null;
        await this.ctx.storage.put("session", session);
      }

      for (const socket of this.ctx.getWebSockets(role)) {
        try {
          socket.close(1000, "Forlatt aksjon");
        } catch {}
      }

      return json({ status: "ok" });
    }

    return json({ error: "Ukjent endepunkt." }, 404);
  }

  broadcastPresence(excludedSocket = null) {

    const sockets = this.ctx.getWebSockets().filter(
      socket => socket !== excludedSocket &&
        socket.readyState === 1
    );

    const participants = {
      LA1: false,
      LA2: false
    };

    for (const socket of sockets) {
      const attachment = socket.deserializeAttachment();

      if (attachment?.role) {
        participants[attachment.role] = true;
      }
    }

    const message = JSON.stringify({
      type: "presence",
      participants
    });

    for (const socket of sockets) {
      try {
        socket.send(message);
      } catch {}
    }
  }


async webSocketMessage(socket, message) {

  if (message === "ping") {
    socket.send("pong");
    return;
  }

  const session = await this.ctx.storage.get("session");

  const role = socket.deserializeAttachment()?.role;

  if (
    !session ||
    Date.now() >= session.expiresAt ||
    !["LA1", "LA2"].includes(role)
  ) {
    socket.close(1008, "Ugyldig sesjon");
    return;
  }

  if (
    typeof message !== "string" ||
    message.length > 32768
  ) {
    socket.close(1009, "Ugyldig melding");
    return;
  }

  let data;

  try {
    data = JSON.parse(message);
  } catch {
    return;
  }

  if (!data || typeof data !== "object") return;

  if (data.type === "get-state") {

    const fields =
      await this.ctx.storage.get("fields") || {};

    socket.send(JSON.stringify({
      type: "snapshot",
      fields
    }));

    return;
  }

   /* REDIGERINGSSTATUS */

if (data.type === "editing") {

  if (
    typeof data.key !== "string" ||
    !/^[a-zA-Z0-9_-]{1,100}$/.test(data.key) ||
    typeof data.active !== "boolean"
  ) {
    return;
  }

  const outgoing = JSON.stringify({
    type: "editing",
    key: data.key,
    active: data.active,
    role
  });

  for (const client of this.ctx.getWebSockets()) {

    if (
      client !== socket &&
      client.readyState === 1
    ) {
      try {
        client.send(outgoing);
      } catch {}
    }
  }

  return;
}
  if (data.type !== "field-update") return;

  const key = data.key;
  const value = data.value;

  if (
    typeof key !== "string" ||
    !/^[a-zA-Z0-9_-]{1,100}$/.test(key) ||
    ["__proto__", "constructor", "prototype"].includes(key) ||
    typeof value !== "string" ||
    value.length > 12000
  ) {
    socket.send(JSON.stringify({
      type: "error",
      message: "Ugyldig feltendring."
    }));
    return;
  }

  const update = await this.ctx.storage.transaction(
    async txn => {

      const fields = await txn.get("fields") || {};

      if (
        !Object.hasOwn(fields, key) &&
        Object.keys(fields).length >= 300
      ) {
        return null;
      }

      const revision =
        (await txn.get("revision") || 0) + 1;

      const entry = {
        value,
        role,
        revision,
        updatedAt: Date.now()
      };

      fields[key] = entry;

      await txn.put("fields", fields);
      await txn.put("revision", revision);

      return entry;
    }
  );

  if (!update) {
    socket.send(JSON.stringify({
      type: "error",
      message: "Maksimalt antall felter nådd."
    }));
    return;
  }

  const outgoing = JSON.stringify({
    type: "field-update",
    key,
    ...update
  });

  for (const client of this.ctx.getWebSockets()) {
    if (client.readyState === 1) {
      try {
        client.send(outgoing);
      } catch {}
    }
  }
}


  webSocketClose(socket, code, reason) {
    try {
      socket.close(code, reason);
    } catch {}

    this.broadcastPresence(socket);
  }

  webSocketError(socket) {
    try {
      socket.close(1011, "Tilkoblingsfeil");
    } catch {}

    this.broadcastPresence(socket);
  }

  async alarm() {

    for (const socket of this.ctx.getWebSockets()) {
      try {
        socket.close(1000, "Aksjonen har utløpt");
      } catch {}
    }

    await this.ctx.storage.deleteAll();
  }
}

/* ==========================================
   CLOUDFLARE WORKER
   ========================================== */

export default {

  async fetch(request, env) {

    const url = new URL(request.url);
    const origin = request.headers.get("Origin");

    if (url.pathname === "/health") {

      const id = env.SAR_SESSIONS.idFromName(
        "connection-test"
      );

      const stub = env.SAR_SESSIONS.get(id);

      return json({
        service: "OPSIX Savnet helikopter",
        version: "3.3.0",
        worker: "connected",
        ...(await stub.health())
      });
    }

    if (!ALLOWED_ORIGINS.includes(origin)) {
      return json({ error: "Tilgang avvist." }, 403);
    }

    if (request.method === "OPTIONS") {
      return cors(new Response(null, {
        status: 204
      }), origin);
    }

    try {

      if (
        url.pathname === "/api/create" &&
        request.method === "POST"
      ) {

        const code = randomCode();

        const id = env.SAR_SESSIONS.idFromName(code);
        const stub = env.SAR_SESSIONS.get(id);

        const response = await stub.fetch(
          new Request("https://session/create", {
            method: "POST"
          })
        );

        const result = await response.json();

        return cors(json({
          ...result,
          code
        }, response.status), origin);
      }

      const match = url.pathname.match(
        /^\/api\/([A-F0-9]{24})\/(join|connect|leave)$/
      );

      if (!match) {
        return cors(json({
          error: "Ugyldig adresse eller aksjonskode."
        }, 404), origin);
      }

      const [, code, action] = match;

      if (
        action !== "connect" &&
        request.method !== "POST"
      ) {
        return cors(json({
          error: "Ugyldig metode."
        }, 405), origin);
      }

      const id = env.SAR_SESSIONS.idFromName(code);
      const stub = env.SAR_SESSIONS.get(id);

      const target = new URL(
        `https://session/${action}`
      );

      target.search = url.search;

      const response = await stub.fetch(
        new Request(target, request)
      );

      if (response.status === 101) {
        return response;
      }

      return cors(response, origin);

    } catch (error) {

      console.error("SAR server error", error);

      return cors(json({
        error: "Det oppstod en serverfeil."
      }, 500), origin);
    }
  }
};
