import { ComposeClient } from "./ComposeClient";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ copy?: string; template?: string; draft?: string }>;
}) {
  const { copy, template, draft } = await searchParams;
  return (
    <ComposeClient
      key={copy || template || draft || "new"}
      copy={copy}
      template={template}
      drafting={draft === "template"}
    />
  );
}
