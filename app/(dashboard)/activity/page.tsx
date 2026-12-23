import { Activity } from "@/components/Activity";
export default function Page() {
  return (
    <div className="studio">
      <header className="studio-head">
        <div>
          <h1>Activity log</h1>
          <p>Campaigns, app configuration, templates and tests</p>
        </div>
      </header>
      <Activity />
    </div>
  );
}
