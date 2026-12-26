import { lazy, Suspense } from "react";
import { Switch, Route, Redirect } from "wouter";
import { Loader2 } from "lucide-react";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { RefusalWatch } from "@/lib/refusal-toast";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ThemeProvider } from "@/hooks/use-theme";
import { useAuth } from "@/hooks/use-auth";
import NotFound from "@/pages/not-found";
import Landing from "@/pages/Landing";

// The landing page ships on its own; the workspace loads when someone opens it.
const Onboarding = lazy(() => import("@/pages/Onboarding"));
const Privacy = lazy(() => import("@/pages/Legal").then((m) => ({ default: m.Privacy })));
const Refunds = lazy(() => import("@/pages/Legal").then((m) => ({ default: m.Refunds })));
const Pricing = lazy(() => import("@/pages/Legal").then((m) => ({ default: m.Pricing })));
const Terms = lazy(() => import("@/pages/Legal").then((m) => ({ default: m.Terms })));
const Dashboard = lazy(() => import("@/pages/Dashboard"));
const CourseView = lazy(() => import("@/pages/CourseView"));
const Settings = lazy(() => import("@/pages/Settings"));
const Bookmarks = lazy(() => import("@/pages/Bookmarks"));
const Achievements = lazy(() => import("@/pages/Achievements"));
const Flashcards = lazy(() => import("@/pages/Flashcards"));
const Analytics = lazy(() => import("@/pages/Analytics"));
const DailyReview = lazy(() => import("@/pages/DailyReview"));
const Folders = lazy(() => import("@/pages/Folders"));
const SharedCourse = lazy(() => import("@/pages/SharedCourse"));

function PageLoader() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-background">
      <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
    </div>
  );
}

// The binder carries three.js; it loads only when visited.
const Binder = lazy(() => import("@/pages/Binder"));

function BinderRoute() {
  return (
    <Suspense
      fallback={
        <div className="dark min-h-screen flex items-center justify-center bg-background">
          <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
        </div>
      }
    >
      <Binder />
    </Suspense>
  );
}

function ProtectedRoute({ component: Component }: { component: React.ComponentType }) {
  const { isAuthenticated, isLoading, error, retry } = useAuth();

  if (isLoading) {
    return <PageLoader />;
  }

  // A server or network failure is not the same as being signed out: say so, don't send them home.
  if (error) {
    return (
      <div role="alert" className="min-h-screen flex flex-col items-center justify-center gap-4 bg-background px-6 text-center">
        <p className="text-base">1Lab couldn't reach its server. Your work is safe.</p>
        <button onClick={() => retry()} className="border border-border px-4 py-2 text-sm hover:bg-muted">
          Try again
        </button>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Redirect to="/" />;
  }

  return <Component />;
}

function PublicRoute({ component: Component }: { component: React.ComponentType }) {
  const { isAuthenticated, isLoading } = useAuth();

  if (isLoading) {
    return <PageLoader />;
  }

  if (isAuthenticated) {
    return <Redirect to="/dashboard" />;
  }

  return <Component />;
}

function Router() {
  return (
    <Switch>
      <Route path="/" component={() => <PublicRoute component={Landing} />} />
      <Route path="/onboarding" component={() => <ProtectedRoute component={Onboarding} />} />
      <Route path="/dashboard" component={() => <ProtectedRoute component={Dashboard} />} />
      <Route path="/courses/:id" component={() => <ProtectedRoute component={CourseView} />} />
      <Route path="/settings" component={() => <ProtectedRoute component={Settings} />} />
      <Route path="/bookmarks" component={() => <ProtectedRoute component={Bookmarks} />} />
      <Route path="/achievements" component={() => <ProtectedRoute component={Achievements} />} />
      <Route path="/flashcards" component={() => <ProtectedRoute component={Flashcards} />} />
      <Route path="/analytics" component={() => <ProtectedRoute component={Analytics} />} />
      <Route path="/daily-review" component={() => <ProtectedRoute component={DailyReview} />} />
      <Route path="/folders" component={() => <ProtectedRoute component={Folders} />} />
      <Route path="/shared/:shareCode" component={SharedCourse} />
      <Route path="/privacy" component={Privacy} />
      <Route path="/terms" component={Terms} />
      <Route path="/refunds" component={Refunds} />
      <Route path="/pricing" component={Pricing} />
      <Route path="/binder" component={BinderRoute} />
      <Route component={NotFound} />
    </Switch>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <TooltipProvider>
          <Toaster />
          <RefusalWatch />
          <Suspense fallback={<PageLoader />}>
            <Router />
          </Suspense>
        </TooltipProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

export default App;
