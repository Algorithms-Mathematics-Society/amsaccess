// Type-only shim, no longer needed. Next 15 removed `NextRequest.ip`, at
// runtime it is always undefined, and nothing in src/ reads it any more. The
// address of a visitor comes from getClientIp in src/lib/server/request.ts.
import "next/server";

declare module "next/server" {
  interface NextRequest {
    readonly ip?: string;
  }
}
