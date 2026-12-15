const passwordModes = new Set(["invite", "recovery"]);

export function readPasswordLink(url) {
  const fragment = new URLSearchParams(url.hash.slice(1));
  const query = url.searchParams;
  const mode = fragment.get("type") ?? query.get("type");
  const accessToken = fragment.get("access_token");
  const refreshToken = fragment.get("refresh_token");
  const tokenHash = query.get("token_hash");

  if (fragment.has("error") || query.has("error")) return { invalid: true };
  if (!accessToken && !refreshToken && !tokenHash && !passwordModes.has(mode)) return null;
  if (!passwordModes.has(mode)) return { invalid: true };
  if (tokenHash) return { mode, tokenHash };
  if (accessToken && refreshToken) return { mode, accessToken, refreshToken };
  return { invalid: true };
}

export async function authenticatePasswordLink(auth, link) {
  const result = link.tokenHash
    ? await auth.verifyOtp({ token_hash: link.tokenHash, type: link.mode })
    : await auth.setSession({ access_token: link.accessToken, refresh_token: link.refreshToken });
  if (result.error) return null;
  return result.data.session;
}
