import type { Html } from "effect/ui/html";

type ShellHtml<Msg> = Html.H<Msg>;

const primaryLinks = [
  { href: "/", label: "Overview" },
  { href: "/growth", label: "Growth" },
  { href: "/customers", label: "Customers" },
  { href: "/health", label: "Health" },
] as const;

const externalLinks = [
  { href: "https://eu.posthog.com/", label: "PostHog" },
  { href: "https://dashboard.stripe.com/", label: "Stripe" },
  { href: "https://app.hypertask.ai/project?id=15", label: "Board 15" },
] as const;

const isActiveRoute = (activePath: string, href: string) => {
  if (href === "/") {
    return activePath === "/";
  }

  if (href === "/customers" && activePath.startsWith("/team/")) {
    return true;
  }

  return activePath === href || activePath.startsWith(`${href}/`);
};

const primaryLinkClass = (active: boolean) =>
  active
    ? "font-bold text-foreground"
    : "text-muted-foreground hover:text-foreground";

const primaryNavItem = <Msg>(
  h: ShellHtml<Msg>,
  activePath: string,
  href: string,
  label: string
) => {
  const active = isActiveRoute(activePath, href);

  const link = h.a
    .attrs({
      class: `rounded-[4px] no-underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${primaryLinkClass(active)}`,
      href,
    })
    .children(label);

  return h.li
    .key(href)
    .children(active ? link.attr("aria-current", "page") : link);
};

const externalNavItem = <Msg>(h: ShellHtml<Msg>, href: string, label: string) =>
  h.li.key(href).children(
    h.a
      .attrs({
        class:
          "rounded-[4px] text-muted-foreground no-underline hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
        href,
        rel: "noopener noreferrer",
        target: "_blank",
      })
      .children(label)
  );

export const renderShellHeader = <Msg>(h: ShellHtml<Msg>, activePath: string) =>
  h.header.class("mx-auto mb-small w-[calc(100%-2rem)] max-w-[80ch]").children(
    h.nav
      .attrs({
        "aria-label": "Primary navigation",
        class:
          "flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-2",
      })
      .children(
        h.a
          .attrs({
            class: "font-bold text-foreground no-underline",
            href: "/",
          })
          .children("Hypertask Analytics"),
        h.div
          .class("flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1")
          .children(
            h.ul
              .class(
                "m-0 flex list-none flex-wrap items-center gap-x-4 gap-y-1 p-0 text-[0.875rem]"
              )
              .children(
                ...primaryLinks.map(({ href, label }) =>
                  primaryNavItem(h, activePath, href, label)
                )
              ),
            h.ul
              .class(
                "m-0 flex list-none flex-wrap items-center gap-x-3 gap-y-1 p-0 text-[0.75rem]"
              )
              .children(
                ...externalLinks.map(({ href, label }) =>
                  externalNavItem(h, href, label)
                )
              )
          )
      )
  );
