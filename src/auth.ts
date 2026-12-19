import {
  createHash,
  randomBytes,
  randomUUID,
  scryptSync,
  timingSafeEqual,
} from "node:crypto";
import type { IncomingMessage } from "node:http";
import type { DatabaseSync } from "node:sqlite";
import type { Principal } from "./repository.ts";
import { Problem } from "./problem.ts";

const SESSION_COOKIE = "leetkob_session";
const KDF = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 } as const;
const IDLE_MS = 30 * 60 * 1000;
const ABSOLUTE_MS = 8 * 60 * 60 * 1000;
const THROTTLE_MS = 60 * 1000;

type CredentialRow = {
  id: string;
  role: Principal["role"];
  username: string;
  display_name: string;
  password_hash: string;
  password_salt: Buffer;
  status: string;
  is_demo: number;
};

export type SessionIdentity = {
  principal: Principal;
  csrfToken: string;
  sessionId: string;
};

function digest(value: string | Buffer): Buffer {
  return createHash("sha256").update(value).digest();
}

function cookie(request: IncomingMessage, name: string): string | undefined {
  const value = request.headers.cookie;
  if (!value) return undefined;
  return value
    .split(";")
    .map((part) => part.trim().split("=", 2))
    .find(([key]) => key === name)?.[1];
}

function validUsername(value: unknown): value is string {
  return (
    typeof value === "string" && /^[a-z0-9][a-z0-9_.-]{2,63}$/i.test(value)
  );
}

function validPassword(value: unknown): value is string {
  return typeof value === "string" && value.length >= 12 && value.length <= 256;
}

export function requireSameOrigin(request: IncomingMessage): void {
  const origin = request.headers.origin;
  const host = request.headers.host;
  if (!origin || !host || new URL(origin).host !== host)
    throw new Problem("forbidden");
}

/** Durable account and opaque-session adapter; legacy bearer remains external. */
export class PersistentAuthenticator {
  private readonly db: DatabaseSync;
  private readonly options: {
    registrationEnabled?: boolean;
    secureCookies?: boolean;
  };

  constructor(
    db: DatabaseSync,
    options: { registrationEnabled?: boolean; secureCookies?: boolean } = {},
  ) {
    this.db = db;
    this.options = options;
  }

  private password(password: string, salt: Buffer): string {
    return scryptSync(password, salt, 32, KDF).toString("base64url");
  }

  private audit(userId: string | null, event: string, now: number): void {
    this.db
      .prepare(
        "INSERT INTO authentication_audit(user_id,event,at) VALUES (?,?,?)",
      )
      .run(userId, event, now);
  }

  private sessionCookie(token: string, clear = false): string {
    return `${SESSION_COOKIE}=${clear ? "" : token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${clear ? 0 : ABSOLUTE_MS / 1000}${this.options.secureCookies ? "; Secure" : ""}`;
  }

  cookieHeader(token: string): string {
    return this.sessionCookie(token);
  }

  private createSession(userId: string, now: number) {
    const token = randomBytes(32).toString("base64url");
    const csrfToken = randomBytes(32).toString("base64url");
    const id = randomUUID();
    this.db
      .prepare("INSERT INTO account_sessions VALUES (?,?,?,?,?,?,?,?,NULL)")
      .run(
        id,
        userId,
        digest(token),
        digest(csrfToken),
        now,
        now,
        now + IDLE_MS,
        now + ABSOLUTE_MS,
      );
    return { token, csrfToken, id };
  }

  authenticate(
    request: IncomingMessage,
    now: number,
  ): SessionIdentity | undefined {
    const token = cookie(request, SESSION_COOKIE);
    if (!token || token.length > 128) return undefined;
    const row = this.db
      .prepare(
        `SELECT s.id AS session_id, s.csrf_hash, u.id AS user_id, u.role, c.status
       FROM account_sessions s JOIN users u ON u.id=s.user_id
       JOIN account_credentials c ON c.user_id=u.id
       WHERE s.token_hash=? AND s.revoked_at IS NULL
         AND s.idle_expires_at>? AND s.absolute_expires_at>?`,
      )
      .get(digest(token), now, now) as
      | {
          session_id: string;
          csrf_hash: Buffer;
          user_id: string;
          role: Principal["role"];
          status: string;
        }
      | undefined;
    if (!row || row.status !== "active") return undefined;
    const csrf = request.headers["x-csrf-token"];
    this.db
      .prepare(
        "UPDATE account_sessions SET last_activity_at=?, idle_expires_at=MIN(?, absolute_expires_at) WHERE id=?",
      )
      .run(now, now + IDLE_MS, row.session_id);
    return {
      principal: { id: row.user_id, role: row.role },
      csrfToken: csrf ? String(csrf) : "",
      sessionId: row.session_id,
    };
  }

