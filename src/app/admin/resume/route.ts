import { NextResponse, type NextRequest } from "next/server";
import { getAdminSession } from "@/app/actions/admin";
import { getResumeSignedUrl, isResumePath } from "@/lib/talent";

export const dynamic = "force-dynamic";

const HEADERS = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" };
const message = (text: string, status: number) => new NextResponse(text, { status, headers: HEADERS });

/** Opens a private CV for signed-in staff through a link that expires after five minutes. */
export async function GET(request: NextRequest) {
  const session = await getAdminSession().catch(() => undefined);
  if (session === undefined) return message("The portal can't reach its database right now. Please try again.", 503);
  if (!session) return message("Please sign in to the staff portal to open this CV.", 401);

  const path = request.nextUrl.searchParams.get("path") ?? "";
  if (!isResumePath(path)) return message("This CV was not stored, so it cannot be opened.", 404);

  const { candidates, applications, referrals } = session.permissions;
  const mayOpen =
    session.role === "super_admin" ||
    candidates.view ||
    (path.startsWith("resumes/") && applications.view) ||
    (path.startsWith("referrals/") && referrals.view);
  if (!mayOpen) return message("Your account doesn't have permission to open this CV.", 403);

  try {
    // PDFs open in the browser; Word files download under their original name.
    const filename = path.split("/").pop()!.replace(/^\d+_/, "");
    const url = await getResumeSignedUrl(path, path.endsWith(".pdf") ? undefined : filename);
    if (!url) return message("This CV could not be found in storage.", 404);
    return NextResponse.redirect(url, { status: 302, headers: HEADERS });
  } catch (e) {
    console.error("Could not open CV:", e);
    return message("This CV could not be opened right now.", 500);
  }
}
