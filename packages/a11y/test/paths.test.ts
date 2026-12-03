import assert from "node:assert/strict";
import { test } from "node:test";
import { normalizeRoute, sameWhere } from "../src/paths.ts";

test("one route written five ways is one route", () => {
  for (const form of ["/about", "/about/", "/about.html", "/about/index.html", "/about?x=1#top"]) {
    assert.equal(normalizeRoute(form), "/about", form);
  }
});

test("the root stays a slash, whatever form it takes", () => {
  for (const form of ["/", "", "/index.html", "//"]) assert.equal(normalizeRoute(form), "/", form);
});

test("a language folder keeps its name", () => {
  assert.equal(normalizeRoute("/en/"), "/en");
  assert.equal(normalizeRoute("/en/about.html"), "/en/about");
  assert.equal(normalizeRoute("/404.html"), "/404");
});

test("two routes compare by their normal form, two scenario titles compare exactly", () => {
  assert.equal(sameWhere("/about/", "/about"), true);
  assert.equal(sameWhere("/about", "/contact"), false);
  assert.equal(sameWhere("saving a filter", "saving a filter"), true);
  assert.equal(sameWhere("saving a filter", "saving a filter/"), false);
});
