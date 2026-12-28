(function (global) {
  "use strict";

  const SESSION_PREFIX = "diptera-cloud-session-v1-";

  function decodeBase64Url(value) {
    const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
    const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
    return JSON.parse(atob(padded));
  }

  function userFromToken(token) {
    try {
      const claims = decodeBase64Url(token.split(".")[1] || "");
      return {
        id: claims.sub || claims.id || "",
        email: claims.email || "",
        role: claims.role || "authenticated",
      };
    } catch {
      return null;
    }
  }

  function expiresAtFromToken(token) {
    try {
      return decodeBase64Url(token.split(".")[1] || "").exp || 0;
    } catch {
      return 0;
    }
  }

  function normalizeSession(payload) {
    if (!payload?.access_token || !payload?.refresh_token) return null;
    const expiresIn = Number(payload.expires_in) || 3600;
    return {
      access_token: payload.access_token,
      refresh_token: payload.refresh_token,
      token_type: payload.token_type || "bearer",
      expires_in: expiresIn,
      expires_at:
        Number(payload.expires_at) ||
        expiresAtFromToken(payload.access_token) ||
        Math.floor(Date.now() / 1000) + expiresIn,
      user: payload.user || userFromToken(payload.access_token),
    };
  }

  function createClient(url, key) {
    const baseUrl = String(url || "").replace(/\/+$/, "");
    const apiKey = String(key || "");
    const storageKey = `${SESSION_PREFIX}${new URL(baseUrl).hostname}`;
    const listeners = new Set();
    let session = null;
    let refreshPromise = null;

    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) session = JSON.parse(saved);
    } catch {
      session = null;
    }

    function saveSession(nextSession) {
      session = nextSession;
      try {
        if (nextSession) {
          localStorage.setItem(storageKey, JSON.stringify(nextSession));
        } else {
          localStorage.removeItem(storageKey);
        }
      } catch {
        // Session still remains in memory when browser storage is unavailable.
      }
    }

    function emit(event, nextSession) {
      listeners.forEach((listener) => {
        setTimeout(() => {
          try {
            listener(event, nextSession);
          } catch (error) {
            console.error("Cloud auth listener failed", error);
          }
        }, 0);
      });
    }

    async function request(path, init = {}) {
      const response = await fetch(`${baseUrl}${path}`, init);
      const text = await response.text();
      let payload = null;
      if (text) {
        try {
          payload = JSON.parse(text);
        } catch {
          payload = { message: text };
        }
      }
      if (!response.ok) {
        throw Object.assign(
          new Error(
            payload?.msg ||
              payload?.message ||
              payload?.error_description ||
              `HTTP ${response.status}`,
          ),
          { status: response.status, payload },
        );
      }
      return payload;
    }

    async function refreshSession() {
      if (!session?.refresh_token) {
        throw new Error("登录已过期，请重新登录");
      }
      if (refreshPromise) return refreshPromise;
      refreshPromise = request("/auth/v1/token?grant_type=refresh_token", {
        method: "POST",
        headers: {
          apikey: apiKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ refresh_token: session.refresh_token }),
      })
        .then((payload) => {
          const next = normalizeSession(payload);
          if (!next) throw new Error("刷新登录状态失败");
          saveSession(next);
          emit("TOKEN_REFRESHED", next);
          return next;
        })
        .finally(() => {
          refreshPromise = null;
        });
      return refreshPromise;
    }

    async function restRequest(path, init = {}, canRetry = true) {
      const headers = new Headers(init.headers || {});
      headers.set("apikey", apiKey);
      headers.set(
        "Authorization",
        `Bearer ${session?.access_token || apiKey}`,
      );
      const response = await fetch(`${baseUrl}${path}`, {
        ...init,
        headers,
      });
      if (response.status === 401 && canRetry && session?.refresh_token) {
        try {
          await refreshSession();
          return restRequest(path, init, false);
        } catch {
          saveSession(null);
          emit("SIGNED_OUT", null);
        }
      }
      const text = await response.text();
      let payload = null;
      if (text) {
        try {
          payload = JSON.parse(text);
        } catch {
          payload = text;
        }
      }
      if (!response.ok) {
        return {
          data: null,
          error: new Error(
            payload?.message ||
              payload?.msg ||
              payload?.hint ||
              `HTTP ${response.status}`,
          ),
        };
      }
      return { data: payload, error: null };
    }

    const auth = {
      async onAuthStateChange(callback) {
        listeners.add(callback);
        setTimeout(() => {
          try {
            callback("INITIAL_SESSION", session);
          } catch (error) {
            console.error("Cloud auth listener failed", error);
          }
        }, 0);
        return {
          data: {
            subscription: {
              unsubscribe() {
                listeners.delete(callback);
              },
            },
          },
        };
      },

      async getSession() {
        return { data: { session }, error: null };
      },

      async setSession(tokens) {
        const next = normalizeSession({
          ...tokens,
          expires_in: 3600,
        });
        if (!next) {
          return { data: { session: null }, error: new Error("无效的登录会话") };
        }
        saveSession(next);
        emit("SIGNED_IN", next);
        return { data: { session: next, user: next.user }, error: null };
      },

      async signInWithPassword({ email, password }) {
        try {
          const payload = await request("/auth/v1/token?grant_type=password", {
            method: "POST",
            headers: {
              apikey: apiKey,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({ email, password }),
          });
          const next = normalizeSession(payload);
          if (!next) throw new Error("登录响应无效");
          saveSession(next);
          emit("SIGNED_IN", next);
          return { data: { session: next, user: next.user }, error: null };
        } catch (error) {
          return { data: { session: null, user: null }, error };
        }
      },

      async resetPasswordForEmail(email, options = {}) {
        const query = options.redirectTo
          ? `?redirect_to=${encodeURIComponent(options.redirectTo)}`
          : "";
        try {
          await request(`/auth/v1/recover${query}`, {
            method: "POST",
            headers: {
              apikey: apiKey,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({ email }),
          });
          return { data: {}, error: null };
        } catch (error) {
          return { data: null, error };
        }
      },

      async updateUser(attributes) {
        if (!session?.access_token) {
          return { data: { user: null }, error: new Error("请先登录") };
        }
        try {
          const user = await request("/auth/v1/user", {
            method: "PUT",
            headers: {
              apikey: apiKey,
              Authorization: `Bearer ${session.access_token}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify(attributes),
          });
          saveSession({ ...session, user });
          emit("USER_UPDATED", session);
          return { data: { user }, error: null };
        } catch (error) {
          return { data: { user: null }, error };
        }
      },

      async signOut() {
        const current = session;
        saveSession(null);
        try {
          if (current?.access_token) {
            await request("/auth/v1/logout?scope=global", {
              method: "POST",
              headers: {
                apikey: apiKey,
                Authorization: `Bearer ${current.access_token}`,
                "Content-Type": "application/json",
              },
            });
          }
        } catch {
          // Local sign-out is sufficient when the network is unavailable.
        }
        emit("SIGNED_OUT", null);
        return { error: null };
      },
    };

    function from(table) {
      const filters = [];
      let columns = "*";
      let limitValue = null;
      let expectSingle = false;

      const executeSelect = async () => {
        const params = new URLSearchParams();
        params.set("select", columns);
        filters.forEach(([column, value]) => {
          params.append(column, `eq.${value}`);
        });
        if (limitValue) params.set("limit", String(limitValue));
        if (expectSingle) params.set("limit", "1");
        const result = await restRequest(
          `/rest/v1/${encodeURIComponent(table)}?${params.toString()}`,
        );
        if (result.error) return result;
        if (expectSingle) {
          return {
            data: Array.isArray(result.data) ? result.data[0] || null : result.data,
            error: null,
          };
        }
        return result;
      };

      const builder = {
        select(value = "*") {
          columns = value;
          return builder;
        },
        eq(column, value) {
          filters.push([column, value]);
          return builder;
        },
        limit(value) {
          limitValue = value;
          return builder;
        },
        maybeSingle() {
          expectSingle = true;
          return executeSelect();
        },
        single() {
          expectSingle = true;
          return executeSelect();
        },
        upsert(payload, options = {}) {
          const conflict = options.onConflict
            ? `?on_conflict=${encodeURIComponent(options.onConflict)}`
            : "";
          return restRequest(`/rest/v1/${encodeURIComponent(table)}${conflict}`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Prefer: "resolution=merge-duplicates,return=minimal",
            },
            body: JSON.stringify(payload),
          });
        },
        then(resolve, reject) {
          return executeSelect().then(resolve, reject);
        },
      };
      return builder;
    }

    return { auth, from };
  }

  global.DipteraCloud = { createClient };
})(window);
