import { defineA11yConfig } from "@malinfossum/ward-a11y";

export default defineA11yConfig({
  build: "site",
  themes: ["dark", "light"],
  languages: {
    nb: { routes: ["/", "/about"] },
    en: { routes: ["/en/", "/en/about"] },
  },
});
