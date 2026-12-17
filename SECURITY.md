# Security policy

## Supported versions

Security fixes are provided for the latest published `0.2.x` release on
DeepSeek Harness `0.3.x`.

## Reporting a vulnerability

Please do not open a public issue for a security vulnerability. Once this
repository is public, use GitHub's private vulnerability reporting / Security
Advisory feature for the repository and include:

- affected version and DSH version,
- reproduction steps or a minimal proof of concept,
- potential impact and any suggested mitigation.

Do not include live API keys, account tokens, cookies, personal balances or
other production credentials. Redact logs before sharing them.

## Security model in brief

- DeepSeek Pulse reads committed session projections and never sends prompt
  content to a third party.
- The browser bundle has no direct network primitives. The only account call is
  `account/getBalance` through the official DSH Remote; the DSH Host attaches
  credentials and enforces access.
- The account balance is held in memory only, validated at runtime, and not
  persisted by the plugin.
- The plugin does not read credentials, inject HTML or execute dynamic code.
- Pricing, holiday dates and documentation sources are listed in the README.
  The estimate is informational and is not a billing statement.

These statements describe the plugin code in this repository. Security of the
DeepSeek Harness host, the DeepSeek Platform and third-party dependencies is
governed by their own policies.
