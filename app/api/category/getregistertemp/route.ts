import { getSoftdreamsDomain } from "@/lib/softdreams/config.server";
import { createAuthen } from "@/lib/softdreams/auth.server";
import { isSameRequestOrigin } from "@/lib/softdreams/request-origin";

export const runtime = "nodejs";

export async function GET(request: Request) {
  if (!isSameRequestOrigin(request)) return Response.json({ message: "Origin không được phép." }, { status: 403 });
  const pattern = new URL(request.url).searchParams.get("pattern")?.trim();
  if (!pattern) return Response.json({ message: "Thiếu pattern." }, { status: 400 });
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);
  try {
    const target = new URL("/api/category/getregistertemp", getSoftdreamsDomain());
    target.searchParams.set("pattern", pattern);
    const response = await fetch(target, { headers: { Accept: "application/json", Authentication: createAuthen("GET") }, cache: "no-store", redirect: "error", signal: controller.signal });
    return new Response(await response.text(), { status: response.status, headers: { "Content-Type": response.headers.get("content-type") ?? "application/json", "Cache-Control": "no-store" } });
  } catch (error) {
    return Response.json({ message: error instanceof Error && error.name === "AbortError" ? "Lấy chi tiết mẫu quá thời gian." : "Không đọc được chi tiết mẫu." }, { status: 502 });
  } finally { clearTimeout(timeout); }
}
