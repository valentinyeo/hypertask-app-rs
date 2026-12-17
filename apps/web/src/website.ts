import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Effect from "effect/Effect";

export class Website extends Cloudflare.Website.Vite<Website>()(
  "Website",
  Effect.succeed({
    assets: {
      htmlHandling: "drop-trailing-slash",
      runWorkerFirst: [
        "/",
        "/growth",
        "/customers",
        "/team/*",
        "/health",
        "/api/*",
      ],
    },
    main: "src/entry.server.ts",
    rootDir: "../web",
    workersDev: false,
  } satisfies Cloudflare.Website.ViteProps)
) {}
