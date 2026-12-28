import { asSchema, generateText, isStepCount, type FlexibleSchema } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { describe, expect, it } from "vitest";

import {
  mailtrapInboundTools,
  mailtrapSendingTools,
  mailtrapTools,
} from "../src";
import { mockClient } from "./helpers";

const usage = {
  inputTokens: { total: 10, noCache: 10, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 5, text: 5, reasoning: 0 },
};

describe("mailtrapTools", () => {
  it("returns every tool", () => {
    expect(Object.keys(mailtrapTools()).sort()).toEqual([
      "getInboundMessage",
      "getInboundThread",
      "listInboundInboxes",
      "listInboundMessages",
      "listInboundThreads",
      "replyToInboundMessage",
      "sendEmail",
      "sendSandboxEmail",
      "sendTemplateEmail",
    ]);
  });

  it("can be created without credentials", () => {
    expect(() => mailtrapTools()).not.toThrow();
  });

  it("splits into sending and Inbound tools", () => {
    expect(Object.keys(mailtrapSendingTools())).toEqual([
      "sendEmail",
      "sendTemplateEmail",
      "sendSandboxEmail",
    ]);
    expect(Object.keys(mailtrapInboundTools())).toContain("listInboundInboxes");
  });

  it("leaves out listInboundInboxes when limited to one inbox", () => {
    expect(Object.keys(mailtrapInboundTools({ inboxId: 7 }))).not.toContain(
      "listInboundInboxes"
    );
  });

  it("has no propertyNames in its schemas, which OpenAI doesn't support", async () => {
    const schemas = await Promise.all(
      Object.values(mailtrapTools()).map(
        (t) => asSchema(t.inputSchema as FlexibleSchema<unknown>).jsonSchema
      )
    );

    expect(JSON.stringify(schemas)).not.toContain("propertyNames");
  });

  it("works with generateText", async () => {
    const client = mockClient();
    const model = new MockLanguageModelV4({
      doGenerate: [
        {
          content: [
            {
              type: "tool-call",
              toolCallId: "call-1",
              toolName: "sendEmail",
              input: JSON.stringify({
                to: [{ email: "jane@example.com" }],
                subject: "Welcome",
                text: "Hi Jane",
              }),
            },
          ],
          finishReason: { unified: "tool-calls", raw: undefined },
          usage,
          warnings: [],
        },
        {
          content: [{ type: "text", text: "Sent." }],
          finishReason: { unified: "stop", raw: undefined },
          usage,
          warnings: [],
        },
      ],
    });

    const result = await generateText({
      model,
      tools: mailtrapTools({ client: client.asClient(), from: "hello@acme.dev" }),
      prompt: "Send Jane a welcome email",
      stopWhen: isStepCount(3),
    });

    expect(result.text).toBe("Sent.");
    expect(client.send).toHaveBeenCalledWith({
      from: { email: "hello@acme.dev" },
      to: [{ email: "jane@example.com" }],
      subject: "Welcome",
      text: "Hi Jane",
    });
    expect(result.steps[0]?.toolResults[0]?.output).toEqual({
      messageIds: ["msg-1"],
    });

    const toolNames = (model.doGenerateCalls[0]?.tools ?? []).map(
      (t) => t.name
    );
    expect(toolNames).toContain("replyToInboundMessage");
  });
});
