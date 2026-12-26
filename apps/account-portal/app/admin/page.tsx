import { permanentRedirect } from "next/navigation";

export default function LegacyAdminPage() {
	permanentRedirect("https://admin.auth.cinaseek.si");
}
