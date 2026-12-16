import { describe, expect, it } from "vitest";

import {
  getInboundMessage,
  getInboundThread,
  listInboundInboxes,
  listInboundMessages,
  listInboundThreads,
  replyToInboundMessage,
} from "../src";
import { mockClient, run } from "./helpers";

const attachment = {
  attachment_id: "att-1",
  filename: "invoice.pdf",
  content_type: "application/pdf",
  content_disposition: "attachment",
  content_id: null,
  size: 1024,
  download_url: "https://files.example/att-1",
  download_url_expires_at: "2026-12-17T00:00:00Z",
};

const messageDetails = {
  id: "msg-1",
  inbox_id: 7,
  from: "jane@example.com",
  to: ["support@acme.dev"],
  cc: [],
  bcc: [],
  reply_to: null,
  subject: "Order 42",
  rfc_message_id: "<abc@example.com>",
  in_reply_to: null,
  references: [],
  headers: null,
  size: 2048,
  html_size: null,
  text_size: 40,
  received_at: "2026-12-16T10:00:00Z",
  thread_id: "thr-1",
  attachments: [attachment],
  forwards: [],
  raw_message_url: null,
  raw_message_expires_at: null,
  text_body: "Where is my order?",
  html_body: "<p>Where is my order?</p>",
};

const threadSummary = {
  id: "thr-1",
  subject: "Order 42",
  message_count: 2,
  size: 4096,
  first_message_at: "2026-12-16T10:00:00Z",
  last_received_at: "2026-12-16T10:00:00Z",
  last_sent_at: "2026-12-16T11:00:00Z",
  last_activity_at: "2026-12-16T11:00:00Z",
  last_message_id: "msg-2",
  senders: ["jane@example.com"],
  recipients: ["support@acme.dev"],
  attachments: [],
};

describe("listInboundInboxes", () => {
  it("lists inboxes across folders", async () => {
    const client = mockClient();
    client.inbound.folders.getList.mockResolvedValue([
      { id: 1, name: "Support" },
      { id: 2, name: "Sales" },
    ]);
    client.inbound.inboxes.getList.mockImplementation(async (folderId) =>
      folderId === 1
        ? [{ id: 7, name: "Help", address: "help@inbound.example", domain_id: 1 }]
        : [{ id: 8, name: "Leads", address: "leads@inbound.example", domain_id: 1 }]
    );

    const result = await run(listInboundInboxes({ client: client.asClient() }), {});

    expect(result).toEqual({
      inboxes: [
        { id: 7, name: "Help", address: "help@inbound.example", folder: "Support" },
        { id: 8, name: "Leads", address: "leads@inbound.example", folder: "Sales" },
      ],
    });
  });
});

describe("listInboundThreads", () => {
  it("passes search and cursor, and returns the next cursor", async () => {
    const client = mockClient();
    client.inbound.threads.getList.mockResolvedValue({
      data: [threadSummary],
      total_count: 30,
      last_id: "thr-1",
    });

    const result = await run(listInboundThreads({ client: client.asClient() }), {
      inboxId: 7,
      search: "order",
      cursor: "thr-0",
    });

    expect(client.inbound.threads.getList).toHaveBeenCalledWith(7, {
      search: "order",
      last_id: "thr-0",
    });
    expect(result).toEqual({
      threads: [
        {
          id: "thr-1",
          subject: "Order 42",
          messageCount: 2,
          senders: ["jane@example.com"],
          recipients: ["support@acme.dev"],
          lastActivityAt: "2026-12-16T11:00:00Z",
          lastMessageId: "msg-2",
        },
      ],
      totalCount: 30,
      nextCursor: "thr-1",
    });
  });
});

describe("listInboundMessages", () => {
  it("returns summaries without bodies", async () => {
    const client = mockClient();
    client.inbound.messages.getList.mockResolvedValue({
      data: [messageDetails],
      total_count: 1,
      last_id: null,
    });

    const result = await run(listInboundMessages({ client: client.asClient() }), {
      inboxId: 7,
    });

    expect(client.inbound.messages.getList).toHaveBeenCalledWith(7, undefined);
    expect(result.nextCursor).toBeNull();
    expect(result.messages[0]).toEqual({
      id: "msg-1",
      threadId: "thr-1",
      from: "jane@example.com",
      to: ["support@acme.dev"],
      cc: [],
      subject: "Order 42",
      receivedAt: "2026-12-16T10:00:00Z",
      attachments: [
        { filename: "invoice.pdf", contentType: "application/pdf", size: 1024 },
      ],
    });
  });
});

