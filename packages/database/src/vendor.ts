import type * as Cloudflare from "@alchemy.run/cloudflare";
import { Context, Data } from "effect";

export class DatabaseVendorResource extends Data.TaggedClass("D1")<{
  readonly database: Cloudflare.D1.Database;
}> {}

export class DatabaseVendor extends Context.Service<
  DatabaseVendor,
  DatabaseVendorResource
>()("@hypertask-analytics/database/vendor/DatabaseVendor") {}
