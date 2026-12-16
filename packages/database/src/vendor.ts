import type * as Cloudflare from "@alchemy.run/cloudflare";
import { Context } from "effect";

export interface DatabaseVendorResource {
  readonly _tag: "D1";
  readonly database: Cloudflare.D1.Database;
}

export class DatabaseVendor extends Context.Service<
  DatabaseVendor,
  DatabaseVendorResource
>()("@hypertask-analytics/database/vendor/DatabaseVendor") {}
