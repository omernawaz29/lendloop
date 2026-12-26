import { describe, expect, test } from "vitest";
import { MAX_TEXT_INPUT, plainText, truncate } from "./text";

describe("plainText", () => {
  test.each([
    "Saw http://evil.example/login",
    "Saw https://evil.example",
    "Saw www.evil.example",
    "Saw evil.example/path?a=1",
    "Saw evil.example:8080",
    "Saw someone@evil.example",
    "Saw 192.168.0.1:8080/x",
    "Saw javascript:alert(1)",
    "Saw evil\uFF0Eexample/login",
    "Saw www\u3002evil\u3002example",
    "Saw ev\u200Bil.example/login",
    "Saw evil\uFE0F.example/login",
    "Saw evil\u034F.example/login",
  ])("removes the link from %j", (value) => {
    expect(plainText(value)).toBe("Saw");
  });

  test.each([
    ["evil.example", "evil. example"],
    ["evil.co.uk", "evil. co. uk"],
    ["evil\uFE0F.example", "evil. example"],
    ["evil\u034F.example", "evil. example"],
    ["evil\u3002example", "evil. example"],
    ["192.168.0.1", "192. 168. 0. 1"],
    ["Drill incl.battery", "Drill incl. battery"],
    ["Mary St.Clair", "Mary St. Clair"],
    ["Why.not?", "Why. not?"],
  ])("breaks up the bare address in %j", (value, expected) => {
    expect(plainText(value)).toBe(expected);
  });

  test("flattens line breaks and drops markup brackets", () => {
    expect(plainText("Saw\r\nBcc: x\u2028<b>y</b>\t z\u202E")).toBe(
      "Saw Bcc: x by/b z",
    );
  });

  test.each([
    "Black & Decker 2.5Ah drill",
    "10 ft. ladder, no. 2",
    "Zoë's crêpe pan (30cm)",
    "½ inch Drill™ 5m²",
    "Data: cable tester",
    "電動ドリル。ほぼ新品",
    "می\u200Cخواهم",
    "👩\u200D🔧 kit ❤\uFE0F",
  ])("leaves %j as typed", (value) => {
    expect(plainText(value)).toBe(value);
  });

  test("cuts long input, so matching stays quick", () => {
    expect(plainText("a.".repeat(100_000)).length).toBeLessThan(
      MAX_TEXT_INPUT * 2,
    );
  });

  test("never cuts through a character", () => {
    expect(truncate("ab🔧cd", 3)).toBe("ab🔧");
  });
});
