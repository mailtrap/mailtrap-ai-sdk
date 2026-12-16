import { afterEach, describe, expect, it, vi } from "vitest";

import { sendEmail, sendSandboxEmail, sendTemplateEmail } from "../src";
import { mockClient, run } from "./helpers";

const to = [{ email: "jane@example.com", name: "Jane" }];

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("sendEmail", () => {
  it("sends the email with the configured sender", async () => {
    const client = mockClient();
    const tool = sendEmail({
      client: client.asClient(),
      from: { email: "hello@acme.dev", name: "Acme" },
    });

    const result = await run(tool, {
      to,
      cc: [{ email: "cc@example.com" }],
      replyTo: { email: "support@acme.dev" },
      subject: "Welcome",
      text: "Hi Jane",
      html: "<p>Hi Jane</p>",
      category: "welcome",
    });

    expect(result).toEqual({ messageIds: ["msg-1"] });
    expect(client.send).toHaveBeenCalledWith({
      from: { email: "hello@acme.dev", name: "Acme" },
      to,
      cc: [{ email: "cc@example.com" }],
      reply_to: { email: "support@acme.dev" },
      subject: "Welcome",
      text: "Hi Jane",
      html: "<p>Hi Jane</p>",
      category: "welcome",
    });
  });

  it("keeps the configured sender out of the model's hands", async () => {
    const client = mockClient();
    const tool = sendEmail({ client: client.asClient(), from: "default@acme.dev" });

    const schema = tool.inputSchema as unknown as { shape: object };
    expect(Object.keys(schema.shape)).not.toContain("from");

    await tool.execute!(
      {
        from: { email: "ceo@acme.dev" },
        to,
        subject: "Invoice",
        text: "Attached",
      },
      { toolCallId: "call-1", messages: [] } as never
    );

    expect(client.send).toHaveBeenCalledWith(
      expect.objectContaining({ from: { email: "default@acme.dev" } })
    );
  });

  it("lets the model choose the sender when none is configured", async () => {
    vi.stubEnv("DEFAULT_FROM_EMAIL", "");
    const client = mockClient();
    const tool = sendEmail({ client: client.asClient() });

    await run(tool, {
      from: { email: "billing@acme.dev" },
      to,
      subject: "Invoice",
      text: "Attached",
    });

    expect(client.send).toHaveBeenCalledWith(
      expect.objectContaining({ from: { email: "billing@acme.dev" } })
    );
  });

  it("caps the number of recipients", async () => {
    const tool = sendEmail({ client: mockClient().asClient(), from: "a@acme.dev" });
    const many = Array.from({ length: 51 }, (_, i) => ({
      email: `user${i}@example.com`,
    }));

    await expect(
      run(tool, { to, bcc: many, subject: "Hi", text: "Hi" })
    ).rejects.toThrow();
  });

  it("falls back to DEFAULT_FROM_EMAIL", async () => {
    vi.stubEnv("DEFAULT_FROM_EMAIL", "env@acme.dev");
    const client = mockClient();
    const tool = sendEmail({ client: client.asClient() });

    await run(tool, { to, subject: "Hi", text: "Hi" });

    expect(client.send).toHaveBeenCalledWith(
      expect.objectContaining({ from: { email: "env@acme.dev" } })
    );
  });

  it("fails without a sender", async () => {
    vi.stubEnv("DEFAULT_FROM_EMAIL", "");
    const tool = sendEmail({ client: mockClient().asClient() });

    await expect(run(tool, { to, subject: "Hi", text: "Hi" })).rejects.toThrow(
      /No sender/
    );
  });

  it("fails without a body", async () => {
    const tool = sendEmail({
      client: mockClient().asClient(),
      from: "a@acme.dev",
    });

    await expect(run(tool, { to, subject: "Hi" })).rejects.toThrow(
      /text.*html/
    );
  });

  it("needs at least one recipient", async () => {
    const tool = sendEmail({ client: mockClient().asClient() });

    await expect(
      run(tool, { to: [], subject: "Hi", text: "Hi" })
    ).rejects.toThrow();
  });

  it("fails without a token", async () => {
    vi.stubEnv("MAILTRAP_API_TOKEN", "");
    const tool = sendEmail({ from: "a@acme.dev" });

    await expect(run(tool, { to, subject: "Hi", text: "Hi" })).rejects.toThrow(
      /MAILTRAP_API_TOKEN/
    );
  });
});

describe("sendTemplateEmail", () => {
  it("sends the template with its variables", async () => {
    const client = mockClient();
    const tool = sendTemplateEmail({
      client: client.asClient(),
      from: "hello@acme.dev",
    });

    const result = await run(tool, {
      to,
      templateUuid: "4f1a6f0e-0d7c-4d5e-9a57-0b5d2b0c1e11",
      templateVariables: { user_name: "Jane", items: [{ name: "Book" }] },
    });

    expect(result).toEqual({ messageIds: ["msg-1"] });
    expect(client.send).toHaveBeenCalledWith({
      from: { email: "hello@acme.dev" },
      to,
      template_uuid: "4f1a6f0e-0d7c-4d5e-9a57-0b5d2b0c1e11",
      template_variables: { user_name: "Jane", items: [{ name: "Book" }] },
    });
  });

  it("needs a template ID", async () => {
    const tool = sendTemplateEmail({ client: mockClient().asClient() });

    await expect(run(tool, { to, templateUuid: "" })).rejects.toThrow();
  });
});

describe("sendSandboxEmail", () => {
  it("sends content through the sandbox client", async () => {
    const sending = mockClient();
    const sandbox = mockClient();
    const tool = sendSandboxEmail({
      client: sending.asClient(),
      sandboxClient: sandbox.asClient(),
      from: "test@acme.dev",
    });

    await run(tool, { to, subject: "Test", html: "<b>Test</b>" });

    expect(sending.send).not.toHaveBeenCalled();
    expect(sandbox.send).toHaveBeenCalledWith({
      from: { email: "test@acme.dev" },
      to,
      subject: "Test",
      html: "<b>Test</b>",
    });
  });

  it("sends a template through the sandbox client", async () => {
    const sandbox = mockClient();
    const tool = sendSandboxEmail({
      sandboxClient: sandbox.asClient(),
      from: "test@acme.dev",
    });

    await run(tool, {
      to,
      templateUuid: "4f1a6f0e-0d7c-4d5e-9a57-0b5d2b0c1e11",
    });

    expect(sandbox.send).toHaveBeenCalledWith({
      from: { email: "test@acme.dev" },
      to,
      template_uuid: "4f1a6f0e-0d7c-4d5e-9a57-0b5d2b0c1e11",
    });
  });

  it("needs a subject without a template", async () => {
    const tool = sendSandboxEmail({
      sandboxClient: mockClient().asClient(),
      from: "test@acme.dev",
    });

    await expect(run(tool, { to, text: "Hi" })).rejects.toThrow(/subject/);
  });

  it("fails without a sandbox ID", async () => {
    vi.stubEnv("MAILTRAP_SANDBOX_ID", "");
    const tool = sendSandboxEmail({ token: "token", from: "test@acme.dev" });

    await expect(
      run(tool, { to, subject: "Hi", text: "Hi" })
    ).rejects.toThrow(/MAILTRAP_SANDBOX_ID/);
  });
});
