import { z } from "zod";

export const addressSchema = z.object({
  email: z.string().min(3).describe("Email address"),
  name: z.string().optional().describe("Display name"),
});

/** Most addresses one tool call may put in `to`, `cc` or `bcc` each. */
export const MAX_RECIPIENTS = 50;

export const addressListSchema = z.array(addressSchema).max(MAX_RECIPIENTS);

export const senderSchema = addressSchema
  .optional()
  .describe(
    "Sender. Must be on a domain verified in Mailtrap. Omit to use the default sender."
  );

export const envelopeSchema = {
  from: senderSchema,
  to: addressListSchema.min(1).describe("Recipients"),
  cc: addressListSchema.optional().describe("CC recipients"),
  bcc: addressListSchema.optional().describe("BCC recipients"),
  replyTo: addressSchema.optional().describe("Reply-To address"),
};

export const contentSchema = {
  subject: z.string().min(1).describe("Subject line"),
  text: z.string().optional().describe("Plain-text body"),
  html: z.string().optional().describe("HTML body"),
  category: z
    .string()
    .max(255)
    .optional()
    .describe("Category for grouping in Mailtrap stats, e.g. 'password-reset'"),
};

export const templateSchema = {
  templateUuid: z
    .string()
    .min(1)
    .describe("UUID of the Mailtrap email template"),
  // Not z.record(): its `propertyNames` makes the AI SDK warn with OpenAI models.
  templateVariables: z
    .object({})
    .catchall(z.unknown())
    .optional()
    .describe("Values for the template's variables, keyed by variable name"),
};

export const inboxIdSchema = z
  .number()
  .int()
  .optional()
  .describe(
    "Inbound inbox ID from listInboundInboxes. Omit when the tools are configured for one inbox."
  );

/**
 * Message and thread IDs go into the request path, so anything but ID
 * characters (`/`, `..`, `?`) is refused: it could reach another inbox.
 */
export const ID_PATTERN = /^[A-Za-z0-9_-]+$/;

export function idSchema(description: string) {
  return z.string().regex(ID_PATTERN, "Not a valid ID").describe(description);
}

export const cursorSchema = z
  .string()
  .optional()
  .describe("nextCursor from the previous page; omit for the first page");
