import { Controller, HttpCode, Post, Req, UseGuards } from "@nestjs/common";
import { AuthService } from "../services/auth.service.ts";
import { SessionGuard } from "../middlewares/session.guard.ts";
import { OwnIdentity } from "../middlewares/own-identity.guard.ts";
import type { OrbitRequest } from "../middlewares/session.guard.ts";
import { ValidatedBody } from "../middlewares/validated-body.ts";
import type { RequestBody } from "../models/request-schemas.ts";

@Controller("api")
export class AuthController {
  constructor(private readonly service: AuthService) {}
  @Post("login")
  @HttpCode(200)
  login(@ValidatedBody("login") body: RequestBody<"login">) {
    return this.service.login(body);
  }
  @Post("signup")
  @HttpCode(201)
  signup(@ValidatedBody("signup") body: RequestBody<"signup">) {
    return this.service.signup(body);
  }
  @Post("logout")
  @HttpCode(200)
  @UseGuards(SessionGuard)
  logout(@Req() request: OrbitRequest) {
    return this.service.logout(request.orbit);
  }
  @Post("impersonate")
  @HttpCode(200)
  @OwnIdentity("switch")
  impersonate(@Req() request: OrbitRequest, @ValidatedBody("impersonate") body: RequestBody<"impersonate">) {
    return this.service.impersonate(request.orbit, body);
  }
}
