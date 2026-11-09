import { Module } from "@nestjs/common";
import { WishlistController } from "./wishlist.controller.js";
import { WishlistService } from "./wishlist.service.js";
import { PromotionsModule } from "../promotions/promotion.module.js";
import { PromotionFinderService } from "../promotions/promotion-finder.service.js";

@Module({
  imports: [PromotionsModule],
  controllers: [WishlistController],
  providers: [WishlistService, PromotionFinderService],
})
export class WishlistModule {}