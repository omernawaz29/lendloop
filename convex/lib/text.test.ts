import { describe, expect, test } from "vitest";
import { plainText } from "./text";

describe("plainText", () => {
  test.each([
    "Saw http://evil.example/login",
    "Saw https://evil.example",
    "Saw www.evil.example",
    "Saw evil.example/path?a=1",
    "Saw someone@evil.example",
    "Saw 192.168.0.1:8080/x",
    "Saw javascript:alert(1)",
    "Saw evil\uFF0Eexample",
    "Saw evil\u3002example",
    "Saw ev\u200Bil.example",
  ])("removes the link from %j", (value) => {
    expect(plainText(value)).toBe("Saw");
  });

  test("flattens line breaks and drops markup brackets", () => {
    expect(plainText("Saw\r\nBcc: x\u2028<b>y</b>\t z")).toBe(
      "Saw Bcc: x by/b z",
    );
  });

  test.each([
    "Black & Decker 2.5Ah drill",
    "10 ft. ladder, no. 2",
    "Zoë's crêpe pan (30cm)",
  ])("leaves %j alone", (value) => {
    expect(plainText(value)).toBe(value);
  });
});
