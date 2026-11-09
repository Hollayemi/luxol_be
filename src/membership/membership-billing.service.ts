import { Injectable, Logger } from "@nestjs/common";
import { Cron, CronExpression } from "@nestjs/schedule";
import { Prisma } from "../generated/prisma/client.js";
import { DatabaseService } from "../database/database.service.js";
import { PaystackService } from "../payments/paystack.service.js";
import { NotificationsService } from "../notification/notifications.service.js";
import { nextBillingAfter } from "./billing-period.util.js";

/** Total tries per billing cycle. The notification copy says "retry once more". */
export const MAX_BILLING_ATTEMPTS = 2;
export const RETRY_DELAY_HOURS = 24;
/** Max subscriptions charged per run; the rest are picked up next hour. */
const MAX_PER_RUN = 200;
/** A PENDING renewal payment older than this is reconciled with Paystack. */
const STALE_PENDING_MINUTES = 10;

type DueSubscription = Prisma.SubscriptionGetPayload<{
  include: { plan: true; user: { select: { id: true; name: true; email: true } } };
}>;

@Injectable()
export class MembershipBillingService {
  private readonly logger = new Logger(MembershipBillingService.name);
  private running = false;

  constructor(
    private db: DatabaseService,
    private paystack: PaystackService,
    private notifications: NotificationsService,
  ) {}

  @Cron(CronExpression.EVERY_HOUR, {
    name: "membership-billing",
    timeZone: "Africa/Lagos",
  })
  async handleCron() {
    if (this.running) {
      this.logger.warn("Previous billing run still in progress, skipping");
      return;
    }
    this.running = true;
    try {
      await this.runDueBilling();
    } catch (err: any) {
      this.logger.error(`Billing run crashed: ${err?.message ?? err}`, err?.stack);
    } finally {
      this.running = false;
    }
  }

  /** Exposed so it can be triggered manually (admin endpoint or tests). */
  async runDueBilling(now = new Date()) {
    const due = await this.db.subscription.findMany({
      where: {
        status: { in: ["ACTIVE", "PAST_DUE"] },
        nextBillingAt: { lte: now },
      },
      include: {
        plan: true,
        user: { select: { id: true, name: true, email: true } },
      },
      orderBy: { nextBillingAt: "asc" },
      take: MAX_PER_RUN,
    });

    if (due.length === 0) return { processed: 0 };
    this.logger.log(`Billing ${due.length} due subscription(s)`);

    for (const sub of due) {
      try {
        await this.processSubscription(sub, now);
      } catch (err: any) {
        // One bad subscription must never stop the rest of the run.
        this.logger.error(
          `Billing failed unexpectedly for subscription ${sub.id}: ${err?.message ?? err}`,
          err?.stack,
        );
      }
    }
    return { processed: due.length };
  }

  // ─── One subscription ───────────────────────────────────────

