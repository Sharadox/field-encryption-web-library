# Changelog

What changed in each version of `@sharadox/field-encryption-web-library`, newest first.

## 0.1.3

Documentation from its JSDoc: documentation.json, llms.txt and a short README, written by documentation-generate; a shorter agent guide.

## 0.1.2

After a column migration, deferrable initially deferred constraints are deferred again, so later migrations in the same transaction keep their deferral.

## 0.1.1

Column migrations make deferred constraints immediate first, so tables with deferred constraint triggers (the account system's) can be migrated.

## 0.1.0

First version: field encryption (AES-256-GCM, a key per column derived with HKDF-SHA-256, versioned master keys from `FIELD_ENCRYPTION_KEYS`), blind indexes (`FIELD_INDEX_KEY`), the field registry, and the column migrations `encryptColumn`, `decryptColumn` and `rotateColumn` with a dry run and counts-only reports.
