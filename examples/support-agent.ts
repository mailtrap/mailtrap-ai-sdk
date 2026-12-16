// A support agent that reads the newest Inbound thread and drafts a reply,
// which a person approves before it is sent.
//
// Run with: MAILTRAP_API_TOKEN=... AI_GATEWAY_API_KEY=... npx tsx examples/support-agent.ts <inboxId>

import { generateText, isStepCount } from "ai";

import { mailtrapInboundTools } from "../src";

const inboxId = Number(process.argv[2]);
if (!Number.isInteger(inboxId)) {
  throw new Error("Pass the Inbound inbox ID: npx tsx examples/support-agent.ts <inboxId>");
}

const result = await generateText({
  model: "openai/gpt-5-mini",
  tools: mailtrapInboundTools({ inboxId }),
  toolApproval: { replyToInboundMessage: "user-approval" },
  stopWhen: isStepCount(5),
  prompt:
    "Read the most recent thread and reply to the customer's last message with a short, friendly answer.",
});

for (const part of result.content) {
  if (part.type === "tool-approval-request") {
    console.log("Reply waiting for approval:", part.toolCall.input);
  }
}

console.log(result.text);
