"use client";

import { useEffect } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { FullLoader } from "@/components/AuthGuard";

/** Old address of the manual print view: now part of the shared print page. */
export default function ManualPrintRedirect() {
  const { id } = useParams<{ id: string }>();
  const search = useSearchParams();
  const router = useRouter();
  useEffect(() => {
    router.replace(`/projects/${id}/print?part=manual${search.get("print") ? "&print=1" : ""}`);
  }, [id, search, router]);
  return <FullLoader />;
}
