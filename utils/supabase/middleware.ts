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
  const publicPaths = ["/login", "/auth/callback", "/self-checkin", "/api/self-checkin"];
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
      .select("role_id, active")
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
      const { data: role } = await supabase
        .from("roles")
        .select("name")
        .eq("role_id", staff.role_id)
        .maybeSingle();
      const rawRoleName = role?.name ?? "";
      const roleName = rawRoleName === "scanner" || rawRoleName === "desk" ? "staff" : rawRoleName;

      if (pathname === "/login") {
        const url = request.nextUrl.clone();
        url.pathname =
          roleName === "staff"
            ? "/scan"
            : roleName === "admin"
            ? "/dashboard"
            : "/login";
        url.search = "";
        if (url.pathname !== "/login") return NextResponse.redirect(url);
      }

      const allowed =
        roleName === "admin"
          ? ["/dashboard", "/import", "/reports", "/desks", "/scan", "/api"]
          : roleName === "staff"
          ? ["/desks", "/scan", "/api"]
          : [];

      if (
        pathname !== "/login" &&
        !allowed.some((path) => pathname === path || pathname.startsWith(`${path}/`))
      ) {
        const url = request.nextUrl.clone();
        url.pathname =
          roleName === "staff"
            ? "/scan"
            : roleName === "admin"
            ? "/dashboard"
            : "/login";
        return NextResponse.redirect(url);
      }
    }
  }

  return supabaseResponse;
}
