import { NextRequest, NextResponse } from "next/server";

const requestHeadersToForward = ["accept", "authorization", "content-type", "cookie", "x-request-id"];
const responseHeadersToForward = [
  "cache-control",
  "content-type",
  "location",
  "retry-after",
  "www-authenticate",
];

export function getBackendApiUrl(pathAndQuery: string): URL {
  const configuredBaseUrl =
    process.env.BACKEND_API_URL ||
    process.env.NEXT_PUBLIC_API_URL ||
    "http://localhost:4000";
  const baseUrl = new URL(configuredBaseUrl);
  if (baseUrl.protocol !== "http:" && baseUrl.protocol !== "https:") {
    throw new Error("Backend URL must use HTTP or HTTPS.");
  }
  return new URL(pathAndQuery, baseUrl.origin);
}

export async function proxyApiRequest(request: NextRequest): Promise<NextResponse> {
  let backendUrl: URL;
  try {
    backendUrl = getBackendApiUrl(`${request.nextUrl.pathname}${request.nextUrl.search}`);
  } catch (error) {
    console.error("Invalid BACKEND_API_URL configuration.", error);
    return NextResponse.json(
      { error: { code: "BACKEND_CONFIGURATION_ERROR", message: "Backend API is not configured." } },
      { status: 500 }
    );
  }

  const headers = new Headers();
  for (const name of requestHeadersToForward) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }

  const hasBody = request.method !== "GET" && request.method !== "HEAD";
  let upstream: Response;
  try {
    upstream = await fetch(backendUrl, {
      method: request.method,
      headers,
      body: hasBody ? await request.arrayBuffer() : undefined,
      cache: "no-store",
      redirect: "manual",
    });
  } catch (error) {
    console.error("Backend API request failed.", error);
    return NextResponse.json(
      { error: { code: "BACKEND_UNAVAILABLE", message: "The backend API is unavailable." } },
      { status: 502 }
    );
  }

  const responseHeaders = new Headers();
  for (const name of responseHeadersToForward) {
    const value = upstream.headers.get(name);
    if (value) responseHeaders.set(name, value);
  }
  for (const cookie of upstream.headers.getSetCookie()) {
    responseHeaders.append("set-cookie", cookie);
  }

  const responseBody =
    upstream.status === 204 || upstream.status === 304
      ? null
      : await upstream.arrayBuffer();
  return new NextResponse(responseBody, {
    status: upstream.status,
    headers: responseHeaders,
  });
}
