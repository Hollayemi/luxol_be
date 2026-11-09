import { Body, Controller, Delete, Get, Param, Post, UseGuards } from "@nestjs/common";
import { WishlistService } from "./wishlist.service.js";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard.js";
import { CurrentUser } from "../auth/decorators/current-user.decorator.js";
import { AddToWishlistDto } from "./dto/add-to-wishlist.dto.js";
@UseGuards(JwtAuthGuard)
@Controller("wishlist")
export class WishlistController {
  constructor(private readonly wishlistService: WishlistService) {}

  @Get()
  async getWishlist(@CurrentUser() user: { id: string }) {
    return { message: "OK", data: await this.wishlistService.getWishlist(user.id) };
  }

  @Get("ids")
  async getWishlistIds(@CurrentUser() user: { id: string }) {
    return { message: "OK", data: await this.wishlistService.getWishlistIds(user.id) };
  }

  @Post()
  async addToWishlist(@CurrentUser() user: { id: string }, @Body() dto: AddToWishlistDto) {
    return { message: "Added to wishlist", data: await this.wishlistService.addToWishlist(user.id, dto) };
  }

  @Delete(":productId")
  async removeFromWishlist(@CurrentUser() user: { id: string }, @Param("productId") productId: string) {
    return { message: "Removed from wishlist", data: await this.wishlistService.removeFromWishlist(user.id, productId) };
  }
}