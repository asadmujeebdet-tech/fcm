export function csvCell(raw: unknown) {
  const text = raw instanceof Date ? raw.toISOString() : String(raw ?? "");
  return (
    '"' +
    (/^[\s\u0000-\u001f]*[=+@\-]/.test(text) ? "'" : "") +
    text.replaceAll('"', '""') +
    '"'
  );
}
