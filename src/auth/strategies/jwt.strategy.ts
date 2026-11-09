import { Injectable, UnauthorizedException } from "@nestjs/common";
import { PassportStrategy } from "@nestjs/passport";
import { ExtractJwt, Strategy } from "passport-jwt";
import { DatabaseService } from "../../database/database.service.js";

const ACTIVITY_BUMP_MS = 5 * 60 * 1000;

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(private db: DatabaseService) {
    if (!process.env.JWT_SECRET) {
      throw new Error("JWT_SECRET is not set");
    }
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      secretOrKey: process.env.JWT_SECRET,
      algorithms: ["HS256"],
    });
  }

  async validate(payload: { sub: string; iat?: number; sid?: string }) {
    const user = await this.db.user.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        isActive: true,
        passwordChangedAt: true,
      },
    });
    if (!user || !user.isActive) throw new UnauthorizedException();

    // A password change or reset invalidates every token issued before it.
    if (
      user.passwordChangedAt &&
      payload.iat &&
      payload.iat * 1000 < user.passwordChangedAt.getTime() - 1000
    ) {
      throw new UnauthorizedException("Session expired, please sign in again");
    }

    // Tokens issued at login carry a session id; a revoked session is dead immediately.
    let sessionTokenHash: string | null = null;
    if (payload.sid) {
      const session = await this.db.adminSession.findUnique({
        where: { tokenHash: payload.sid },
      });
      if (!session || session.userId !== user.id || session.revokedAt) {
        throw new UnauthorizedException("Session revoked");
      }
      sessionTokenHash = payload.sid;

      if (Date.now() - session.lastActiveAt.getTime() > ACTIVITY_BUMP_MS) {
        await this.db.adminSession.update({
          where: { id: session.id },
          data: { lastActiveAt: new Date() },
        });
      }
    }

    const { passwordChangedAt, ...safe } = user;
    return { ...safe, sessionTokenHash };
  }
}