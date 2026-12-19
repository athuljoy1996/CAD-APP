import { assertEquals, assertThrows } from "jsr:@std/assert@^1";
import { safeModelName } from "./server.ts";

Deno.test("safe model names preserve allowed characters", () => {
  assertEquals(safeModelName("Bracket_v2-01"), "Bracket_v2-01");
});

Deno.test("safe model names replace path and punctuation characters", () => {
  assertEquals(safeModelName("../unsafe model"), "unsafe-model");
});

Deno.test("safe model names reject empty names", () => {
  assertThrows(() => safeModelName("   "), Error);
});

Deno.test("safe model names enforce the length limit", () => {
  assertThrows(() => safeModelName("a".repeat(81)), Error);
});
