import { redirect } from "next/navigation";

/** The customer directory lives on the Search tab. */
export default function CustomersPage() {
  redirect("/search");
}
