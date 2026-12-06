import "server-only";

import { cache } from "react";

import { isAccountDisabled } from "@/lib/admin/account-status";
import { parseUserDisplayName } from "@/lib/admin/user-names";
import { getAuthenticatedUser, type AuthenticatedUser } from "./auth";
import { createClient } from "./server";

/**
 * Verified user for the current request, checked against Supabase Auth
 * (catches accounts deactivated after their JWT was issued). Cached per
 * request so layouts and the page share one Auth round trip.
 */
export const getCurrentUser = cache(
  async (): Promise<AuthenticatedUser | null> =>
    getAuthenticatedUser(await createClient()),
);

/**
 * Identity from the locally verified session JWT, without an Auth round trip.
 * Use only for display (app shell); access control must use getCurrentUser.
 */
export const getCurrentUserClaims = cache(
  async (): Promise<AuthenticatedUser | null> => {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.getClaims();
    const claims = data?.claims;
    if (error || !claims?.sub) return null;
    if (isAccountDisabled({ app_metadata: claims.app_metadata })) return null;
    return {
      id: claims.sub,
      email: claims.email,
      displayName:
        parseUserDisplayName(claims.user_metadata?.display_name) ?? undefined,
    };
  },
);
