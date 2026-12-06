import { redirect } from "next/navigation";
import { getActor } from "@/platform/auth/actor";

export default async function Home() {
  const actor = await getActor();
  redirect(actor ? "/manage" : "/login");
}
