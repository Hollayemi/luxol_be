import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { Logger, ValidationPipe } from "@nestjs/common";
import helmet from "helmet";
import { ResponseInterceptor } from "./common/interceptors/response.interceptor.js";
import { HttpExceptionFilter } from "./common/filters/http-exception.filters.js";
import { AppModule } from "./app.module.js";

async function bootstrap() {
  // rawBody: true keeps the exact bytes Paystack signed, needed for webhook verification.
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    rawBody: true,
  });

  // Behind a reverse proxy (Render, Railway, Nginx...) so req.ip is the real client.
  // Set TRUST_PROXY=0 if the app is exposed directly.
  app.set("trust proxy", Number(process.env.TRUST_PROXY ?? 1));

  app.use(helmet());
  app.setGlobalPrefix("api");

  // const origins = (process.env.CORS_ORIGINS ?? process.env.FRONTEND_URL ?? "https://luxol-market.com")
  //   .split(",")
  //   .map((o) => o.trim())
  //   .filter(Boolean);

  // app.enableCors({
  //   origin: origins,
  //   credentials: true,
  // });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  const logger = new Logger();

  app.useGlobalInterceptors(new ResponseInterceptor());
  app.useGlobalFilters(new HttpExceptionFilter(logger));
  app.enableShutdownHooks();

  await app.listen(process.env.PORT ?? 5001);
}
bootstrap();