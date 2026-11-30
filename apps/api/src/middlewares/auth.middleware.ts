import { AuthService } from "../services/auth.service";

export interface AuthUser {
  id: number;
  email: string;
  role: string;
  name?: string;
}

export interface AuthResult {
  authenticated: boolean;
  user?: AuthUser;
  status: 200 | 401;
  error?: string;
}

export interface AdminAuthResult {
  isAdmin: boolean;
  user?: AuthUser;
  status: 200 | 401 | 403;
  error?: string;
}

/**
 * Helper untuk memvalidasi apakah request memiliki session aktif (semua role)
 */
export async function requireAuth(
  sessionIdCookie: unknown,
  authHeader?: string
): Promise<AuthResult> {
  let token: string | undefined =
    typeof sessionIdCookie === "string" && sessionIdCookie.length > 0
      ? sessionIdCookie
      : undefined;

  if (!token && authHeader?.startsWith("Bearer ")) {
    token = authHeader.slice(7).trim();
  }

  if (!token) {
    return {
      authenticated: false,
      status: 401,
      error: "Unauthorized: Active session required",
    };
  }

  const session = await AuthService.validateSession(token);
  if (!session) {
    return {
      authenticated: false,
      status: 401,
      error: "Unauthorized: Session invalid or expired",
    };
  }

  return {
    authenticated: true,
    user: session.user,
    status: 200,
  };
}

/**
 * Helper untuk memvalidasi apakah request memiliki session aktif dan memiliki role 'admin'
 */
export async function requireAdmin(
  sessionIdCookie: unknown,
  authHeader?: string
): Promise<AdminAuthResult> {
  const auth = await requireAuth(sessionIdCookie, authHeader);
  if (!auth.authenticated || !auth.user) {
    return {
      isAdmin: false,
      status: 401,
      error: auth.error,
    };
  }

  if (auth.user.role !== "admin") {
    return {
      isAdmin: false,
      status: 403,
      error: "Forbidden: Admin access required",
    };
  }

  return {
    isAdmin: true,
    user: auth.user,
    status: 200,
  };
}

