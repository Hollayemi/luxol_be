import { Controller, Delete, Get, Param, Post, Query, UseGuards } from "@nestjs/common";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard.js";
import { RewardsService } from "./rewards.service.js";
import { CurrentUser } from "../auth/decorators/current-user.decorator.js";
import { ListActivitiesDto } from "./dto/list-activities.dto.js";

@UseGuards(JwtAuthGuard)
@Controller("rewards")
export class RewardsController {
  constructor(private readonly rewardsService: RewardsService) {}

  @Get("balance")
  async getBalance(@CurrentUser() user: { id: string }) {
    return { message: "OK", data: await this.rewardsService.getBalance(user.id) };
  }

  @Get("coupons")
  async getCoupons(@CurrentUser() user: { id: string }) {
    return { message: "OK", data: await this.rewardsService.getCoupons(user.id) };
  }

  @Get("store")
  async getStore() {
    return { message: "OK", data: await this.rewardsService.getStore() };
  }

  @Post("store/:id/redeem")
  async redeem(@CurrentUser() user: { id: string }, @Param("id") rewardId: string) {
    return { message: "Redeemed successfully", data: await this.rewardsService.redeem(user.id, rewardId) };
  }

  @Get("activities")
  async getActivities(@CurrentUser() user: { id: string }, @Query() dto: ListActivitiesDto) {
    return { message: "OK", data: await this.rewardsService.getActivities(user.id, dto) };
  }

  @Delete("activities")
  async clearActivities(@CurrentUser() user: { id: string }) {
    return { message: "History cleared", data: await this.rewardsService.clearActivities(user.id) };
  }
}