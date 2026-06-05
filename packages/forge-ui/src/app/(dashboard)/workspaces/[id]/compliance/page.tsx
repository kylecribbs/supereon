import { ComplianceDashboard } from "@/components/compliance/compliance-dashboard";

interface PageProps {
  params: Promise<{ id: string }>;
}

export default async function CompliancePage({ params }: PageProps) {
  const { id } = await params;

  return (
    <div className="flex h-full flex-col">
      <div className="mb-4">
        <h1 className="text-xl font-semibold text-foreground">
          Compliance Dashboard
        </h1>
        <p className="text-sm text-muted-foreground">
          NIST 800-53 compliance status and controls for this workspace.
        </p>
      </div>
      <div className="flex-1">
        <ComplianceDashboard workspaceId={id} />
      </div>
    </div>
  );
}
