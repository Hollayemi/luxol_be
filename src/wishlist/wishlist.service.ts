import { Injectable, NotFoundException } from "@nestjs/common";
import { DatabaseService } from "../database/database.service.js";
import { PromotionFinderService } from "../promotions/promotion-finder.service.js";
import { serializeProducts } from "../products/serializer/products.serializer.js";
import { AddToWishlistDto } from "./dto/add-to-wishlist.dto.js";

@Injectable()
export class WishlistService {
  constructor(
    private db: DatabaseService,
    private promotionFinder: PromotionFinderService,
  ) {}

  async getWishlist(userId: string) {
    const rows = await this.db.wishlistItem.findMany({
      where: { userId },
      include: {
        product: {
          include: {
            category: { select: { id: true, name: true, slug: true } },
            variants: true,
            _count: { select: { orderItems: true } },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    const productIds = rows.map((r) => r.productId);
    const categoryIds = [...new Set(rows.map((r) => r.product.categoryId))];

    const promotions =
      productIds.length > 0
        ? await this.promotionFinder.findActiveForProducts({
            ids: productIds,
            categoryIds,
          })
        : [];

    const serializedProducts = serializeProducts(
      rows.map((r) => r.product),
      promotions,
    );

    const items = rows.map((row, index) => ({
      id: row.id,
      addedAt: row.createdAt.toISOString(),
      product: serializedProducts[index],
    }));

    return { items, total: items.length };
  }

  async getWishlistIds(userId: string) {
    const rows = await this.db.wishlistItem.findMany({
      where: { userId },
      select: { productId: true },
    });
    return { productIds: rows.map((r) => r.productId) };
  }

  async addToWishlist(userId: string, dto: AddToWishlistDto) {
    const product = await this.db.product.findUnique({
      where: { id: dto.productId },
    });
    if (!product) throw new NotFoundException("Product not found");

    // Idempotent: upsert prevents errors on double-click
    await this.db.wishlistItem.upsert({
      where: {
        userId_productId: { userId, productId: dto.productId },
      },
      update: {},
      create: { userId, productId: dto.productId },
    });

    return { productId: dto.productId };
  }

  async removeFromWishlist(userId: string, productId: string) {
    // Idempotent: deleteMany doesn't throw if it doesn't exist
    await this.db.wishlistItem.deleteMany({
      where: { userId, productId },
    });
    return { productId };
  }
}