/** Paths that require the admin password. */
export function isAdminPath(pathname: string): boolean {
  return /^\/(fr|ar)\/admin(\/|$)/.test(pathname) || pathname.startsWith('/api/v1/admin');
}

/** Compares in time independent of where the strings first differ. */
function safeEqual(a: string, b: string): boolean {
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  }
  return diff === 0;
}

/**
 * Checks an HTTP basic auth header (user "admin"). Interim protection until
 * Supabase auth with roles lands; refuses everything when no password is configured.
 */
export function isAuthorizedAdmin(header: string | null, password: string | undefined): boolean {
  if (!password || !header?.startsWith('Basic ')) return false;
  let decoded: string;
  try {
    decoded = atob(header.slice(6));
  } catch {
    return false;
  }
  return safeEqual(decoded, `admin:${password}`);
}
