import { Link, useLocation } from "wouter";
import { Logo } from "@/components/Logo";
import { signInWithGoogle, useAuth, useProviders } from "@/hooks/use-auth";
import { useTheme } from "@/hooks/use-theme";
import { 
  Settings, 
  LogOut, 
  ChevronDown,
  Flame,
  User,
  Sun,
  Moon,
  Bookmark,
  Brain,
  Folder,
  Layers,
  BarChart3,
  Trophy,
  NotebookPen,
  LogIn
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

interface LayoutProps {
  children: React.ReactNode;
  showNav?: boolean;
  /** Full-bleed pages (course view) align the header to the window edge instead of the page shell. */
  wide?: boolean;
}

export function Layout({ children, showNav = true, wide = false }: LayoutProps) {
  const { user, logout, isAuthenticated, isGuest } = useAuth();
  const { data: providers } = useProviders();
  const offerSignIn = isGuest && providers?.google === true;
  const [, navigate] = useLocation();
  const { theme, toggleTheme } = useTheme();

  return (
    <div className="min-h-screen bg-background text-foreground dot-grid">
      {showNav && isAuthenticated && (
        <header className="fixed top-0 left-0 right-0 z-50 bg-background border-b border-border">
          <div className={wide ? "page-gutter" : "page-shell"}>
            <div className="flex items-center justify-between h-14">
              <Link 
                href="/dashboard"
                className="flex items-center gap-2"
              >
                <Logo />
              </Link>

              <div className="flex items-center gap-2">
                {offerSignIn && (
                  <button
                    onClick={signInWithGoogle}
                    className="min-h-8 px-3 text-sm border border-border hover:bg-muted transition-colors"
                    title="Sign in with Google to keep this workspace"
                  >
                    Sign in
                  </button>
                )}
                <button
                  onClick={toggleTheme}
                  aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
                  className="p-2 hover:bg-muted transition-colors"
                  data-testid="button-theme-toggle"
                >
                  {theme === "dark" ? (
                    <Sun className="w-4 h-4" strokeWidth={1.5} />
                  ) : (
                    <Moon className="w-4 h-4" strokeWidth={1.5} />
                  )}
                </button>

                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button 
                      className="flex items-center gap-2 p-1 hover:bg-muted transition-colors"
                      aria-label="Account menu"
                      data-testid="button-user-menu"
                    >
                      <div className="w-7 h-7 bg-muted flex items-center justify-center overflow-hidden">
                        {user?.profileImageUrl ? (
                          <img src={user.profileImageUrl} alt="" className="w-full h-full object-cover" />
                        ) : (
                          <User className="w-4 h-4 text-muted-foreground" />
                        )}
                      </div>
                      <ChevronDown className="w-3 h-3 text-muted-foreground hidden sm:block" />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-56">
                    <div className="px-3 py-2">
                      {isGuest ? (
                        <>
                          <p className="text-sm font-medium">Guest workspace</p>
                          <p className="text-xs text-muted-foreground">Not signed in</p>
                        </>
                      ) : (
                        <>
                          <p className="text-sm font-medium">{[user?.firstName, user?.lastName].filter(Boolean).join(" ") || "Your account"}</p>
                          <p className="text-xs text-muted-foreground break-all">{user?.email}</p>
                        </>
                      )}
                    </div>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem asChild>
                      <Link href="/daily-review" className="flex items-center gap-2 w-full cursor-pointer" data-testid="link-daily-review">
                        <Brain className="w-4 h-4" />
                        Daily Review
                      </Link>
                    </DropdownMenuItem>
                    <DropdownMenuItem asChild>
                      <Link href="/flashcards" className="flex items-center gap-2 w-full cursor-pointer">
                        <Layers className="w-4 h-4" />
                        Flashcards
                      </Link>
                    </DropdownMenuItem>
                    <DropdownMenuItem asChild>
                      <Link href="/folders" className="flex items-center gap-2 w-full cursor-pointer" data-testid="link-folders">
                        <Folder className="w-4 h-4" />
                        Folders
                      </Link>
                    </DropdownMenuItem>
                    <DropdownMenuItem asChild>
                      <Link href="/bookmarks" className="flex items-center gap-2 w-full cursor-pointer">
                        <Bookmark className="w-4 h-4" />
                        Bookmarks
                      </Link>
                    </DropdownMenuItem>
                    <DropdownMenuItem asChild>
                      <Link href="/analytics" className="flex items-center gap-2 w-full cursor-pointer">
                        <BarChart3 className="w-4 h-4" />
                        Analytics
                      </Link>
                    </DropdownMenuItem>
                    <DropdownMenuItem asChild>
                      <Link href="/achievements" className="flex items-center gap-2 w-full cursor-pointer">
                        <Trophy className="w-4 h-4" />
                        Achievements
                      </Link>
                    </DropdownMenuItem>
                    <DropdownMenuItem asChild>
                      <Link href="/binder" className="flex items-center gap-2 w-full cursor-pointer">
                        <NotebookPen className="w-4 h-4" />
                        Field Archive
                      </Link>
                    </DropdownMenuItem>
                    <DropdownMenuItem asChild>
                      <Link href="/settings" className="flex items-center gap-2 w-full cursor-pointer">
                        <Settings className="w-4 h-4" />
                        Settings
                      </Link>
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    {offerSignIn && (
                      <DropdownMenuItem onClick={signInWithGoogle} className="cursor-pointer">
                        <LogIn className="w-4 h-4 mr-2" />
                        Continue with Google
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuItem 
                      onClick={() => (isGuest ? navigate("/settings?leave=1") : logout())}
                      className="text-destructive focus:text-destructive cursor-pointer"
                      data-testid="button-logout"
                    >
                      <LogOut className="w-4 h-4 mr-2" />
                      {isGuest ? "Sign out…" : "Sign out"}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </div>
          </div>
        </header>
      )}

      <main className={showNav && isAuthenticated ? "pt-14" : ""}>
        {children}
      </main>
    </div>
  );
}
