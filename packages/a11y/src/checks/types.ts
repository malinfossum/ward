// What every check knows about the page it is looking at.
export interface CheckContext {
  // The route in its normal form, or a scenario's test title.
  where: string;
  // The language the route is listed under.
  lang: string;
  theme: string;
  // True in the first theme of the list, where every check group runs.
  primary: boolean;
  // Whether the route has a ready selector in the config, which decides the
  // advice in suite/not-ready.
  hasReady?: boolean;
  // Set by a group that changed the page (the keyboard walk pressed Escape
  // and closed a dialog, or its Tab made a list load more links), so the
  // route test loads the route again before the next group.
  changedPage?: boolean;
  // Set by the route test: loads the route again the way the route test
  // first loaded it, takes the tab stops from that load and clears
  // changedPage. The keyboard group calls it before every walk, so each one
  // starts on the page as it loads. With changedPage not set it throws when
  // the page left its URL or its tab stops changed.
  reload?: () => Promise<void>;
  // Set by the keyboard group in the primary theme: the tab stops right
  // before and right after its resize to 320 px, on a page no walk changed in
  // between. The route test names that resize with them, also
  // when the group changed the page and the route is loaded again after it
  // (stress test B7).
  resized?: { before: number; after: number };
  // Set by the route test when it has a timeout: when it started
  // (Date.now()) and the timeout in ms. The keyboard group stops with a cause
  // before that runs out (stress test B2).
  budget?: { started: number; timeout: number };
}

export interface WaitOptions {
  // How long to wait for the result after the action, in ms.
  timeout?: number;
}
