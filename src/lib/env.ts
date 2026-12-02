import "server-only";

export function env(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Variável de ambiente ${name} não configurada`);
  return v;
}

export function allowedLogins(): string[] {
  return (process.env.ALLOWED_LOGINS ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

export function isLoginAllowed(login: string): boolean {
  const list = allowedLogins();
  return list.length === 0 || list.includes(login.toLowerCase());
}

export function baseUrl(req: Request): string {
  const fromEnv = process.env.APP_URL?.trim().replace(/\/+$/, "");
  return fromEnv || new URL(req.url).origin;
}