  requireCsrf(request: IncomingMessage, identity: SessionIdentity): void {
    requireSameOrigin(request);
    const row = this.db
      .prepare(
        "SELECT csrf_hash FROM account_sessions WHERE id=? AND revoked_at IS NULL",
      )
      .get(identity.sessionId) as { csrf_hash: Buffer } | undefined;
    if (
      !row ||
      !identity.csrfToken ||
      !timingSafeEqual(digest(identity.csrfToken), row.csrf_hash)
    )
      throw new Problem("forbidden");
  }

  /** Issues a replacement CSRF secret after cookie-session recovery. */
  refreshCsrf(identity: SessionIdentity, now: number): { csrfToken: string } {
    const csrfToken = randomBytes(32).toString("base64url");
    const updated = this.db
      .prepare(
        "UPDATE account_sessions SET csrf_hash=? WHERE id=? AND revoked_at IS NULL AND idle_expires_at>? AND absolute_expires_at>?",
      )
      .run(digest(csrfToken), identity.sessionId, now, now);
    if (updated.changes !== 1) throw new Problem("authentication-required");
    return { csrfToken };
  }

  login(input: { username: unknown; password: unknown }, now: number) {
    if (!validUsername(input.username) || !validPassword(input.password))
      throw new Problem("validation");
    const key = digest(input.username.toLowerCase());
    const throttle = this.db
      .prepare(
        "SELECT failures, blocked_until FROM login_throttles WHERE subject_hash=?",
      )
      .get(key) as { failures: number; blocked_until: number } | undefined;
    if (throttle && throttle.blocked_until > now)
      throw new Problem("forbidden");
    const row = this.db
      .prepare(
        `SELECT u.id, u.role, c.username, c.display_name, c.password_hash, c.password_salt, c.status, c.is_demo
       FROM account_credentials c JOIN users u ON u.id=c.user_id WHERE c.username=?`,
      )
      .get(input.username) as CredentialRow | undefined;
    const match =
      row &&
      timingSafeEqual(
        Buffer.from(this.password(input.password, row.password_salt)),
        Buffer.from(row.password_hash),
      );
    if (!row || !match || row.status !== "active") {
      const failures = Math.min((throttle?.failures ?? 0) + 1, 10);
      this.db
        .prepare(
          "INSERT INTO login_throttles VALUES (?,?,?,?) ON CONFLICT(subject_hash) DO UPDATE SET failures=excluded.failures,blocked_until=excluded.blocked_until,updated_at=excluded.updated_at",
        )
        .run(key, failures, now + (failures >= 5 ? THROTTLE_MS : 0), now);
      this.audit(row?.id ?? null, "login_rejected", now);
      throw new Problem("authentication-required");
    }
    this.db
      .prepare("DELETE FROM login_throttles WHERE subject_hash=?")
      .run(key);
    const session = this.createSession(row.id, now);
    this.audit(row.id, "login", now);
    return {
      session,
      account: {
        id: row.id,
        username: row.username,
        displayName: row.display_name,
        role: row.role,
        demo: Boolean(row.is_demo),
      },
    };
  }

  register(
    input: { username: unknown; password: unknown; displayName: unknown },
    now: number,
  ) {
    if (!this.options.registrationEnabled) throw new Problem("not-found");
    if (
      !validUsername(input.username) ||
      !validPassword(input.password) ||
      typeof input.displayName !== "string" ||
      input.displayName.length < 1 ||
      input.displayName.length > 120
    )
      throw new Problem("validation");
    const id = randomUUID();
    const salt = randomBytes(16);
    try {
      this.db.exec("BEGIN IMMEDIATE");
      this.db
        .prepare("INSERT INTO users(id,role) VALUES (?,'student')")
        .run(id);
      this.db
        .prepare(
          "INSERT INTO account_credentials VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
        )
        .run(
          id,
          input.username,
          input.displayName,
          this.password(input.password, salt),
          salt,
          KDF.N,
          KDF.r,
          KDF.p,
          "active",
          0,
          now,
          now,
        );
      this.audit(id, "registered", now);
      this.db.exec("COMMIT");
    } catch (error) {
      if (this.db.isTransaction) this.db.exec("ROLLBACK");
      if (
        error instanceof Error &&
        "errcode" in error &&
        (((error as { errcode?: number }).errcode ?? 0) & 0xff) === 19
      )
        throw new Problem("validation");
      throw error;
    }
    return {
      id,
      username: input.username,
      displayName: input.displayName,
      role: "student" as const,
    };
  }

  logout(sessionId: string | undefined, now: number): string {
    if (sessionId)
      this.db
        .prepare(
          "UPDATE account_sessions SET revoked_at=COALESCE(revoked_at,?) WHERE id=?",
        )
        .run(now, sessionId);
    return this.sessionCookie("", true);
  }

