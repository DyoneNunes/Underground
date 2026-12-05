export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const MIN_PASSWORD_LEN = 6;
export const MAX_PASSWORD_LEN = 128;
export const MAX_NAME_LEN = 120;
export const MAX_EMAIL_LEN = 254;

export const SAFE_USER_SELECT = {
  id: true,
  name: true,
  email: true,
  role: true,
  siteId: true,
  createdAt: true,
  updatedAt: true,
  site: { select: { id: true, slug: true, name: true } },
} as const;

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function validateUserName(
  name: unknown
): { ok: true; value: string } | { ok: false; error: string } {
  if (typeof name !== 'string' || !name.trim()) {
    return { ok: false, error: 'Nome do usuário é obrigatório.' };
  }
  const clean = name.trim();
  if (clean.length > MAX_NAME_LEN) {
    return { ok: false, error: `Nome deve ter no máximo ${MAX_NAME_LEN} caracteres.` };
  }
  return { ok: true, value: clean };
}

export function validateUserEmail(
  email: unknown
): { ok: true; value: string } | { ok: false; error: string } {
  if (typeof email !== 'string' || !email.trim()) {
    return { ok: false, error: 'Email do usuário é obrigatório.' };
  }
  const normalized = normalizeEmail(email);
  if (normalized.length > MAX_EMAIL_LEN || !EMAIL_REGEX.test(normalized)) {
    return { ok: false, error: 'Informe um endereço de email válido.' };
  }
  return { ok: true, value: normalized };
}

export function validateUserPassword(
  password: unknown
): { ok: true; value: string } | { ok: false; error: string } {
  if (typeof password !== 'string' || password.length < MIN_PASSWORD_LEN) {
    return {
      ok: false,
      error: `A senha deve ter pelo menos ${MIN_PASSWORD_LEN} caracteres.`,
    };
  }
  if (password.length > MAX_PASSWORD_LEN) {
    return {
      ok: false,
      error: `A senha deve ter no máximo ${MAX_PASSWORD_LEN} caracteres.`,
    };
  }
  return { ok: true, value: password };
}

export interface ValidateUserFieldsInput {
  name: unknown;
  email: unknown;
  password?: unknown;
  requirePassword?: boolean;
}

export type ValidateUserFieldsResult =
  | { ok: true; name: string; email: string; password?: string }
  | { ok: false; error: string };

export function validateUserFields({
  name,
  email,
  password,
  requirePassword = true,
}: ValidateUserFieldsInput): ValidateUserFieldsResult {
  const nameResult = validateUserName(name);
  if (!nameResult.ok) return nameResult;

  const emailResult = validateUserEmail(email);
  if (!emailResult.ok) return emailResult;

  const hasPassword = typeof password === 'string' && password.length > 0;
  if (requirePassword || (password !== undefined && password !== null && password !== '')) {
    const passwordResult = validateUserPassword(password);
    if (!passwordResult.ok) return passwordResult;
    return {
      ok: true,
      name: nameResult.value,
      email: emailResult.value,
      password: passwordResult.value,
    };
  }

  return {
    ok: true,
    name: nameResult.value,
    email: emailResult.value,
    ...(hasPassword ? { password: String(password) } : {}),
  };
}

export interface SafeUserRecord {
  id: string;
  name: string;
  email: string;
  role: string;
  siteId: string | null;
  createdAt?: Date;
  updatedAt?: Date;
  site?: { id: string; slug: string; name: string } | null;
}

export function formatSafeUser(user: SafeUserRecord) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    siteId: user.siteId,
    siteSlug: user.site?.slug || null,
    siteName: user.site?.name || null,
    createdAt: user.createdAt,
  };
}
