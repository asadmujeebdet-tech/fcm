import { ComposeClient } from "./ComposeClient";
export default async function ComposePage({
  searchParams,
}: {
  searchParams: Promise<{ copy?: string }>;
}) {
  const { copy } = await searchParams;
  return <ComposeClient key={copy || "new"} copy={copy} />;
}
