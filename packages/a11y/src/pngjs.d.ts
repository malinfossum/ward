// pngjs ships no types. This is the one call the focus compare makes: a PNG
// from page.screenshot() read into its RGBA pixels.
declare module "pngjs" {
  export const PNG: {
    sync: {
      read(buffer: Buffer): { width: number; height: number; data: Buffer };
    };
  };
}
