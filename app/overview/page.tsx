import { redirect } from "next/navigation";

// Overview lives at the root route (app/page.tsx). /overview 404'd before —
// keep the friendly path alive and preserve the range param.
export default async function OverviewRedirect({ searchParams }: { searchParams: Promise<{ r?: string }> }) {
  const { r } = await searchParams;
  redirect(r ? `/?r=${r}` : "/");
}
