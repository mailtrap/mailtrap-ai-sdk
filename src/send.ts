import { type Tool, tool } from "ai";
import type { Mail } from "mailtrap";
import { z } from "zod";

import {
  type MailtrapContext,
  type MailtrapToolsConfig,
  toContext,
} from "./config";
import {
  contentSchema,
  envelopeSchema,
  senderSchema,
  templateSchema,
} from "./schemas";

type Envelope = {
  from?: { email: string; name?: string };
  to: { email: string; name?: string }[];
  cc?: { email: string; name?: string }[];
  bcc?: { email: string; name?: string }[];
  replyTo?: { email: string; name?: string };
};

export interface SendResult {
  messageIds: string[];
}

function envelope(context: MailtrapContext, input: Envelope) {
  // A configured sender always wins: the model only picks one when none is set.
  const from = context.defaultFrom() ?? input.from;
  if (!from) {
    throw new Error(
      "No sender: pass `from`, or configure `from` / DEFAULT_FROM_EMAIL."
    );
  }
  return {
    from,
    to: input.to,
    ...(input.cc?.length ? { cc: input.cc } : {}),
    ...(input.bcc?.length ? { bcc: input.bcc } : {}),
    ...(input.replyTo ? { reply_to: input.replyTo } : {}),
  };
}

/**
 * Hides `from` from the model when a sender is configured, so the model
 * doesn't try to pick one. The type stays the same: `from` is optional anyway.
 */
function withSender<T extends z.ZodObject<{ from: typeof senderSchema }>>(
  context: MailtrapContext,
  schema: T
): T {
  return context.defaultFrom()
    ? (schema.omit({ from: true }) as unknown as T)
    : schema;
}

function requireBody(input: { text?: string; html?: string }) {
  if (!input.text && !input.html) {
    throw new Error("Pass a `text` or `html` body (or both).");
  }
}

const sendEmailInput = z.object({ ...envelopeSchema, ...contentSchema });

const sendTemplateEmailInput = z.object({
  ...envelopeSchema,
  ...templateSchema,
});

const sendSandboxEmailInput = z.object({
  ...envelopeSchema,
  subject: contentSchema.subject
    .optional()
    .describe("Subject line. Required unless templateUuid is set."),
  text: contentSchema.text,
  html: contentSchema.html,
  category: contentSchema.category,
  templateUuid: templateSchema.templateUuid
    .optional()
    .describe("UUID of a Mailtrap email template to render instead of subject and body"),
  templateVariables: templateSchema.templateVariables,
});

export type SendEmailTool = Tool<z.infer<typeof sendEmailInput>, SendResult>;
export type SendTemplateEmailTool = Tool<
  z.infer<typeof sendTemplateEmailInput>,
  SendResult
>;
export type SendSandboxEmailTool = Tool<
  z.infer<typeof sendSandboxEmailInput>,
  SendResult
>;

/**
 * Sends an email through Mailtrap Email Sending (transactional stream).
 */
export function sendEmail(
  config: MailtrapToolsConfig | MailtrapContext = {}
): SendEmailTool {
  const context = toContext(config);
  return tool({
    description:
      "Send an email with a subject and a plain-text and/or HTML body through Mailtrap. The email is delivered to real recipients.",
    inputSchema: withSender(context, sendEmailInput),
    execute: async (input): Promise<SendResult> => {
      requireBody(input);
      const mail: Mail = {
        ...envelope(context, input),
        subject: input.subject,
        ...(input.text ? { text: input.text } : {}),
        ...(input.html ? { html: input.html } : {}),
        ...(input.category ? { category: input.category } : {}),
      };
      const response = await context.sending().send(mail);
      return { messageIds: response.message_ids };
    },
  });
}

/**
 * Sends an email rendered from a Mailtrap email template.
 */
export function sendTemplateEmail(
  config: MailtrapToolsConfig | MailtrapContext = {}
): SendTemplateEmailTool {
  const context = toContext(config);
  return tool({
    description:
      "Send an email rendered from a Mailtrap email template. The template sets the subject and body; pass values for its variables. The email is delivered to real recipients.",
    inputSchema: withSender(context, sendTemplateEmailInput),
    execute: async (input): Promise<SendResult> => {
      const mail = {
        ...envelope(context, input),
        template_uuid: input.templateUuid,
        ...(input.templateVariables
          ? { template_variables: input.templateVariables }
          : {}),
      } as Mail;
      const response = await context.sending().send(mail);
      return { messageIds: response.message_ids };
    },
  });
}

/**
 * Sends an email to a Mailtrap Email Sandbox, where it is captured for
 * inspection instead of being delivered.
 */
export function sendSandboxEmail(
  config: MailtrapToolsConfig | MailtrapContext = {}
): SendSandboxEmailTool {
  const context = toContext(config);
  return tool({
    description:
      "Send a test email to the Mailtrap Email Sandbox. Nothing reaches the recipients: the email is captured in the sandbox for inspection. Pass either a subject with a text/HTML body, or a templateUuid.",
    inputSchema: withSender(context, sendSandboxEmailInput),
    execute: async (input): Promise<SendResult> => {
      let mail: Mail;
      if (input.templateUuid) {
        mail = {
          ...envelope(context, input),
          template_uuid: input.templateUuid,
          ...(input.templateVariables
            ? { template_variables: input.templateVariables }
            : {}),
        } as Mail;
      } else {
        if (!input.subject) {
          throw new Error("Pass a `subject` (or a `templateUuid`).");
        }
        requireBody(input);
        mail = {
          ...envelope(context, input),
          subject: input.subject,
          ...(input.text ? { text: input.text } : {}),
          ...(input.html ? { html: input.html } : {}),
          ...(input.category ? { category: input.category } : {}),
        };
      }
      const response = await context.sandbox().send(mail);
      return { messageIds: response.message_ids };
    },
  });
}
