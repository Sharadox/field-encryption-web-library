import type { FieldColumn } from "@sharadox/field-encryption-web-library/field-column/type";

/**
 * How a value is made comparable before indexing: `lowercase` trims it, lowercases it and composes it (Unicode NFC),
 * for Emails and Identifiers; `exact` keeps every character as it is.
 */
export type IndexNormalize = "lowercase" | "exact";

/** What {@link blindIndex} indexes. */
export interface BlindIndexOptions {
  /** The column the index belongs to: each column has its own index key. */
  column: FieldColumn;
  /** The value. */
  value: string;
  /** How it is normalized first; `exact` by default. */
  normalize?: IndexNormalize;
}
