import { ReportClient } from "./ReportClient";

export default async function CampaignReportPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return <ReportClient id={(await params).id} />;
}
