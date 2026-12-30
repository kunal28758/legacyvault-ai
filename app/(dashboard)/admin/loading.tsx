import { TableSkeleton } from "@/components/shared/loading-skeleton";

export default function Loading() {
  return <TableSkeleton rows={6} columns={5} />;
}
