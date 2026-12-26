import type { FieldColumn, FieldColumnParts } from "@sharadox/field-encryption-web-library/field-column/type";

/**
 * How a stored column is protected, as an application shows it to its people:
 *
 * - `end-to-end`: Encrypted End to End: encrypted on the person's device; our servers never hold the key;
 * - `server`: Encrypted on Our Servers: encrypted at rest with this library; our server opens it to do its job;
 * - `none`: Not Encrypted, always with the reason why.
 */
export type FieldProtection = "end-to-end" | "server" | "none";

/** One stored column and its protection. */
export type FieldRegistryEntry = FieldColumnParts &
  (
    | {
        /** Encrypted, end to end or on our servers. */
        protection: "end-to-end" | "server";
        /** Optionally, an internationalization key (kebab case) saying more, for example why the server opens it. */
        reason?: string;
      }
    | {
        /** Not encrypted. */
        protection: "none";
        /** Required: an internationalization key (kebab case) giving the reason, for example `amount-balanced-by-database`. */
        reason: string;
      }
  );

/** An application's list of what it stores and how each column is protected. */
export interface FieldRegistry {
  /** Every entry, in the order given, frozen. */
  readonly entries: readonly FieldRegistryEntry[];
  /** The entry of a column (`<schema>.<table>.<column>`), or undefined when it is not listed. */
  entry(column: FieldColumn): FieldRegistryEntry | undefined;
}
