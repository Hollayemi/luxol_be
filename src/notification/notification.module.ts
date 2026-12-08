import { Global, Module } from "@nestjs/common";
import { NotificationsController } from "./notifications.controller.js";
import { NotificationsService } from "./notifications.service.js";
import { EmailBrevoAdapter } from "./channels/email-brevo.adapter.js";
import { SmsTermiiAdapter } from "./channels/sms-termii.adapter.js";
import { WebPushAdapter } from "./channels/webpush.adapter.js";
import { DatabaseService } from "../database/database.service.js";
import { ConfigService } from "@nestjs/config";

@Global()
@Module({
  controllers: [NotificationsController],
  providers: [
    DatabaseService,
    ConfigService,
    NotificationsService,
    EmailBrevoAdapter,
    SmsTermiiAdapter,
    WebPushAdapter,
  ],
  exports: [NotificationsService, EmailBrevoAdapter, SmsTermiiAdapter, WebPushAdapter],
})
export class NotificationModule {}