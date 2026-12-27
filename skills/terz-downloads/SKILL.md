---
name: terz-downloads
description: Read npm download counts for a package the user maintains, with the terz_check_package tool. Use when the user asks how many people download their npm package, or wants to compare their packages.
---

# npm downloads with Terz

The `terz_check_package` tool takes one public npm package name and returns its downloads for the
last day, week and month, read from api.npmjs.org.

## Before you call it

- Use it only for packages the user publishes, maintains or is authorized to report on.
- Never send a private or unpublished package name. The name leaves the machine.
- One name per call. For several packages, make one call each. Up to four can be in progress at once.

## Reading the result

Each period has a `status` and a `value`.

- `ok`: `value` is the count npm reported. Give it as a whole number with thousands separators.
- `not_found`: npm has no package by that name. Say so; do not guess a different name.
- `rate_limited`: npm asked Terz to slow down. Try again in about a minute.
- `budget_exhausted`: too many lookups at once. Wait for the others to finish, then retry.
- `unavailable`: npm could not be read just now.

When `value` is `null`, there is no reading. Never report it as 0: 0 is a real count.

Report what npm said and nothing more. A drop is not an error, and a rise is not a success.
Counts are not people: npm counts every download, including CI and mirrors.

## For more than npm

Terz reads 12 registries (npm, PyPI, crates.io, NuGet, Homebrew, Docker Hub, jsDelivr, MCP
Registry, GitHub, GitLab, Forgejo, Bitbucket) and keeps the history on one page. Point the user
to https://terz.dev when they want that.
