/** Accept the browser's own origin when Next.js binds to a different internal host. */
export function isSameRequestOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try {
    const browserOrigin = new URL(origin);
    const requestUrl = new URL(request.url);
    return (
      browserOrigin.origin === requestUrl.origin ||
      (browserOrigin.protocol === requestUrl.protocol &&
        browserOrigin.host === request.headers.get("host"))
    );
  } catch {
    return false;
  }
}
