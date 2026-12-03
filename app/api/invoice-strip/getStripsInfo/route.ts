import { getSoftdreamsDomain } from "@/lib/softdreams/config.server";
import { createAuthen } from "@/lib/softdreams/auth.server";
import { isSameRequestOrigin } from "@/lib/softdreams/request-origin";

export const runtime = "nodejs";

export async function POST(request: Request) {
  if (!isSameRequestOrigin(request)) {
    return Response.json({ message: "Origin không được phép." }, { status: 403 });
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);
  try {
    const response = await fetch(new URL("/api/invoice-strip/getStripsInfo", getSoftdreamsDomain()).toString(), {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/json", Authentication: createAuthen("POST") },
      body: "{}",
      cache: "no-store",
      redirect: "error",
      signal: controller.signal,
    });
    const body = await response.text();
    return new Response(body, {
      status: response.status,
      headers: { "Content-Type": response.headers.get("content-type") ?? "application/json", "Cache-Control": "no-store" },
    });
  } catch (error) {
    return Response.json({ message: error instanceof Error && error.name === "AbortError" ? "Lấy danh sách dải hóa đơn quá thời gian." : "Không đọc được danh sách dải hóa đơn." }, { status: 502 });
  } finally {
    clearTimeout(timeout);
  }
}

