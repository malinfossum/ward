// What every check knows about the page it is looking at.
export interface CheckContext {
  // The route in its normal form, or a scenario's test title.
  where: string;
  // The language the route is listed under.
  lang: string;
  theme: string;
  // True in the first theme of the list, where every check group runs.
  primary: boolean;
}
