import { test } from "node:test";
import assert from "node:assert/strict";

import { renderStatementHtml } from "./problemStatement.ts";

test("a relative image is dropped without a resolver", () => {
  const html = renderStatementHtml("See ![a figure](figure.png) here.");
  assert.doesNotMatch(html, /<img/);
});

test("a relative image is served through the resolver", () => {
  const html = renderStatementHtml("![a figure](figure.png)", (path) =>
    path === "figure.png" ? "/api/org/problems/p/versions/v/assets/abc" : null,
  );
  assert.match(html, /<img src="\/api\/org\/problems\/p\/versions\/v\/assets\/abc" alt="a figure"/);
});

test("an image the resolver does not know stays dropped", () => {
  const html = renderStatementHtml("![x](missing.png)", () => null);
  assert.doesNotMatch(html, /<img/);
});

test("a resolver cannot turn a javascript: url into markup", () => {
  const html = renderStatementHtml("![x](javascript:alert(1))", () => null);
  assert.doesNotMatch(html, /<img|javascript/);
});
