import { defineA11yConfig, test } from "@malinfossum/ward-a11y";

// @ts-expect-error build is the name of a folder
defineA11yConfig({ build: 1, themes: ["dark"], languages: { nb: { routes: ["/"] } } });

test.skip("types only", ({ a11y }) => {
  // @ts-expect-error a route is text, or one text per language
  a11y.route(5);
  // @ts-expect-error a message is text, or one text per language
  a11y.expectAnnouncement(5, () => undefined);
  // @ts-expect-error a helper takes the action as a function, so it knows when to start
  a11y.expectNoAnnouncement(Promise.resolve());
});
