import { createServerClient } from "@supabase/ssr";
import { NextRequest, NextResponse } from "next/server";

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value),
          );
          supabaseResponse = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();
  const publicPaths = ["/login", "/auth/callback"];
  const pathname = request.nextUrl.pathname;

  if (
    !user &&
    !publicPaths.some(
      (path) => pathname === path || pathname.startsWith(`${path}/`),
    )
  ) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }

  if (user) {
    const { data: staff } = await supabase
      .from("staff")
      .select("role, active")
      .eq("user_id", user.id)
      .eq("active", true)
      .maybeSingle();

    if (!staff) {
      if (pathname !== "/login") {
        const url = request.nextUrl.clone();
        url.pathname = "/login";
        url.searchParams.set("error", "not_staff");
        return NextResponse.redirect(url);
      }
    } else {
      const role = staff.role;

      if (pathname === "/login") {
        const url = request.nextUrl.clone();
        url.pathname =
          role === "scanner"
            ? "/scan"
            : role === "desk"
            ? "/desk"
            : "/dashboard";
        url.search = "";
        return NextResponse.redirect(url);
      }

      const allowed =
        role === "admin"
          ? ["/dashboard", "/import", "/staff", "/reports", "/desks", "/desk", "/scan"]
          : role === "scanner"
          ? ["/scan"]
          : ["/desk"];

      if (
        !allowed.some(
          (path) => pathname === path || pathname.startsWith(`${path}/`),
        )
      ) {
        const url = request.nextUrl.clone();
        url.pathname =
          role === "scanner"
            ? "/scan"
            : role === "desk"
            ? "/desk"
            : "/dashboard";
        return NextResponse.redirect(url);
      }
    }
  }

  return supabaseResponse;
}
