import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { createObserveModule } from '@nestjs/observe';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { APP_GUARD } from '@nestjs/core';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { DatabaseModule } from './database/database.module.js';
import { AuthModule } from './auth/auth.module.js';
import { CategoriesModule } from './categories/categories.module.js';
import { ProductsModule } from './products/products.module.js';
import { CloudinaryModule } from './cloudinary/cloudinary.module.js';
import { CloudinaryController } from './cloudinary/cloudinary.controller.js';
import { UsersModule } from './users/users.module.js';
import { CartModule } from './cart/cart.module.js';
import { PromotionsModule } from './promotions/promotion.module.js';
import { OrdersModule } from './orders/orders.module.js';
import { PaymentsModule } from './payments/payments.module.js';
import { MembershipModule } from './membership/membership.module.js';
import { DeliveriesModule } from './deliveries/deliveries.module.js';
import { OverviewModule } from './overview/overview.module.js';
import { SettingsModule } from './settings/settings.module.js';
import { NotificationModule } from './notification/notification.module.js';
import { MeatBoxModule } from './meat-box/meat-box.module.js';
import { WishlistModule } from './wishlist/wishlist.module.js';
import { RewardsModule } from './rewards/rewards.module.js';

export const { ObserveModule, ObserveInstrument } = createObserveModule();

@Module({
  imports: [
    ConfigModule.forRoot({ envFilePath: '.env', isGlobal: true }),
    ScheduleModule.forRoot(),
    // Global default: 100 requests / minute / IP. Auth routes are tightened with @Throttle().
    ThrottlerModule.forRoot([{ name: 'default', ttl: 60_000, limit: 100 }]),
    DatabaseModule,
    AuthModule,
    CategoriesModule,
    ProductsModule,
    CloudinaryModule,
    UsersModule,
    CartModule,
    PromotionsModule,
    OrdersModule,
    PaymentsModule,
    MembershipModule,
    DeliveriesModule,
    OverviewModule,
    SettingsModule,
    NotificationModule,
    MeatBoxModule,
    WishlistModule,
    RewardsModule,
  ],
  controllers: [AppController, CloudinaryController],
  providers: [AppService, { provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}