  private async processSubscription(sub: DueSubscription, now: Date) {
    const dueAt = sub.nextBillingAt!;
    const attempt = sub.billingAttempts + 1;
    // Deterministic per (subscription, due date, attempt). Payment.providerRef is
    // unique, so two overlapping runs can never both charge the same cycle.
    const reference = `REN-${sub.id}-${dueAt.getTime()}-${attempt}`;
    const amount = new Prisma.Decimal(Number(sub.plan.price));
    const amountKobo = Math.round(Number(sub.plan.price) * 100);

    let payment;
    try {
      payment = await this.db.payment.create({
        data: {
          userId: sub.userId,
          subscriptionId: sub.id,
          provider: "PAYSTACK",
          providerRef: reference,
          amount,
          currency: "NGN",
          status: "PENDING",
          attemptNumber: attempt,
          metadata: { kind: "RENEWAL", subscriptionId: sub.id, planId: sub.planId },
        },
      });
    } catch (err: any) {
      if (err?.code === "P2002") {
        // Already claimed by a previous or concurrent run: reconcile, don't recharge.
        const existing = await this.db.payment.findUnique({
          where: { providerRef: reference },
        });
        if (existing?.status === "PENDING") {
          await this.reconcilePending(sub, existing, now);
        }
        return;
      }
      throw err;
    }

    if (!sub.authorizationCode || !sub.authorizationReusable) {
      await this.markPaymentFailed(payment.id, "No reusable card on file");
      await this.handleFailure(sub, attempt, now, "No reusable card on file");
      return;
    }

    let charge;
    try {
      charge = await this.paystack.chargeAuthorization({
        email: sub.user.email,
        amountKobo,
        authorizationCode: sub.authorizationCode,
        reference,
        metadata: { kind: "RENEWAL", subscriptionId: sub.id, userId: sub.userId },
      });
    } catch (err: any) {
      const status = err?.response?.status;
      if (status && status >= 400 && status < 500) {
        // Paystack rejected the request outright: nothing was charged.
        const reason = err.response?.data?.message ?? "Charge rejected";
        await this.markPaymentFailed(payment.id, reason);
        await this.handleFailure(sub, attempt, now, reason);
      } else {
        // Timeout / network / 5xx: outcome unknown. Leave the payment PENDING;
        // the next run finds it by reference and verifies with Paystack.
        this.logger.warn(
          `Charge outcome unknown for ${reference}: ${err?.message ?? err}`,
        );
      }
      return;
    }

    if (charge.status === "success") {
      if (charge.amountKobo !== amountKobo) {
        this.logger.error(
          `Amount mismatch on ${reference}: expected ${amountKobo}, got ${charge.amountKobo}`,
        );
      }
      await this.settleSuccess(sub, payment.id, dueAt, {
        paidAt: charge.paidAt,
        channel: charge.channel,
        authorization: charge.raw?.authorization,
      });
      return;
    }

    if (charge.status === "failed" || charge.status === "abandoned") {
      const reason = charge.gatewayResponse || "Card was declined";
      await this.markPaymentFailed(payment.id, reason);
      await this.handleFailure(sub, attempt, now, reason);
      return;
    }

    // "pending", "ongoing", "send_pin", ... : not final. Reconcile on a later run.
    this.logger.warn(`Charge ${reference} is ${charge.status}, will reconcile later`);
  }

  // ─── Outcomes ───────────────────────────────────────────────

  private async settleSuccess(
    sub: DueSubscription,
    paymentId: string,
    dueAt: Date,
    info: { paidAt: string | null; channel: string; authorization?: any },
  ) {
    const paidAt = info.paidAt ? new Date(info.paidAt) : new Date();
    const nextBillingAt = nextBillingAfter(dueAt, sub.plan.interval, paidAt);

    const settled = await this.db.$transaction(async (tx) => {
      // Atomic claim so a reconcile pass and the charge path can never both apply it.
      const claimed = await tx.payment.updateMany({
        where: { id: paymentId, status: { not: "SUCCESS" } },
        data: {
          status: "SUCCESS",
          paidAt,
          channel: info.channel,
          failureReason: null,
        },
      });
      if (claimed.count === 0) return false;

      await tx.subscription.update({
        where: { id: sub.id },
        data: {
          status: "ACTIVE",
          lastBilledAt: paidAt,
          nextBillingAt,
          billingAttempts: 0,
          lastBillingError: null,
        },
      });
      return true;
    });
    if (!settled) return;

    this.logger.log(`Renewed subscription ${sub.id}, next billing ${nextBillingAt.toISOString()}`);

    await this.safeNotify(() =>
      this.notifications.notifyTemplate("MEMBERSHIP_RENEWED", {
        userId: sub.userId,
        subscriptionId: sub.id,
        context: {
          firstName: this.firstName(sub.user.name),
          planName: sub.plan.name,
          nextBillingAt: this.formatDate(nextBillingAt),
          subscriptionUrl: this.subscriptionUrl(),
        },
      }),
    );
  }

