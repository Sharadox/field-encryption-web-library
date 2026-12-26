import { checkFieldColumn, fieldColumn } from "@sharadox/field-encryption-web-library/field-column";
import type { FieldColumn } from "@sharadox/field-encryption-web-library/field-column/type";
import { FieldEncryptionError } from "@sharadox/field-encryption-web-library/field-encryption-error";
import type {
  FieldProtection,
  FieldRegistry,
  FieldRegistryEntry,
} from "@sharadox/field-encryption-web-library/field-registry/type";

const PROTECTIONS: readonly string[] = ["end-to-end", "server", "none"];
const KEBAB = /^[a-z0-9]+(-[a-z0-9]+)*$/;

function registryError(message: string): FieldEncryptionError {
  return new FieldEncryptionError("registry", message);
}

/**
 * An application's field registry: every column it stores, how it is protected and, when not encrypted, why (an
 * internationalization key the application translates). It is what the Encryption area and the privacy policy
 * show. Refuses a repeated column, a part that is not snake case, an unknown protection, a missing reason for
 * `none` and a reason that is not kebab case.
 *
 * @example
 * export const FIELD_REGISTRY = defineFieldRegistry([
 *   { schema: "account", table: "email", column: "address", protection: "server", reason: "email-sent-by-server" },
 *   { schema: "platform", table: "payment", column: "amount", protection: "none", reason: "amount-balanced-by-database" },
 * ]);
 */
export function defineFieldRegistry(entries: readonly FieldRegistryEntry[]): FieldRegistry {
  const byColumn = new Map<FieldColumn, FieldRegistryEntry>();
  entries.forEach((entry, position) => {
    const name = `Field registry entry ${position + 1}`;
    let column: FieldColumn;
    try {
      column = fieldColumn(entry);
    } catch {
      throw registryError(`${name}: schema, table and column are each snake case, starting with a letter`);
    }
    if (!PROTECTIONS.includes(entry.protection))
      throw registryError(`${name} (${column}): the protection is end-to-end, server or none`);
    if (entry.protection === "none" && !entry.reason)
      throw registryError(`${name} (${column}): a column that is not encrypted needs a reason`);
    if (entry.reason !== undefined && !KEBAB.test(entry.reason))
      throw registryError(`${name} (${column}): the reason is an internationalization key in kebab case`);
    if (byColumn.has(column)) throw registryError(`${column} appears twice in the field registry`);
    byColumn.set(column, Object.freeze({ ...entry }));
  });
  return Object.freeze({
    entries: Object.freeze([...byColumn.values()]),
    entry: (column: FieldColumn) => byColumn.get(column),
  });
}

/**
 * How a column is protected. A column missing from the registry is an error, so nothing stored is ever left
 * unclassified (or shown as protected when it is not).
 *
 * @example
 * fieldProtection(FIELD_REGISTRY, "account.email.address"); // "server"
 */
export function fieldProtection(registry: FieldRegistry, column: FieldColumn): FieldProtection {
  checkFieldColumn(column);
  const entry = registry.entry(column);
  if (!entry) throw registryError(`${column} is not in the field registry`);
  return entry.protection;
}
