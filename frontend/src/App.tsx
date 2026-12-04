
import {
  useState,
  type PropsWithChildren,
  type ReactNode,
} from "react";

import {
  BrowserRouter,
  Link,
  Navigate,
  Route,
  Routes,
  useLocation,
} from "react-router-dom";

import {
  AuthProvider,
  LoginPage,
  ProtectedRoute,
  RegisterPage,
  useAuth,
} from "./features/auth";

import { AppShell } from "./layouts";
import { appRouteRegistry } from "./navigation";

import Account from "./pages/Account";
import Dashboard from "./pages/Dashboard";
import LiveAlerts from "./pages/LiveAlerts";
import SecurityConsole from "./pages/SecurityConsole";

import "./App.css";

/**
 * Keep the route registry as the source of truth
 * for routable paths and navigation.
 */
const pageByRouteId: Readonly<
  Record<string, ReactNode>
> = {
  login: <LoginPage />,
  register: <RegisterPage />,
  dashboard: <Dashboard />,
  alerts: <LiveAlerts />,
  console: <SecurityConsole />,
  account: <Account />,
};

function ProtectedPage({
  children,
}: PropsWithChildren) {
  return (
    <ProtectedRoute>
      {children}
    </ProtectedRoute>
  );
}

function AuthenticatedLayout({
  children,
}: PropsWithChildren) {
  const {
    state,
    logout,
  } = useAuth();

  const {
    pathname,
  } = useLocation();

  const [
    signOutError,
    setSignOutError,
  ] = useState("");

  const [
    isSigningOut,
    setIsSigningOut,
  ] = useState(false);

  /*
   * Keep these routes standalone:
   *
   * - Login
   * - Register
   * - Security Console
   * - Account
   *
   * These pages have their own layouts
   * and do not need the shared AppShell header.
   *
   * Dashboard and Alerts continue using AppShell.
   */
  if (
    state.status !== "authenticated" ||
    pathname === "/console" ||
    pathname === "/account" ||
    pathname === "/login" ||
    pathname === "/register"
  ) {
    return <>{children}</>;
  }

  return (
    <AppShell
      contentTag="div"
      currentPath={pathname}
      userLabel={
        state.session.user.displayName
      }
      headerActions={
        <>
          {signOutError && (
            <span role="alert">
              {signOutError}
            </span>
          )}

          <button
            type="button"
            className="nav-bar__logout"
            disabled={isSigningOut}
            onClick={() => {
              setSignOutError("");
              setIsSigningOut(true);

              void logout()
                .catch(() => {
                  setSignOutError(
                    "Sign out failed. Please retry.",
                  );
                })
                .finally(() => {
                  setIsSigningOut(false);
                });
            }}
          >
            {isSigningOut
              ? "Signing out..."
              : "Sign out"}
          </button>
        </>
      }
    >
      {children}
    </AppShell>
  );
}

function NotFound() {
  return (
    <main className="page">
      <h1>
        Page not found
      </h1>

      <p>
        This AEGIS page does not exist
        or is not available yet.
      </p>

      <Link to="/console">
        Return to Security Console
      </Link>
    </main>
  );
}

function ApplicationRoutes() {
  return (
    <div className="app-shell">
      <AuthenticatedLayout>
        <Routes>
          <Route
            path="/"
            element={
              <ProtectedPage>
                <Navigate
                  to="/console"
                  replace
                />
              </ProtectedPage>
            }
          />

          {appRouteRegistry.map(
            (route) => {
              const page =
                pageByRouteId[
                  route.id
                ];

              /*
               * Do not expose routes that
               * do not have an implemented
               * page yet.
               *
               * Example:
               * /admin/users
               */
              if (
                page === undefined
              ) {
                return null;
              }

              return (
                <Route
                  key={route.id}
                  path={route.path}
                  element={
                    route.requiresAuth
                      ? (
                        <ProtectedPage>
                          {page}
                        </ProtectedPage>
                      )
                      : page
                  }
                />
              );
            },
          )}

          <Route
            path="*"
            element={
              <ProtectedPage>
                <NotFound />
              </ProtectedPage>
            }
          />
        </Routes>
      </AuthenticatedLayout>
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <ApplicationRoutes />
      </AuthProvider>
    </BrowserRouter>
  );
}
