import * as Cloudflare from "@alchemy.run/cloudflare";

export const hypertaskStateStoreName =
  "alchemy-state-store-hypertask-analytics";

export const hypertaskState = (state = Cloudflare.state) =>
  state({ workerName: hypertaskStateStoreName });
