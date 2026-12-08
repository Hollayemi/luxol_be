import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { randomBytes } from "crypto";
import { addMinutes, addHours, addDays, addWeeks, addMonths } from "date-fns";
import { DatabaseService } from "../database/database.service.js";
import { ListActivitiesDto } from "./dto/list-activities.dto.js";

@Injectable()
export class RewardsService {
  constructor(private db: DatabaseService
  ) {}

  // ─── Balance ────────────────────────────────────────────────

  async getBalance(userId: string) {
    const user = await this.db.user.findUnique({
      where: { id: userId },
      select: { loyaltyPoints: true },
    });
    if (!user) throw new NotFoundException("User not found");
    return { points: user.loyaltyPoints };
  }

  // ─── Coupons ────────────────────────────────────────────────

  async getCoupons(userId: string) {
    const coupons = await this.db.rewardCoupon.findMany({
      where: {
        userId,
        usedAt: null,
        expiresAt: { gt: new Date() },
      },
      orderBy: { expiresAt: "asc" }, // Soonest to expire first
    });

    return {
      items: coupons.map((c) => ({
        id: c.id,
        code: c.code,
        discountType: c.discountType.toLowerCase(),
        discountValue: Number(c.discountValue),
        minOrderAmount: c.minOrderAmount ? Number(c.minOrderAmount) : null,
        expiresAt: c.expiresAt.toISOString(),
      })),
    };
  }

  // ─── Store ──────────────────────────────────────────────────

  async getStore() {
    const items = await this.db.rewardStoreItem.findMany({
      where: { isActive: true },
      orderBy: { pointsCost: "asc" },
    });

    return {
      items: items.map((i) => ({
        id: i.id,
        title: i.title,
        description: i.description,
        pointsCost: i.pointsCost,
        discountType: i.discountType.toLowerCase(),
        discountValue: Number(i.discountValue),
        minOrderAmount: i.minOrderAmount ? Number(i.minOrderAmount) : null,
        validity: {
          amount: i.validityAmount,
          unit: i.validityUnit.toLowerCase(),
        },
        isNew: i.isNew,
      })),
    };
  }

  // ─── Redeem ─────────────────────────────────────────────────

  async redeem(userId: string, rewardId: string) {
    const reward = await this.db.rewardStoreItem.findUnique({
      where: { id: rewardId, isActive: true },
    });
    if (!reward) throw new NotFoundException("Reward not found or inactive");

    return this.db.$transaction(async (tx) => {
      const user = await tx.user.findUnique({ where: { id: userId } });
      if (!user) throw new NotFoundException("User not found");

      if (user.loyaltyPoints < reward.pointsCost) {
        throw new BadRequestException("Insufficient points");
      }

      // 1. Deduct points
      const updatedUser = await tx.user.update({
        where: { id: userId },
        data: { loyaltyPoints: { decrement: reward.pointsCost } },
      });

      // 2. Calculate Expiry
      let expiresAt = new Date();
      const amount = reward.validityAmount;
      switch (reward.validityUnit.toUpperCase()) {
        case "MINUTE": expiresAt = addMinutes(expiresAt, amount); break;
        case "HOUR": expiresAt = addHours(expiresAt, amount); break;
        case "DAY": expiresAt = addDays(expiresAt, amount); break;
        case "WEEK": expiresAt = addWeeks(expiresAt, amount); break;
        case "MONTH": expiresAt = addMonths(expiresAt, amount); break;
      }

      // 3. Create Coupon
      const code = `RW-${randomBytes(4).toString("hex").toUpperCase()}`;
      const coupon = await tx.rewardCoupon.create({
        data: {
          userId,
          code,
          discountType: reward.discountType,
          discountValue: reward.discountValue,
          minOrderAmount: reward.minOrderAmount,
          expiresAt,
        },
      });

      // 4. Log Activity
      await tx.rewardPointActivity.create({
        data: {
          userId,
          points: -reward.pointsCost,
          description: `Redeemed ${reward.title}`,
        },
      });

      return {
        coupon: {
          id: coupon.id,
          code: coupon.code,
          discountType: coupon.discountType.toLowerCase(),
          discountValue: Number(coupon.discountValue),
          minOrderAmount: coupon.minOrderAmount ? Number(coupon.minOrderAmount) : null,
          expiresAt: coupon.expiresAt.toISOString(),
        },
        points: updatedUser.loyaltyPoints,
      };
    });
  }

  // ─── Activities ─────────────────────────────────────────────

  async getActivities(userId: string, dto: ListActivitiesDto) {
    const page = dto.page ?? 1;
    const perPage = dto.perPage ?? 20;
    const skip = (page - 1) * perPage;

    const [total, rows] = await Promise.all([
      this.db.rewardPointActivity.count({ where: { userId } }),
      this.db.rewardPointActivity.findMany({
        where: { userId },
        orderBy: { createdAt: "desc" },
        skip,
        take: perPage,
      }),
    ]);

    return {
      items: rows.map((r) => ({
        id: r.id,
        points: r.points,
        description: r.description,
        createdAt: r.createdAt.toISOString(),
      })),
      total,
      totalPages: Math.max(1, Math.ceil(total / perPage)),
      page,
    };
  }

  async clearActivities(userId: string) {
    // Hide history by deleting ledger entries.
    // Note: If you need a permanent audit trail, add an `isHidden` Boolean to RewardPointActivity 
    // and update this to `data: { isHidden: true }`.
    await this.db.rewardPointActivity.deleteMany({ where: { userId } });
    return { cleared: true };
  }
}