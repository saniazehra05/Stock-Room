import { afterEach, describe, expect, it, vi } from "vitest";

const { getCookie } = vi.hoisted(() => ({
  getCookie: vi.fn(),
}));

vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => ({ get: getCookie })),
}));

import { getSessionUser } from "@/lib/auth";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("getSessionUser", () => {
  it("returns null without a session cookie and skips the backend call", async () => {
    getCookie.mockReturnValue(undefined);
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(getSessionUser()).resolves.toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("forwards the session cookie to the backend current-user endpoint", async () => {
    vi.stubEnv("BACKEND_API_URL", "https://backend.test");
    getCookie.mockReturnValue({ value: "session-token" });
    const user = { userId: "user-1", role: "ADMINISTRATOR" };
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ user }), {
        status: 200,
        headers: { "content-type": "application/json" },
      })
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(getSessionUser()).resolves.toEqual(user);
    expect(fetchMock).toHaveBeenCalledWith(
      new URL("https://backend.test/api/auth/me"),
      {
        headers: { cookie: "stockroom_session=session-token" },
        cache: "no-store",
      }
    );
  });

  it("surfaces backend failures instead of treating them as signed-out sessions", async () => {
    getCookie.mockReturnValue({ value: "session-token" });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 503 })));

    await expect(getSessionUser()).rejects.toThrow("Backend session lookup failed (503).");
  });
});