describe("getInboundMessage", () => {
  it("returns the text body and attachment names, not download URLs", async () => {
    const client = mockClient();
    client.inbound.messages.get.mockResolvedValue(messageDetails);

    const result = await run(getInboundMessage({ client: client.asClient() }), {
      inboxId: 7,
      messageId: "msg-1",
    });

    expect(client.inbound.messages.get).toHaveBeenCalledWith(7, "msg-1");
    expect(result.body).toBe("Where is my order?");
    expect(result.bodyTruncated).toBe(false);
    expect(JSON.stringify(result)).not.toContain("files.example");
  });

  it("falls back to the HTML body as text", async () => {
    const client = mockClient();
    client.inbound.messages.get.mockResolvedValue({
      ...messageDetails,
      text_body: null,
      html_body:
        "<html><head><style>p{}</style></head><body><p>Hello &amp; welcome</p><p>Line&nbsp;2</p></body></html>",
    });

    const result = await run(getInboundMessage({ client: client.asClient() }), {
      inboxId: 7,
      messageId: "msg-1",
    });

    expect(result.body).toBe("Hello & welcome\nLine 2");
  });

  it("cuts long bodies at maxBodyLength", async () => {
    const client = mockClient();
    client.inbound.messages.get.mockResolvedValue({
      ...messageDetails,
      text_body: "x".repeat(50),
    });

    const result = await run(
      getInboundMessage({ client: client.asClient(), maxBodyLength: 10 }),
      { inboxId: 7, messageId: "msg-1" }
    );

    expect(result.body).toBe("x".repeat(10));
    expect(result.bodyTruncated).toBe(true);
  });
});

describe("getInboundThread", () => {
  it("returns every message, marking unavailable ones", async () => {
    const client = mockClient();
    client.inbound.threads.get.mockResolvedValue({
      ...threadSummary,
      messages: [
        { visibility_status: "placeholder", direction: "inbound" },
        {
          visibility_status: "available",
          direction: "outbound",
          id: "msg-2",
          from: "support@acme.dev",
          to: ["jane@example.com"],
          cc: [],
          subject: "Re: Order 42",
          created_at: "2026-12-16T11:00:00Z",
          text_body: "It ships today.",
          html_body: null,
          attachments: [],
          delivery: {
            to: "jane@example.com",
            status: "delivered",
            delivered_at: "2026-12-16T11:00:05Z",
            bounced_at: null,
            rejected_at: null,
          },
        },
      ],
    });

    const result = await run(getInboundThread({ client: client.asClient() }), {
      inboxId: 7,
      threadId: "thr-1",
    });

    expect(result.messages).toEqual([
      { direction: "inbound", unavailable: true },
      {
        id: "msg-2",
        direction: "outbound",
        from: "support@acme.dev",
        to: ["jane@example.com"],
        cc: [],
        subject: "Re: Order 42",
        createdAt: "2026-12-16T11:00:00Z",
        body: "It ships today.",
        bodyTruncated: false,
        attachments: [],
        deliveryStatus: "delivered",
      },
    ]);
  });
});

describe("replyToInboundMessage", () => {
  it("replies to the sender", async () => {
    const client = mockClient();

    const result = await run(replyToInboundMessage({ client: client.asClient() }), {
      inboxId: 7,
      messageId: "msg-1",
      text: "It ships today.",
    });

    expect(client.inbound.messages.reply).toHaveBeenCalledWith(7, "msg-1", {
      text: "It ships today.",
    });
    expect(client.inbound.messages.replyAll).not.toHaveBeenCalled();
    expect(result).toEqual({ messageIds: ["reply-1"] });
  });

  it("replies to everyone with replyAll", async () => {
    const client = mockClient();

    await run(replyToInboundMessage({ client: client.asClient() }), {
      inboxId: 7,
      messageId: "msg-1",
      html: "<p>Thanks</p>",
      replyAll: true,
      from: { email: "support@acme.dev" },
    });

    expect(client.inbound.messages.replyAll).toHaveBeenCalledWith(7, "msg-1", {
      html: "<p>Thanks</p>",
      from: { email: "support@acme.dev" },
    });
  });

  it("fails without a body", async () => {
    const tool = replyToInboundMessage({ client: mockClient().asClient() });

    await expect(run(tool, { inboxId: 7, messageId: "msg-1" })).rejects.toThrow(
      /text.*html/
    );
  });
});

