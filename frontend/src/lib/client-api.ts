export class ClientApiError extends Error {
  status: number;
  code: string;
  isConnectionLost: boolean;

  constructor(status: number, code: string, message: string, isConnectionLost = false) {
    super(message);
    this.status = status;
    this.code = code;
    this.isConnectionLost = isConnectionLost;
  }
}

export async function apiFetch<T>(
  url: string,
  options?: RequestInit
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, {
      ...options,
      credentials: "include",
      headers: {
        ...(options?.body instanceof FormData ? {} : { "Content-Type": "application/json" }),
        ...(options?.headers ?? {}),
      },
    });
  } catch {
    throw new ClientApiError(
      0,
      "CONNECTION_LOST",
      "We could not confirm the save. Check the stock card before you try again.",
      true
    );
  }

  const contentType = response.headers.get("content-type") || "";
  const data = contentType.includes("application/json")
    ? await response.json()
    : null;

  if (response.status === 401 && !url.startsWith("/api/auth/login")) {
    if (typeof window !== "undefined" && !window.location.pathname.startsWith("/login")) {
      window.location.href = "/login?reason=signed_out";
    }
    throw new ClientApiError(401, "UNAUTHORIZED", "You were signed out. Please sign in again.");
  }

  if (!response.ok) {
    const code = data?.error?.code || "REQUEST_FAILED";
    const message = data?.error?.message || "Something went wrong.";
    throw new ClientApiError(response.status, code, message);
  }

  return data as T;
}
