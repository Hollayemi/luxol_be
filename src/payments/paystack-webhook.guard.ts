import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { createHmac, timingSafeEqual } from "crypto";

@Injectable()
export class PaystackWebhookGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest();
    const signature = req.headers["x-paystack-signature"];
    if (!signature || typeof signature !== "string") {
      throw new UnauthorizedException("Missing Paystack signature");
    }

    // An empty key would let anyone compute a valid signature, so refuse to run without one.
    const secret = process.env.PAYSTACK_SECRET_KEY;
    if (!secret) throw new UnauthorizedException("Webhook not configured");

    // Must be the exact bytes Paystack signed (NestFactory rawBody: true in main.ts).
    const raw: Buffer | undefined = req.rawBody;
    if (!Buffer.isBuffer(raw)) throw new UnauthorizedException("Missing raw body");

    const hash = createHmac("sha512", secret).update(raw).digest("hex");

    const a = Buffer.from(hash, "utf8");
    const b = Buffer.from(signature, "utf8");
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      throw new UnauthorizedException("Invalid Paystack signature");
    }
    return true;
  }
}