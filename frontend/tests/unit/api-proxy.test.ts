import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { proxyApiRequest } from "@/lib/api-proxy";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("proxyApiRequest", () => {
  it("forwards the path, query, cookie, body, status, and backend cookie", async () => {
    vi.stubEnv("BACKEND_API_URL", "http://backend.test:4000");
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ ok: true }), {
        status: 201,
        headers: {
          "content-type": "application/json",
          "set-cookie": "stockroom_session=token; Path=/; HttpOnly; SameSite=Lax",
        },
      })
    );
    vi.stubGlobal("fetch", fetchMock);
    const request = new NextRequest("http://frontend.test/api/auth/login?source=ui", {
      method: "POST",
      headers: {
        cookie: "stockroom_session=old",
        "content-type": "application/json",
      },
      body: JSON.stringify({ username: "staff" }),
    });

    const response = await proxyApiRequest(request);
    const [url, init] = fetchMock.mock.calls[0];

    expect(url.toString()).toBe("http://backend.test:4000/api/auth/login?source=ui");
    expect(init?.headers).toBeInstanceOf(Headers);
    expect((init?.headers as Headers).get("cookie")).toBe("stockroom_session=old");
    expect(new TextDecoder().decode(init?.body as ArrayBuffer)).toBe(
      JSON.stringify({ username: "staff" })
    );
    expect(response.status).toBe(201);
    expect(response.headers.get("set-cookie")).toContain("stockroom_session=token");
    await expect(response.json()).resolves.toEqual({ ok: true });
  });
});
