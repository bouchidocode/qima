import { DEFAULT_LOCALE, isLocale } from '@qima/shared';
import { NextResponse, type NextRequest } from 'next/server';
import { isAdminPath, isAuthorizedAdmin } from './lib/admin-auth';

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  if (isAdminPath(pathname)) {
    if (!isAuthorizedAdmin(req.headers.get('authorization'), process.env.ADMIN_PASSWORD)) {
      return new NextResponse('Authentication required', {
        status: 401,
        headers: { 'WWW-Authenticate': 'Basic realm="qima-admin", charset="UTF-8"' },
      });
    }
    return NextResponse.next();
  }

  if (pathname.startsWith('/api/')) return NextResponse.next();

  // Every page lives under /fr or /ar.
  const first = pathname.split('/')[1] ?? '';
  if (!isLocale(first)) {
    const preferred = req.headers.get('accept-language')?.toLowerCase().startsWith('ar')
      ? 'ar'
      : DEFAULT_LOCALE;
    const url = req.nextUrl.clone();
    url.pathname = `/${preferred}${pathname === '/' ? '' : pathname}`;
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!_next/|favicon.ico|robots.txt).*)'],
};
