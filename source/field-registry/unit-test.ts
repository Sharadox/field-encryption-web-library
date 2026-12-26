import { expect, test } from "vitest";
import { defineFieldRegistry, fieldProtection } from "@sharadox/field-encryption-web-library/field-registry";
import type { FieldRegistryEntry } from "@sharadox/field-encryption-web-library/field-registry/type";
import { isFieldEncryptionError } from "@sharadox/field-encryption-web-library/field-encryption-error";

const entries: FieldRegistryEntry[] = [
  { schema: "account", table: "email", column: "address", protection: "server", reason: "email-sent-by-server" },
  { schema: "account", table: "account", column: "name", protection: "server" },
  { schema: "calendar", table: "event", column: "content", protection: "end-to-end" },
  { schema: "platform", table: "payment", column: "amount", protection: "none", reason: "amount-balanced-by-database" },
];

test("lists what an application stores and how each column is protected", () => {
  const registry = defineFieldRegistry(entries);
  expect(registry.entries).toHaveLength(4);
  expect(registry.entries[0]).toEqual(entries[0]);
  expect(Object.isFrozen(registry)).toBe(true);
  expect(Object.isFrozen(registry.entries)).toBe(true);
  expect(Object.isFrozen(registry.entries[0])).toBe(true);
  expect(fieldProtection(registry, "account.email.address")).toBe("server");
  expect(fieldProtection(registry, "calendar.event.content")).toBe("end-to-end");
  expect(fieldProtection(registry, "platform.payment.amount")).toBe("none");
  expect(registry.entry("platform.payment.amount")?.reason).toBe("amount-balanced-by-database");
  expect(registry.entry("platform.payment.missing")).toBeUndefined();
});

test("an unlisted column is an error, never silently unprotected", () => {
  const registry = defineFieldRegistry(entries);
  expect(() => fieldProtection(registry, "account.email.other")).toThrow(
    "account.email.other is not in the field registry",
  );
});

test("refuses repeated, misshapen or unexplained entries", () => {
  const refuse = (bad: unknown[], includes: string) => {
    try {
      defineFieldRegistry(bad as FieldRegistryEntry[]);
    } catch (error) {
      expect(isFieldEncryptionError(error, "registry")).toBe(true);
      expect((error as Error).message).toContain(includes);
      return;
    }
    throw new Error("expected a registry error");
  };
  refuse([entries[0], { ...entries[0], protection: "none", reason: "x" }], "account.email.address appears twice");
  refuse([{ ...entries[1], table: "Email" }], "entry 1");
  refuse([{ ...entries[1], schema: "account-system" }], "entry 1");
  refuse([{ ...entries[1], protection: "hidden" }], "protection");
  refuse([{ schema: "platform", table: "payment", column: "amount", protection: "none" }], "reason");
  refuse([{ ...entries[3], reason: "" }], "reason");
  refuse([{ ...entries[0], reason: "Email Sent" }], "kebab");
  refuse([{ ...entries[0], reason: "email--sent" }], "kebab");
});
