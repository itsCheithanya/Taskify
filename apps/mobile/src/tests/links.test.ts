import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeUrl, splitLinks } from "../models/links.ts";

test("splitLinks finds http, https and www links and trims punctuation", () => {
  assert.deepEqual(splitLinks("See https://example.com/a?b=1, then www.docs.io."), [
    { text: "See " },
    { text: "https://example.com/a?b=1", url: "https://example.com/a?b=1" },
    { text: ", then " },
    { text: "www.docs.io", url: "https://www.docs.io" },
    { text: "." },
  ]);
  assert.deepEqual(splitLinks("(https://en.wikipedia.org/wiki/Foo_(bar))"), [
    { text: "(" },
    { text: "https://en.wikipedia.org/wiki/Foo_(bar)", url: "https://en.wikipedia.org/wiki/Foo_(bar)" },
    { text: ")" },
  ]);
  assert.deepEqual(splitLinks("no links here"), [{ text: "no links here" }]);
  assert.deepEqual(splitLinks("javascript:alert(1) ftp://x.y"), [{ text: "javascript:alert(1) ftp://x.y" }]);
});

test("normalizeUrl only accepts web addresses", () => {
  assert.equal(normalizeUrl("docs.example.com/page"), "https://docs.example.com/page");
  assert.equal(normalizeUrl("http://a.io"), "http://a.io");
  assert.equal(normalizeUrl("javascript:alert(1)"), null);
  assert.equal(normalizeUrl("localhost"), null);
  assert.equal(normalizeUrl(" "), null);
});
