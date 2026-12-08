import {
  Body,
  Controller,
  HttpCode,
  HttpException,
  Logger,
  Post,
  UseGuards,
} from "@nestjs/common";
import { SkipThrottle } from "@nestjs/throttler";
import { PaystackService } from "./paystack.service.js";
import { PaystackWebhookGuard } from "./paystack-webhook.guard.js";

@SkipThrottle()
@Controller("webhooks/paystack")
export class PaystackWebhookController {
  private readonly logger = new Logger(PaystackWebhookController.name);

  constructor(private paystack: PaystackService) {}

  @Post()
  @HttpCode(200)
  @UseGuards(PaystackWebhookGuard)
  async handle(@Body() event: any) {
    if (event?.event !== "charge.success") return { received: true };

    const reference = event?.data?.reference;
    if (typeof reference !== "string") return { received: true };

    // Auto-renewals are settled by the billing job itself.
    if (reference.startsWith("REN-")) return { received: true };

    try {
      // Re-verifies with Paystack, checks the amount, and is idempotent. It covers
      // orders, meat-box orders and subscriptions alike.
      await this.paystack.confirmPayment(reference);
    } catch (err) {
      if (err instanceof HttpException) {
        // Unknown reference, amount mismatch, etc: retrying will not help.
        this.logger.warn(`Webhook for ${reference} not applied: ${err.message}`);
      } else {
        // Infrastructure error: let Paystack retry.
        throw err;
      }
    }
    return { received: true };
  }
}