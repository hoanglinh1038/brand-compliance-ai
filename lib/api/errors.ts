import { NextResponse } from "next/server";
import { ZodError } from "zod";

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
    this.name = "HttpError";
  }
}

type PostgrestLikeError = { code?: string; message?: string; details?: string };

// Postgres error code → HTTP status. These codes are raised by the RPCs and triggers in 0001_init.sql.
const PG_TO_HTTP: Record<string, number> = {
  "42501": 403, // insufficient_privilege: wrong role, self-review, locked version, audit log edit
  "22023": 409, // invalid_parameter_value: invalid status transition
  "23514": 400, // check_violation: rejection without a comment, ...
  "23505": 409, // unique_violation
  P0002: 404, //   no_data_found
  PGRST116: 404, // PostgREST: .single() found no row
};

function isPostgrestError(e: unknown): e is PostgrestLikeError {
  return typeof e === "object" && e !== null && "code" in e && typeof (e as PostgrestLikeError).code === "string";
}

/** Turns any error into JSON with the right HTTP status; 500s never leak technical details. */
export function toErrorResponse(e: unknown): NextResponse {
  if (e instanceof HttpError) {
    return NextResponse.json({ error: e.message }, { status: e.status });
  }
  if (e instanceof ZodError) {
    return NextResponse.json({ error: "invalid_input", issues: e.issues }, { status: 400 });
  }
  if (isPostgrestError(e) && e.code && PG_TO_HTTP[e.code]) {
    return NextResponse.json({ error: e.message ?? "error" }, { status: PG_TO_HTTP[e.code] });
  }
  console.error("[api] unhandled error", e);
  return NextResponse.json({ error: "internal_error" }, { status: 500 });
}

/** Plain-language error message for the UI (Server Actions). */
export function errorMessage(e: unknown): string {
  if (e instanceof HttpError) {
    return e.status === 403 ? "You do not have permission to do this." : e.message;
  }
  if (e instanceof ZodError) {
    return e.issues[0]?.message ?? "Invalid input.";
  }
  if (isPostgrestError(e)) {
    switch (e.code) {
      case "42501":
        return e.message?.includes("own upload") || e.message?.includes("uploader")
          ? "You uploaded this version, so you cannot review it."
          : "You do not have permission to do this.";
      case "23505":
        return "That already exists (duplicate code or data).";
      case "P0002":
        return e.message?.startsWith("no account") ? "There is no account with this email." : "Not found.";
      case "22023":
        return e.message?.includes("last admin")
          ? "You cannot remove the campaign's last admin."
          : "That action is not allowed in the version's current status.";
      case "23514":
        return "The data does not meet the rules (e.g. a rejection needs a comment, campaign codes use A–Z, 0–9 and hyphens).";
    }
  }
  console.error("[action] unhandled error", e);
  return "Something went wrong. Please try again.";
}

type RouteContext<P> = { params: Promise<P> };

/** Wraps a Route Handler so every error goes through toErrorResponse. */
export function route<P = Record<string, string>>(
  handler: (req: Request, ctx: RouteContext<P>) => Promise<Response>,
) {
  return async (req: Request, ctx: RouteContext<P>) => {
    try {
      return await handler(req, ctx);
    } catch (e) {
      return toErrorResponse(e);
    }
  };
}
