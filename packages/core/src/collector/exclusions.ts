export const FREEMAIL_DOMAINS: ReadonlySet<string> = new Set([
  "aol.com",
  "gmail.com",
  "gmx.de",
  "googlemail.com",
  "hey.com",
  "hotmail.com",
  "icloud.com",
  "live.com",
  "me.com",
  "outlook.com",
  "proton.me",
  "protonmail.com",
  "web.de",
  "yahoo.com",
]);

export interface AccountExclusionFlags {
  readonly comped: boolean;
  readonly internal: boolean;
  readonly test: boolean;
}

export const isExcludedAccount = (account: AccountExclusionFlags): boolean =>
  account.comped || account.internal || account.test;

export const extractCompanyDomain = (email: string | null): string => {
  if (email === null) {
    return "personal";
  }

  const normalized = email.trim().toLowerCase();
  const separator = normalized.lastIndexOf("@");

  if (separator <= 0 || separator === normalized.length - 1) {
    return "personal";
  }

  const domain = normalized.slice(separator + 1);

  if (FREEMAIL_DOMAINS.has(domain)) {
    return "personal";
  }

  return domain;
};
