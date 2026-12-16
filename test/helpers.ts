import type { Tool } from "ai";
import type { MailtrapClient } from "mailtrap";
import { vi } from "vitest";

export function mockClient() {
  const client = {
    send: vi.fn(async () => ({ success: true, message_ids: ["msg-1"] })),
    inbound: {
      folders: { getList: vi.fn() },
      inboxes: { getList: vi.fn() },
      messages: {
        getList: vi.fn(),
        get: vi.fn(),
        reply: vi.fn(async () => ({ message_ids: ["reply-1"] })),
        replyAll: vi.fn(async () => ({ message_ids: ["reply-all-1"] })),
      },
      threads: { getList: vi.fn(), get: vi.fn() },
    },
  };
  return Object.assign(client, {
    asClient: () => client as unknown as MailtrapClient,
  });
}

/** Validates the input against the tool's schema, then runs it. */
export async function run<INPUT, OUTPUT>(
  tool: Tool<INPUT, OUTPUT>,
  input: unknown
): Promise<OUTPUT> {
  const schema = tool.inputSchema as unknown as {
    parse: (value: unknown) => INPUT;
  };
  const parsed = schema.parse(input);
  if (!tool.execute) throw new Error("tool has no execute");
  return (await tool.execute(parsed, {
    toolCallId: "call-1",
    messages: [],
  } as never)) as OUTPUT;
}
