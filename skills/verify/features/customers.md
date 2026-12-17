# Customers & Margin and Customer Detail

## Sub-features

- Customers screen at `/customers` with the heading Customers & Margin.
- Segment filter from the `segment` query param: `all`, `paying`, `trial`, `at_risk`, or `churned`, default `all`.
- Grouping from the `group` query param: `customer` or `company`, default `customer`.
- Search from the `q` query param, default empty.
- Summary of total MRR, AI cost, blended gross margin, and at-risk or silent payers.
- Customer rows link to `/team/:customerId` with revenue, AI cost, margin, activity, seat, health, and Stripe columns.
- Customer Detail at `/team/:customerId` returns `200` with the customer record and `404` with the Customer not found page when missing.

## How to get to it (user POV)

Open `https://hypertask.app/customers` from the Customers link. Pick a segment, group by company, search by name or domain, and open a customer row to reach their detail page.

## Driving it with curl / browser

```sh
.claude/skills/verify/run.sh --live https://hypertask.app
curl --silent --show-error --fail "https://preview.example.com/customers?segment=at_risk&group=company&q=alpha"
```

For a browser check, confirm the title is Customers & Margin, the Customers nav link is active, and a customer link opens `/team/<id>` with the Customers nav link still active.

## Gotchas

- A live anonymous `GET /customers` or `GET /team/<id>` returns `302` to Cloudflare Access before the app answers.
- `/team/...` highlights Customers as the active navigation item.
- Missing customer ids return `404` with the clean Customer not found page.
- With an empty store the list shows No customers in this snapshot.
