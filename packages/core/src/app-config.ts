import { Config } from "effect";

import { ConfigService } from "./config-service.js";

export class AppConfig extends ConfigService.Service<AppConfig>()(
  "@hypertask-analytics/core/AppConfig",
  {
    accessPolicyAud: Config.String("ACCESS_POLICY_AUD").pipe(
      Config.withDefault("")
    ),
    accessTeamDomain: Config.String("ACCESS_TEAM_DOMAIN").pipe(
      Config.withDefault("")
    ),
    appEnv: Config.Literals(
      ["development", "test", "production"],
      "APP_ENV"
    ).pipe(Config.withDefault("development")),
    rollupPublisherClientId: Config.String("ROLLUP_PUBLISHER_CLIENT_ID").pipe(
      Config.withDefault("")
    ),
    rollupPublisherToken: Config.String("ROLLUP_PUBLISHER_TOKEN").pipe(
      Config.withDefault("")
    ),
  }
) {}
