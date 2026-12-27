import emailService from "./email.service.js";
import {
  buildOrderCancelledEmail,
  buildOrderConfirmationEmail,
  buildOrderDeliveredEmail,
  buildOrderShippedEmail,
  buildReturnRejectedEmail,
  buildReturnRefundedEmail,
  buildReturnRequestedEmail,
} from "./customer-email.templates.js";

// Customer email service functions render a template and hand it to the
// shared SMTP transport. Delivery failures bubble up to the notification
// service, which records them in the outbox and logs without failing the
// originating business flow.

const sendCustomerEmail = async ({ to, template }) => {
  const recipient = String(to || "").trim();

  if (!recipient) return null;

  await emailService.sendTransactionalEmail({
    to: recipient,
    subject: template.subject,
    text: template.text,
    html: template.html,
  });

  return true;
};

const sendOrderConfirmationEmail = async ({
  to,
  customerName,
  order,
  orderUrl = null,
}) =>
  sendCustomerEmail({
    to,
    template: buildOrderConfirmationEmail({
      customerName,
      order,
      orderUrl,
    }),
  });

const sendOrderShippedEmail = async ({
  to,
  customerName,
  order,
  items = [],
  orderUrl = null,
}) =>
  sendCustomerEmail({
    to,
    template: buildOrderShippedEmail({
      customerName,
      order,
      items,
      orderUrl,
    }),
  });

const sendOrderDeliveredEmail = async ({
  to,
  customerName,
  order,
  items = [],
  orderUrl = null,
}) =>
  sendCustomerEmail({
    to,
    template: buildOrderDeliveredEmail({
      customerName,
      order,
      items,
      orderUrl,
    }),
  });

const sendOrderCancelledEmail = async ({
  to,
  customerName,
  order,
  items = [],
  reason = "",
  wholeOrder = false,
  orderUrl = null,
}) =>
  sendCustomerEmail({
    to,
    template: buildOrderCancelledEmail({
      customerName,
      order,
      items,
      reason,
      wholeOrder,
      orderUrl,
    }),
  });

const sendReturnRequestedEmail = async ({
  to,
  customerName,
  request,
  orderUrl = null,
}) =>
  sendCustomerEmail({
    to,
    template: buildReturnRequestedEmail({
      customerName,
      request,
      orderUrl,
    }),
  });

const sendReturnRejectedEmail = async ({
  to,
  customerName,
  request,
  orderUrl = null,
}) =>
  sendCustomerEmail({
    to,
    template: buildReturnRejectedEmail({
      customerName,
      request,
      orderUrl,
    }),
  });

const sendReturnRefundedEmail = async ({
  to,
  customerName,
  request,
  orderUrl = null,
}) =>
  sendCustomerEmail({
    to,
    template: buildReturnRefundedEmail({
      customerName,
      request,
      orderUrl,
    }),
  });

const customerEmailService = {
  sendOrderCancelledEmail,
  sendOrderConfirmationEmail,
  sendOrderDeliveredEmail,
  sendOrderShippedEmail,
  sendReturnRejectedEmail,
  sendReturnRefundedEmail,
  sendReturnRequestedEmail,
};

export default customerEmailService;