  private async handleFailure(
    sub: DueSubscription,
    attempt: number,
    now: Date,
    reason: string,
  ) {
    if (attempt < MAX_BILLING_ATTEMPTS) {
      const retryAt = new Date(now.getTime() + RETRY_DELAY_HOURS * 3_600_000);
      await this.db.subscription.update({
        where: { id: sub.id },
        data: {
          status: "PAST_DUE",
          billingAttempts: attempt,
          nextBillingAt: retryAt,
          lastBillingError: reason,
        },
      });

      await this.safeNotify(() =>
        this.notifications.notifyTemplate("MEMBERSHIP_PAYMENT_FAILED", {
          userId: sub.userId,
          subscriptionId: sub.id,
          context: {
            firstName: this.firstName(sub.user.name),
            planName: sub.plan.name,
            amount: Number(sub.plan.price),
            updatePaymentUrl: this.subscriptionUrl(),
          },
        }),
      );
      return;
    }

    // Out of retries: pause. nextBillingAt stays in the past, so the customer
    // must settle the overdue cycle (pay-now) to come back.
    await this.db.subscription.update({
      where: { id: sub.id },
      data: {
        status: "PAUSED",
        pausedAt: now,
        nextDeliveryAt: null,
        billingAttempts: attempt,
        lastBillingError: reason,
      },
    });

    await this.safeNotify(() =>
      this.notifications.notifyTemplate("MEMBERSHIP_PAUSED", {
        userId: sub.userId,
        subscriptionId: sub.id,
        context: {
          firstName: this.firstName(sub.user.name),
          planName: sub.plan.name,
          subscriptionUrl: this.subscriptionUrl(),
        },
      }),
    );
  }

  private async markPaymentFailed(paymentId: string, reason: string) {
    await this.db.payment.update({
      where: { id: paymentId },
      data: { status: "FAILED", failureReason: reason },
    });
  }

  // ─── Reconciling charges whose outcome we never saw ─────────

  private async reconcilePending(
    sub: DueSubscription,
    payment: { id: string; providerRef: string; attemptNumber: number; createdAt: Date },
    now: Date,
  ) {
    const ageMin = (now.getTime() - payment.createdAt.getTime()) / 60_000;
    if (ageMin < STALE_PENDING_MINUTES) return;

    try {
      const v = await this.paystack.verify(payment.providerRef);
      if (v.status === "success") {
        await this.settleSuccess(sub, payment.id, sub.nextBillingAt!, {
          paidAt: v.paidAt,
          channel: v.channel,
          authorization: v.raw?.authorization,
        });
      } else if (v.status === "failed" || v.status === "abandoned") {
        const reason = v.raw?.gateway_response ?? "Charge failed";
        await this.markPaymentFailed(payment.id, reason);
        await this.handleFailure(sub, payment.attemptNumber, now, reason);
      }
      // pending / ongoing: leave for the next run
    } catch (err: any) {
      const status = err?.response?.status;
      if (status && status >= 400 && status < 500) {
        // Paystack has no such transaction: the charge never went through.
        await this.markPaymentFailed(payment.id, "Charge never reached Paystack");
        await this.handleFailure(sub, payment.attemptNumber, now, "Charge never reached Paystack");
      } else {
        this.logger.warn(`Could not verify ${payment.providerRef}: ${err?.message ?? err}`);
      }
    }
  }

  // ─── Helpers ────────────────────────────────────────────────

  private async safeNotify(fn: () => Promise<unknown>) {
    try {
      await fn();
    } catch (err: any) {
      this.logger.warn(`Notification failed: ${err?.message ?? err}`);
    }
  }

  private firstName(name: string) {
    return name?.split(" ")[0] || "there";
  }

  private formatDate(d: Date) {
    return d.toLocaleDateString("en-NG", {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "Africa/Lagos",
    });
  }

  private subscriptionUrl() {
    return `${process.env.FRONTEND_URL ?? "http://localhost:3000"}/subscription`;
  }
}