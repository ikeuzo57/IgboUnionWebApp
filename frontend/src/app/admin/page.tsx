import { redirect } from "next/navigation";

// Applications is the only section so far; the dashboard comes later.
export default function AdminPage() {
  redirect("/admin/applications");
}
