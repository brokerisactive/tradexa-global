import { createFileRoute } from "@tanstack/react-router";
import { ManageAdminsPage } from "@/components/admin-manage-admins";

export const Route = createFileRoute("/admin/admins/")({
  component: ManageAdminsPage,
});
