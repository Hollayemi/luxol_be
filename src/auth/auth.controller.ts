import { Body, Controller, Get, Post, Redirect, Req, Res, UseGuards } from "@nestjs/common";
import type { Request, Response } from "express";
import { Throttle } from "@nestjs/throttler";

import { ForgotPasswordDto, GoogleDto, LoginDto, RegisterDto, ResetPasswordDto } from "./dto/register.dto.js";
import { JwtAuthGuard } from "./guards/jwt-auth.guard.js";
import { CurrentUser } from "./decorators/current-user.decorator.js";
import { AuthService } from "./auth.service.js";

@Controller("auth")
export class AuthController {
  constructor(private auth: AuthService) { }

  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post("register")
  register(@Body() dto: RegisterDto) {
    return this.auth.register(dto);
  }

  @Throttle({ default: { limit: 8, ttl: 60_000 } })
  @Post("login")
  login(@Body() dto: LoginDto, @Req() req: Request) {
    const userAgent = req.get("user-agent") ?? undefined;
    // req.ip honours Express "trust proxy"; the raw X-Forwarded-For header is client-controlled.
    return this.auth.login(dto, userAgent, req.ip);
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post("google")
  google(@Body() dto: GoogleDto) {
    return this.auth.loginWithGoogle(dto.idToken);
  }

  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  @Post("forgot-password")
  forgot(@Body() dto: ForgotPasswordDto) {
    return this.auth.forgotPassword(dto.email);
  }

  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post("reset-password")
  reset(@Body() dto: ResetPasswordDto) {
    return this.auth.resetPassword(dto.token, dto.password);
  }

  @Get("verify-email")
  async verify(@Req() req: Request, @Res() res: Response) {
    const frontend = process.env.FRONTEND_URL || "http://localhost:3000";
    const token = typeof req.query.token === "string" ? req.query.token : "";
    try {
      await this.auth.verifyEmail(token);
      return res.redirect(302, `${frontend}/login?verified=1`);
    } catch {
      return res.redirect(302, `${frontend}/login?verified=0`);
    }
  }

  @UseGuards(JwtAuthGuard)
  @Get("me")
  me(@CurrentUser() user: { id: string }) {
    return this.auth.me(user.id);
  }
}