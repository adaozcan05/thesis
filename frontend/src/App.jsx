import { useEffect, useState } from "react";
import { api } from "./api";
import useAuthStore from "./stores/authStore";
import useProjectStore from "./stores/projectStore";
import useUIStore from "./stores/uiStore";
import LandingPage from "./components/LandingPage";
import AuthPage from "./components/AuthPage";
import InviteAcceptPage from "./components/InviteAcceptPage";
import Sidebar from "./components/Sidebar";
import CommandPalette from "./components/CommandPalette";
import HomePage from "./components/HomePage";
import FundView from "./components/FundView";
import PitchPage from "./components/PitchPage";
import DocumentEditor from "./components/DocumentEditor";
import ProfilePage from "./components/ProfilePage";
import AdminPage from "./components/AdminPage";
import MembersPanel from "./components/MembersPanel";

// A password-reset link opens the auth form straight away
const initialScreen = () => (new URLSearchParams(window.location.search).has("reset_token") ? "login" : "landing");

// Before sign-in the app shows the landing page or the auth form. Each switch is
// a history entry, so the browser's Back button stays inside the app.
function usePublicScreen() {
  const [screen, setScreen] = useState(initialScreen);

  useEffect(() => {
    window.history.replaceState({ screen: initialScreen() }, "");
    const onPop = (e) => setScreen(e.state?.screen || "landing");
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const go = (next) => {
    window.history.pushState({ screen: next }, "");
    setScreen(next);
  };
  return [screen, go];
}

function Page() {
  const user = useAuthStore((s) => s.user);
  const { view, projectId, projectName, projectRole, threadId, documentId, goBack } = useProjectStore();

  switch (view) {
    case "fund":
      return <FundView projectId={projectId} projectName={projectName} projectRole={projectRole} />;
    case "pitch":
      return <PitchPage threadId={threadId} projectId={projectId} projectName={projectName} projectRole={projectRole} />;
    case "document":
      return <DocumentEditor documentId={documentId} projectRole={projectRole} onBack={goBack} />;
    case "profile":
      return <ProfilePage user={user} />;
    case "admin":
      return <AdminPage />;
    default:
      return <HomePage user={user} />;
  }
}

export default function App() {
  const { loggedIn, inviteToken, init, login, logout, clearInvite } = useAuthStore();
  const { projectId, projectRole, fetchProjects, openFund, reset } = useProjectStore();
  const { showMembers, setShowMembers } = useUIStore();
  const [screen, goTo] = usePublicScreen();

  useEffect(() => { init(); }, [init]);

  useEffect(() => {
    if (loggedIn) fetchProjects().catch(() => {});
  }, [loggedIn, fetchProjects]);

  useEffect(() => {
    const onKey = (e) => { if (e.key === "Escape") setShowMembers(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setShowMembers]);

  const handleLogout = () => {
    logout();
    reset();
    goTo("landing");
  };

  // Signed-out invitees go to the auth form and come back to the invite afterwards
  if (inviteToken && (loggedIn || screen === "landing")) {
    return (
      <InviteAcceptPage
        token={inviteToken}
        isLoggedIn={loggedIn}
        onLogin={() => goTo("login")}
        onDone={async (acceptedProjectId) => {
          clearInvite();
          if (!acceptedProjectId || !loggedIn) return;
          const projects = await api.listProjects();
          useProjectStore.setState({ projects });
          const fund = projects.find((p) => p.id === acceptedProjectId);
          if (fund) openFund(fund.id, fund.name, fund.role);
        }}
      />
    );
  }

  if (!loggedIn) {
    return screen === "landing"
      ? <LandingPage onLogin={() => goTo("login")} onRegister={() => goTo("register")} />
      : <AuthPage key={screen} initialMode={screen} onLogin={login} onBack={() => goTo("landing")} />;
  }

  return (
    <div className="shell">
      <Sidebar onLogout={handleLogout} />
      <main className="shell-main">
        <Page />
      </main>
      {showMembers && projectId && (
        <MembersPanel projectId={projectId} userRole={projectRole} onClose={() => setShowMembers(false)} />
      )}
      <CommandPalette />
    </div>
  );
}
