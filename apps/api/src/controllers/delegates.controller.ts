import { Controller, Delete, HttpCode, Param, Post, Req } from "@nestjs/common";
import { DelegatesService } from "../services/delegates.service.ts";
import { OwnIdentity } from "../middlewares/own-identity.guard.ts";
import type { OrbitRequest } from "../middlewares/session.guard.ts";
import { ValidatedBody } from "../middlewares/validated-body.ts";
import type { RequestBody } from "../models/request-schemas.ts";

@Controller("api/delegates")
@OwnIdentity("delegation")
export class DelegatesController {
  constructor(private readonly service: DelegatesService) {}
  @Post("access-requests")
  requestAccess(@Req() request: OrbitRequest, @ValidatedBody("identity") body: RequestBody<"identity">) {
    return this.service.requestImpersonation(request.orbit, body);
  }
  @Post("access-requests/:id")
  @HttpCode(200)
  respondAccess(@Req() request: OrbitRequest, @Param("id") id: string, @ValidatedBody("accept") body: RequestBody<"accept">) {
    return this.service.respondImpersonation(request.orbit, id, body);
  }
  @Delete("access-requests/:id")
  @HttpCode(200)
  cancelAccess(@Req() request: OrbitRequest, @Param("id") id: string) {
    return this.service.cancelImpersonationRequest(request.orbit, id);
  }
  @Post()
  add(@Req() request: OrbitRequest, @ValidatedBody("identity") body: RequestBody<"identity">) {
    return this.service.addDelegate(request.orbit, body);
  }
  @Delete(":id")
  @HttpCode(200)
  remove(@Req() request: OrbitRequest, @Param("id") id: string) {
    return this.service.removeDelegate(request.orbit, id);
  }
  @Post("requests/:id")
  @HttpCode(200)
  respond(@Req() request: OrbitRequest, @Param("id") id: string, @ValidatedBody("accept") body: RequestBody<"accept">) {
    return this.service.respondDelegate(request.orbit, id, body);
  }
  @Delete("requests/:id")
  @HttpCode(200)
  cancel(@Req() request: OrbitRequest, @Param("id") id: string) {
    return this.service.cancelDelegateRequest(request.orbit, id);
  }
}
