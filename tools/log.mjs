// Text from a commit, a file name or a README on its way into an Actions log.
// The runner reads `::command::` at the start of a line and `##[command]`
// anywhere in one, so text I did not write is escaped before it is printed.

// For the message of a workflow command. The runner reads a lone \r as a line
// end, so it goes too.
export const escapeData = (text) =>
  text.replaceAll("%", "%25").replaceAll("\r", "%0D").replaceAll("\n", "%0A");

// For a property, such as file=, which a colon or a comma would end.
export const escapeProperty = (text) =>
  escapeData(text).replaceAll(":", "%3A").replaceAll(",", "%2C");

// One line that holds no command, for text printed plainly. Joined on control
// characters, the separators U+2028 and U+2029 included.
export function oneLine(text) {
  const flat = text
    .split(/[\p{Cc}\u2028\u2029]+/u)
    .map((piece) => piece.trim())
    .filter(Boolean)
    .join(" ")
    .replaceAll("##[", "# #[");
  return flat.startsWith("::") ? `: :${flat.slice(2)}` : flat;
}

// For a step summary, where README text could otherwise add a link, an image or
// a table cell of its own. Every ASCII punctuation mark may take a backslash,
// and the page shows the text as it was.
export const escapeMarkdown = (text) => text.replace(/[!-/:-@[-`{-~]/g, "\\$&");
