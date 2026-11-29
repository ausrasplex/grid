import { Badge } from "@grid/ui";

const look: Record<string, { label: string; variant: "outline" | "secondary" | "success" | "warning" | "destructive" | "default" }> = {
  DRAFT: { label: "Draft", variant: "outline" },
  WAITING: { label: "Waiting for Xero", variant: "warning" },
  SENT: { label: "Sent", variant: "default" },
  PART_PAID: { label: "Part paid", variant: "warning" },
  PAID: { label: "Paid", variant: "success" },
  VOID: { label: "Void", variant: "secondary" },
};

/** An invoice's status; a sent one past its due date shows Overdue. */
export function StatusBadge({ status, overdue = false }: { status: string; overdue?: boolean }) {
  const badge = overdue ? { label: status === "PART_PAID" ? "Part paid · overdue" : "Overdue", variant: "destructive" as const } : (look[status] ?? { label: status, variant: "outline" as const });
  return <Badge variant={badge.variant}>{badge.label}</Badge>;
}
