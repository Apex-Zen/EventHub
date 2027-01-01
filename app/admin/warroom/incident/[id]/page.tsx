import IncidentWorkspace from "@/components/admin/manager/IncidentWorkspace";

export default async function IncidentRoom({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <IncidentWorkspace focus={id} />;
}
