/** Reject every request that does not carry a valid API key. The key decides the team. */

import { CanActivate, ExecutionContext, Inject, Injectable, UnauthorizedException } from "@nestjs/common";
import type { Request } from "express";

import { AuthError, authenticate, type Principal } from "./auth";
import { UNAUTHORIZED_MESSAGE } from "./messages";
import { RUNTIME } from "./tokens";
import type { Runtime } from "./runtime";

export type AuthedRequest = Request & { principal: Principal };

@Injectable()
export class ApiKeyGuard implements CanActivate {
  constructor(@Inject(RUNTIME) private readonly runtime: Runtime) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<AuthedRequest>();
    const header = request.headers["x-api-key"];
    const raw = Array.isArray(header) ? header[0] : header;
    try {
      request.principal = authenticate(raw, this.runtime.settings);
      return true;
    } catch (error) {
      if (!(error instanceof AuthError)) {
        throw error;
      }
      const path = request.path.replace(/\/+$/, "");
      this.runtime.audit.write({
        team: "anonymous",
        tool: path.startsWith("/mcp") ? "mcp" : path.split("/").pop() || "request",
        query: "",
        outcome: "unauthorized",
      });
      // Missing, unknown, and revoked keys all get this identical reply.
      throw new UnauthorizedException({ detail: UNAUTHORIZED_MESSAGE });
    }
  }
}
