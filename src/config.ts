import { MailtrapClient } from "mailtrap";

export interface MailtrapAddress {
  email: string;
  name?: string;
}

export interface MailtrapToolsConfig {
  /** API token. Defaults to the `MAILTRAP_API_TOKEN` environment variable. */
  token?: string;
  /**
   * Sender for the send tools. When set (here or in the `DEFAULT_FROM_EMAIL`
   * environment variable, read when the tools are created), the model can't
   * choose another sender. When unset, the model must pass `from`.
   */
  from?: string | MailtrapAddress;
  /**
   * Sandbox that `sendSandboxEmail` delivers to. Defaults to the
   * `MAILTRAP_SANDBOX_ID` environment variable.
   */
  sandboxId?: number;
  /**
   * Inbound inbox the Inbound tools work in. When set, the model can't pick
   * another inbox and doesn't need to look one up.
   */
  inboxId?: number;
  /**
   * Longest message body, in characters, the read tools return to the model.
   * Longer bodies are cut off and flagged as truncated. Defaults to 20 000.
   */
  maxBodyLength?: number;
  /**
   * Most body text, in characters, `getInboundThread` returns for a whole
   * thread. Newest messages are filled first; older ones past the budget come
   * without a body. Defaults to 40 000.
   */
  maxThreadLength?: number;
  /** A preconfigured client to use instead of one built from `token`. */
  client?: MailtrapClient;
  /** A preconfigured client for `sendSandboxEmail`. */
  sandboxClient?: MailtrapClient;
}

const USER_AGENT = "mailtrap-ai-sdk (https://github.com/mailtrap/mailtrap-ai-sdk)";

const DEFAULT_MAX_BODY_LENGTH = 20_000;

const DEFAULT_MAX_THREAD_LENGTH = 40_000;

function env(name: string): string | undefined {
  const value = typeof process === "undefined" ? undefined : process.env[name];
  return value === "" ? undefined : value;
}

function resolveToken(config: MailtrapToolsConfig): string {
  const token = config.token ?? env("MAILTRAP_API_TOKEN");
  if (!token) {
    throw new Error(
      "Mailtrap API token is missing: pass `token` or set MAILTRAP_API_TOKEN."
    );
  }
  return token;
}

function resolveSandboxId(config: MailtrapToolsConfig): number {
  const raw = config.sandboxId ?? env("MAILTRAP_SANDBOX_ID");
  const sandboxId = Number(raw);
  if (raw === undefined || !Number.isInteger(sandboxId) || sandboxId <= 0) {
    throw new Error(
      "Mailtrap sandbox ID is missing: pass `sandboxId` or set MAILTRAP_SANDBOX_ID."
    );
  }
  return sandboxId;
}

/**
 * Builds Mailtrap clients lazily, on the first tool call, so the tools can be
 * created where credentials aren't available yet (at module load, in tests).
 */
export class MailtrapContext {
  readonly config: MailtrapToolsConfig;

  private client?: MailtrapClient;

  private sandboxClient?: MailtrapClient;

  constructor(config: MailtrapToolsConfig = {}) {
    this.config = config;
  }

  get maxBodyLength(): number {
    return this.config.maxBodyLength ?? DEFAULT_MAX_BODY_LENGTH;
  }

  get maxThreadLength(): number {
    return this.config.maxThreadLength ?? DEFAULT_MAX_THREAD_LENGTH;
  }

  sending(): MailtrapClient {
    this.client ??=
      this.config.client ??
      new MailtrapClient({
        token: resolveToken(this.config),
        userAgent: USER_AGENT,
      });
    return this.client;
  }

  sandbox(): MailtrapClient {
    this.sandboxClient ??=
      this.config.sandboxClient ??
      new MailtrapClient({
        token: resolveToken(this.config),
        sandbox: true,
        sandboxId: resolveSandboxId(this.config),
        userAgent: USER_AGENT,
      });
    return this.sandboxClient;
  }

  defaultFrom(): MailtrapAddress | undefined {
    const from = this.config.from ?? env("DEFAULT_FROM_EMAIL");
    if (from === undefined) return undefined;
    return typeof from === "string" ? { email: from } : from;
  }

  /** The inbox to use: the configured one, or the one the model passed. */
  inbox(requested: number | undefined): number {
    const configured = this.config.inboxId;
    if (configured !== undefined) {
      if (requested !== undefined && requested !== configured) {
        throw new Error(
          `These tools are limited to inbox ${configured}; inbox ${requested} isn't available.`
        );
      }
      return configured;
    }
    if (requested === undefined) {
      throw new Error(
        "inboxId is required: call listInboundInboxes to find the inbox first."
      );
    }
    return requested;
  }
}

export function toContext(
  config: MailtrapToolsConfig | MailtrapContext
): MailtrapContext {
  return config instanceof MailtrapContext
    ? config
    : new MailtrapContext(config);
}
