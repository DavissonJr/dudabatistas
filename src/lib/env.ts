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

/** Canal da plataforma: é a conta dela que fala no chat e lê quem está na live. */
export function channelLogin(): string {
  return (process.env.CHANNEL_LOGIN ?? "dudabatistas").trim().toLowerCase();
}

/** Quem pode entrar no painel de gestão: a dona do canal e quem estiver em ALLOWED_LOGINS. */
export function isLoginAllowed(login: string): boolean {
  const l = login.toLowerCase();
  return l === channelLogin() || allowedLogins().includes(l);
}

export function baseUrl(req: Request): string {
  const fromEnv = process.env.APP_URL?.trim().replace(/\/+$/, "");
  return fromEnv || new URL(req.url).origin;
}
