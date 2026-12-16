import {
  MailtrapContext,
  type MailtrapToolsConfig,
  toContext,
} from "./config";
import {
  getInboundMessage,
  getInboundThread,
  listInboundInboxes,
  listInboundMessages,
  listInboundThreads,
  replyToInboundMessage,
} from "./inbound";
import { sendEmail, sendSandboxEmail, sendTemplateEmail } from "./send";

export type {
  MailtrapAddress,
  MailtrapContext,
  MailtrapToolsConfig,
} from "./config";
export type {
  SendEmailTool,
  SendResult,
  SendSandboxEmailTool,
  SendTemplateEmailTool,
} from "./send";
export type {
  GetInboundMessageTool,
  GetInboundThreadTool,
  ListInboundInboxesTool,
  ListInboundMessagesTool,
  ListInboundThreadsTool,
  ReplyToInboundMessageTool,
  InboundAttachment,
  InboundInbox,
  InboundMessage,
  InboundMessageSummary,
  InboundPage,
  InboundThread,
  InboundThreadMessage,
  InboundThreadSummary,
} from "./inbound";
export {
  getInboundMessage,
  getInboundThread,
  listInboundInboxes,
  listInboundMessages,
  listInboundThreads,
  replyToInboundMessage,
  sendEmail,
  sendSandboxEmail,
  sendTemplateEmail,
};

/**
 * All Mailtrap tools, sharing one configuration and one API client.
 * Pick a subset with object destructuring, or use `mailtrapSendingTools` /
 * `mailtrapInboundTools`.
 */
export function mailtrapTools(config: MailtrapToolsConfig = {}) {
  const context = new MailtrapContext(config);
  return {
    ...mailtrapSendingTools(context),
    ...mailtrapInboundTools(context),
  };
}

/** `sendEmail`, `sendTemplateEmail` and `sendSandboxEmail`. */
export function mailtrapSendingTools(
  config: MailtrapToolsConfig | MailtrapContext = {}
) {
  const context = toContext(config);
  return {
    sendEmail: sendEmail(context),
    sendTemplateEmail: sendTemplateEmail(context),
    sendSandboxEmail: sendSandboxEmail(context),
  };
}

/**
 * The Inbound tools. With `inboxId` configured, `listInboundInboxes` is left
 * out and the other tools are limited to that inbox.
 */
export function mailtrapInboundTools(
  config: MailtrapToolsConfig | MailtrapContext = {}
) {
  const context = toContext(config);
  return {
    ...(context.config.inboxId === undefined
      ? { listInboundInboxes: listInboundInboxes(context) }
      : {}),
    listInboundThreads: listInboundThreads(context),
    listInboundMessages: listInboundMessages(context),
    getInboundThread: getInboundThread(context),
    getInboundMessage: getInboundMessage(context),
    replyToInboundMessage: replyToInboundMessage(context),
  };
}
