// An agent that writes and sends an email from your verified domain. Run it against
// the Email Sandbox first: nothing reaches the recipient there.
//
// Run with: MAILTRAP_API_TOKEN=... MAILTRAP_SANDBOX_ID=... AI_GATEWAY_API_KEY=... npx tsx examples/send-email.ts <from> <to>

import { generateText, isStepCount } from "ai";

import { mailtrapSendingTools, sendSandboxEmail } from "../src";

const [from, to] = process.argv.slice(2);
if (!from || !to) {
  throw new Error("Pass the sender and recipient: npx tsx examples/send-email.ts <from> <to>");
}

const live = process.env.SEND_FOR_REAL === "1";

const result = await generateText({
  model: "openai/gpt-6-luna",
  tools: live
    ? mailtrapSendingTools({ from })
    : { sendEmail: sendSandboxEmail({ from }) },
  stopWhen: isStepCount(3),
  prompt: `Send ${to} a short welcome email for a new account on our app.`,
});

console.log(result.text);
