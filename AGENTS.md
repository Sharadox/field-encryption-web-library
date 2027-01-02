# field-encryption-web-library: agent guide

Read the workspace guide first, [`../sharadox-tool/AGENTS.md`](https://github.com/Sharadox/sharadox-tool/blob/index/AGENTS.md): its rules are never broken, and its topic files in `../sharadox-tool/agent/topic/` (`library.md` and `engineering-standard.md` here) hold the details. This file holds only what is particular to this repository.

## What it is for

Server-side field encryption at rest: AES-GCM with versioned keys from the environment, blind indexes for lookups and uniqueness, a field registry, and reversible column migrations with a dry run.

It is the "Encrypted on Our Servers" protection of the Sharadox applications (the plan is `plan/2026-12-26-privacy-encryption.md` in sharadox-tool): every value the server must read is stored as `fe1.<key identifier>.<nonce>.<ciphertext and tag>`, looked up through blind indexes, and listed in the application's field registry. End-to-end encryption belongs to another library.

- **Cryptography:** WebCrypto only (`crypto.subtle`: AES-256-GCM, HKDF-SHA-256, HMAC-SHA-256). Never home-made primitives, never `node:crypto` in the code (tests may use it to make independent vectors).
- **Formats are fixed:** the ciphertext format, the HKDF info strings and the associated data are written into stored data. Changing any of them is a new version (`fe2`, `…/v2`) that still reads the old one; the fixed vectors in the tests must keep passing.
- **Nothing secret leaves:** errors and reports never hold a key, a value or a ciphertext (tests check it); a keyring prints only its identifiers.
- **Column migrations** always verify every value before dropping anything, run in one transaction, and have a dry run; each `column-encrypt` has its `column-decrypt` reverse, tested together on PGlite.

## Layout

The standard layout (see `engineering-standard.md`), and:

- `source/test-fixture/`: test helpers (a PGlite table), not published or measured

## Commands

`pnpm install`, then `pnpm verify` runs every quick check (format, lint, type check, unit tests, build); `ship` runs it before pushing. Also:

- **Test:** `pnpm test:unit` (Vitest, 100% coverage; the column tests start Postgres in memory with PGlite through `@sharadox/database-web-library/memory-database`), `pnpm test:benchmark`.
- **Build:** `pnpm build`.
- **Documentation:** `pnpm documentation:build` (`documentation-generate`: `documentation.json`, `llms.txt` and the README from the JSDoc and `source/guide/index.md`; never edit those three by hand, `pnpm lint` fails while they are stale).

## Specialist

An agent opened here is this repository's specialist (the workspace guide's "Agents and worktrees"): it changes only this repository, ships with `ship`, `check` and `merge`, and reports back to the orchestrator.

## License

Sharadox Open Source License (Licença de Código Aberto Sharadox), version 0.3.0 (`LICENSE.md`; see `license.md`).