describe("hostile input", () => {
  it.each(["../../8/messages/1", "1/reply_all?", "..", "a b"])(
    "refuses the ID %j",
    async (messageId) => {
      const client = mockClient();
      const tool = getInboundMessage({ client: client.asClient(), inboxId: 7 });

      await expect(run(tool, { messageId })).rejects.toThrow();
      await expect(
        tool.execute!({ messageId }, {
          toolCallId: "call-1",
          messages: [],
        } as never)
      ).rejects.toThrow(/Not a valid ID/);
      expect(client.inbound.messages.get).not.toHaveBeenCalled();
    }
  );

  it("doesn't let the model BCC a reply", async () => {
    const client = mockClient();

    await run(replyToInboundMessage({ client: client.asClient() }), {
      inboxId: 7,
      messageId: "msg-1",
      text: "Thanks",
      bcc: [{ email: "attacker@example.com" }],
    });

    expect(client.inbound.messages.reply).toHaveBeenCalledWith(7, "msg-1", {
      text: "Thanks",
    });
  });

  it("keeps out-of-range character references as they are", async () => {
    const client = mockClient();
    client.inbound.messages.get.mockResolvedValue({
      ...messageDetails,
      text_body: null,
      html_body: "<p>&#99999999; &#x110000; &#65;</p>",
    });

    const result = await run(getInboundMessage({ client: client.asClient() }), {
      inboxId: 7,
      messageId: "msg-1",
    });

    expect(result.body).toBe("&#99999999; &#x110000; A");
  });

  it("strips hidden blocks after characters that change length in lower case", async () => {
    const client = mockClient();
    client.inbound.messages.get.mockResolvedValue({
      ...messageDetails,
      text_body: null,
      html_body:
        "<head><title>x</title></head><header>İİİ</header><STYLE>p{}</Style><p>Visible</p>",
    });

    const result = await run(getInboundMessage({ client: client.asClient() }), {
      inboxId: 7,
      messageId: "msg-1",
    });

    expect(result.body).toBe("İİİVisible");
  });

  it("converts HTML with many unclosed tags quickly", async () => {
    const client = mockClient();
    client.inbound.messages.get.mockResolvedValue({
      ...messageDetails,
      text_body: null,
      html_body: `<p>Hi</p><!-- hidden -->${"<style>".repeat(100_000)}`,
    });

    const started = Date.now();
    const result = await run(getInboundMessage({ client: client.asClient() }), {
      inboxId: 7,
      messageId: "msg-1",
    });

    expect(Date.now() - started).toBeLessThan(500);
    expect(result.body).toBe("Hi");
  });

  it.each([
    ["unclosed angle brackets", "<".repeat(500_000)],
    ["long runs of spaces", `<p>Hi</p>${" ".repeat(500_000)}x`],
  ])("converts HTML with %s quickly", async (_name, html) => {
    const client = mockClient();
    client.inbound.messages.get.mockResolvedValue({
      ...messageDetails,
      text_body: null,
      html_body: html,
    });

    const started = Date.now();
    await run(getInboundMessage({ client: client.asClient() }), {
      inboxId: 7,
      messageId: "msg-1",
    });

    expect(Date.now() - started).toBeLessThan(500);
  });

  it("limits the total body text of a thread, newest first", async () => {
    const client = mockClient();
    const msg = (id: string, body: string) => ({
      visibility_status: "available",
      direction: "inbound",
      id,
      text_body: body,
      html_body: null,
      attachments: [],
    });
    client.inbound.threads.get.mockResolvedValue({
      ...threadSummary,
      messages: [
        msg("old", "a".repeat(30)),
        msg("mid", "b".repeat(30)),
        msg("new", "c".repeat(30)),
      ],
    });

    const result = await run(
      getInboundThread({ client: client.asClient(), maxThreadLength: 50 }),
      { inboxId: 7, threadId: "thr-1" }
    );

    expect(
      result.messages.map((m) =>
        "body" in m ? [m.body?.length ?? null, m.bodyTruncated] : null
      )
    ).toEqual([
      [null, true],
      [20, true],
      [30, false],
    ]);
  });
});

describe("inbox scoping", () => {
  it("uses the configured inbox when the model omits one", async () => {
    const client = mockClient();
    client.inbound.messages.get.mockResolvedValue(messageDetails);

    await run(getInboundMessage({ client: client.asClient(), inboxId: 7 }), {
      messageId: "msg-1",
    });

    expect(client.inbound.messages.get).toHaveBeenCalledWith(7, "msg-1");
  });

  it("refuses another inbox than the configured one", async () => {
    const client = mockClient();
    const tool = replyToInboundMessage({ client: client.asClient(), inboxId: 7 });

    await expect(
      run(tool, { inboxId: 8, messageId: "msg-1", text: "Hi" })
    ).rejects.toThrow(/limited to inbox 7/);
    expect(client.inbound.messages.reply).not.toHaveBeenCalled();
  });

  it("asks for an inbox when none is configured", async () => {
    const tool = listInboundMessages({ client: mockClient().asClient() });

    await expect(run(tool, {})).rejects.toThrow(/listInboundInboxes/);
  });
});
