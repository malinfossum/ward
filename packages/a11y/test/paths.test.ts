import assert from "node:assert/strict";
import { test } from "node:test";
import { isNotFoundPage, normalizeRoute, routeOfUrl, sameWhere } from "../src/paths.ts";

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

test("a page URL turns into the route as it is written, decoded", () => {
  assert.equal(routeOfUrl("http://localhost:4173/s%C3%B8k"), "/søk");
  assert.equal(routeOfUrl("http://localhost:4173/om%20oss/"), "/om oss");
  assert.equal(routeOfUrl("http://localhost:4173/about/index.html?x=1"), "/about");
});

test("a pathname that does not decode is compared as it is", () => {
  assert.equal(routeOfUrl("http://localhost:4173/50%"), "/50%");
});

test("a not-found page is a page whose last segment is 404", () => {
  for (const route of ["/404", "/en/404", "/nb/404.html", "/404/"]) {
    assert.equal(isNotFoundPage(route), true, route);
  }
  for (const route of ["/404-help", "/about", "/", "/404/about"]) {
    assert.equal(isNotFoundPage(route), false, route);
  }
});
