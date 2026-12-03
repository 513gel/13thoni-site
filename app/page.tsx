import { redirect } from "next/navigation";

// The Worker serves the interactive library at /. Keep the SSR fallback
// pointed at that same library rather than the retired terminal homepage.
export default function Home() {
  redirect("/library/");
}
