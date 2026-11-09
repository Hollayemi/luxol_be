import { Module } from "@nestjs/common";
import { RewardsController } from "./rewards.controller.js";
import { RewardsService } from "./rewards.service.js";

@Module({
  controllers: [RewardsController],
  providers: [RewardsService],
  exports: [RewardsService], // Exported so Orders/Services can reward points later
})
export class RewardsModule {}