  changePassword(
    identity: SessionIdentity,
    input: { currentPassword: unknown; newPassword: unknown },
    now: number,
  ) {
    if (
      !validPassword(input.currentPassword) ||
      !validPassword(input.newPassword)
    )
      throw new Problem("validation");
    const row = this.db
      .prepare(
        "SELECT password_hash,password_salt FROM account_credentials WHERE user_id=? AND status='active'",
      )
      .get(identity.principal.id) as
      { password_hash: string; password_salt: Buffer } | undefined;
    if (
      !row ||
      !timingSafeEqual(
        Buffer.from(this.password(input.currentPassword, row.password_salt)),
        Buffer.from(row.password_hash),
      )
    )
      throw new Problem("authentication-required");
    const salt = randomBytes(16);
    this.db.exec("BEGIN IMMEDIATE");
    try {
      this.db
        .prepare(
          "UPDATE account_credentials SET password_hash=?,password_salt=?,changed_at=? WHERE user_id=?",
        )
        .run(
          this.password(input.newPassword, salt),
          salt,
          now,
          identity.principal.id,
        );
      this.db
        .prepare(
          "UPDATE account_sessions SET revoked_at=? WHERE user_id=? AND revoked_at IS NULL",
        )
        .run(now, identity.principal.id);
      const session = this.createSession(identity.principal.id, now);
      this.audit(identity.principal.id, "password_changed", now);
      this.db.exec("COMMIT");
      return session;
    } catch (error) {
      if (this.db.isTransaction) this.db.exec("ROLLBACK");
      throw error;
    }
  }

  me(identity: SessionIdentity) {
    const row = this.db
      .prepare(
        "SELECT u.id,u.role,c.username,c.display_name,c.is_demo FROM users u JOIN account_credentials c ON c.user_id=u.id WHERE u.id=?",
      )
      .get(identity.principal.id) as {
      id: string;
      role: Principal["role"];
      username: string;
      display_name: string;
      is_demo: number;
    };
    const classes = this.db
      .prepare(
        `SELECT class_id FROM enrollments WHERE student_id=?
       UNION SELECT class_id FROM ta_classes WHERE ta_id=? ORDER BY class_id`,
      )
      .all(row.id, row.id)
      .map((entry: unknown) => (entry as { class_id: number }).class_id);
    return {
      id: row.id,
      username: row.username,
      displayName: row.display_name,
      role: row.role,
      demo: Boolean(row.is_demo),
      classIds: classes,
      csrfToken: identity.csrfToken,
    };
  }

  recentlySignedIn(identity: SessionIdentity, now: number): boolean {
    return Boolean(
      this.db
        .prepare(
          "SELECT 1 FROM account_sessions WHERE id=? AND revoked_at IS NULL AND created_at>? AND created_at<=?",
        )
        .get(identity.sessionId, now - 10 * 60_000, now),
    );
  }
}

export interface SyntheticAccount {
  token: string;
  principal: Principal;
}

/**
 * Builds a test/development-only bearer-token authenticator from caller-owned
 * synthetic accounts. It deliberately has no default credentials: deployment
 * configuration must provide the accounts it wants to accept.
 */
export function syntheticAuthenticator(
  accounts: readonly SyntheticAccount[],
): (request: IncomingMessage) => Principal | undefined {
  const seenTokens = new Set<string>();
  const preparedAccounts = accounts.map((account) => {
    if (account.token.length === 0) {
      throw new Error("synthetic account token must not be empty");
    }
    if (seenTokens.has(account.token)) {
      throw new Error("synthetic account tokens must be unique");
    }
    seenTokens.add(account.token);

    return {
      tokenHash: createHash("sha256").update(account.token).digest(),
      principal: account.principal,
    };
  });

  return (request) => {
    const header = request.headers.authorization;
    if (!header || !/^Bearer [^\s]+$/.test(header)) {
      return undefined;
    }

    const suppliedHash = createHash("sha256")
      .update(header.slice("Bearer ".length))
      .digest();
    let authenticated: Principal | undefined;

    for (const account of preparedAccounts) {
      if (timingSafeEqual(account.tokenHash, suppliedHash)) {
        authenticated = account.principal;
      }
    }

    return authenticated;
  };
}

export function demoAuthenticator(
  token: string,
): (request: IncomingMessage) => Principal | undefined {
  if (token.length < 32)
    throw new Error("DEMO_AUTH_TOKEN must have at least 32 characters.");
  const expected = createHash("sha256").update(token).digest();
  return (request) => {
    const header = request.headers.authorization;
    if (!header || !/^Bearer [^\s]+$/.test(header)) return undefined;
    const supplied = createHash("sha256").update(header.slice(7)).digest();
    return timingSafeEqual(expected, supplied)
      ? { id: "ta-demo", role: "ta" }
      : undefined;
  };
}
